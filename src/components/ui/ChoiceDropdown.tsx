import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { AppIcon } from "./AppIcon";

type ChoiceDropdownProps<T extends string> = {
  label: string;
  value: T;
  display: string;
  lang?: string;
  options: readonly { value: T; label: string; lang?: string }[];
  onChange: (value: T) => void;
  showLabel?: boolean;
};

export function ChoiceDropdown<T extends string>({ label, value, display, lang, options, onChange, showLabel }: ChoiceDropdownProps<T>) {
  const menu = useRef<HTMLDivElement>(null);
  const [above, setAbove] = useState(false);
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionsId = useId();

  useLayoutEffect(() => {
    if (!open || !container.current || !menu.current) return;
    const bounds = container.current.getBoundingClientRect();
    const viewport = container.current.closest("main")?.getBoundingClientRect();
    const below = (viewport?.bottom ?? window.innerHeight) - bounds.bottom;
    const availableAbove = bounds.top - (viewport?.top ?? 0);
    setAbove(below < menu.current.scrollHeight + 8 && availableAbove > below);
    menu.current.style.maxHeight = Math.max(44, Math.max(availableAbove, below) - 8) + "px";
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const closeFromOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeFromOutside);
    return () => document.removeEventListener("pointerdown", closeFromOutside);
  }, [open]);

  const closeAndFocus = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div className={showLabel ? "settings-language poll-setting poll-comment-choice" : "settings-language"} ref={container}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        closeAndFocus();
      }}>
      <button className="settings-language-trigger" type="button" ref={trigger}
        aria-label={`${label} · ${display}`} aria-expanded={open} aria-controls={optionsId}
        onClick={() => setOpen((expanded) => !expanded)}>
        {showLabel && <span>{label}</span>}
        <span lang={lang}>{display}</span>
        <AppIcon name={open ? "chevronDown" : "chevronRight"} size={18} inheritColor />
      </button>
      <div ref={menu} data-above={above} className="settings-language-options" id={optionsId} role="group" aria-label={label} hidden={!open}>
        {options.map(({ value: option, label, lang }) => (
          <button key={option} className="settings-language-option" type="button" lang={lang} aria-pressed={value === option}
            onClick={() => { onChange(option); closeAndFocus(); }}>
            {label}
            <span className="settings-language-indicator" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
