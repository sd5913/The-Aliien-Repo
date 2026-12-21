import { moderateComment } from "../services/polls";
import { usePollTranslation } from "../hooks/usePollTranslation";
import { PollTranslationControl } from "../components/PollTranslationControl";
import { useLocale } from "../../../i18n/LocaleProvider";
import type { MessageKey } from "../../../i18n/catalog";
import { useAccount } from "../../auth/components/AccountProvider";
import { pollPath, pollReturnTo } from "../utils/navigation";
import { copyPollLink } from "../utils/share";
import { useSharePoll } from "../components/ShareProvider";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigationType, useParams, useNavigate } from "react-router-dom";
import { OwnerPollActions } from "../components/OwnerPollActions";
import { PageShell } from "../../../components/layout/PageShell";
import { StatusPill, isPollOpen } from "../../../components/ui/StatusPill";
import { usePolls } from "../hooks/usePolls";
import { LiquidResults } from "../components/LiquidResults";
import { optionColor } from "../utils/optionColors";
import { CommentList } from "../components/CommentList";
import { getVoter, isPollOwner } from "../utils/voting";
import { Modal } from "../../../components/ui/Modal";
import { Toast } from "../../../components/ui/Toast";
import type { PollComment } from "../../../types/poll";
import { LoadingState } from "../../../components/ui/LoadingState";

export function ResultsPage() {
  const { id = "" } = useParams();
  return <PollResults key={id} id={id} />;
}

function PollResults({ id }: { id: string }) {
  const { t, votes, participants, percent } = useLocale();
  const location = useLocation();
  const navigationType = useNavigationType();
  const { polls, loading, error, syncError, refresh, deleteComment, updatePoll, removePoll } = usePolls({ pollId: id });
  const navigate = useNavigate();
  const sourcePoll = polls.find((item) => item.id === id);
  const translation = usePollTranslation(sourcePoll);
  const poll = translation.poll;
  const { user: accountUser, loading: accountLoading } = useAccount();
  const openShare = useSharePoll();
  const [openedShare, setOpenedShare] = useState(false);
  useEffect(() => {
    if (sourcePoll && isPollOwner(sourcePoll, accountUser?.id ?? "") && new URLSearchParams(location.search).get("share") === "1" && !openedShare) {
      setOpenedShare(true);
      openShare(sourcePoll);
    }
  }, [sourcePoll, accountUser?.id, location.search, openedShare, openShare]);
  const voter = getVoter();
  const [deletingComment, setDeletingComment] = useState<PollComment | null>(null);
  const [commentBusy, setCommentBusy] = useState(false);
  const [commentFeedback, setCommentFeedback] = useState<MessageKey | "">(
    location.state?.commentFeedback ?? (location.state?.published ? "results.published" : location.state?.saved ? "results.saved" : ""),
  );
  const shareResult = async () => {
    if (!poll || !isPollOwner(poll, accountUser?.id ?? "")) return;
    try {
      await copyPollLink(poll.id, "results");
      setCommentFeedback("results.resultLinkCopied");
    } catch {
      setCommentFeedback("results.resultLinkCopyFailed");
    }
  };
  const confirmCommentDelete = async () => {
    if (!deletingComment || commentBusy) return;
    setCommentBusy(true);
    try {
      await deleteComment(id, deletingComment.id);
      setDeletingComment(null);
      setCommentFeedback("comment.deleted");
    } catch {
      setCommentFeedback("comment.deleteFailed");
    } finally {
      setCommentBusy(false);
    }
  };
  const returnTo = pollReturnTo(location);
  const closeButton = (
    <>
    {poll && isPollOwner(poll, accountUser?.id ?? "") && <OwnerPollActions poll={poll} onShare={() => openShare(sourcePoll ?? poll)}
      onShareResult={shareResult}
      onEnd={() => updatePoll(poll.id, (current) => ({ ...current, status: "closed" }))}
      onDelete={async () => { await removePoll(poll.id); navigate(returnTo, { replace: true }); }} />}
    <Link className="results-close-button" to="/" aria-label={t("results.close")}>
      ×
    </Link>
    </>
  );

  if (accountLoading || loading)
    return <PageShell showNavigation={false} title={t("results.heading")} showHeaderTitle headerAction={closeButton} loading><LoadingState /></PageShell>;

  if (error)
    return <PageShell showNavigation={false} title={t("results.heading")} showHeaderTitle headerAction={closeButton}><p className="settings-feedback" role="alert">{t(error.message === "POLL_DELETED" ? "poll.deleted" : "poll.loadFailed")}</p></PageShell>;

  if (!poll)
    return (
      <PageShell showNavigation={false} title={t("results.heading")} showHeaderTitle headerAction={closeButton}>
        <div className="empty-state">
          <h2>{t("poll.missing")}</h2>
          <Link to="/" className="purple-button">
            {t("common.home")}
          </Link>
        </div>
      </PageShell>
    );

  const counts = new Map(poll.options.map((option) => [option.id, 0]));
  poll.votes.forEach((vote) => {
    const optionId = vote.selectedOptionId;
    if (optionId && counts.has(optionId))
      counts.set(optionId, (counts.get(optionId) ?? 0) + 1);
  });
  const open = isPollOpen(poll);
  const owner = isPollOwner(poll, accountUser?.id ?? "");
  const ownComments = voter.id ? poll.comments.filter((comment) => comment.voter.id === voter.id) : [];
  const voted = poll.votes.some((vote) => vote.voter.id === voter.id);
  const canEditVote = voted || ownComments.length > 0;
  const allCommentsVisible = owner || (poll.commentMode !== "private" &&
    (!open || (voted && poll.commentMode === "afterVote")));
  const visibleComments = allCommentsVisible ? poll.comments : ownComments;
  const validTotal = [...counts.values()].reduce((sum, count) => sum + count, 0);

  return (
    <PageShell showNavigation={false} title={t("results.heading")} showHeaderTitle headerBadge={<StatusPill poll={poll} />} headerAction={closeButton}>
      <div className={navigationType === "PUSH" && location.state?.voteSubmitted ? "results-redesign results-after-vote" : "results-redesign"}>
      <div className="results-heading">
        <h1>{poll.title}</h1>
        {poll.description && <p>{poll.description}</p>}
        <PollTranslationControl translation={translation} />
        <p>{participants(poll.votes.length)}</p>
      </div>
      {syncError && <p className="field-hint" role="status">{t("results.syncFailed")} <button type="button" onClick={() => void refresh()}>{t("common.retry")}</button></p>}
      <LiquidResults pollId={poll.id} options={poll.options} counts={counts} />
      <section className="results-card" aria-label={t("results.breakdown")}>
        <div className="result-option-list">
          {poll.options.map((option, index) => {
            const count = counts.get(option.id) ?? 0;
            const ratio = validTotal ? count / validTotal : 0;
            return (
              <div className="result-option-row" key={option.id}>
                {option.imageUrl && <img className="result-option-image" src={option.imageUrl} alt="" />}<span className="result-color" style={{ background: optionColor(option, index) }} />
                <strong>{String.fromCharCode(65 + index)} {option.name}</strong>
                <span>
                  {votes(count)} · {percent(ratio)}
                </span>
              </div>
            );
          })}
        </div>
        {!poll.votes.length && (
          <p className="empty-inline">
            {t(owner ? "results.empty" : "results.emptyParticipant")}
          </p>
        )}
      </section>
      {poll.commentMode !== "off" && (allCommentsVisible || visibleComments.length > 0) && (
        <section className="comments-section">
          <div className="section-title-row">
            <div>
              {!open && <span className="eyebrow">{t("comment.reasons")}</span>}
              <h2>
                {t(allCommentsVisible ? "comment.heading" : "comment.mine")}{" "}
                {allCommentsVisible && <span className="heading-count">{t("comment.count", { count: visibleComments.length })}</span>}
              </h2>
            </div>
          </div>
          <CommentList comments={visibleComments} options={poll.options} isPollOwner={owner}
            currentVoterId={voter.id} onDelete={setDeletingComment}
            onModerate={owner ? async comment => {
              if (commentBusy) return;
              setCommentBusy(true);
              try {
                await moderateComment(comment.id, !comment.hidden);
                await refresh();
              } catch { setCommentFeedback("comment.saveFailed"); }
              finally { setCommentBusy(false); }
            } : undefined} />
        </section>
      )}
      {!open && ownComments.length > 0 && !owner && <p className="empty-inline">{t("results.locked")}</p>}
      {!owner && open && (
        <Link
          className="purple-button button-full result-vote-button"
          to={pollPath(poll.id, "vote", returnTo)}
          state={{ editVote: canEditVote }}
        >
          {t(canEditVote ? "results.changeVote" : "results.join")}
        </Link>
      )}
      {!open && (owner || ownComments.length === 0) && <div className="locked-bottom">{t("results.locked")}</div>}
      </div>
      {deletingComment && <Modal title={t("comment.deleteQuestion")} onClose={() => { if (!commentBusy) setDeletingComment(null); }} actions={<>
        <button className="button-soft" disabled={commentBusy} onClick={() => setDeletingComment(null)}>{t("common.cancel")}</button>
        <button className="danger-button" disabled={commentBusy} onClick={() => void confirmCommentDelete()}>{t(commentBusy ? "comment.deleting" : "comment.delete")}</button>
      </>}><p>{t("comment.deleteDetails")}</p></Modal>}
      {commentFeedback && <Toast message={t(commentFeedback)} onClose={() => setCommentFeedback("")} />}
    </PageShell>
  );
}
