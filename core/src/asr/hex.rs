use std::path::{Path, PathBuf};
use std::sync::{Arc, Weak};
use std::time::Duration;

use serde::Deserialize;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};
use tokio::sync::Mutex;

use super::openai_audio_transcriptions::encode_wav;
use super::transcription::Transcription;

const MODEL: &str = "parakeet_unified_en";
const FILE: &str = "parakeet-unified-en-0.6b-Q8_0.gguf";
const HEX_URL: &str =
    "https://github.com/anomalyco/hex/releases/download/v3.3.0/hex-3.3.0-windows-x64.exe";
const HEX_SHA: &str = "8eb6dfb49d59d30d7834fdbe52e4ac598a650989c2611590585fb4210d4fd1b2";
static ENGINE: Mutex<Weak<Hex>> = Mutex::const_new(Weak::new());

pub(crate) struct Hex {
    client: reqwest::Client,
    url: String,
    token: String,
    requests: Mutex<()>,
    _process: Child,
    _input: tokio::process::ChildStdin,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Ready {
    #[serde(rename = "type")]
    kind: String,
    api_version: String,
    url: String,
    token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Model {
    id: String,
    download_bytes: u64,
    installed: bool,
}

pub(crate) fn transcord_root() -> Result<PathBuf, String> {
    std::env::var_os("TRANSCORD_DATA_DIR")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("APPDATA").map(|path| PathBuf::from(path).join("Transcord")))
        .ok_or_else(|| "The Transcord data folder could not be located".into())
}

pub(crate) async fn ensure() -> Result<(), String> {
    prepare().await.map(|_| ())
}

pub(crate) async fn prepare() -> Result<Arc<Hex>, String> {
    if !cfg!(all(windows, target_arch = "x86_64")) {
        return Err("Parakeet English Unified requires Windows x64".into());
    }
    let mut engine = ENGINE.lock().await;
    if let Some(existing) = engine.upgrade() {
        return Ok(existing);
    }
    let profile = transcord_root()?.join("Hex");
    let models = profile.join("models");
    tokio::fs::create_dir_all(&models)
        .await
        .map_err(|error| error.to_string())?;
    let bundled = std::env::var_os("TRANSCORD_INSTALL_DIR")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("LOCALAPPDATA")
                .map(|root| PathBuf::from(root).join("Programs/Transcord"))
        })
        .map(|root| root.join("resources/hex/hex.exe"));
    let exe = match bundled {
        Some(path) if verified_runtime(&path).await? => path,
        _ => {
            let path = profile.join("runtime/3.3.0/hex.exe");
            install_runtime(&path).await?;
            path
        }
    };
    let instance = Arc::new(Hex::start(&exe, &profile).await?);
    let catalog: Vec<Model> = instance
        .request(reqwest::Method::GET, "/models")
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;
    let model = catalog
        .into_iter()
        .find(|model| model.id == MODEL)
        .ok_or("Parakeet English Unified is missing from the Hex catalog")?;
    if !model.installed {
        reference_external_model(&models, model.download_bytes).await?;
    }
    instance.load().await?;
    *engine = Arc::downgrade(&instance);
    Ok(instance)
}

async fn install_runtime(exe: &Path) -> Result<(), String> {
    if verified_runtime(exe).await? {
        return Ok(());
    }
    tokio::fs::create_dir_all(exe.parent().expect("Hex runtime directory"))
        .await
        .map_err(|error| error.to_string())?;
    let partial = exe.with_extension("download");
    let (_keep, mut cancel) = tokio::sync::watch::channel(false);
    super::download_model_file_from_sources(
        &crate::http_client(),
        &[HEX_URL.to_owned()],
        hex_asset(),
        exe,
        &partial,
        &mut cancel,
        |_| {},
    )
    .await
}

fn hex_asset() -> super::ModelAssetSpec {
    super::ModelAssetSpec {
        name: "hex.exe",
        bytes: 70_988_216,
        sha256: HEX_SHA,
    }
}

async fn verified_runtime(path: &Path) -> Result<bool, String> {
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || {
        super::verify_model_file_forced(&path, hex_asset()).unwrap_or(false)
    })
    .await
    .map_err(|error| error.to_string())
}

async fn reference_external_model(models: &Path, bytes: u64) -> Result<(), String> {
    let candidates = [
        ("HEX_APPLICATION_SUPPORT_DIR", "models"),
        ("LOCALAPPDATA", "hex/models"),
        ("APPDATA", "hex/models"),
    ];
    for (variable, directory) in candidates {
        let Some(root) = std::env::var_os(variable) else {
            continue;
        };
        let path = PathBuf::from(root).join(directory).join(FILE);
        if path == models.join(FILE)
            || !tokio::fs::metadata(&path)
                .await
                .is_ok_and(|meta| meta.is_file() && meta.len() == bytes)
        {
            continue;
        }
        let found = models.join("found");
        tokio::fs::create_dir_all(&found)
            .await
            .map_err(|error| error.to_string())?;
        let descriptor = found.join(format!("{MODEL}.json"));
        let data = serde_json::json!({ "path": path, "receipt": { "bytes": 0, "sha256": "", "modified_ns": 0 } });
        tokio::fs::write(descriptor, data.to_string())
            .await
            .map_err(|error| error.to_string())?;
        break;
    }
    Ok(())
}

impl Hex {
    async fn start(exe: &Path, profile: &Path) -> Result<Self, String> {
        let mut cmd = Command::new(exe);
        cmd.args(["service", "--embedded"])
            .env("HEX_APPLICATION_SUPPORT_DIR", profile)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::null())
            .kill_on_drop(true);
        #[cfg(windows)]
        cmd.creation_flags(0x08000000);
        let mut process = cmd
            .spawn()
            .map_err(|error| format!("Could not start Hex: {error}"))?;
        let input = process.stdin.take().ok_or("Hex input is unavailable")?;
        let mut stdout = BufReader::new(process.stdout.take().ok_or("Hex output is unavailable")?);
        let mut line = String::new();
        tokio::time::timeout(Duration::from_secs(15), stdout.read_line(&mut line))
            .await
            .map_err(|_| "Hex startup timed out")?
            .map_err(|error| error.to_string())?;
        let ready: Ready =
            serde_json::from_str(&line).map_err(|_| "Invalid Hex startup response")?;
        let url = reqwest::Url::parse(&ready.url).map_err(|_| "Invalid Hex server address")?;
        if ready.kind != "ready"
            || ready.api_version != "2"
            || url.scheme() != "http"
            || url.host_str() != Some("127.0.0.1")
            || url.port().is_none()
            || url.path() != "/"
            || url.query().is_some()
            || url.fragment().is_some()
            || !url.username().is_empty()
            || url.password().is_some()
            || !ready.token.starts_with("hex_")
        {
            return Err("Invalid Hex service handshake".into());
        }
        tokio::spawn(async move {
            let _ = tokio::io::copy(&mut stdout, &mut tokio::io::sink()).await;
        });
        let client = reqwest::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(5))
            .build()
            .map_err(|error| error.to_string())?;
        Ok(Self {
            client,
            url: url.origin().ascii_serialization(),
            token: ready.token,
            requests: Mutex::new(()),
            _process: process,
            _input: input,
        })
    }

    fn request(&self, method: reqwest::Method, path: &str) -> reqwest::RequestBuilder {
        self.client
            .request(method, format!("{}{path}", self.url))
            .bearer_auth(&self.token)
    }

    async fn load(&self) -> Result<(), String> {
        let mut response = self
            .request(
                reqwest::Method::POST,
                &format!("/models/{MODEL}/prepare?language=en"),
            )
            .timeout(Duration::from_secs(1800))
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?;
        let mut buffer = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
            buffer.extend_from_slice(&chunk);
            while let Some(end) = buffer.iter().position(|value| *value == b'\n') {
                let line = buffer.drain(..=end).collect::<Vec<_>>();
                if let Some(data) = line.strip_prefix(b"data:") {
                    let event: serde_json::Value = serde_json::from_slice(data)
                        .map_err(|_| "Invalid Hex progress response")?;
                    match event["type"].as_str() {
                        Some("ok") => return Ok(()),
                        Some("error") => {
                            return Err(format!(
                                "Hex could not prepare Parakeet: {}",
                                event["error"]["code"]
                            ));
                        }
                        _ => {}
                    }
                }
            }
            if buffer.len() > 65_536 {
                return Err("Invalid Hex progress response".into());
            }
        }
        Err("Hex closed before Parakeet was ready".into())
    }

    pub(crate) async fn transcribe(&self, samples: &[f32]) -> Result<Transcription, String> {
        let _request = self.requests.lock().await;
        #[derive(Deserialize)]
        struct Reply {
            transcript: String,
        }
        let reply: Reply = self
            .request(
                reqwest::Method::POST,
                &format!("/transcriptions?language=en&model={MODEL}"),
            )
            .header(reqwest::header::CONTENT_TYPE, "audio/wav")
            .body(encode_wav(samples))
            .timeout(Duration::from_secs(120))
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?
            .json()
            .await
            .map_err(|error| error.to_string())?;
        Ok(Transcription {
            text: reply.transcript.trim().to_owned(),
            language: Some("en".into()),
        })
    }
}
