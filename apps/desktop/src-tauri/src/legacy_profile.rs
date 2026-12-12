use std::{fs, io, path::Path};

pub(crate) fn import(destination: &Path, legacy: &Path) -> io::Result<()> {
    let config = destination.join("config.json");
    if config.exists() || !legacy.join("config.json").is_file() {
        return Ok(());
    }
    let bytes = fs::read(legacy.join("config.json"))?;
    let mut document: serde_json::Value =
        serde_json::from_slice(bytes.strip_prefix(&[0xef, 0xbb, 0xbf]).unwrap_or(&bytes))
            .map_err(io::Error::other)?;
    let root = document
        .as_object_mut()
        .ok_or_else(|| io::Error::other("Invalid VRCS profile"))?;
    let storage = root
        .entry("storage")
        .or_insert_with(|| serde_json::json!({}));
    let storage = storage
        .as_object_mut()
        .ok_or_else(|| io::Error::other("Invalid VRCS storage configuration"))?;
    let model_path = storage
        .get("model_directory")
        .and_then(serde_json::Value::as_str)
        .unwrap_or("models/asr")
        .to_owned();
    storage.insert("model_directory".into(), "models/asr".into());
    storage.insert("database_path".into(), "data/translator.db".into());
    fs::create_dir_all(destination)?;
    copy_tree(&legacy.join("models"), &destination.join("models"))?;
    if model_path != "models/asr" {
        copy_tree(&legacy.join(model_path), &destination.join("models/asr"))?;
    }
    copy_tree(&legacy.join("runtimes"), &destination.join("runtimes"))?;
    for file in [
        "custom-local-models.json",
        "glossary-subscription-cache.json",
    ] {
        if legacy.join(file).is_file() && !destination.join(file).exists() {
            copy_file(&legacy.join(file), &destination.join(file))?;
        }
    }
    let temporary = destination.join("config.importing");
    fs::write(
        &temporary,
        serde_json::to_vec_pretty(&document).map_err(io::Error::other)?,
    )?;
    fs::rename(temporary, config)
}

fn copy_file(source: &Path, destination: &Path) -> io::Result<()> {
    let temporary = destination.with_extension("yueyue-importing");
    fs::copy(source, &temporary)?;
    fs::rename(temporary, destination)
}

fn copy_tree(source: &Path, destination: &Path) -> io::Result<()> {
    if !source.is_dir() || destination.starts_with(source) {
        return Ok(());
    }
    fs::create_dir_all(destination)?;
    for item in fs::read_dir(source)? {
        let item = item?;
        let target = destination.join(item.file_name());
        let kind = item.file_type()?;
        if kind.is_dir() {
            copy_tree(&item.path(), &target)?;
        } else if kind.is_file() && !target.exists() {
            copy_file(&item.path(), &target)?;
        }
    }
    Ok(())
}
