import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { audioSelectionErrors } from "./settings-validation";
import type { AudioDevice } from "../capture/types";
import type { Health } from "../core-client/types";
import type { Settings } from "./types";
import { SettingsTabBar } from "./components/SettingsTabBar";
import { resolveSettingsCategory, visibleSettingsCategories } from "./feature-availability";
import { useAsrModels } from "./hooks/useAsrModels";
import { useDesktopPreferences } from "./hooks/useDesktopPreferences";
import { useSettingsDraft, type SettingsSaveHandler } from "./hooks/useSettingsDraft";
import { createDebugRows } from "./settings-derived";
import { ApiSettingsSection } from "./sections/ApiSettingsSection";
import type { ApiSettingsTab } from "./sections/ApiSettingsSection";
import { CaptureSettingsSection } from "./sections/CaptureSettingsSection";
import { GlossarySettingsSection } from "./sections/GlossarySettingsSection";
import { RecognitionSettingsSection } from "./sections/RecognitionSettingsSection";
import { ConnectionSettingsSection } from "./sections/ConnectionSettingsSection";
import { AboutSettingsSection } from "./sections/AboutSettingsSection";
import { SystemSettingsSection } from "./sections/SystemSettingsSection";
import { TranslationSettingsSection } from "./sections/TranslationSettingsSection";
import { OcrSettingsSection } from "./sections/OcrSettingsSection";
import { VrOverlaySettingsSection } from "./sections/VrOverlaySettingsSection";
import type { SettingsCategory } from "./settings-types";
import type { AppUpdaterState } from "../updates/useAppUpdater";
import type { PlayerAudioStart } from "../capture/usePlayerAudioStart";
import { applyModelDefaults } from "./model-selection";
import type { ApplySettings } from "./settings-types";
import { useApiProfileCatalog } from "../providers/useApiProfileCatalog";
import { usePlatformCapabilities } from "../core-client/capabilities";

export function SettingsPanel({
  initialCategory = "system",
  navigationTarget = null,
  settings,
  health,
  playerAudioStart,
  interfaceScale,
  devices,
  devicesReady,
  devicesError = false,
  onStartMicrophoneTest,
  onStopMicrophoneTest,
  disabled,
  modelStatus,
  onRefresh,
  onRefreshSettings,
  onModelsChanged,
  onInterfaceScaleChange,
  onSave,
  onClearSettingsError,
  onTestOsc,
  onStartOnboarding,
  updater,
}: {
  initialCategory?: SettingsCategory;
  navigationTarget?: {
    category: SettingsCategory;
    apiTab?: ApiSettingsTab;
    token: number;
  } | null;
  settings: Settings;
  health: Health | null;
  playerAudioStart?: PlayerAudioStart;
  interfaceScale: number;
  devices: AudioDevice[];
  devicesReady: boolean;
  devicesError?: boolean;
  onStartMicrophoneTest: () => Promise<void>;
  onStopMicrophoneTest: () => Promise<void>;
  disabled: boolean;
  modelStatus: string;
  onRefresh: () => Promise<void>;
  onRefreshSettings: () => Promise<void>;
  onModelsChanged: () => Promise<void>;
  onInterfaceScaleChange: (value: number) => void;
  onSave: SettingsSaveHandler;
  onClearSettingsError?: () => void;
  onTestOsc: () => Promise<void>;
  onStartOnboarding: () => void;
  updater: AppUpdaterState;
}) {
  const { t, i18n } = useTranslation();
  const capabilities = usePlatformCapabilities();
  const locale = i18n.resolvedLanguage ?? "en-US";
  const [requestedCategory, setActiveCategory] = useState<SettingsCategory>(initialCategory);
  const [apiTab, setApiTab] = useState<ApiSettingsTab>("models");
  const activeCategory = resolveSettingsCategory(requestedCategory, settings.features);
  useEffect(() => {
    if (activeCategory !== requestedCategory) setActiveCategory(activeCategory);
  }, [activeCategory, requestedCategory]);
  useEffect(() => {
    if (!navigationTarget) return;
    setActiveCategory(navigationTarget.category);
    if (navigationTarget.apiTab) setApiTab(navigationTarget.apiTab);
  }, [navigationTarget]);
  const apiProfileCatalog = useApiProfileCatalog();
  const draftController = useSettingsDraft(settings, onSave);
  const desktop = useDesktopPreferences();
  const asr = useAsrModels({
    active: activeCategory === "recognition" || (activeCategory === "api" && apiTab === "local"),
    settings,
    onModelsChanged,
    draftController,
    apiProfiles: apiProfileCatalog.profiles,
    providerDefinitions: apiProfileCatalog.providerDefinitions,
  });
  const recognitionModels = {
    directoryText: asr.modelDirectoryText,
    qwen: asr.qwenModels,
    qwenReady: asr.qwenModelsReady,
    qwenRuntime: asr.qwenRuntime,
    qwenMessage: asr.qwenMessage,
  };
  const recognitionActions = {
    updateAsr: asr.updateAsr,
    updateRecognitionSource: asr.updateRecognitionSource,
    updateRecognitionService: asr.updateRecognitionService,
    updateManagedQwen: asr.updateManagedQwen,
    updateVad: asr.updateVad,
    setModelDirectoryText: asr.setModelDirectoryText,
    updateModelDirectory: asr.updateModelDirectory,
    chooseModelDirectory: asr.chooseModelDirectory,
    downloadQwenModel: asr.downloadQwenModel,
    downloadQwenRuntime: asr.downloadQwenRuntime,
    cancelQwenRuntimeDownload: asr.cancelQwenRuntimeDownload,
    cancelQwenDownload: asr.cancelQwenDownload,
    verifyQwenModel: asr.verifyQwenModel,
    removeQwenModel: asr.removeQwenModel,
  };
  const openLocalModels = () => {
    setApiTab("local");
    setActiveCategory("api");
  };
  const openModelAssignments = () => {
    setApiTab("models");
    setActiveCategory("api");
  };
  const { draft, saveState } = draftController;
  const applySettings: ApplySettings = (update, afterSave, afterError) => draftController.applySettings(
    (current) => applyModelDefaults(update(current)), afterSave, afterError,
  );
  const sessionTranslation = health?.language_session && health.language_session.kind !== "global"
    ? health.language_session.translation : draft.translation;

  const outputDevices = devices.filter((device) => device.is_loopback);
  const microphoneDevices = devices.filter((device) => !device.is_loopback);
  const deviceErrors = devicesReady
    ? audioSelectionErrors(draft, devices, (key) => t(key))
    : [];

  const debugRows = createDebugRows({
    draft,
    modelStatus,
    disabled,
    outputDeviceCount: outputDevices.length,
    microphoneDeviceCount: microphoneDevices.length,
    dictionaryCount: 0,
    locale,
    t,
  });

  return (
    <section className="settings-surface">
      <SettingsTabBar activeCategory={activeCategory} visibleCategories={visibleSettingsCategories(settings.features)} onChange={setActiveCategory} />

      {activeCategory === "system" && (
        <SystemSettingsSection
          desktopPreferences={desktop.desktopPreferences}
          desktopPreferencesReady={desktop.ready}
          uiLanguageSaving={desktop.uiLanguageSaving}
          desktopMessage={desktop.message}
          uiLanguagePreference={desktop.uiLanguagePreference}
          interfaceScale={interfaceScale}
          onUpdateDesktop={desktop.updateDesktop}
          onInterfaceScaleChange={onInterfaceScaleChange}
          onUpdateUiLanguage={desktop.updateUiLanguage}
          onboardingDisabled={health?.capture_requested ?? false}
          onStartOnboarding={onStartOnboarding}
          locale={locale}
          draft={draft}
          applySettings={applySettings}
          updater={updater}
          transcriptionRunning={health?.capture_requested ?? false}
          profiles={apiProfileCatalog.profiles}
          debugRows={debugRows}
        />
      )}

      {activeCategory === "recognition" && (
        <RecognitionSettingsSection
          draft={draft}
          apiProfiles={apiProfileCatalog.profiles}
          providerDefinitions={apiProfileCatalog.providerDefinitions}
          modelStatus={modelStatus}
          models={recognitionModels}
          actions={recognitionActions}
          onManageLocalModels={openLocalModels}
        />
      )}

      {activeCategory === "audio" && (
        <CaptureSettingsSection
          draft={draft}
          playerAudioStatus={health?.network_capture ?? health?.player_audio}
          playerAudioStart={playerAudioStart}
          chatboxStatus={health?.vrchat_chatbox}
          translation={sessionTranslation}
          profiles={apiProfileCatalog.profiles}
          onOpenTranslation={() => setActiveCategory("translation")}
          devices={devices}
          devicesReady={devicesReady}
          devicesError={devicesError}
          microphoneRunning={Boolean(health?.capture_running && health.microphone_device)}
          transcriptionRunning={health?.capture_requested ?? false}
          microphoneTestRunning={health?.microphone_test_running ?? false}
          deviceErrors={deviceErrors}
          outputDevices={outputDevices}
          microphoneDevices={microphoneDevices}
          saveState={saveState}
          onRefresh={onRefresh}
          applySettings={applySettings}
          onStartMicrophoneTest={onStartMicrophoneTest}
          onStopMicrophoneTest={onStopMicrophoneTest}
        />
      )}

      {activeCategory === "translation" && (
        <TranslationSettingsSection
          draft={draft}
          apiProfiles={apiProfileCatalog.profiles}
          applySettings={applySettings}
          onOpenModelAssignments={openModelAssignments}
        />
      )}

      {activeCategory === "glossary" && (
        <GlossarySettingsSection
          draft={draft}
          applySettings={applySettings}
          onClearSettingsError={onClearSettingsError}
        />
      )}

      {activeCategory === "api" && (
        <ApiSettingsSection
          settings={draft}
          profiles={apiProfileCatalog.profiles}
          applySettings={applySettings}
          onRefreshSettings={onRefreshSettings}
          onOpenRecognition={() => setActiveCategory("recognition")}
          activeTab={apiTab}
          onTabChange={setApiTab}
          asrModels={recognitionModels}
          asrActions={recognitionActions}
          saveState={saveState}
          disabled={disabled}
        />
      )}

      {activeCategory === "connections" && (
        <ConnectionSettingsSection
          draft={draft}
          health={health}
          saveState={saveState}
          applySettings={applySettings}
          onTest={onTestOsc}
        />
      )}

      {activeCategory === "vision" && (
        <OcrSettingsSection vrAvailable={settings.features.vr_overlay && Boolean(capabilities.desktop?.vr.scene_capture.supported)} draft={draft}
          profiles={apiProfileCatalog.profiles} applySettings={applySettings}
          onManageLocalModels={openLocalModels} />
      )}

      {activeCategory === "about" && <AboutSettingsSection version={updater.buildInfo?.version} />}

      {activeCategory === "vr_overlay" && (
        <VrOverlaySettingsSection
          draft={draft}
          os={capabilities.desktop?.os}
          saveState={saveState}
          applySettings={applySettings}
        />
      )}
    </section>
  );
}
