import { AudioLines, HardDrive, Languages } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  MANAGED_QWEN_RECOGNITION_SOURCE,
  PARAKEET_ENGLISH_LABEL,
  recognitionEngineLabel,
  usesParakeet,
  currentRecognitionProfile,
  currentRecognitionService,
  liveTranslationServiceName,
  recognitionProfiles,
  recognitionServicesForProfile,
} from "../../providers/recognition-services";
import type {
  ApiProfileView,
  ProviderDefinition,
} from "../../providers/types";
import type { Settings } from "../types";
import { CloudProviderSettings } from "../recognition/CloudProviderSettings";
import { ManagedQwenSettings } from "../recognition/ManagedQwenSettings";
import { RecognitionLanguageSelect, RecognitionLanguagesGroup } from "../recognition/RecognitionLanguageSelect";
import { VadSettings } from "../recognition/VadSettings";
import { recognitionSourceValue } from "../settings-derived";
import type { RecognitionActions, RecognitionModels } from "../settings-types";
import { Select } from "../SettingsControls";
import { CapabilityNotice, usePlatformCapabilities } from "../../core-client/capabilities";
import { request } from "../../core-client/transport";
import { InlineAlert } from "../../shared/ui/InlineAlert";

const KNOWN_RUNTIME_STATUSES = new Set(["not_loaded", "loading", "ready", "error", "unknown"]);

export function RecognitionSettingsSection({
  draft,
  apiProfiles,
  providerDefinitions,
  modelStatus,
  models,
  actions,
  onManageLocalModels,
}: {
  draft: Settings;
  apiProfiles: ApiProfileView[];
  providerDefinitions: ProviderDefinition[];
  modelStatus: string;
  models: RecognitionModels;
  actions: RecognitionActions;
  onManageLocalModels?: () => void;
}) {
  const { t } = useTranslation();
  const { core, desktop } = usePlatformCapabilities();
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);
  const selectParakeet = async (source: "microphone_parakeet" | "speaker_parakeet", enabled: boolean) => {
    setFailed(false);
    if (!enabled) {
      actions.updateAsr(source, false);
      return;
    }
    setPreparing(true);
    try {
      await request("/api/local-models/parakeet/prepare", { method: "POST", timeoutMs: 1_850_000 });
      actions.updateAsr(source, true);
    } catch {
      setFailed(true);
    } finally {
      setPreparing(false);
    }
  };
  const usesManagedQwen = draft.asr.backend === "qwen_local_managed";
  const localizedModelStatus = KNOWN_RUNTIME_STATUSES.has(modelStatus)
    ? t(`settings.recognition.runtimeStatus.${modelStatus}`)
    : modelStatus;
  const recognitionSource = recognitionSourceValue(draft.asr);
  const sourceOptions = [
    { value: MANAGED_QWEN_RECOGNITION_SOURCE, label: t("settings.recognition.managedQwenSource"),
      disabled: !core?.inference.qwen_cpu.supported, description: !core?.inference.qwen_cpu.supported ? t("platform.qwen_unavailable") : undefined },
    ...recognitionProfiles(apiProfiles)
      .map((profile) => {
        const providerLabel = profile.provider_display_name;
        return {
          value: profile.id,
          label: profile.name.toLocaleLowerCase() === providerLabel.toLocaleLowerCase()
            ? profile.name
            : `${profile.name} · ${providerLabel}`,
        };
      }),
  ];
  if (!recognitionSource) {
    sourceOptions.unshift({ value: "", label: t("settings.recognition.selectApiProfile") });
  }
  const selectedProfile = usesManagedQwen ? undefined : currentRecognitionProfile(draft.asr, apiProfiles);
  const services = usesManagedQwen ? [] : recognitionServicesForProfile(selectedProfile, providerDefinitions);
  const service = usesManagedQwen
    ? undefined
    : (currentRecognitionService(draft.asr, selectedProfile, providerDefinitions) ?? services[0]);
  const languageMode = usesManagedQwen
    ? "single"
    : (service?.recognition_language_mode ?? (liveTranslationServiceName(service?.id) ? "auto_only" : "single"));
  const languageModel = usesManagedQwen
    ? undefined
    : (service ? (draft.asr.service_settings[service.id]?.model ?? service.models[0] ?? "") : "");
  const supportedLanguages = usesManagedQwen ? undefined : service?.recognition_languages;

  const canChooseParakeet = !liveTranslationServiceName(draft.asr.backend)
    && desktop?.os === "windows" && desktop.arch === "x86_64";
  const defaultModel = recognitionEngineLabel(draft.asr, apiProfiles, providerDefinitions);

  return (
    <div className="settings-section settings-section-active recognition-section" id="settings-panel-recognition" role="tabpanel" aria-labelledby="settings-tab-recognition">
      <div className="section-heading">
        <div><AudioLines size={18} /><h2>{t("settings.recognition.title")}</h2>{usesManagedQwen && <span className="status-chip">{t("settings.recognition.status", { status: localizedModelStatus })}</span>}</div>
        {usesManagedQwen && onManageLocalModels && <button className="secondary-button" type="button"
          onClick={onManageLocalModels}>
          <HardDrive size={15} />{t("settings.modelAssignments.manageLocalModels")}
        </button>}
      </div>
      {usesManagedQwen && <CapabilityNotice capability={core?.inference.qwen_cpu} />}
      {canChooseParakeet && (
        <section className="system-settings-group recognition-source-models" aria-label={t("settings.recognition.sourceModels")}>
          <div className="section-heading"><div><AudioLines size={16} /><h3>{t("settings.recognition.sourceModels")}</h3></div></div>
          <p className="field-description">{t("settings.recognition.sourceModelsHelp")}</p>
          <div className="recognition-source-model-grid">
            {(["microphone", "speaker"] as const).map((source) => {
              const field = `${source}_parakeet` as const;
              const parakeet = usesParakeet(draft.asr, source, canChooseParakeet);
              const microphone = source === "microphone";
              return <div className="recognition-source-model-card" key={source}>
                <Select label={t(microphone ? "settings.recognition.myVoiceModel" : "settings.recognition.otherVoiceModel")}
                  helper={t(microphone ? "settings.recognition.myVoiceHelp" : "settings.recognition.otherVoiceHelp")}
                  value={parakeet ? "parakeet" : "default"} disabled={preparing}
                  options={[
                    { value: "default", label: t("settings.recognition.followRecognitionModel", { model: defaultModel }) },
                    { value: "parakeet", label: PARAKEET_ENGLISH_LABEL, description: t("settings.recognition.parakeetEnglishOnly") },
                  ]}
                  onChange={(value) => { void selectParakeet(field, value === "parakeet"); }} />
                {parakeet ? <small>{t("settings.recognition.parakeetEnglishOnly")}</small> : (
                  <RecognitionLanguageSelect
                    label={t("settings.recognition.recognitionLanguage")}
                    value={microphone ? draft.asr.microphone_languages : draft.asr.speaker_languages}
                    mode={languageMode} model={languageModel} supportedLanguages={supportedLanguages}
                    disabled={usesManagedQwen && !core?.inference.qwen_cpu.supported}
                    onChange={(value) => actions.updateAsr(microphone ? "microphone_languages" : "speaker_languages", value)} />
                )}
              </div>;
            })}
          </div>
          {preparing && <InlineAlert tone="info">{t("settings.recognition.parakeetPreparing")}</InlineAlert>}
          {failed && <InlineAlert>{t("settings.recognition.parakeetSetupFailed")}</InlineAlert>}
        </section>
      )}
      <div className="recognition-config">
        <div className="recognition-config-row recognition-source-row">
          <div className="recognition-config-title">
            <Languages size={17} />
            <span><strong>{t("settings.recognition.defaultRecognitionSource")}</strong></span>
          </div>
          <div className="recognition-config-fields">
            <Select
              label={t("settings.recognition.defaultRecognitionSource")}
              hideLabel
              value={recognitionSource}
              options={sourceOptions}
              disabled={false}
              onChange={(value) => { if (value) actions.updateRecognitionSource(value); }}
            />
          </div>
        </div>
        {!usesManagedQwen && (
          <CloudProviderSettings
            draft={draft}
            apiProfiles={apiProfiles}
            providerDefinitions={providerDefinitions}
            disabled={false}
            onUpdateAsr={actions.updateAsr}
            onSelectService={actions.updateRecognitionService}
          />
        )}
        {usesManagedQwen && <ManagedQwenSettings
          draft={draft}
          models={models.qwen}
          ready={models.qwenReady}
          runtime={models.qwenRuntime}
          disabled={!core?.inference.qwen_cpu.supported}
          onUpdateQwen={actions.updateManagedQwen}
        />}
        {!canChooseParakeet && <div className="recognition-config-row">
          <div className="recognition-config-title">
            <Languages size={17} />
            <span><strong>{t("settings.recognition.recognitionLanguage")}</strong></span>
          </div>
          <div className="recognition-config-fields">
            <RecognitionLanguagesGroup
              speakerLanguages={draft.asr.speaker_languages}
              microphoneLanguages={draft.asr.microphone_languages}
              mode={languageMode}
              model={languageModel}
              disabled={usesManagedQwen ? !core?.inference.qwen_cpu.supported : false}
              supportedLanguages={supportedLanguages}
              onChangeSpeaker={(value) => actions.updateAsr("speaker_languages", value)}
              onChangeMicrophone={(value) => actions.updateAsr("microphone_languages", value)}
            />
          </div>
        </div>}
        <VadSettings vad={draft.vad} backend={draft.asr.backend} service={service} disabled={false} onUpdate={actions.updateVad} />
      </div>
    </div>
  );
}
