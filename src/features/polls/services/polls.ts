import { requireAccountId } from "../../auth/services/auth";
import { readParticipant } from "../../auth/utils/participant";
import type { ParticipantProfile } from "../../auth/utils/participant";
// Supabase persistence for polls, aligned with the normalized three-table schema.
// 投票数据对接 Supabase 三表：polls / poll_options / votes。
import type { Poll, PollComment, PollStatus, Vote } from "../../../types/poll";
import { supabase } from "../../../lib/supabase/client";
import { resolveOptionColors } from "../utils/optionColors";

interface PollRow {
  comment_mode?: Poll["commentMode"];
  id: string;
  title: string;
  description: string | null;
  status: PollStatus;
  author_name: string | null;
  owner_id: string | null;
  is_public: boolean | null;
  visibility_reviewed_at?: string | null;
  emoji: string | null;
  created_at: string;
  closed_at: string | null;
  last_voted_at?: string;
  participated_by_current_identity?: boolean;
  poll_options: OptionRow[] | null;
  votes?: { count: number }[] | null;
}

interface OptionRow {
  id: string;
  poll_id: string;
  label: string;
  image_url: string | null;
  position: number | null;
  color_index?: number | null;
  created_at: string;
}

interface VoteRow {
  id: string;
  poll_id: string;
  voter_id: string;
  ranking: string[] | null;
  created_at: string;
}

function toVoteView(row: VoteRow): Vote {
  const ranking = row.ranking ?? [];
  return {
    id: row.id,
    voter: { id: row.voter_id, nickname: "朋友" },
    selectedOptionId: ranking[0],
    ranking,
    submittedAt: row.created_at,
  };
}

interface CommentRow {
  hidden?: boolean;
  id: string; poll_id: string; voter_id: string; nickname: string; avatar: string;
  body: string; option_id: string | null; created_at: string;
}

function toCommentView(row: CommentRow): PollComment {
  return { id: row.id, voter: { id: row.voter_id, nickname: row.nickname, avatar: row.avatar },
    hidden: row.hidden, text: row.body, optionId: row.option_id ?? undefined, createdAt: row.created_at };
}

function toPollView(row: PollRow, votes: VoteRow[], comments: CommentRow[]): Poll {
  const options = [...(row.poll_options ?? [])]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((option) => ({
      id: option.id,
      name: option.label,
      colorIndex: option.color_index ?? undefined,
      imageUrl: option.image_url ?? undefined,
    }));


  return {
    id: row.id,
    title: row.title,
    description: row.description ?? "",
    createdAt: row.created_at,
    creatorId: row.owner_id ?? undefined,
    commentMode: row.comment_mode ?? "afterClose",
    isPublic: row.is_public ?? false,
    visibilityReviewedAt: row.visibility_reviewed_at ?? null,
    ...(row.closed_at ? { endsAt: row.closed_at } : {}),
    status: row.status,
    options: resolveOptionColors(options),
    votes: votes.map(toVoteView),
    comments: comments.map(toCommentView),
  };
}

const POLL_SELECT =
  "id,title,description,status,author_name,owner_id,is_public,emoji,created_at,closed_at,poll_options(*)";
const COMMENT_SELECT = "id,poll_id,voter_id,nickname,avatar,body,option_id,created_at";

const CARD_SELECT =
  "id,title,description,status,owner_id,is_public,visibility_reviewed_at,created_at,closed_at,poll_options(*),votes(count)";
const LEGACY_CARD_SELECT =
  "id,title,description,status,owner_id,is_public,created_at,closed_at,poll_options(*),votes(count)";

function isMissingColumn(error: SupabaseReadError | null, column: string): boolean {
  // Keep reads available while the frontend and database migration roll out independently.
  return Boolean(error && ["42703", "PGRST204"].includes(error.code ?? "")
    && error.message?.includes(column));
}

interface SupabaseReadError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

// Cache only confirmed schema gaps for this page load so auto-refresh doesn't repeat failed requests.
const unavailableColumns = new Set<string>();

async function readWithOptionalColumns<T extends { error: SupabaseReadError | null }>(
  required: string, optional: string[], query: (columns: string) => PromiseLike<T>,
): Promise<T> {
  let columns = optional.filter(column => !unavailableColumns.has(column));
  while (true) {
    const result = await query([required, ...columns].join(","));
    const missing = columns.find(column => isMissingColumn(result.error, column));
    if (!missing) return result;
    unavailableColumns.add(missing);
    columns = columns.filter(column => column !== missing);
  }
}

function isLegacyAccountReadError(error: SupabaseReadError | null, endpoint: string): boolean {
  if (!error) return false;
  const text = [error.message, error.details, error.hint].filter(Boolean).join(" ");
  return (error.code === "42501" && text.includes("PARTICIPANT_REQUIRED"))
    || (error.code === "PGRST202" && text.includes(endpoint));
}

function toCard(row: PollRow): Poll {
  return { ...toPollView(row, [], []), voteCount: row.votes?.[0]?.count ?? 0 };
}

export const OWNED_POLL_PAGE_SIZE = 12;
export const SQUARE_POLL_PAGE_SIZE = 10;
export const RECENT_POLL_PAGE_SIZE = 10;

export async function fetchSquarePolls(participant?: ParticipantProfile | null, offset = 0, limit = SQUARE_POLL_PAGE_SIZE): Promise<{ polls: Poll[]; hasMore: boolean }> {
  // PostgREST casts `now` to timestamptz on the server, so a device clock
  // cannot put expired polls back in the square. Filter before limiting.
  const runQuery = (columns: string) => supabase.from("polls").select(columns)
    .eq("is_public", true).eq("status", "open")
    .or("closed_at.is.null,closed_at.gt.now")
    .order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + limit);
  const initial = await runQuery(CARD_SELECT);
  const result = isMissingColumn(initial.error, "visibility_reviewed_at")
    ? await runQuery(LEGACY_CARD_SELECT)
    : initial;
  const { data, error } = result;
  if (error) throw error;
  const rows = (data ?? []) as unknown as PollRow[];
  let votedIds = new Set<string>();
  if (participant && rows.length) {
    const votedResult = await supabase.from("votes").select("poll_id").eq("voter_id", participant.id)
      .in("poll_id", rows.slice(0, limit).map(row => row.id));
    if (votedResult.error) throw votedResult.error;
    votedIds = new Set((votedResult.data ?? []).map(vote => vote.poll_id as string));
  }
  const polls = rows.slice(0, limit).map((row) => ({ ...toCard(row), participatedByCurrentIdentity: votedIds.has(row.id) }));
  return { polls, hasMore: rows.length > limit };
}

export async function setPollVisibility(pollId: string, isPublic: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_poll_visibility", { p_poll_id: pollId, p_public: isPublic });
  if (error) throw error;
}

export async function fetchOwnedPollsPage(ownerId: string, offset: number, filter?: "active" | "ended"): Promise<{ polls: Poll[]; hasMore: boolean }> {
  const now = new Date().toISOString();
  const runQuery = (columns: string) => {
    let query = supabase.from("polls").select(columns).eq("owner_id", ownerId)
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + OWNED_POLL_PAGE_SIZE);
    if (filter === "active") query = query.eq("status", "open").or(`closed_at.is.null,closed_at.gt.${now}`);
    if (filter === "ended") query = query.or(`status.eq.closed,closed_at.lte.${now}`);
    return query;
  };
  let result = await runQuery(CARD_SELECT);
  if (isMissingColumn(result.error, "visibility_reviewed_at")) result = await runQuery(LEGACY_CARD_SELECT);
  const { data, error } = result;
  if (error) throw error;
  const rows = (data ?? []) as unknown as PollRow[];
  return { polls: rows.slice(0, OWNED_POLL_PAGE_SIZE).map(toCard), hasMore: rows.length > OWNED_POLL_PAGE_SIZE };
}

export async function fetchVotedPollsPage(participant: ParticipantProfile, filter?: "active" | "ended"): Promise<{ polls: Poll[]; hasMore: boolean }> {
  const now = Date.now();
  const { data, error } = await supabase.rpc("my_voted_polls", {
    p_voter_id: participant.id,
    p_token: "",
  });
  if (error) {
    if (isLegacyAccountReadError(error, "my_voted_polls")) return { polls: [], hasMore: false };
    throw error;
  }
  let polls = ((data ?? []) as unknown as PollRow[])
    .map(toCard)
    .filter((poll) => isNotDeletedAndMatchesFilter(poll, filter, now));
  polls = polls.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return { polls, hasMore: false };
}

function isNotDeletedAndMatchesFilter(poll: Poll, filter: "active" | "ended" | undefined, now: number): boolean {
  const active = poll.status === "open" && (!poll.endsAt || Date.parse(poll.endsAt) > now);
  if (filter === "active") return active;
  if (filter === "ended") return !active;
  return true;
}

export async function fetchRecentPolls(accountId?: string, page = 0): Promise<{ polls: Poll[]; hasMore: boolean }> {
  if (!accountId) return { polls: [], hasMore: false };
  const { data, error } = await supabase.rpc("recent_polls", { p_page: page });
  if (error) throw error;
  const rows = (data ?? []) as PollRow[];
  return {
    // Older deployments still return owned polls. Keep the server's page boundary while filtering them out.
    polls: rows.slice(0, RECENT_POLL_PAGE_SIZE)
      .filter(row => row.owner_id !== accountId && row.participated_by_current_identity === true)
      .map(row => ({ ...toCard(row), participatedByCurrentIdentity: true })),
    hasMore: rows.length > RECENT_POLL_PAGE_SIZE,
  };
}

export async function fetchPoll(pollId: string, forEdit = false): Promise<Poll | null> {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(pollId)) return null;

  const { data, error } = await readWithOptionalColumns(
    POLL_SELECT, ["visibility_reviewed_at", "comment_mode"],
    columns => supabase.from("polls").select(columns).eq("id", pollId).maybeSingle(),
  );
  if (error) throw error;
  if (!data) {
    const participant = readParticipant();
    const { data: linked, error: linkError } = await supabase.rpc("get_poll_by_link", {
      p_poll_id: pollId, p_voter_id: participant?.id ?? null, p_token: null,
    });
    if (linkError) {
      if (isLegacyAccountReadError(linkError, "get_poll_by_link")) return null;
      throw linkError;
    }
    if (!linked) return null;
    if (linked.deleted) throw new Error("POLL_DELETED");
    const detail = linked as { poll: PollRow; votes: VoteRow[]; comments: CommentRow[] };
    return toPollView(detail.poll, detail.votes, forEdit ? [] : detail.comments);
  }

  const row = data as unknown as PollRow;
  const votes = supabase.from("votes").select("id,poll_id,voter_id,ranking,created_at").eq("poll_id", row.id);
  if (forEdit) {
    const { data, error } = await votes;
    if (error) throw error;
    return toPollView(row, data ?? [], []);
  }

  const participant = readParticipant();
  const [votesResult, commentsResult, ownResult] = await Promise.all([
    votes,
    readWithOptionalColumns(COMMENT_SELECT, ["hidden"],
      columns => supabase.from("poll_comments").select(columns).eq("poll_id", row.id)),
    participant
      ? supabase.rpc("own_comments", { p_voter_id: participant.id, p_token: "" }).eq("poll_id", row.id)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (votesResult.error) throw votesResult.error;
  if (commentsResult.error) throw commentsResult.error;
  if (ownResult.error && !isLegacyAccountReadError(ownResult.error, "own_comments")) throw ownResult.error;

  const merged = new Map<string, CommentRow>();
  for (const comment of [...(commentsResult.data ?? []), ...(ownResult.data ?? [])] as CommentRow[]) {
    merged.set(comment.id, comment);
  }
  const comments = [...merged.values()].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return toPollView(row, (votesResult.data ?? []) as VoteRow[], comments);
}

// Atomic RPCs set ownership from auth.uid() and enforce permissions server-side.
export async function createPoll(poll: Poll, revision: string): Promise<void> {
  const { error } = await supabase.rpc("publish_draft", { p_poll: poll, p_revision: revision });
  if (error) throw error;
}

export async function updatePollMeta(poll: Poll): Promise<void> {
  if (poll.status === "closed") {
    await setPollStatus(poll.id, "closed", poll.endsAt ?? null);
    return;
  }
  const { error } = await supabase.rpc("save_poll", { p_poll: poll });
  if (error) throw error;
}

export async function submitVote(pollId: string, voterId: string, ranking: string[], comment = ""): Promise<void> {
  const accountId = await requireAccountId();
  const participant = readParticipant();
  if (!participant || participant.id !== accountId || accountId !== voterId) throw new Error("请先登录。");
  const { error } = await supabase.rpc("submit_ballot", {
    p_poll_id: pollId, p_voter_id: participant.id,
    p_token: "", p_ranking: ranking,
    p_comment: comment, p_nickname: participant.nickname, p_avatar: participant.avatar,
  });
  if (error) throw error;
}

export async function setPollStatus(pollId: string, status: PollStatus, _closedAt: string | null): Promise<void> {
  if (status !== "closed") throw new Error("已结束投票不能重新开放。");
  const { error } = await supabase.rpc("close_poll", { p_poll_id: pollId });
  if (error) throw error;
}

export async function deletePollRemote(pollId: string): Promise<void> {
  const { error } = await supabase.rpc("delete_poll", { p_poll_id: pollId });
  if (error) throw error;
}

export async function updateCommentRemote(commentId: string, text: string): Promise<void> {
  const participant = readParticipant();
  const accountId = await requireAccountId();
  if (!participant || participant.id !== accountId) throw new Error("请先登录。");
  const { error } = await supabase.rpc("update_comment", { p_comment_id: commentId,
    p_voter_id: participant.id, p_token: "", p_body: text });
  if (error) throw error;
}

export async function deleteCommentRemote(commentId: string): Promise<void> {
  await requireAccountId();
  const participant = readParticipant();
  const { error } = await supabase.rpc("delete_comment", { p_comment_id: commentId,
    p_voter_id: participant?.id ?? null, p_token: null });
  if (error) throw error;
}

export async function moderateComment(id: string, hidden: boolean) {
  const { error } = await supabase.rpc("moderate_comment", { p_comment_id: id, p_hidden: hidden });
  if (error) throw error;
}
