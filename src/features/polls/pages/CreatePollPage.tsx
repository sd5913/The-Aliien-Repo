import { useLocale } from "../../../i18n/LocaleProvider";
import type { MessageKey } from "../../../i18n/catalog";
import { readDraft, saveDraft, clearDraft, isCreateDraft, restoreDraftDeadline } from "../utils/drafts";
import { OptionImageInput } from "../components/OptionImageInput";
import { DeadlineField } from "../components/DeadlineField";
import { useAccount } from "../../auth/components/AccountProvider";
import { AppIcon } from "../../../components/ui/AppIcon";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { PageShell } from "../../../components/layout/PageShell";
import { PurpleButton } from "../../../components/ui/PurpleButton";
import { LoadingState } from "../../../components/ui/LoadingState";
import { Toast } from "../../../components/ui/Toast";
import { usePolls } from "../hooks/usePolls";
import { isPollOwner, isPollOpen } from "../utils/voting";
import { accountReturnTo } from "../../auth/utils/navigation";
import type { Poll, PollOption } from "../../../types/poll";

import { freshOptions, makeOption, optionColor, resolveOptionColors } from "../utils/optionColors";

export function CreatePollPage() {
  const { t, number } = useLocale();
  const createTitle = t("poll.createNav");
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const editingId = params.get("id");
  const copyId = params.get("copy");
  const isNewPoll = !editingId && !copyId;
  const rawReturnTo = (location.state as { returnTo?: unknown } | null)?.returnTo ??
    new URLSearchParams(location.search).get("returnTo");
  const backTo = accountReturnTo(typeof rawReturnTo === "string" ? rawReturnTo : null);
  const initialized = useRef("");
  const [newPollId, setNewPollId] = useState<string>(() => crypto.randomUUID());
  const [uploadCount, setUploadCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const { polls, loading, error: pollsError, savePoll } = usePolls({ pollId: editingId ?? copyId, metadataOnly: true });
  const { user } = useAccount();
  const draftKey = `bothpls:draft:create:${user?.id ?? "none"}:${editingId || copyId || "new"}`;
  const [draftReady, setDraftReady] = useState("");
  const [draftNotice, setDraftNotice] = useState<MessageKey | "">("");
  const dismissRestoredDraft = useCallback(() => {
    setDraftNotice((current) => current === "poll.restored" ? "" : current);
  }, []);
  const editingPoll = polls.find((poll) => poll.id === editingId);
  const copySource = polls.find((poll) => poll.id === copyId);
  const canCopy = !copyId || Boolean(copySource && isPollOwner(copySource, user?.id ?? ""));
  const canEdit = !editingId || Boolean(editingPoll && isPollOwner(editingPoll, user?.id ?? "") && isPollOpen(editingPoll));
  const [title, setTitle] = useState(editingPoll?.title ?? "");
  const [description, setDescription] = useState(
    editingPoll?.description ?? "",
  );

  const [deadline, setDeadline] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(false);
  const [options, setOptions] = useState<PollOption[]>(
    () => {
      if (editingPoll) return editingPoll.options;
      const first = makeOption([]);
      return [first, makeOption([first])];
    },
  );
  const [error, setError] = useState<MessageKey | "">("");
  const [addedOptionId, setAddedOptionId] = useState("");

  useEffect(() => {
    const key = draftKey;
    if (initialized.current === key) return;
    const source = editingId ? editingPoll : copySource;
    if ((editingId || copyId) && !source) return;
    initialized.current = key;
    const saved = readDraft(draftKey, isCreateDraft);
    setDraftNotice(saved ? "poll.restored" : "");
    if (saved) {
      setTitle(saved.title); setDescription(saved.description); setOptions(resolveOptionColors(saved.options));
      setDeadline(restoreDraftDeadline(saved.deadline, editingId ? source?.endsAt : undefined));
      setIsPublic(saved.isPublic ?? (editingId ? Boolean(source?.isPublic) : false)); setNewPollId(saved.pollId);
    } else if (source) {
      setTitle(source.title); setDescription(source.description);
      setOptions(editingId ? source.options : freshOptions(source.options));
      setDeadline(restoreDraftDeadline("custom", editingId ? source.endsAt : undefined));
      setIsPublic(editingId ? Boolean(source.isPublic) : false);
    } else setDeadline(null);
    setDraftReady(draftKey);
  }, [editingId, copyId, editingPoll, copySource, draftKey]);

  useEffect(() => {
    if (draftReady !== draftKey || loading || !user) return;
    if (!saveDraft(draftKey, { pollId: newPollId, title, description, deadline: deadline ?? "none", isPublic, options })) setDraftNotice("poll.draftUnavailable");
  }, [draftReady, draftKey, loading, user, newPollId, title, description, deadline, isPublic, options]);

  if (loading)
    return <PageShell showNavigation={false} backTo={backTo} title={createTitle} showHeaderTitle loading><LoadingState /></PageShell>;

  if (pollsError)
    return <PageShell showNavigation={false} backTo={backTo} title={createTitle} showHeaderTitle><p className="settings-feedback" role="alert">{t("poll.loadFailed")}</p></PageShell>;

  if (!canEdit || !canCopy)
    return (
      <PageShell
        showNavigation={false}
        backTo={editingPoll ? `/poll/${editingPoll.id}` : "/"}
        title={t("poll.edit")}
        showHeaderTitle
      >
        <div className="empty-state">
          <h2>{t("poll.editUnavailable")}</h2>
          <p>{editingPoll && !isPollOpen(editingPoll) ? t("poll.closedEdit") : t("poll.ownerEdit")}</p>
          <Link
            className="purple-button"
            to={editingPoll ? `/poll/${editingPoll.id}` : "/"}
          >
            {t("poll.backToPoll")}
          </Link>
        </div>
      </PageShell>
    );

  const updateOption = (id: string, name: string) =>
    setOptions((current) =>
      current.map((option) =>
        option.id === id ? { ...option, name } : option,
      ),
    );
  const hasEmptyOption = !editingId && options.some(
    (option) => !option.name.trim() && !option.imageUrl?.trim(),
  );
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || !canCopy || !user || saving || uploadCount > 0 || hasEmptyOption) return;
    const cleanOptions = options.map((option, index) => ({
      ...option,
      name: option.name.trim() || String.fromCharCode(65 + index),
    }));
    if (!title.trim()) {
      setError("poll.titleRequired");
      return;
    }
    if (deadline && Date.parse(deadline) <= Date.now()) {
      setError("poll.deadlineFuture");
      return;
    }
    const poll: Poll = {
      id: editingPoll?.id ?? newPollId,
      title: title.trim(),
      description: description.trim(),
      createdAt: editingPoll?.createdAt ?? new Date().toISOString(),
      creatorId: user.id,
      isPublic,
      commentsPublic: editingPoll?.commentsPublic ?? true,
      ...(deadline ? { endsAt: deadline } : {}),
      status: editingPoll?.status ?? "open",
      options: cleanOptions,
      votes: editingPoll?.votes ?? [],
      comments: editingPoll?.comments ?? [],
    };
    try {
      setSaving(true);
      await savePoll(poll);
      clearDraft(draftKey);
      navigate(`/poll/${poll.id}/results${editingPoll ? "" : "?share=1"}`, {
        state: { returnTo: backTo, published: !editingPoll, saved: Boolean(editingPoll) },
      });
    } catch (saveError) {
      console.error("Could not save poll.", saveError);
      setError("poll.saveFailed");
    } finally { setSaving(false); }
  };

  const currentDraftNotice = draftReady === draftKey ? draftNotice : "";
  const showRestoreToast = isNewPoll && currentDraftNotice === "poll.restored";
  const submitLabel = editingPoll ? t("poll.saveChanges") : copyId ? t("poll.create") : createTitle;

  return (
    <PageShell
      showNavigation={false}
      backTo={backTo}
      title={editingPoll ? t("poll.edit") : copyId ? t("poll.copy") : createTitle}
      showHeaderTitle
      footer={
        <div className="create-submit-footer">
          <PurpleButton type="submit" form="create-poll-form" fullWidth disabled={draftReady !== draftKey || saving || uploadCount > 0 || !title.trim() || options.length < 2 || options.length > 5 || hasEmptyOption}>
            {saving ? t("common.saving") : submitLabel}
          </PurpleButton>
        </div>
      }
    >
      <form id="create-poll-form" className="create-form" onSubmit={submit}>
        {currentDraftNotice && !showRestoreToast && <p className="field-hint" role="status">{t(currentDraftNotice)}</p>}
        <label className="field-label" htmlFor="poll-title">
          {t("poll.title")} <span className="required">*</span>
        </label>
        <input
          id="poll-title"
          className="text-input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={t("poll.titleHint")}
          maxLength={100}
          required
        />
        <label className="field-label" htmlFor="poll-description">
          {t("poll.description")} <span className="optional">{t("common.optional")}</span>
        </label>
        <textarea
          id="poll-description"
          className="text-input textarea"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t("poll.descriptionHint")}
          rows={3}
          maxLength={300}
        />

        <div className="field-row">
          <div>
            <label className="field-label">{t("poll.options")}</label>
          </div>
          <span className="count-pill">{number(options.length)}/{number(5)}</span>
        </div>
        <div className="option-editor-list">
          {options.map((option, index) => (
            <div className={option.id === addedOptionId ? "option-editor option-editor-added" : "option-editor"} key={option.id}
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget) setAddedOptionId((current) => current === option.id ? "" : current);
              }}>
              <OptionImageInput url={option.imageUrl} index={index}
                onChange={(imageUrl) => setOptions((current) => current.map((item) => item.id === option.id ? { ...item, imageUrl } : item))}
                onBusy={(busy) => setUploadCount((count) => Math.max(0, count + (busy ? 1 : -1)))} />
              <div className="option-fields">
                <span className="option-letter">
                  <span className="option-color-dot" aria-hidden="true" style={{ backgroundColor: optionColor(option, index) }} />
                  {t("poll.optionLabel", { letter: String.fromCharCode(65 + index) })}
                </span>
                <input
                  className="text-input compact-input"
                  aria-label={t("poll.indexedOptionName", { index: index + 1 })}
                  value={option.name}
                  onChange={(event) =>
                    updateOption(option.id, event.target.value)
                  }
                  placeholder={editingId || option.imageUrl?.trim()
                    ? t("poll.blankOptionLetter", { letter: String.fromCharCode(65 + index) })
                    : t("poll.indexedOptionName", { index: index + 1 })}
                  maxLength={60}
                />
              </div>
              {options.length > 2 && (
                <button
                  className="remove-option-button"
                  disabled={uploadCount > 0}
                  type="button"
                  aria-label={t("poll.deleteOption", { index: index + 1 })}
                  onClick={() =>
                    setOptions((current) =>
                      current.filter((item) => item.id !== option.id),
                    )
                  }
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>
        {options.length < 5 && (
          <button
            className="add-option-button"
            type="button"
            onClick={() => {
              const option = makeOption(options);
              setOptions((current) => [...current, option]);
              setAddedOptionId(option.id);
            }}
          >
            <AppIcon name="plus" /> {t("poll.addOption")}
          </button>
        )}
        <DeadlineField value={deadline} onChange={(value) => { setDeadline(value); setError(""); }} />
        <label className="poll-visibility-choice">
          <input type="checkbox" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} />
          <span>{t("poll.public")}</span>
          <small>{t("poll.publicHelp")}</small>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
      </form>
      {showRestoreToast && <Toast message={t("poll.restored")} onClose={dismissRestoredDraft} />}
    </PageShell>
  );
}
