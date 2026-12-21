import { recordFlow } from "../../../lib/flowMetrics";
import { useLocale } from "../../../i18n/LocaleProvider";
import type { MessageKey } from "../../../i18n/catalog";
import { type CreateDraft, restoreDraftDeadline } from "../utils/drafts";
import { useCreationDraft } from "../hooks/useCreationDraft";
import { ChoiceDropdown } from "../../../components/ui/ChoiceDropdown";
import { Modal } from "../../../components/ui/Modal";
import { OptionImageInput } from "../components/OptionImageInput";
import { DeadlineField } from "../components/DeadlineField";
import { useAccount } from "../../auth/components/AccountProvider";
import { AppIcon } from "../../../components/ui/AppIcon";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useBlocker, useBeforeUnload, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { PageShell } from "../../../components/layout/PageShell";
import { PurpleButton } from "../../../components/ui/PurpleButton";
import { LoadingState } from "../../../components/ui/LoadingState";
import { Toast } from "../../../components/ui/Toast";
import { usePolls } from "../hooks/usePolls";
import { isPollOwner, isPollOpen } from "../utils/voting";
import { accountReturnTo } from "../../auth/utils/navigation";
import type { Poll, PollOption } from "../../../types/poll";

import { makeOption, optionColor, resolveOptionColors } from "../utils/optionColors";

export function CreatePollPage() {
  const [params] = useSearchParams();
  const { user } = useAccount();
  return <PollForm key={user?.id + ":" + params.get("id")} />;
}

function PollForm() {
  const { t, number } = useLocale();
  const createTitle = t("poll.createNav");
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const editingId = params.get("id");
  const rawReturnTo = (location.state as { returnTo?: unknown } | null)?.returnTo ??
    new URLSearchParams(location.search).get("returnTo");
  const backTo = accountReturnTo(typeof rawReturnTo === "string" ? rawReturnTo : null);
  const initialized = useRef("");
  const [newPollId, setNewPollId] = useState<string>(() => crypto.randomUUID());
  const [uploadCount, setUploadCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const { polls, loading, error: pollsError, savePoll } = usePolls({ pollId: editingId, forEdit: true });
  const { user } = useAccount();
  const [draftNotice, setDraftNotice] = useState<MessageKey | "">("");
  const dismissRestoredDraft = useCallback(() => {
    setDraftNotice((current) => current === "poll.restored" ? "" : current);
  }, []);
  const editingPoll = polls.find((poll) => poll.id === editingId);
  const canEdit = !editingId || Boolean(editingPoll && isPollOwner(editingPoll, user?.id ?? "") && isPollOpen(editingPoll));
  const [title, setTitle] = useState(editingPoll?.title ?? "");
  const [description, setDescription] = useState(
    editingPoll?.description ?? "",
  );

  const [deadline, setDeadline] = useState<string | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [commentMode, setCommentMode] = useState<NonNullable<Poll["commentMode"]>>("afterClose");
  const [options, setOptions] = useState<PollOption[]>(
    () => {
      if (editingPoll) return editingPoll.options;
      const first = makeOption([]);
      return [first, makeOption([first])];
    },
  );
  const [error, setError] = useState<MessageKey | "">("");
  const [addedOptionId, setAddedOptionId] = useState("");

  const previous = useRef("");
  const published = useRef(false);
  const [discarding, setDiscarding] = useState(false);
  const restore = useCallback((draft: CreateDraft | null) => {
    const first = makeOption([]);
    const nextOptions = draft ? resolveOptionColors(draft.options) : [first, makeOption([first])];
    setTitle(draft?.title ?? "");
    setDescription(draft?.description ?? "");
    setOptions(nextOptions);
    setDeadline(restoreDraftDeadline(draft?.deadline ?? "none"));
    setCommentMode(draft?.commentMode ?? "afterClose");
    setIsPublic(draft?.isPublic ?? true);
    setNewPollId(draft?.pollId ?? crypto.randomUUID());
    setDraftNotice(draft ? "poll.restored" : "");
    previous.current = "";
  }, []);
  const { ready, save, failed, conflict, session } = useCreationDraft(editingId ? undefined : user?.id, restore);
  const snapshot = JSON.stringify({ title, description, options, deadline, isPublic, commentMode });
  useEffect(() => {
    if (!editingPoll || initialized.current) return;
    const initialDeadline = restoreDraftDeadline("custom", editingPoll.endsAt);
    const initial = {
      title: editingPoll.title, description: editingPoll.description, options: editingPoll.options,
      deadline: initialDeadline, isPublic: Boolean(editingPoll.isPublic), commentMode: editingPoll.commentMode ?? "afterClose",
    };
    initialized.current = JSON.stringify(initial);
    setTitle(initial.title);
    setDescription(initial.description);
    setOptions(initial.options);
    setDeadline(initialDeadline);
    setIsPublic(initial.isPublic);
    setCommentMode(initial.commentMode);
  }, [editingPoll]);

  const dirty = Boolean(editingId && initialized.current && snapshot !== initialized.current);
  const blocker = useBlocker(() => dirty && !published.current);
  useBeforeUnload(useCallback(event => {
    if (dirty && !published.current) {
      event.preventDefault();
      event.returnValue = true;
    }
  }, [dirty]));

  useEffect(() => {
    if (!ready || editingId || published.current) return;
    if (previous.current && previous.current !== snapshot) {
      const filled = title.trim() || description.trim() || deadline || !isPublic || commentMode !== "afterClose" ||
        options.some(option => option.name.trim() || option.imageUrl);
      save(filled ? { pollId: newPollId, title, description, deadline: deadline ?? "none", isPublic, commentMode, options } : null);
    }
    previous.current = snapshot;
  }, [ready, editingId, snapshot, title, description, options, deadline, isPublic, commentMode, newPollId, save]);

  if (loading || (!editingId && !ready))
    return <PageShell showNavigation={false} backTo={backTo} title={createTitle} showHeaderTitle loading><LoadingState /></PageShell>;

  if (pollsError)
    return <PageShell showNavigation={false} backTo={backTo} title={createTitle} showHeaderTitle><p className="settings-feedback" role="alert">{t("poll.loadFailed")}</p></PageShell>;

  if (!canEdit)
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
  const hasEmptyOption = options.some(
    (option) => !option.name.trim() && !option.imageUrl?.trim(),
  );
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canEdit || !user || saving || uploadCount > 0 || hasEmptyOption || options.length < 2 || options.length > 5) return;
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
      commentMode,
      ...(deadline ? { endsAt: deadline } : {}),
      status: editingPoll?.status ?? "open",
      options: cleanOptions,
      votes: editingPoll?.votes ?? [],
      comments: editingPoll?.comments ?? [],
    };
    try {
      setSaving(true);
      const revision = await session.current?.prepare();
      if (!editingId && !revision) {
        setError("poll.saveFailed");
        return;
      }
      await savePoll(poll, revision ?? undefined);
      if (!editingId) recordFlow("publish", true);
      published.current = true;
      if (!editingId) session.current?.published();
      navigate(`/poll/${poll.id}/results${editingPoll ? "" : "?share=1"}`, {
        state: { returnTo: backTo, published: !editingPoll, saved: Boolean(editingPoll) },
      });
    } catch (saveError) {
      if (!editingId) recordFlow("publish", false);
      if ((saveError as Error)?.message?.includes("STALE_DRAFT")) await session.current?.flush();
      console.error("Could not save poll.", saveError);
      setError((saveError as Error)?.message?.includes("VOTED_OPTION_CANNOT_BE_REMOVED") ? "poll.lockedOption" : "poll.saveFailed");
    } finally { setSaving(false); }
  };

  const currentDraftNotice = failed ? "poll.draftUnavailable" : draftNotice;
  const showRestoreToast = !editingId && currentDraftNotice === "poll.restored";
  const submitLabel = editingPoll ? t("poll.saveChanges") : createTitle;

  return (
    <PageShell
      showNavigation={false}
      backTo={backTo}
      title={editingPoll ? t("poll.edit") : createTitle}
      showHeaderTitle
      footer={
        <div className="create-submit-footer">
          <PurpleButton type="submit" form="create-poll-form" fullWidth disabled={saving || uploadCount > 0 || !title.trim() || options.length < 2 || options.length > 5 || hasEmptyOption}>
            {saving ? t("common.saving") : submitLabel}
          </PurpleButton>
        </div>
      }
    >
      <form ref={form => { if (form) form.inert = saving; }} aria-busy={saving} id="create-poll-form" className="create-form" onSubmit={submit}>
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
                  placeholder={option.imageUrl?.trim()
                    ? t("poll.blankOptionLetter", { letter: String.fromCharCode(65 + index) })
                    : t("poll.indexedOptionName", { index: index + 1 })}
                  maxLength={60}
                />
              </div>
              {editingId && index > 0 && (
                <button type="button" className="move-option-button" aria-label={t("poll.moveUp")} onClick={() => {
                  const reordered = [...options];
                  [reordered[index - 1], reordered[index]] = [reordered[index], reordered[index - 1]];
                  setOptions(reordered);
                }}><AppIcon name="chevronUp" size={18} inheritColor /></button>
              )}
              {options.length > 2 && (
                <button
                  className="remove-option-button"
                  disabled={uploadCount > 0 || editingPoll?.votes.some(vote => vote.selectedOptionId === option.id)}
                  type="button"
                  aria-label={t("poll.deleteOption", { index: index + 1 })}
                  onClick={() =>
                    setOptions((current) =>
                      current.filter((item) => item.id !== option.id),
                    )
                  }
                >
                  <AppIcon name="bin" size={17} inheritColor />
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
        {editingId && !!editingPoll?.votes.length && <small>{t("poll.lockedOption")}</small>}
        <div className="poll-settings">
          <DeadlineField value={deadline} onChange={(value) => { setDeadline(value); setError(""); }} />
          <label className="poll-setting poll-visibility-choice">
            <span>{t("poll.public")}</span>
            <input type="checkbox" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} />
            <small>{t("poll.publicHelp")}</small>
          </label>
          {!editingId && <>
            <ChoiceDropdown
              showLabel
              label={t("poll.mode")}
              value={commentMode}
              display={t(`poll.${commentMode}`)}
              options={(["afterClose", "afterVote", "private", "off"] as const).map(value => ({
                value, label: t(`poll.${value}`),
              }))}
              onChange={setCommentMode}
            />
            <button className="poll-setting clear-draft" type="button" disabled={saving || uploadCount > 0} onClick={() => setDiscarding(true)}>
              {t("poll.clearDraft")}
              <AppIcon name="bin" size={19} inheritColor />
            </button>
          </>}
        </div>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
      </form>
      {(discarding || blocker.state === "blocked") && <Modal title={t(discarding ? "poll.clearDraft" : "poll.edit")}
        onClose={() => { setDiscarding(false); blocker.reset?.(); }} actions={<>
          <button type="button" className="button-soft" onClick={() => { setDiscarding(false); blocker.reset?.(); }}>{t("common.cancel")}</button>
          <button type="button" className="danger-button" onClick={() => {
            if (discarding) { restore(null); save(null); setDiscarding(false); }
            else blocker.proceed?.();
          }}>{t("settings.confirm")}</button>
        </>}><p>{t(discarding ? "poll.confirmClear" : "poll.discard")}</p></Modal>}
      {conflict && <Modal title={t("poll.conflict")} showCloseButton={false} onClose={() => {}} actions={<>
        <button className="button-soft" onClick={() => session.current?.resolve(true)}>{t("poll.local")}</button>
        <button className="purple-button" onClick={() => session.current?.resolve(false)}>{t("poll.remote")}</button>
      </>}><p>{conflict.content?.title}</p></Modal>}
      {showRestoreToast && <Toast message={t("poll.restored")} onClose={dismissRestoredDraft} />}
    </PageShell>
  );
}
