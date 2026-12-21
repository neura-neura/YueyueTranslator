import { lazy, Suspense, useCallback, useMemo, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, LoaderCircle } from "lucide-react";

import { useHealthSelector } from "../core-client/health-store";
import type { Health } from "../core-client/types";
import { ALIBABA_FREE_TIER_ERROR, AlibabaQuotaHelp } from "../providers/AlibabaQuotaHelp";

import type { Page } from "./app-types";
import { useAnimatedPresence } from "../shared/hooks/use-animated-presence";
import { SectionErrorBoundary } from "../shared/ui/AppErrorBoundary";
import { ErrorBanner } from "./components/ErrorBanner";
import { WorkspaceFrame } from "./components/WorkspaceFrame";
import { ManualGlossaryPage } from "../glossary/ManualGlossary";
import { conversationViewKey } from "../conversations/conversation-state";
import { LiveHistoryActions, LiveHistorySearch } from "./components/LiveHistoryTools";
import { useConversationTransition } from "../conversations/useConversationTransition";
import { useLiveConversationScroll } from "../conversations/useLiveConversationScroll";

import type { SettingsCategory } from "../settings/settings-types";
import type { ApiSettingsTab } from "../settings/sections/ApiSettingsSection";
import {
  errorRequiresApiProfileSettings,
  errorRequiresTranslationModelSettings,
} from "../settings/translation/translation-readiness";
import { BottomDock } from "../shell/BottomDock";
import { WindowChrome } from "../shell/WindowChrome";
import { LiveView, TopStatus } from "../subtitles/components/SubtitleViews";
import { RuntimeUpdateNotice } from "../updates/RuntimeUpdateNotice";
import { UpdateNotice } from "../updates/UpdateNotice";
import type { AppWorkspace } from "./useAppWorkspace";
import { PlayerHistoryControls } from "../subtitles/components/PlayerHistoryControls";
import { applyPlayerProximity, applyPlayerSourceAction, applyPlayerSourceMode, applyPlayerViewPriority, sourceMode } from "../subtitles/player-controls";

let settingsPanelModule: Promise<typeof import("../settings/SettingsPanel")> | undefined;

function loadSettingsPanel() {
  settingsPanelModule ??= import("../settings/SettingsPanel").catch((error) => {
    settingsPanelModule = undefined;
    throw error;
  });
  return settingsPanelModule;
}

const SettingsPanel = lazy(() => loadSettingsPanel().then(
  ({ SettingsPanel }) => ({ default: SettingsPanel }),
));
const ChatboxComposer = lazy(() => import("../chatbox/ChatboxComposer").then(
  ({ ChatboxComposer }) => ({ default: ChatboxComposer }),
));
const UpdateDetailsDialog = lazy(() => import("../updates/UpdateDetailsDialog").then(
  ({ UpdateDetailsDialog }) => ({ default: UpdateDetailsDialog }),
));

function preloadPage(page: Page) {
  if (page === "settings") void loadSettingsPanel().catch(() => undefined);
}

function settingsHealthKey(health: Health | null): string | null {
  if (!health) return null;
  return JSON.stringify({
    ...health,
    network_players: undefined,
    player_audio: health.player_audio ? { ...health.player_audio, players: undefined } : undefined,
    network_capture: health.network_capture ? { ...health.network_capture, players: undefined } : undefined,
  });
}

function isSettingsHealthEqual(previous: Health | null, next: Health | null): boolean {
  return settingsHealthKey(previous) === settingsHealthKey(next);
}

function LiveSettingsPanel(props: ComponentProps<typeof SettingsPanel>) {
  const liveHealth = useHealthSelector((health) => health, isSettingsHealthEqual);
  return <SettingsPanel {...props} health={liveHealth ?? props.health} />;
}

function PageLoading() {
  const { t } = useTranslation();
  return (
    <div className="empty-state" role="status">
      <LoaderCircle className="spinning" size={22} />
      <p>{t("common.loading")}</p>
    </div>
  );
}

export function DesktopShell({
  hidden = false,
  page,
  settingsInitialCategory,
  setPage,
  setSettingsInitialCategory,
  workspace,
}: {
  hidden?: boolean;
  page: Page;
  settingsInitialCategory: SettingsCategory;
  setPage: (page: Page) => void;
  setSettingsInitialCategory: (category: SettingsCategory) => void;
  workspace: AppWorkspace;
}) {
  const { t } = useTranslation();
  const {
    runtime,
    capture,
    compact,
    conversations,
    subtitles,
    selection,
    settings,
    providers,
    chatbox,
    integrations,
    onboarding,
    playerDisplay,
  } = workspace;
  const conversationIds = useMemo(
    () => conversations.conversations.map((item) => item.id),
    [conversations.conversations],
  );
  const liveTargetKey = subtitles.targetViewKey ?? conversationViewKey(
    conversations.selectedConversation?.id ?? null,
    subtitles.focusedSubtitleId ?? null,
  );
  const liveCommittedKey = subtitles.committedViewKey ?? conversationViewKey(
    subtitles.openedConversationId ?? null,
    subtitles.focusedSubtitleId ?? null,
  );
  const liveStage = useConversationTransition({
    targetKey: liveTargetKey,
    committedKey: liveCommittedKey,
    targetId: conversations.selectedConversation?.id ?? null,
    committedId: conversations.displayedConversation?.id ?? subtitles.openedConversationId ?? null,
    orderedIds: conversationIds,
    loading: conversations.selectedLoading,
    data: {
      conversation: conversations.displayedConversation ?? conversations.selectedConversation,
      subtitles: conversations.selectedSubtitles,
      hasOlder: conversations.selectedConversationHasOlder,
      focusedSubtitleId: subtitles.focusedSubtitleId,
    },
  });
  const stageWaiting = liveStage.phase === "waiting" || liveStage.phase === "skeleton";
  const stageTransitioning = liveStage.phase === "exiting" || stageWaiting;
  const displayedConversation = liveStage.displayedData.conversation;
  const liveScroll = useLiveConversationScroll({
    page,
    activeConversationId: conversations.activeConversation?.id ?? null,
    selectedConversationId: displayedConversation?.id ?? conversations.selectedConversation?.id ?? null,
    openedConversationId: displayedConversation?.id ?? subtitles.openedConversationId,
    loadingConversationSubtitles: stageTransitioning,
    selectedConversationUpdatedAt: displayedConversation?.updatedAt ?? null,
    focusedSubtitleId: liveStage.displayedData.focusedSubtitleId,
  });
  const scrollButtonPresence = useAnimatedPresence(
    page === "live" && !stageTransitioning && !liveScroll.followingLiveSubtitles && !chatbox.open,
    140,
  );
  const [settingsNavigation, setSettingsNavigation] = useState<{
    category: SettingsCategory;
    apiTab?: ApiSettingsTab;
    token: number;
  } | null>(null);

  const chatboxButtonRef = useRef<HTMLButtonElement | null>(null);
  const openModelAssignments = useCallback(() => {
    selection.clear();
    runtime.clearErrorFrom("settings");
    setSettingsInitialCategory("api");
    setSettingsNavigation((current) => ({
      category: "api",
      apiTab: "models",
      token: (current?.token ?? 0) + 1,
    }));
    setPage("settings");
  }, [runtime.clearErrorFrom, selection.clear, setPage, setSettingsInitialCategory]);
  const openApiProfiles = useCallback(() => {
    selection.clear();
    runtime.clearErrorFrom("settings");
    setSettingsInitialCategory("api");
    setSettingsNavigation((current) => ({
      category: "api",
      apiTab: "profiles",
      token: (current?.token ?? 0) + 1,
    }));
    setPage("settings");
  }, [runtime.clearErrorFrom, selection.clear, setPage, setSettingsInitialCategory]);
  const openLocalModels = useCallback(() => {
    selection.clear();
    runtime.clearErrorFrom("settings");
    setSettingsInitialCategory("api");
    setSettingsNavigation((current) => ({
      category: "api",
      apiTab: "local",
      token: (current?.token ?? 0) + 1,
    }));
    setPage("settings");
  }, [runtime.clearErrorFrom, selection.clear, setPage, setSettingsInitialCategory]);
  const openRecognition = useCallback(() => {
    selection.clear();
    setSettingsInitialCategory("recognition");
    setSettingsNavigation((current) => ({ category: "recognition", token: (current?.token ?? 0) + 1 }));
    setPage("settings");
  }, [selection.clear, setPage, setSettingsInitialCategory]);
  const appUpdateNoticeVisible = Boolean(
    integrations.updater.noticeVisible
      && integrations.updater.update
      && !integrations.updater.detailsOpen,
  );
  const showModelAssignmentsAction = errorRequiresTranslationModelSettings(runtime.errorCode);
  const showApiProfilesAction = !showModelAssignmentsAction
    && errorRequiresApiProfileSettings(runtime.errorCode);
  const activeAsrProfile = providers.catalog.profiles.find(
    (profile) => profile.id === settings.value?.asr.active_profile_id,
  );
  const handlePlayerSource = useCallback(
    (action: Parameters<typeof applyPlayerSourceAction>[1], speaker: Parameters<typeof applyPlayerSourceAction>[2]) =>
      settings.update(current => applyPlayerSourceAction(current, action, speaker)),
    [settings.update],
  );
  const handlePlayerSourceMode = useCallback(
    (mode: Parameters<typeof applyPlayerSourceMode>[1]) =>
      settings.update(current => applyPlayerSourceMode(current, mode)),
    [settings.update],
  );
  const handleProximityChange = useCallback(
    (radius_m: number) => settings.update(current => applyPlayerProximity(current, radius_m)),
    [settings.update],
  );
  const handleViewPriorityChange = useCallback(
    (enabled: boolean, horizontal_fov_deg: number) =>
      settings.update(current => applyPlayerViewPriority(current, enabled, horizontal_fov_deg)),
    [settings.update],
  );
  const handleClearSettingsError = useCallback(
    () => runtime.clearErrorFrom("settings"),
    [runtime.clearErrorFrom],
  );
  const handleStartOnboarding = useCallback(() => {
    if (runtime.health?.capture_requested) return;
    onboarding.restart();
  }, [onboarding.restart, runtime.health?.capture_requested]);

  const openChatbox = useCallback(() => {
    selection.clear();
    chatbox.show();
  }, [chatbox.show, selection.clear]);
  const closeChatbox = useCallback(() => {
    chatbox.close();
    requestAnimationFrame(() => chatboxButtonRef.current?.focus());
  }, [chatbox.close]);
  const chatboxVisible = !hidden && page === "live" && chatbox.open;
  const chatboxPresence = useAnimatedPresence(chatboxVisible, hidden || page !== "live" ? 0 : 130);
  const chatboxMounted = !hidden && page === "live" && chatboxPresence.mounted;

  return (
    <div
      hidden={hidden}
      inert={hidden}
      aria-hidden={hidden || undefined}
      className={[
        "app-shell",
        page === "live" ? "live-shell" : "",
      ].join(" ")}
    >
      {!hidden && <WindowChrome />}
      <div className="app-body">
        <WorkspaceFrame
          page={page}
          scrollRef={liveScroll.liveScrollRef}
          onScroll={liveScroll.onLiveScroll}
          chatbox={chatboxMounted && (
            <Suspense fallback={null}>
              <ChatboxComposer
                draft={chatbox.draft}
                preferredTarget={chatbox.preferredTarget}
                preview={chatbox.preview}
                busy={chatbox.busy}
                feedback={chatbox.feedback}
                translationStale={chatbox.translationStale}
                oscEnabled={settings.value?.osc.enabled ?? false}
                unitextEnabled={settings.value?.unitext?.enabled ?? false}
                languageCodes={providers.translationLanguageCodes}
                allowCustomLanguage={providers.allowCustomTranslationLanguage}
                closing={chatboxPresence.closing}
                onDraftChange={chatbox.setDraft}
                onTranslate={chatbox.translate}
                onSend={chatbox.send}
                onClose={closeChatbox}
              />
            </Suspense>
          )}
          toolbar={
            <>
            <TopStatus
              connection={runtime.connection}
              health={runtime.health}
              settings={settings.value}
              apiProfiles={providers.catalog.profiles}
              providerDefinitions={providers.catalog.providerDefinitions}
              controls={
                <div className="live-toolbar-controls">
                <LiveHistoryActions conversations={conversations} onClear={selection.clear} />
                <PlayerHistoryControls
                  subtitles={conversations.selectedSubtitles}
                  useLiveHealth
                  enabled={settings.value?.audio.output.mode === "vrchat_players" && runtime.capabilities.core?.audio.player_audio.available === true}
                  proximityEnabled={
                    (settings.value?.audio.output.mode === "vrchat_players" && runtime.capabilities.core?.audio.player_audio.available === true)
                    || (settings.value?.audio.output.player_audio?.enabled === true
                      && settings.value?.vrchat_chatbox?.enabled === true
                      && runtime.capabilities.core?.chatbox.network_receive.available === true)
                  }
                  selectedUserNames={settings.value?.audio.output.player_audio?.selected_user_names}
                  sourceOverrides={settings.value?.audio.output.player_audio?.source_overrides}
                  sourceMode={sourceMode(settings.value?.audio.output.player_audio)}
                  proximity={settings.value?.audio.output.player_audio?.proximity}
                  viewPriority={settings.value?.audio.output.player_audio?.view_priority ?? { enabled: false, horizontal_fov_deg: 120 }}
                  defaultLanguages={playerDisplay.defaultLanguages}
                  preferences={playerDisplay.preferences}
                  onPreferences={playerDisplay.update}
                  onSource={handlePlayerSource}
                  onSourceMode={handlePlayerSourceMode}
                  onProximityChange={handleProximityChange}
                  onViewPriorityChange={handleViewPriorityChange}
                />
                </div>}
            />
            <LiveHistorySearch conversations={conversations} />
            </>
          }
        >


            {runtime.error && (
              <ErrorBanner
                error={runtime.error}
                retryable={runtime.startupFailed && runtime.errorCode !== ALIBABA_FREE_TIER_ERROR}
                onRetry={() => void runtime.retry()}
                actionLabel={showModelAssignmentsAction
                  ? t("settings.translation.goToModelAssignments")
                  : showApiProfilesAction
                    ? t("settings.apiManagement.goToProfiles")
                    : undefined}
                onAction={showModelAssignmentsAction
                  ? openModelAssignments
                  : showApiProfilesAction
                    ? openApiProfiles
                    : undefined}
                onClose={runtime.dismissError}
              >
                {runtime.errorCode === ALIBABA_FREE_TIER_ERROR && (
                  <AlibabaQuotaHelp
                    detail={runtime.errorDetail}
                    onChangeSource={openRecognition}
                    region={activeAsrProfile?.region}
                    provider={activeAsrProfile?.provider}
                  />
                )}
              </ErrorBanner>
            )}

            {page === "live" && (
              <div
                className="conversation-stage"
                data-transition-phase={liveStage.phase}
                data-transition-direction={liveStage.direction}
              >
                <LiveView
                  subtitles={liveStage.displayedData.subtitles}
                  playerName={settings.value?.vrchat_player_id?.trim() || undefined}
                  hiddenTracks={playerDisplay.hiddenTracks}
                  hiddenSourceLanguages={playerDisplay.hiddenSourceLanguages}
                  scrollContainerRef={liveScroll.liveScrollRef}
                  running={
                    (runtime.health?.capture_requested ?? false)
                    && !stageTransitioning
                    && displayedConversation?.id === conversations.activeConversation?.id
                    && liveStage.displayedData.focusedSubtitleId === null
                  }
                  hasOlder={liveStage.displayedData.hasOlder}
                  loading={liveStage.phase === "skeleton"}
                  loadingOlder={subtitles.loadingOlder}
                  onLoadOlder={subtitles.loadOlder}
                  onSelect={selection.selectText}
                  onTranslate={subtitles.translationHandler}
                  translatingSubtitleIds={subtitles.translatingIds}
                  focusedSubtitleId={liveStage.displayedData.focusedSubtitleId}
                  transitionPhase={liveStage.phase}
                />
              </div>
            )}

            {page === "glossary" && <ManualGlossaryPage />}
            {page === "settings" && settings.value && (
              <SectionErrorBoundary section="settings" resetKey={page}>
                <Suspense fallback={<PageLoading />}>
                  <LiveSettingsPanel
                    initialCategory={settingsInitialCategory}
                    navigationTarget={settingsNavigation}
                    settings={settings.value}
                    playerAudioStart={capture.playerAudioStart}
                    interfaceScale={settings.interfaceScale}
                    devices={settings.devices.items}
                    devicesReady={settings.devices.ready}
                    devicesError={settings.devices.error}
                    onStartMicrophoneTest={capture.startMicrophoneTest}
                    onStopMicrophoneTest={capture.stopMicrophoneTest}
                    disabled={runtime.health?.capture_requested ?? false}
                    health={runtime.health}
                    modelStatus={runtime.health?.asr_status ?? "unknown"}
                    onRefresh={settings.devices.refresh}
                    onRefreshSettings={settings.refresh}
                    onModelsChanged={settings.asr.refresh}
                    onInterfaceScaleChange={settings.setInterfaceScale}
                    onSave={settings.save}
                    onClearSettingsError={handleClearSettingsError}
                    onTestOsc={settings.testOsc}
                    onStartOnboarding={handleStartOnboarding}
                    updater={integrations.updater}
                  />
                </Suspense>
              </SectionErrorBoundary>
            )}
        </WorkspaceFrame>
      </div>

      {scrollButtonPresence.mounted && (
        <button
          className={`live-scroll-to-bottom${scrollButtonPresence.closing ? " closing" : ""}`}
          type="button"
          disabled={scrollButtonPresence.closing}
          aria-hidden={scrollButtonPresence.closing || undefined}
          tabIndex={scrollButtonPresence.closing ? -1 : undefined}
          aria-label={t(subtitles.focusedSubtitleId !== null
            ? "live.returnToLatest"
            : "live.returnToBottom")}
          data-tooltip={t(subtitles.focusedSubtitleId !== null
            ? "live.returnToLatestShort"
            : "live.returnToBottomShort")}
          onClick={() => {
            if (scrollButtonPresence.closing) return;
            if (subtitles.focusedSubtitleId !== null && conversations.selectedConversation) {
              void subtitles.openConversation(conversations.selectedConversation.id);
            } else {
              liveScroll.scrollLiveViewToBottom();
            }
          }}
        >
          <ChevronDown size={20} strokeWidth={2} />
        </button>
      )}

      <BottomDock
        chatboxAvailable={settings.value !== null}
        page={page}
        running={runtime.health?.capture_requested ?? false}
        captureDisabled={!runtime.ready || capture.pending || (!runtime.health?.capture_requested && !capture.available)}
        captureReason={capture.unavailableReason}
        networkCaptureVisible={capture.networkCaptureVisible}
        networkCaptureRunning={runtime.health?.network_capture_requested ?? false}
        networkCaptureDisabled={!runtime.ready || capture.networkPending || (!runtime.health?.network_capture_requested && !capture.networkAvailable)}
        chatboxOpen={page === "live" && chatbox.open}
        chatboxDisabled={!runtime.ready || settings.value === null}
        chatboxButtonRef={chatboxButtonRef}
        onPageChange={(next) => {
          selection.clear();
          if (next === "settings") {
            setSettingsNavigation(null);
            setSettingsInitialCategory("system");
          }
          setPage(next);
        }}
        onPageIntent={preloadPage}
        updateAvailable={integrations.updater.hasUnreadUpdate}
        onCompact={() => void compact.enterCompact()}
        onChatbox={() => {
          if (page !== "live") {
            setPage("live");
            openChatbox();
            return;
          }
          if (chatbox.open) closeChatbox();
          else openChatbox();
        }}
        onCapture={() => void capture.toggleCapture()}
        onNetworkCapture={() => void capture.toggleNetworkCapture()}
      />

      {!hidden && (
        <>
          <UpdateNotice
            updater={integrations.updater}
            transcriptionRunning={runtime.health?.capture_requested ?? false}
            hideError={page === "settings"}
          />
          <RuntimeUpdateNotice
            enabled={runtime.ready && onboarding.status === "complete" && !appUpdateNoticeVisible}
            onOpenLocalModels={openLocalModels}
          />
          {integrations.updater.detailsOpen && integrations.updater.update && (
            <Suspense fallback={null}>
              <UpdateDetailsDialog
                updater={integrations.updater}
                transcriptionRunning={runtime.health?.capture_requested ?? false}
              />
            </Suspense>
          )}
        </>
      )}
    </div>
  );
}
