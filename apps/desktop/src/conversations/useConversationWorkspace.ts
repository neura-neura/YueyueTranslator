import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { Page } from "../app/app-types";
import {
  conversationsFromCatalog,
} from "./conversations";
import type { ConversationCatalogEvent } from "../subtitles/subtitle-stream";
import type { Subtitle } from "../subtitles/types";
import { useConversationCatalog } from "./useConversationCatalog";
import { useConversationSearch } from "./useConversationSearch";

const EMPTY_SUBTITLES: Subtitle[] = [];

export function useConversationWorkspace({
  coreReady,
  openedConversationId,
  subtitles,
  conversationCatalogEvent,
  openConversation,
  openConversationAt,
  page,
  compact,
  hasOlderSubtitles,
  reportError,
  clearErrorFrom,
}: {
  coreReady: boolean;
  openedConversationId: string | null;
  subtitles: Subtitle[];
  conversationCatalogEvent: ConversationCatalogEvent | null;
  openConversation: (conversationId: string | null) => Promise<void>;
  openConversationAt: (conversationId: string, subtitleId: number) => Promise<void>;
  page: Page;
  compact: boolean;
  hasOlderSubtitles: boolean;
  reportError: (reason: unknown, fallbackKey: string, source?: string) => void;
  clearErrorFrom: (source: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const search = useConversationSearch(coreReady && page === "live" && !compact && searchOpen);
  const catalogState = useConversationCatalog({
    coreReady,
    conversationCatalogEvent,
    openConversation,
    openConversationAt,
    reportError,
    clearErrorFrom,
  });
  const conversations = useMemo(
    () => conversationsFromCatalog(catalogState.catalog, {
      untitled: t("conversations.untitled"),
      newConversation: t("conversations.new"),
    }),
    [catalogState.catalog, i18n.resolvedLanguage, t],
  );
  const activeConversation = conversations.find((conversation) => conversation.active)
    ?? conversations[0];
  const selectedConversation = conversations.find(
    (conversation) => conversation.id === catalogState.selectedConversationId,
  ) ?? activeConversation;
  const displayedConversation = openedConversationId
    ? conversations.find((conversation) => conversation.id === openedConversationId)
    : undefined;
  const selectedSubtitles = openedConversationId !== null
    ? subtitles
    : EMPTY_SUBTITLES;
  const selectedConversationHasOlder = Boolean(
    openedConversationId !== null && hasOlderSubtitles,
  );

  const focusSearch = useCallback(() => {
    setSearchOpen(true);
    window.requestAnimationFrame(() => searchInputRef.current?.focus());
  }, []);

  useEffect(() => {
    if (page !== "live" || compact) return;
    const handleShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLocaleLowerCase() !== "f") return;
      event.preventDefault();
      focusSearch();
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [focusSearch, page, compact]);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    search.clear();
  }, [search.clear]);

  useEffect(() => {
    if (compact || page !== "live") closeSearch();
  }, [compact, page, closeSearch]);

  const searchState = useMemo(() => ({
    ...search,
    inputRef: searchInputRef,
    focus: focusSearch,
    open: searchOpen,
    close: closeSearch,
  }), [focusSearch, search, searchOpen, closeSearch]);

  return {
    conversations,
    activeConversation,
    selectedConversation,
    displayedConversation,
    selectedSubtitles,
    selectConversationAt: catalogState.selectConversationAt,
    deleteConversation: catalogState.deleteConversation,
    selectedConversationHasOlder,
    search: searchState,
  };
}
