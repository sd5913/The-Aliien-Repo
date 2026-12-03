import { useEffect, useId, useRef, useState } from "react";
import { AppIcon } from "../components/ui/AppIcon";
import { useLocale } from "./LocaleProvider";
import { languageNames } from "./locale";

export function LanguageSelect() {
  const { locale, preference, setPreference, languageOptions, t } = useLocale();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const optionsId = useId();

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
    <div className="settings-language" ref={container}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (!open || event.key !== "Escape") return;
        event.preventDefault();
        closeAndFocus();
      }}>
      <button className="settings-language-trigger" type="button" ref={trigger}
        aria-label={`${t("app.language")} · ${languageNames[locale]}`} aria-expanded={open} aria-controls={optionsId}
        onClick={() => setOpen((expanded) => !expanded)}>
        <span lang={locale}>{languageNames[locale]}</span>
        <AppIcon name={open ? "chevronDown" : "chevronRight"} size={18} inheritColor />
      </button>
      <div className="settings-language-options" id={optionsId} role="group" aria-label={t("app.language")} hidden={!open}>
        {languageOptions.map(({ value, label, lang }) => (
          <button key={value} className="settings-language-option" type="button" lang={lang} aria-pressed={preference === value}
            onClick={() => { setPreference(value); closeAndFocus(); }}>
            {label}
            <span className="settings-language-indicator" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}
