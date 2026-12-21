import { useState } from "react";
import { Search, Trash2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConversationSearchResults } from "../../conversations/ConversationSearchResults";
import type { AppWorkspace } from "../useAppWorkspace";

type History = AppWorkspace["conversations"];

export function LiveHistoryActions({ conversations, onClear }: { conversations: History; onClear: () => void }) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const active = conversations.activeConversation;
  return <div className="live-history-actions">
    <button type="button" className="live-history-icon" aria-label={t("conversations.search")}
      aria-expanded={conversations.search.open} data-tooltip={t("conversations.search")}
      onClick={conversations.search.open ? conversations.search.close : conversations.search.focus}><Search size={18} /></button>
    <button type="button" className="live-history-icon" aria-label={t("settings.storage.clearHistory")}
      data-tooltip={t("settings.storage.clearHistory")} disabled={!active?.subtitleCount || busy}
      onClick={() => setConfirm(true)}><Trash2 size={18} /></button>
    <ConfirmDialog open={confirm} busy={busy} title={t("settings.storage.clearHistory")}
      message={t("settings.storage.clearConfirm")} confirmLabel={t("settings.storage.clearAction")}
      onClose={() => setConfirm(false)} onConfirm={async () => {
        if (!active || busy) return;
        setBusy(true);
        try {
          await conversations.deleteConversation(active.id);
          conversations.search.close();
          onClear();
        } finally {
          setBusy(false);
          setConfirm(false);
        }
      }} />
  </div>;
}

export function LiveHistorySearch({ conversations }: { conversations: History }) {
  const { t } = useTranslation();
  const search = conversations.search;
  if (!search.open) return null;
  return <section className="live-history-search" aria-label={t("conversations.search")}
    onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); search.close(); } }}>
    <div className="conversation-search-field">
      <Search size={16} aria-hidden="true" />
      <input type="search" ref={search.inputRef} value={search.query}
        aria-label={t("conversations.search")} placeholder={t("conversations.searchPlaceholder")}
        onChange={(event) => search.setQuery(event.target.value)} />
      <button type="button" aria-label={t("common.close")} onClick={search.close}><X size={16} /></button>
    </div>
    <ConversationSearchResults {...search} conversations={[]} showConversationTitles={false}
      onLoadMore={search.loadMore} onSelect={(id, subtitleId) => {
        conversations.selectConversationAt(id, subtitleId);
        search.close();
      }} onSelectConversation={() => {}} />
  </section>;
}
