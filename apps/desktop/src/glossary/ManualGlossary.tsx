import { BookPlus, Plus, Search } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { SettingsDialog } from "../settings/components/SettingsDialog";
import { InlineAlert } from "../shared/ui/InlineAlert";
import { filterTerms, readTerms, saveTerms, type ManualTerm } from "./manual-glossary";
import "./manual-glossary.css";

const OpenGlossary = createContext(() => {});
export const useOpenGlossary = () => useContext(OpenGlossary);

const captionSelector = ".bubble-original, .bubble-translation, .compact-original, .compact-translation";
type SelectionMenu = { term: string; language: string; x: number; y: number };

function selectedCaption(event: MouseEvent): SelectionMenu | null {
  const selection = globalThis.getSelection();
  if (!selection || selection.isCollapsed || !selection.anchorNode || !selection.focusNode) return null;
  const caption = (selection.anchorNode.parentElement)?.closest<HTMLElement>(captionSelector);
  if (!caption?.contains(selection.focusNode) || !(event.target instanceof Node) || !caption.contains(event.target)) return null;
  const term = selection.toString().trim();
  if (!term) return null;
  return { term, language: caption.lang || "und", x: event.clientX, y: event.clientY };
}

export function ManualGlossary({ children, showFullWindow }: {
  children: ReactNode;
  showFullWindow: () => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const label = t("personalGlossary.title");
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<ManualTerm[] | null>(null);
  const [editor, setEditor] = useState<ManualTerm | null>(null);
  const [menu, setMenu] = useState<SelectionMenu | null>(null);
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleContextMenu = (event: MouseEvent) => {
      if (open) return;
      const selected = selectedCaption(event);
      if (!selected) {
        setMenu(null);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setMenu(selected);
    };
    const dismiss = (event: PointerEvent) => {
      if (!menuButton.current?.contains(event.target as Node)) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(null);
    };
    document.addEventListener("contextmenu", handleContextMenu, true);
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("contextmenu", handleContextMenu, true);
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => {
    if (!menu || !menuButton.current) return;
    const button = menuButton.current;
    button.style.left = `${Math.max(4, Math.min(menu.x, innerWidth - button.offsetWidth - 4))}px`;
    button.style.top = `${Math.max(4, Math.min(menu.y, innerHeight - button.offsetHeight - 4))}px`;
    button.focus({ preventScroll: true });
  }, [menu]);

  const openGlossary = async (term?: SelectionMenu) => {
    setMenu(null);
    if (busy.current) return;
    busy.current = true;
    try {
      if (!await showFullWindow()) return;
      returnFocus.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
      setError("");
      setEntries(null);
      setOpen(true);
      setEditor(term ? { id: crypto.randomUUID(), term: term.term, language: term.language, note: "" } : null);
      setEntries(await readTerms());
    } catch {
      setError(t("personalGlossary.loadError"));
    } finally {
      busy.current = false;
    }
  };

  const commit = async (next: ManualTerm[]) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError("");
    try {
      await saveTerms(next);
      setEntries(next);
      setEditor(null);
    } catch {
      setError(t("personalGlossary.saveError"));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!entries || !editor || !editor.term.trim() || !editor.note.trim()) return;
    const value = {
      ...editor,
      term: editor.term.trim(),
      language: editor.language.trim().toLowerCase() || "und",
      note: editor.note.trim(),
    };
    const existing = entries.some((entry) => entry.id === value.id);
    void commit(existing ? entries.map((entry) => entry.id === value.id ? value : entry) : [value, ...entries]);
  };
  const languages = [...new Set(entries?.map((entry) => entry.language))].sort();
  const activeLanguage = languages.includes(language) ? language : "";
  const shown = entries ? filterTerms(entries, activeLanguage, query) : [];
  const showLanguage = (code: string) => code === "und" ? t("personalGlossary.unknownLanguage") : code;

  return <OpenGlossary.Provider value={() => void openGlossary()}>
    {children}
    {menu && createPortal(
      <button ref={menuButton} type="button" className="manual-glossary-context secondary-button"
        onClick={() => void openGlossary(menu)}><BookPlus size={16} />{t("personalGlossary.fromSelection")}</button>,
      document.body,
    )}
    <SettingsDialog open={open} label={label} saving={saving} returnFocusRef={returnFocus}
      className="manual-glossary-dialog" onClose={() => setOpen(false)}>
      <h2>{label}</h2>
      {error && <InlineAlert tone="error" role="alert">{error}</InlineAlert>}
      {editor ? (
        <form className="manual-glossary-form" onSubmit={submit}>
          <label>{t("personalGlossary.term")}<textarea rows={2} value={editor.term} required
            onChange={(event) => setEditor({ ...editor, term: event.currentTarget.value })} /></label>
          <label>{t("personalGlossary.language")}<input value={editor.language} placeholder="en, es, ja"
            onChange={(event) => setEditor({ ...editor, language: event.currentTarget.value })} /></label>
          <label>{t("personalGlossary.note")}<textarea rows={4} value={editor.note} required autoFocus
            onChange={(event) => setEditor({ ...editor, note: event.currentTarget.value })} /></label>
          <div className="manual-glossary-actions">
            <button type="button" className="secondary-button" disabled={saving} onClick={() => setEditor(null)}>{t("common.cancel")}</button>
            <button type="submit" className="primary-button" disabled={saving || !entries}>{t("common.save")}</button>
          </div>
        </form>
      ) : <>
        <div className="manual-glossary-filters">
          <label><Search size={15} /><input type="search" value={query} aria-label={t("personalGlossary.search")}
            placeholder={t("personalGlossary.search")} onChange={(event) => setQuery(event.currentTarget.value)} /></label>
          <select value={activeLanguage} aria-label={t("personalGlossary.language")} onChange={(event) => setLanguage(event.currentTarget.value)}>
            <option value="">{t("personalGlossary.allLanguages")}</option>
            {languages.map((code) => <option key={code} value={code}>{showLanguage(code)}</option>)}
          </select>
          <button type="button" className="primary-button" disabled={!entries}
            onClick={() => setEditor({ id: crypto.randomUUID(), term: "", language: "", note: "" })}><Plus size={16} />{t("personalGlossary.add")}</button>
        </div>
        {entries && shown.length === 0 && <p className="manual-glossary-empty">{t(entries.length ? "personalGlossary.noResults" : "personalGlossary.empty")}</p>}
        <ul className="manual-glossary-list">
          {shown.map((entry) => <li key={entry.id}>
            <div><strong lang={entry.language === "und" ? undefined : entry.language}>{entry.term}</strong>
              <small>{showLanguage(entry.language)}</small><p>{entry.note}</p></div>
            <div className="manual-glossary-actions">
              <button type="button" className="secondary-button" disabled={saving} onClick={() => setEditor(entry)}>{t("personalGlossary.edit")}</button>
              <button type="button" className="secondary-button" disabled={saving} onClick={() => {
                if (window.confirm(t("personalGlossary.confirmDelete", { term: entry.term }))) void commit(entries!.filter((item) => item.id !== entry.id));
              }}>{t("personalGlossary.remove")}</button>
            </div>
          </li>)}
        </ul>
      </>}
    </SettingsDialog>
  </OpenGlossary.Provider>;
}
