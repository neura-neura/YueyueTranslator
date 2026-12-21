import { useEffect, useRef, useState } from "react";
import { Eye, FileText, Languages, Layers2, Link2, RefreshCw, ScanText } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../app/components/ConfirmDialog";
import { formatLocalizedList } from "../../i18n/format-list";
import { profileSupportsCapability } from "../../providers/provider-catalog";
import type { ApiProfileView } from "../../providers/types";
import { providersApi } from "../../providers/api";
import { usePlatformCapabilities } from "../../core-client/capabilities";
import { request } from "../../core-client/transport";
import { InlineAlert } from "../../shared/ui/InlineAlert";
import { DropdownField } from "../../shared/ui/DropdownField";
import { translationModels } from "../../translation/translation-model-selection";
import { DefaultModelEditor, ModelSelectionField, modelBindingLabel } from "../api/ModelSelectionField";
import {
  applyModelDefaults,
  DEFAULT_MODEL_SELECTION,
  translationSelectionReady,
} from "../model-selection";
import { DEFAULT_OCR_VISION_MODEL } from "../vr-overlay-settings";
import type { ApplySettings } from "../settings-types";
import type { ModelSelection, Settings } from "../types";

const MANAGED_OLLAMA = "HY-MT2 (managed Ollama)";
const HY_MT2 = "kaelri/hy-mt2:1.8b-q8_0";
const DEFAULT_OPTION = "default";
const SETUP_OPTION = "setup";
type OllamaCatalog = { base_url: string; profile: string; models: string[] };
type ModelOption = { value: string; label: string; selection?: ModelSelection; catalog?: OllamaCatalog; model?: string };

function selectionKey(selection: ModelSelection) {
  return JSON.stringify([selection.backend ?? "api", selection.profile_id, selection.model]);
}

export function ModelAssignmentsSection({ settings, profiles, applySettings, onRefreshSettings }: {
  settings: Settings;
  profiles: ApiProfileView[];
  applySettings: ApplySettings;
  onRefreshSettings: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? "en-US";
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [catalogs, setCatalogs] = useState<OllamaCatalog[]>([]);
  const [profileChoices, setProfileChoices] = useState<ModelOption[]>([]);
  const { desktop } = usePlatformCapabilities();
  const canSetUpOllama = desktop?.os === "windows" && desktop.arch === "x86_64";
  const batchRef = useRef<HTMLButtonElement>(null);
  const defaults = settings.model_defaults;
  const subtitleSettings = separateSubtitleModels(settings.translation);
  const update: ApplySettings = (change) => applySettings((current) => applyModelDefaults(change(current)));
  const refreshModels = async () => {
    setCatalogLoading(true);
    setCatalogFailed(false);
    try {
      const [local, available] = await Promise.all([
        request<{ catalogs: OllamaCatalog[] }>("/api/local-models/ollama", { timeoutMs: 35_000 }),
        providersApi.apiProfiles(),
      ]);
      setCatalogs(local.catalogs);
      const configured = available.profiles.filter((profile) => profile.provider === "ollama"
        && profile.name !== MANAGED_OLLAMA && profileSupportsCapability(profile, "text_translation")
        && !local.catalogs.some((item) => item.base_url === profile.base_url?.replace(/\/$/, "")));
      const choices = await Promise.allSettled(configured.map(async (profile) => {
        const catalog = await providersApi.apiProfileModels(profile.id, { refresh: true });
        return translationModels(catalog.models, catalog.model_details).map((model) => {
          const selection: ModelSelection = { backend: "api", profile_id: profile.id, model, use_default_model: false };
          return { value: selectionKey(selection), label: `${model} · ${profile.name}`, selection };
        });
      }));
      setProfileChoices(choices.flatMap((choice) => choice.status === "fulfilled" ? choice.value : []));
      setCatalogFailed(choices.some((choice) => choice.status === "rejected"));
    } catch {
      setCatalogFailed(true);
    } finally {
      setCatalogLoading(false);
    }
  };
  useEffect(() => { void refreshModels(); }, []);
  const options: ModelOption[] = [{ value: DEFAULT_OPTION, label: `${t("settings.modelAssignments.followingDefault")} (${modelBindingLabel(defaults.translation, profiles, t("settings.apiManagement.notConfigured"))})` }];
  for (const catalog of catalogs) {
    const existing = profiles.find((profile) => profile.provider === "ollama"
      && profileSupportsCapability(profile, "text_translation")
      && (catalog.profile === MANAGED_OLLAMA ? profile.name === MANAGED_OLLAMA : profile.base_url?.replace(/\/$/, "") === catalog.base_url));
    for (const model of translationModels(catalog.models)) {
      const selection: ModelSelection | undefined = existing
        ? { backend: "api", profile_id: existing.id, model, use_default_model: false }
        : undefined;
      options.push({ value: selection ? selectionKey(selection) : JSON.stringify([catalog.profile, catalog.base_url, model]),
        label: `${model} · Ollama`, selection, catalog, model });
    }
  }
  options.push(...profileChoices);
  for (const selection of [subtitleSettings.microphone_model, subtitleSettings.speaker_model]) {
    if (selection && !selection.use_default_model && !options.some((option) => option.value === selectionKey(selection))) {
      options.push({ value: selectionKey(selection), label: modelBindingLabel(selection, profiles, t("settings.apiManagement.notConfigured")), selection });
    }
  }
  if (canSetUpOllama && !catalogLoading && !options.some((option) => option.model === HY_MT2 || option.selection?.model === HY_MT2)) {
    options.push({ value: SETUP_OPTION, label: t("settings.modelAssignments.useOllama") });
  }
  const selectModel = async (source: "microphone_model" | "speaker_model", value: string) => {
    const option = options.find((item) => item.value === value);
    if (!option) return;
    if (value === DEFAULT_OPTION || option.selection) {
      update((current) => ({ ...current, translation: { ...separateSubtitleModels(current.translation),
        [source]: option.selection ?? null } }));
      return;
    }
    setFailed(false);
    setPreparing(true);
    try {
      const ready = value === SETUP_OPTION ? await request<{ base_url: string; model: string; profile: string }>(
        "/api/local-models/ollama/prepare", { method: "POST", timeoutMs: 5_500_000 },
      ) : { base_url: option.catalog!.base_url, profile: option.catalog!.profile, model: option.model! };
      const { profiles: available } = await providersApi.apiProfiles();
      const existing = available.find((item) => item.provider === "ollama"
        && profileSupportsCapability(item, "text_translation")
        && (ready.profile === MANAGED_OLLAMA ? item.name === ready.profile : item.base_url?.replace(/\/$/, "") === ready.base_url));
      const profile = existing ?? await providersApi.createApiProfile({
        name: ready.profile, provider: "ollama", base_url: ready.base_url, auth_mode: "none",
        enabled_capabilities: ["text_translation"], is_local: true, timeout_ms: 120_000,
      });
      applySettings((current) => applyModelDefaults({
        ...current,
        translation: { ...separateSubtitleModels(current.translation), [source]: {
          backend: "api", profile_id: profile.id, model: ready.model, use_default_model: false,
        } },
      }), () => { void onRefreshSettings().then(refreshModels).catch(() => setFailed(true)); }, () => setFailed(true));
    } catch {
      setFailed(true);
    } finally {
      setPreparing(false);
    }
  };
  const visionProfile = profiles.find((profile) => profile.id === defaults.vision.profile_id);
  const translationDefaultReady = translationSelectionReady(defaults.translation, profiles);
  const visionReady = Boolean(defaults.vision.model.trim() && visionProfile && profileSupportsCapability(visionProfile, "image_understanding"));
  const batchTaskItems = [
    translationDefaultReady && t("settings.modelAssignments.translation"),
    translationDefaultReady && t("settings.modelAssignments.ocrTranslation"),
    visionReady && t("settings.modelAssignments.ocrVision"),
  ].filter((item): item is string => Boolean(item));
  const batchTasks = formatLocalizedList(batchTaskItems, locale);
  const followDefaults = () => update((current) => ({
    ...current,
    translation: translationDefaultReady ? { ...current.translation, model_selection: { ...DEFAULT_MODEL_SELECTION },
      speaker_model: null, microphone_model: null,
    } : current.translation,
    ocr: {
      ...current.ocr,
      ...(translationDefaultReady ? { model_selection: { ...DEFAULT_MODEL_SELECTION } } : {}),
      ...(visionReady ? { vision_model: { ...(current.ocr.vision_model ?? DEFAULT_OCR_VISION_MODEL), use_default_model: true } } : {}),
    },
  }));
  return <div className="model-assignments-section settings-section-active">
    <section className="system-settings-group model-assignments-group source-translation-group">
      <div className="section-heading model-assignments-heading"><div><Languages size={18} /><h3>{t("settings.modelAssignments.subtitleSourceTitle")}</h3></div>
        <button type="button" className="secondary-button" disabled={catalogLoading || preparing} onClick={() => void refreshModels()}>
          <RefreshCw size={14} className={catalogLoading ? "spin" : undefined} />{t("settings.apiManagement.refreshModels")}
        </button>
      </div>
      <div className="model-assignments-help">
        <small>{t("settings.modelAssignments.sourceTranslationHelp")}</small>
      </div>
      {preparing && <InlineAlert tone="info">{t("settings.modelAssignments.ollamaPreparing")}</InlineAlert>}
      {failed && <InlineAlert>{t("settings.modelAssignments.ollamaFailed")}</InlineAlert>}
      {catalogFailed && <InlineAlert>{t("errors.apiProfiles.models")}</InlineAlert>}
      <div className="model-assignment-list">
        {(["microphone_model", "speaker_model"] as const).map((source) => (
          <div key={source} className="model-assignment-item">
            <div className="source-translation-selector">
              <div className="model-selection-identity">
                <span className="model-selection-icon"><Languages size={16} /></span>
                <strong>{t(source === "microphone_model" ? "settings.modelAssignments.microphoneTranslation" : "settings.modelAssignments.speakerTranslation")}</strong>
              </div>
              <DropdownField label={t(source === "microphone_model" ? "settings.modelAssignments.microphoneTranslation" : "settings.modelAssignments.speakerTranslation")}
                value={subtitleSettings[source] && !subtitleSettings[source].use_default_model ? selectionKey(subtitleSettings[source]) : DEFAULT_OPTION}
                options={options} disabled={preparing} floating searchable onChange={(value) => void selectModel(source, value)} />
            </div>
          </div>
        ))}
      </div>
    </section>
    <div className="model-defaults-grid">
      <DefaultModelEditor title={t("settings.modelAssignments.textDefault")}
        icon={<FileText size={17} />} value={defaults.text} profiles={profiles}
        capability="text_generation" onChange={(value) => update((current) => ({
          ...current, model_defaults: { ...current.model_defaults, text: value },
        }))} />
      <DefaultModelEditor title={t("settings.modelAssignments.translationDefault")}
        icon={<Languages size={17} />} value={defaults.translation} profiles={profiles}
        capability="text_translation" onChange={(value) => update((current) => ({
          ...current, model_defaults: { ...current.model_defaults, translation: value },
        }))} />
      <DefaultModelEditor title={t("settings.modelAssignments.visionDefault")}
        icon={<Eye size={17} />} value={defaults.vision} profiles={profiles}
        capability="image_understanding" onChange={(value) => update((current) => ({
          ...current, model_defaults: { ...current.model_defaults, vision: value },
        }))} />
    </div>
    <section className="system-settings-group model-assignments-group">
      <div className="section-heading model-assignments-heading">
        <div><Layers2 size={18} /><h3>{t("settings.modelAssignments.tasks")}</h3></div>
        <button ref={batchRef} className="secondary-button" type="button" disabled={!batchTasks} onClick={() => setConfirmBatch(true)}>
          <Link2 size={14} />{t("settings.modelAssignments.useDefaults")}
        </button>
      </div>
      <div className="model-assignment-list">
        <div className="model-assignment-item">
          <ModelSelectionField icon={<ScanText size={16} />} label={t("settings.modelAssignments.ocrTranslation")}
            value={settings.ocr.model_selection ?? DEFAULT_MODEL_SELECTION}
            fallback={defaults.translation} profiles={profiles} capability="text_translation"
            onChange={(value) => update((current) => ({ ...current, ocr: { ...current.ocr, model_selection: value } }))} />
        </div>
        <div className="model-assignment-item">
          <ModelSelectionField icon={<ScanText size={16} />} label={t("settings.modelAssignments.ocrVision")}
            value={settings.ocr.vision_model ?? DEFAULT_OCR_VISION_MODEL}
            fallback={defaults.vision} profiles={profiles} capability="image_understanding"
            onChange={(value) => update((current) => ({
              ...current,
              ocr: { ...current.ocr, vision_model: { ...(current.ocr.vision_model ?? DEFAULT_OCR_VISION_MODEL), ...value } },
            }))} />
        </div>
      </div>
    </section>
    <ConfirmDialog open={confirmBatch} title={t("settings.modelAssignments.useDefaults")}
      message={t("settings.modelAssignments.confirmDefaults", { tasks: batchTasks })} confirmLabel={t("settings.modelAssignments.useDefaults")}
      busy={false} returnFocusRef={batchRef} onClose={() => setConfirmBatch(false)}
      onConfirm={() => { followDefaults(); setConfirmBatch(false); }} />
  </div>;
}

// Preserve an older independent shared binding on any source that inherited it.
// After editing either source, Follow default refers directly to the general default.
function separateSubtitleModels(translation: Settings["translation"]): Settings["translation"] {
  const shared = translation.model_selection;
  if (!shared || shared.use_default_model) return translation;
  return {
    ...translation,
    model_selection: DEFAULT_MODEL_SELECTION,
    microphone_model: translation.microphone_model?.use_default_model === false ? translation.microphone_model : { ...shared },
    speaker_model: translation.speaker_model?.use_default_model === false ? translation.speaker_model : { ...shared },
  };
}
