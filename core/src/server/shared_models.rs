use axum::{Json, http::StatusCode};
use serde_json::{Value, json};

use super::{ApiResult, api_error};

pub(super) async fn parakeet() -> ApiResult<Json<Value>> {
    crate::asr::hex::ensure()
        .await
        .map(|()| Json(json!({ "ready": true })))
        .map_err(setup_error)
}

pub(super) async fn ollama() -> ApiResult<Json<Value>> {
    use crate::translation::managed_ollama;
    managed_ollama::prepare(true).await
        .map(|url| Json(json!({ "base_url": url, "model": managed_ollama::MODEL, "profile": managed_ollama::PROFILE })))
        .map_err(setup_error)
}

pub(super) async fn ollama_models() -> Json<Value> {
    Json(json!({ "catalogs": crate::translation::managed_ollama::discover().await }))
}

fn setup_error(detail: String) -> (StatusCode, Json<Value>) {
    api_error(
        StatusCode::SERVICE_UNAVAILABLE,
        "models.setup_failed",
        detail,
    )
}
