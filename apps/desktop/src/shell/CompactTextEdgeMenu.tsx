import { Baseline, Check } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";

import { useDropdownMenuMotion } from "../shared/hooks/use-dropdown-menu-motion";
import { CompactWindowIcon } from "./CompactBackgroundControls";
import { COMPACT_TEXT_EDGES, type CompactTextEdge } from "./compact-mode";

export function CompactTextEdgeMenu({ value, onChange }: {
  value: CompactTextEdge;
  onChange: (edge: CompactTextEdge) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const controlRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { menuRef, mounted } = useDropdownMenuMotion(open);
  const id = useId();
  const label = t("window.subtitleTextEdge.title");

  useLayoutEffect(() => {
    if (open) menuRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [open, menuRef]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!controlRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const dismiss = () => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
      return;
    }
    const options = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    const focused = options.indexOf(document.activeElement as HTMLButtonElement);
    const direction = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = focused + direction; break;
      case "ArrowLeft": next = focused - direction; break;
      case "ArrowDown": next = focused + 1; break;
      case "ArrowUp": next = focused - 1; break;
      case "Home": next = 0; break;
      case "End": next = options.length - 1; break;
      default: return;
    }
    event.preventDefault();
    options[(next + options.length) % options.length]?.focus({ preventScroll: true });
  };

  return (
    <div ref={controlRef} className="compact-edge-control" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={triggerRef} type="button" className="compact-edge-button" aria-label={label} data-tooltip={label}
        aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined}
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          setOpen(true);
        }}>
        <CompactWindowIcon icon={Baseline} />
      </button>
      {mounted && <div ref={menuRef} id={id} className="compact-edge-menu" role="listbox" aria-label={label}
        aria-hidden={!open || undefined} inert={!open || undefined} onKeyDown={navigate}>
        {COMPACT_TEXT_EDGES.map((edge) => (
          <button key={edge} type="button" className="compact-edge-option" role="option" tabIndex={-1}
            aria-selected={edge === value} onClick={() => {
              onChange(edge);
              dismiss();
            }}>
            <span className="compact-edge-preview" data-text-edge={edge} aria-hidden="true">Aa</span>
            <span className="compact-edge-label">{t(`window.subtitleTextEdge.${edge}`)}</span>
            {edge === value && <Check className="compact-edge-check" size={11} aria-hidden="true" />}
          </button>
        ))}
      </div>}
    </div>
  );
}
