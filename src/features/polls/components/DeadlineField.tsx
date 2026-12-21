import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AppIcon } from "../../../components/ui/AppIcon";
import { Modal } from "../../../components/ui/Modal";
import { useLocale } from "../../../i18n/LocaleProvider";
import { nativeApp } from "../../../lib/nativeApp";
import { isIosApp } from "../../../lib/platform";

function localFields(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

export function DeadlineField({ value, onChange }: { value: string | null; onChange: (value: string | null) => void }) {
  const { t, locale } = useLocale();
  const [local, setLocal] = useState<ReturnType<typeof localFields> | null>(null);
  const [picking, setPicking] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const display = value
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))
    : t("poll.noDeadline");

  const open = async () => {
    const now = Date.now();
    const timestamp = Date.parse(value ?? "");
    const initial = timestamp > now ? timestamp : now + 3600000;
    if (!isIosApp) {
      setLocal(localFields(new Date(initial)));
      return;
    }
    setPicking(true);
    try {
      const selected = await nativeApp.pickDeadline({
        value: initial, locale, title: t("poll.deadline"), dateLabel: t("poll.deadlineDate"),
        timeLabel: t("poll.deadlineTime"), doneLabel: t("common.save"), cancelLabel: t("common.cancel"),
      });
      if (typeof selected.value === "number" && selected.value > Date.now()) {
        onChange(new Date(selected.value).toISOString());
      }
    } catch {
      setLocal(localFields(new Date(initial)));
    } finally {
      setPicking(false);
    }
  };

  const candidate = local ? new Date(`${local.date}T${local.time}`) : null;
  const candidateFields = candidate && Number.isFinite(candidate.getTime()) ? localFields(candidate) : null;
  const valid = candidate && candidate.getTime() > Date.now()
    && candidateFields?.date === local?.date && candidateFields?.time === local?.time;

  return (
    <>
      <div className="poll-setting deadline-row" ref={row}>
        <span className="field-label" id="deadline-label">{t("poll.deadline")}</span>
        <div className="deadline-actions">
          <button className="deadline-trigger" type="button" disabled={picking}
            aria-labelledby="deadline-label deadline-value" onClick={() => void open()}>
            <span id="deadline-value">{display}</span>
            <AppIcon name="chevronRight" size={16} inheritColor />
          </button>
          {value && <button className="deadline-clear" type="button" onClick={() => onChange(null)}>{t("poll.noDeadline")}</button>}
        </div>
      </div>
      {local && createPortal(<Modal title={t("poll.deadline")} showSparkle={false} onClose={() => setLocal(null)} actions={<>
        <button className="button-soft" type="button" onClick={() => setLocal(null)}>{t("common.cancel")}</button>
        <button className="purple-button" type="button" disabled={!valid} onClick={() => {
          if (!valid || candidate.getTime() <= Date.now()) return;
          onChange(candidate.toISOString());
          setLocal(null);
        }}>{t("common.save")}</button>
      </>}>
        <div className="deadline-fields">
          <label className="field-label" htmlFor="deadline-date">{t("poll.deadlineDate")}</label>
          <input className="text-input" id="deadline-date" type="date" min={localFields(new Date()).date} value={local.date}
            onChange={(event) => setLocal({ ...local, date: event.target.value })} />
          <label className="field-label" htmlFor="deadline-time">{t("poll.deadlineTime")}</label>
          <input className="text-input" id="deadline-time" type="time" value={local.time}
            onChange={(event) => setLocal({ ...local, time: event.target.value })} />
          {!valid && <p className="form-error">{t("poll.deadlineFuture")}</p>}
        </div>
      </Modal>, row.current?.closest(".app-shell") ?? document.body)}
    </>
  );
}
