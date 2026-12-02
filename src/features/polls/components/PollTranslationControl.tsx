import { useLocale } from "../../../i18n/LocaleProvider";
import { useId, useState } from "react";
import type { usePollTranslation } from "../hooks/usePollTranslation";

interface PollTranslationControlProps {
  translation: ReturnType<typeof usePollTranslation>;
  showArrow?: boolean;
}

export function PollTranslationControl({ translation, showArrow = true }: PollTranslationControlProps) {
  const { t } = useLocale();
  const [showNotice, setShowNotice] = useState(false);
  const noticeId = useId();
  if (!translation.enabled) return null;
  return <div className="poll-translation" onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setShowNotice(false); } }}>
    {translation.status !== "ready" && <span role="status">{t(translation.status === "failed" ? "translation.failed" : "translation.loading")}</span>}
    {translation.status === "ready" && <>
      <div className="poll-translation-actions">
        <button type="button" className="poll-translation-toggle" onClick={translation.toggle}>
          {t(translation.original ? "translation.translated" : "translation.showOriginal")}
          {showArrow && <span aria-hidden="true">↗</span>}
        </button>
        <button
          type="button"
          className="poll-translation-info"
          aria-label={t("translation.info")}
          aria-expanded={showNotice}
          aria-controls={noticeId}
          onClick={() => setShowNotice(open => !open)}
        >
          <span aria-hidden="true">!</span>
        </button>
        <span id={noticeId} className="poll-translation-notice" hidden={!showNotice}>{t("translation.notice")}</span>
      </div>
    </>}
    {translation.status === "failed" && <button type="button" className="button-soft" onClick={translation.retry}>{t("translation.retry")}</button>}
  </div>;
}
