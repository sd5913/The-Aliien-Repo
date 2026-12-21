import { useParticipant } from "../../auth/utils/useParticipant";
import { useAccount } from "../../auth/components/AccountProvider";
import { requireAccountId } from "../../auth/services/auth";
// React state and updates for Supabase-backed polls.
// Votes and comments are saved together by the server; visibility is enforced by RLS.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Poll } from "../../../types/poll";
import {
  createPoll,
  deletePollRemote,
  updateCommentRemote,
  deleteCommentRemote,
  fetchPoll,
  fetchRecentPolls,
  fetchSquarePolls,
  fetchOwnedPollsPage,
  fetchVotedPollsPage,
  submitVote,
  updatePollMeta,
  SQUARE_POLL_PAGE_SIZE,
} from "../services/polls";
import { getVoter, isPollOwner, isPollOpen } from "../utils/voting";

function metaChanged(current: Poll, updated: Poll): boolean {
  return (
    current.title !== updated.title ||
    current.description !== updated.description ||
    current.endsAt !== updated.endsAt ||
    current.creatorId !== updated.creatorId ||
    current.isPublic !== updated.isPublic ||
    current.status !== updated.status ||
    current.options !== updated.options
  );
}

type PollQuery =
  | { recent: true }
  | { square: true }
  | { owned: true; ownedFilter?: "active" | "ended" }
  | { voted: true; votedFilter?: "active" | "ended" }
  | { pollId: string | null; metadataOnly?: boolean };

export function usePolls(query: PollQuery) {
  const recent = "recent" in query;
  const square = "square" in query;
  const owned = "owned" in query;
  const ownedFilter = "owned" in query ? query.ownedFilter : undefined;
  const voted = "voted" in query;
  const votedFilter = "voted" in query ? query.votedFilter : undefined;
  const pollId = "pollId" in query ? query.pollId : null;
  const metadataOnly = "pollId" in query && query.metadataOnly === true;
  const [polls, setPolls] = useState<Poll[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const pollsRef = useRef<Poll[]>([]);
  const { user } = useAccount();
  const currentParticipant = useParticipant();
  const participant = recent ? null : currentParticipant;
  const accountId = `${user?.id ?? ""}:${participant?.id ?? ""}`;
  const version = useRef(0);
  const requestSequence = useRef(0);
  const mounted = useRef(false);
  const initialized = useRef(false);
  const [syncError, setSyncError] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const loadedCount = useRef(0);
  const recentPagesLoaded = useRef(0);
  const deleted = useRef(false);
  const recentRefreshSequence = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    const sequence = ++requestSequence.current;
    const revision = version.current;
    if (recent) recentRefreshSequence.current = sequence;
    try {
      const page = owned && user?.id ? await fetchOwnedPollsPage(user.id, 0, ownedFilter) : null;
      const votedPage = voted && participant ? await fetchVotedPollsPage(participant, votedFilter) : null;
      let data = page?.polls ?? [];
      let nextHasMore = page?.hasMore ?? false;
      let pagesLoaded = 0;
      if (votedPage) { data = votedPage.polls; nextHasMore = votedPage.hasMore; }
      if (recent) {
        const pagesToRefresh = Math.max(1, recentPagesLoaded.current);
        do {
          const recentPage = await fetchRecentPolls(user?.id, pagesLoaded);
          if (!mounted.current || sequence !== requestSequence.current || revision !== version.current) return;
          data.push(...recentPage.polls);
          nextHasMore = recentPage.hasMore;
          pagesLoaded++;
        } while (nextHasMore && pagesLoaded < pagesToRefresh);
        data = [...new Map(data.map(poll => [poll.id, poll])).values()];
      }
      if (square) {
        const squarePage = await fetchSquarePolls(participant, 0, SQUARE_POLL_PAGE_SIZE);
        data = squarePage.polls; nextHasMore = squarePage.hasMore;
      }
      if (pollId) {
        const poll = await fetchPoll(pollId, metadataOnly);
        data = poll ? [poll] : [];
        nextHasMore = false;
      }
      if (!mounted.current || sequence !== requestSequence.current || revision !== version.current) return;
      if (recent) recentPagesLoaded.current = pagesLoaded;
      pollsRef.current = data; loadedCount.current = data.length; setPolls(data); setHasMore(nextHasMore); setError(null); setSyncError(false); initialized.current = true;
    } catch (cause) {
      if (!mounted.current || sequence !== requestSequence.current) return;
      if (cause instanceof Error && cause.message === "POLL_DELETED") {
        deleted.current = true;
        setError(cause);
        pollsRef.current = [];
        setPolls([]);
        initialized.current = true;
        return;
      }
      if (!initialized.current) setError(cause instanceof Error ? cause : new Error(String(cause)));
      else setSyncError(true);
    } finally {
      if (recentRefreshSequence.current === sequence) recentRefreshSequence.current = null;
      if (mounted.current && sequence === requestSequence.current) setLoading(false);
    }
  }, [accountId, recent, square, owned, ownedFilter, voted, votedFilter, participant, pollId, metadataOnly]);

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMoreRef.current || loading || recentRefreshSequence.current !== null) return;
    loadingMoreRef.current = true; setLoadingMore(true);
    const sequence = requestSequence.current;
    const revision = version.current;
    try {
      let next: Poll[] = [];
      let nextHasMore = false;
      if (recent && user?.id) {
        const page = await fetchRecentPolls(user.id, recentPagesLoaded.current);
        next = page.polls; nextHasMore = page.hasMore;
      } else if (owned && user?.id) {
        const page = await fetchOwnedPollsPage(user.id, loadedCount.current, ownedFilter);
        next = page.polls; nextHasMore = page.hasMore;
      } else if (square) {
        const page = await fetchSquarePolls(participant, loadedCount.current, SQUARE_POLL_PAGE_SIZE);
        next = page.polls; nextHasMore = page.hasMore;
      }
      if (!mounted.current || sequence !== requestSequence.current || revision !== version.current) return;
      if (recent) recentPagesLoaded.current++;
      const merged = [...pollsRef.current, ...next.filter((poll) => !pollsRef.current.some((existing) => existing.id === poll.id))];
      loadedCount.current = merged.length; pollsRef.current = merged; setPolls(merged); setHasMore(nextHasMore); setSyncError(false);
    } catch {
      if (mounted.current && sequence === requestSequence.current) setSyncError(true);
    } finally {
      loadingMoreRef.current = false; if (mounted.current) setLoadingMore(false);
    }
  }, [owned, square, recent, user?.id, participant, hasMore, loading, ownedFilter]);

  useEffect(() => {
    deleted.current = false;
    mounted.current = true; initialized.current = false; setLoading(true);
    pollsRef.current = []; loadedCount.current = 0; recentPagesLoaded.current = 0; setPolls([]); setHasMore(false);
    void refresh();
    const check = () => { if (!deleted.current && !document.hidden && navigator.onLine) void refresh(); };

    window.addEventListener("focus", check); window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      mounted.current = false; ++requestSequence.current;
      window.removeEventListener("focus", check); window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [refresh, pollId]);

  const activeDetail = pollId && polls.find(p => p.id === pollId);
  const polling = Boolean(activeDetail && isPollOpen(activeDetail));
  useEffect(() => {
    if (!polling) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) void refresh();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [polling, refresh]);

  useEffect(() => {
    const deadlines = polls.filter(p => p.status === "open").map((poll) => poll.endsAt ? Date.parse(poll.endsAt) - Date.now() : -1).filter((delay) => delay > 0);
    if (!deadlines.length) return;
    const timer = window.setTimeout(() => { setPolls([...pollsRef.current]); void refresh(); }, Math.min(...deadlines, 2147483000) + 50);
    return () => window.clearTimeout(timer);
  }, [polls, refresh]);

  const savePoll = useCallback(async (poll: Poll, revision?: string) => {
    version.current++;
    const existing = pollsRef.current.find((item) => item.id === poll.id);
    const exists = Boolean(existing);
    const accountId = await requireAccountId();
    if (!isPollOwner(existing ?? poll, accountId) || !isPollOwner(poll, accountId)) throw new Error("只有发起者可以保存投票内容。");
    if (exists) {
      await updatePollMeta(poll);
    } else {
      if (!revision) throw new Error("STALE_DRAFT");
      await createPoll(poll, revision);
    }
    const next = [poll, ...pollsRef.current.filter((item) => item.id !== poll.id)];
    version.current++;
    pollsRef.current = next;
    setPolls(next);
  }, []);

  const updatePoll = useCallback(
    async (pollId: string, update: (poll: Poll) => Poll) => {
      version.current++;
      const current = pollsRef.current.find((poll) => poll.id === pollId);
      if (!current) throw new Error(`Poll "${pollId}" was not found.`);
      const updated = update(current);
      if (metaChanged(current, updated) || updated.commentMode !== current.commentMode) {
        const accountId = await requireAccountId();
        if (!isPollOwner(current, accountId) || !isPollOwner(updated, accountId)) throw new Error("只有发起者可以管理投票。");
      }

      if (metaChanged(current, updated)) {
        await updatePollMeta(updated);
      }

      if (updated.votes !== current.votes) {
        if (!isPollOpen(current)) throw new Error("投票已结束，不能提交或修改。");
        const voter = getVoter();
        const ownVote = updated.votes.find((vote) => vote.voter.id === voter.id);
        if (ownVote) {
          await submitVote(pollId, voter.id, ownVote.ranking, updated.comments.find((comment) => comment.voter.id === voter.id)?.text ?? "");
        }
      }

      const next = pollsRef.current.map((poll) =>
        poll.id === pollId ? updated : poll,
      );
      version.current++;
    pollsRef.current = next;
      setPolls(next);
    },
    [],
  );

  const removePoll = useCallback(async (pollId: string) => {
    version.current++;
    const poll = pollsRef.current.find((item) => item.id === pollId);
    const accountId = await requireAccountId();
    if (!poll || !isPollOwner(poll, accountId)) throw new Error("只有发起者可以删除投票。");
    await deletePollRemote(pollId);
    const next = pollsRef.current.filter((poll) => poll.id !== pollId);
    version.current++;
    pollsRef.current = next;
    setPolls(next);
  }, []);

  const editComment = useCallback(async (pollId: string, commentId: string, text: string) => {
    await updateCommentRemote(commentId, text);
    const next = pollsRef.current.map((poll) => poll.id === pollId ? { ...poll,
      comments: poll.comments.map((comment) => comment.id === commentId ? { ...comment, text: text.trim() } : comment) } : poll);
    version.current++;
    pollsRef.current = next;
    setPolls(next);
  }, []);

  const deleteComment = useCallback(async (pollId: string, commentId: string) => {
    await deleteCommentRemote(commentId);
    const next = pollsRef.current.map((poll) => poll.id === pollId ? { ...poll,
      comments: poll.comments.filter((comment) => comment.id !== commentId) } : poll);
    version.current++;
    pollsRef.current = next;
    setPolls(next);
  }, []);

  return { polls, loading, loadingMore, hasMore, loadMore, error, syncError, refresh, savePoll, updatePoll, removePoll, editComment, deleteComment };
}
