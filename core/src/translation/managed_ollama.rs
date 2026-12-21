use std::path::{Path, PathBuf};
use std::time::Duration;

use tokio::process::{Child, Command};
use tokio::sync::Mutex;

pub(crate) const MODEL: &str = "kaelri/hy-mt2:1.8b-q8_0";
pub(crate) const PROFILE: &str = "HY-MT2 (managed Ollama)";
const ARCHIVE_URL: &str =
    "https://github.com/ollama/ollama/releases/download/v0.40.14/ollama-windows-amd64.zip";
const ARCHIVE_SHA: &str = "65d68cade6cf6375f398b518224f8c8a15e062387f38cf477abfc848de7e7e29";
static SERVER: Mutex<Option<(Child, String)>> = Mutex::const_new(None);

pub(crate) async fn stop() {
    if let Some((mut child, _)) = SERVER.lock().await.take() {
        let _ = child.kill().await;
    }
}

pub(crate) async fn translate(model: &str, text: &str, language: &str) -> Result<String, String> {
    let base = prepare(false).await?;
    let url = base
        .strip_suffix("/v1")
        .ok_or("Unexpected Ollama address")?;
    let target = crate::providers::translation_language_name(language).unwrap_or(language);
    let prompt = format!(
        "Translate the following text into {target}. Output only the translation, without any additional explanation.\n\n{text}"
    );
    let reply: serde_json::Value = loopback_client()?
        .post(format!("{url}/api/generate"))
        .json(&serde_json::json!({
            "model": model, "prompt": prompt, "stream": false, "keep_alive": "5m",
            "options": { "temperature": 0, "num_predict": 4096, "num_ctx": 8192 }
        }))
        .timeout(Duration::from_secs(120))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?
        .json()
        .await
        .map_err(|error| error.to_string())?;
    if reply["done"] != true || reply["done_reason"] == "length" {
        return Err("Ollama returned an incomplete translation".into());
    }
    reply["response"]
        .as_str()
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| "Ollama returned an empty translation".into())
}

pub(crate) async fn discover() -> Vec<serde_json::Value> {
    let Ok(client) = loopback_client() else {
        return Vec::new();
    };
    let standard = "http://127.0.0.1:11434";
    let mut catalogs = Vec::new();
    let mut endpoints = vec![(format!("{standard}/v1"), "Ollama (local)")];
    if let Ok(base) = prepare(false).await
        && base != endpoints[0].0
    {
        endpoints.push((base, PROFILE));
    }
    for (base, profile) in endpoints {
        let url = base.trim_end_matches("/v1");
        let Ok(response) = client
            .get(format!("{url}/api/tags"))
            .timeout(Duration::from_secs(3))
            .send()
            .await
        else {
            continue;
        };
        let Ok(response) = response.error_for_status() else {
            continue;
        };
        let Ok(body) = response.json::<serde_json::Value>().await else {
            continue;
        };
        let models: Vec<_> = body["models"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|model| {
                model["size"].as_u64().is_some_and(|bytes| bytes > 0)
                    && model["remote_host"].as_str().is_none_or(str::is_empty)
            })
            .filter_map(|model| model["name"].as_str())
            .collect();
        catalogs
            .push(serde_json::json!({ "base_url": base, "profile": profile, "models": models }));
    }
    catalogs
}

fn loopback_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(3))
        .build()
        .map_err(|error| error.to_string())
}

pub(crate) async fn prepare(install: bool) -> Result<String, String> {
    if !cfg!(all(windows, target_arch = "x86_64")) {
        return Err("Managed Ollama setup requires Windows x64".into());
    }
    let mut server = SERVER.lock().await;
    if let Some((child, url)) = server.as_mut()
        && child.try_wait().is_ok_and(|status| status.is_none())
    {
        return Ok(format!("{url}/v1"));
    }
    *server = None;
    let client = loopback_client()?;
    let standard_url = "http://127.0.0.1:11434";
    if has_model(&client, standard_url).await {
        return Ok(format!("{standard_url}/v1"));
    }
    let root = crate::asr::hex::transcord_root()?.join("Ollama");
    let shared = std::env::var_os("OLLAMA_MODELS")
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("USERPROFILE").map(|home| PathBuf::from(home).join(".ollama/models"))
        });
    let managed = root.join("models");
    let manifest = Path::new("manifests/registry.ollama.ai/kaelri/hy-mt2/1.8b-q8_0");
    let model_dir = if managed.join(manifest).is_file() {
        managed
    } else {
        shared
            .filter(|dir| dir.join(manifest).is_file())
            .unwrap_or(managed)
    };
    if !install && !model_dir.join(manifest).is_file() {
        return Err("Set up HY-MT2 in Model Assignments before translating".into());
    }
    let executable = runtime(&root, install).await?;
    let listener = std::net::TcpListener::bind("127.0.0.1:0").map_err(|error| error.to_string())?;
    let address = listener.local_addr().map_err(|error| error.to_string())?;
    drop(listener);
    let url = format!("http://{address}");
    let mut cmd = Command::new(executable);
    cmd.arg("serve")
        .env("OLLAMA_HOST", address.to_string())
        .env("OLLAMA_MODELS", model_dir)
        .env("OLLAMA_NO_CLOUD", "1")
        .env("OLLAMA_NOPRUNE", "1")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    let mut child = cmd
        .spawn()
        .map_err(|error| format!("Could not start Ollama: {error}"))?;
    tokio::time::timeout(Duration::from_secs(20), async {
        loop {
            if child
                .try_wait()
                .map_err(|error| error.to_string())?
                .is_some()
            {
                return Err("Ollama stopped during startup".to_owned());
            }
            if client
                .get(format!("{url}/api/version"))
                .timeout(Duration::from_millis(500))
                .send()
                .await
                .is_ok_and(|response| response.status().is_success())
            {
                return Ok(());
            }
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
    })
    .await
    .map_err(|_| "Ollama startup timed out")??;
    if !has_model(&client, &url).await {
        if !install {
            return Err("Ollama could not find the cached HY-MT2 model".into());
        }
        let reply: serde_json::Value = client
            .post(format!("{url}/api/pull"))
            .json(&serde_json::json!({ "model": MODEL, "stream": false }))
            .timeout(Duration::from_secs(5400))
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?
            .json()
            .await
            .map_err(|error| error.to_string())?;
        if reply["status"] != "success" || !has_model(&client, &url).await {
            return Err("Ollama did not finish downloading HY-MT2".into());
        }
    }
    *server = Some((child, url.clone()));
    Ok(format!("{url}/v1"))
}

async fn has_model(client: &reqwest::Client, url: &str) -> bool {
    let Ok(response) = client
        .get(format!("{url}/api/tags"))
        .timeout(Duration::from_secs(3))
        .send()
        .await
    else {
        return false;
    };
    if !response.status().is_success() {
        return false;
    }
    let Ok(body) = response.json::<serde_json::Value>().await else {
        return false;
    };
    body["models"].as_array().is_some_and(|models| {
        models.iter().any(|model| {
            model["name"] == MODEL
                && model["size"].as_u64().is_some_and(|bytes| bytes > 0)
                && model["remote_host"].as_str().is_none_or(str::is_empty)
        })
    })
}

async fn runtime(root: &Path, install: bool) -> Result<PathBuf, String> {
    let managed = root.join("runtime/0.40.14");
    let bundled = std::env::var_os("LOCALAPPDATA")
        .map(|base| PathBuf::from(base).join("Programs/Transcord/resources/ollama/ollama.exe"));
    let system = std::env::var_os("LOCALAPPDATA")
        .map(|base| PathBuf::from(base).join("Programs/Ollama/ollama.exe"));
    let on_path = std::env::var_os("PATH")
        .into_iter()
        .flat_map(|path| std::env::split_paths(&path).collect::<Vec<_>>())
        .map(|path| path.join("ollama.exe"));
    if let Some(path) = [Some(managed.join("ollama.exe")), bundled, system]
        .into_iter()
        .flatten()
        .chain(on_path)
        .find(|path| path.is_file())
    {
        return Ok(path);
    }
    if !install {
        return Err("Ollama is missing. Run HY-MT2 setup again".into());
    }
    let parent = managed.parent().expect("Ollama runtime directory");
    tokio::fs::create_dir_all(parent)
        .await
        .map_err(|error| error.to_string())?;
    let archive = parent.join("ollama-0.40.14.zip");
    let asset = crate::asr::ModelAssetSpec {
        name: "Ollama",
        bytes: 1_601_954_968,
        sha256: ARCHIVE_SHA,
    };
    if !crate::asr::verify_model_file_forced(&archive, asset).unwrap_or(false) {
        let (_keep, mut cancel) = tokio::sync::watch::channel(false);
        crate::asr::download_model_file_from_sources(
            &crate::http_client(),
            &[ARCHIVE_URL.to_owned()],
            asset,
            &archive,
            &archive.with_extension("partial"),
            &mut cancel,
            |_| {},
        )
        .await?;
    }
    let stage = parent.join(format!("install-{}", uuid::Uuid::new_v4()));
    let final_dir = managed.clone();
    tokio::task::spawn_blocking(move || {
        let result = (|| -> Result<(), Box<dyn std::error::Error>> {
            let mut zip = zip::ZipArchive::new(std::fs::File::open(&archive)?)?;
            zip.extract(&stage)?;
            if !stage.join("ollama.exe").is_file() {
                return Err("Ollama archive is incomplete".into());
            }
            std::fs::rename(&stage, &final_dir)?;
            let _ = std::fs::remove_file(&archive);
            Ok(())
        })();
        let _ = std::fs::remove_dir_all(&stage);
        result.map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())??;
    Ok(managed.join("ollama.exe"))
}
