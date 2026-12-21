export const owner = '10000000-0000-4000-8000-000000000001';
export const pollId = '20000000-0000-4000-8000-000000000001';
export const optionA = '30000000-0000-4000-8000-000000000001';
export const optionB = '30000000-0000-4000-8000-000000000002';

// Browser/API contract tests use synthetic sessions and intercept every external
// request; they never authenticate or mutate production data.
export async function mockApp(page, { accountId = owner, closed = false, legacyAccountReads = false, legacyRecentPolls = false, nickname = '测试账号', avatar = '', verifiedEmail = false } = {}) {
  let user = accountId ? { id: accountId, aud: 'authenticated', role: 'authenticated', email: 'test@example.invalid',
    ...(verifiedEmail ? { email_confirmed_at: new Date().toISOString() } : {}),
    user_metadata: avatar ? { nickname, avatar } : { nickname }, app_metadata: {}, is_anonymous: false, created_at: '2026-01-01T00:00:00Z' } : null;
  const state = { calls: [], requests: [], polls: [{ id: pollId, title: '浏览器测试投票', description: '测试说明', owner_id: owner,
    author_name: owner, status: closed ? 'closed' : 'open', is_public: true, visibility_reviewed_at: '2026-11-20T00:00:00Z', closed_at: null, created_at: '2026-01-01T00:00:00Z',
    poll_options: [{ id: optionA, poll_id: pollId, label: '选项甲', position: 0 }, { id: optionB, poll_id: pollId, label: '选项乙', position: 1 }] }] };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: accountId, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now()/1000)+3600 })}.${Buffer.from('synthetic-test-signature').toString('base64url')}`;
  const project = new URL(process.env.VITE_SUPABASE_URL ?? 'https://zptfqvufzsvlzmkdcfeb.supabase.co').hostname.split('.')[0];
  const storageKey = 'sb-' + project + '-auth-token';
  await page.addInitScript(({ user, token, storageKey }) => {
    if (user) localStorage.setItem(storageKey, JSON.stringify({ access_token: token,
      refresh_token: 'synthetic-refresh-token', expires_at: Math.floor(Date.now()/1000)+3600, expires_in: 3600, token_type: 'bearer', user }));
    window.shareClipboardWrites = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value) => { window.shareClipboardWrites.push(value); },
    } });
  }, { user, token, storageKey });
  await page.route('**/*', async (route) => {
    const request = route.request(); const url = new URL(request.url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return route.continue();
    if (!url.hostname.endsWith('.supabase.co')) return route.fulfill({ status: 200, body: '', contentType: 'text/plain' });
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
    const headers = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
    const reply = (data) => route.fulfill({ status: 200, headers, body: JSON.stringify(data) });
    const reject = (data) => route.fulfill({ status: 400, headers, body: JSON.stringify(data) });
    if (url.pathname.startsWith('/storage/v1/object/') && request.method() === 'POST') {
      state.calls.push({ name: 'image_upload', path: url.pathname });
      return reply({ Key: url.pathname.split('/object/')[1] });
    }
    if (url.pathname.startsWith('/storage/v1/object/public/')) return route.fulfill({ status: 200, body: state.image ?? Buffer.alloc(0), contentType: 'image/png' });
    if (url.pathname === '/auth/v1/user') {
      if (request.method() === 'PUT' && user) user.user_metadata = { ...user.user_metadata, ...request.postDataJSON().data };
      return reply(user);
    }
    if (url.pathname.includes('/rpc/')) {
      const name = url.pathname.split('/').at(-1), body = request.postDataJSON();
      state.calls.push({ name, body });
      if (name === 'creation_draft') {
        state.draft ??= { revision: 'draft-0', content: null, modified: new Date().toISOString() };
        if (body.p_write) {
          if (body.p_revision !== state.draft.revision) return reply({ ...state.draft, conflict: true });
          state.draft = { revision: crypto.randomUUID(), content: body.p_content, modified: body.p_modified };
        }
        return reply(state.draft);
      }
      if (name === 'moderate_comment') {
        const comment = state.comments.find(c => c.id === body.p_comment_id);
        comment.hidden = body.p_hidden;
        return reply(null);
      }
      if (name === 'record_flow') return reply(null);
      if (name === 'recent_polls') {
        const voted = new Map((state.votes ?? []).filter(vote => vote.voter_id === accountId).map(vote => [vote.poll_id, vote.created_at]));
        const isRecent = poll => poll.owner_id === accountId ? legacyRecentPolls : voted.has(poll.id);
        const activity = poll => legacyRecentPolls
          ? Math.max(Date.parse(poll.created_at), Date.parse(voted.get(poll.id) ?? poll.created_at))
          : Date.parse(voted.get(poll.id));
        const rows = state.polls.filter(isRecent).map(poll => ({
          ...poll, participated_by_current_identity: voted.has(poll.id),
          votes: [{ count: (state.votes ?? []).filter(vote => vote.poll_id === poll.id).length }],
        })).sort((a, b) => activity(b) - activity(a) || b.id.localeCompare(a.id));
        const offset = body.p_page * 10;
        return reply(rows.slice(offset, offset + 11));
      }
      if (legacyAccountReads && name === 'own_comments') {
        return reject({ code: '42501', message: 'PARTICIPANT_REQUIRED' });
      }
      if (legacyAccountReads && ['my_voted_polls', 'get_poll_by_link'].includes(name)) {
        return reject({ code: 'PGRST202', message: `Could not find the function public.${name} in the schema cache` });
      }
      if (name === 'save_poll' || name === 'publish_draft') {
        if (name === 'publish_draft') state.draft = { revision: crypto.randomUUID(), content: null, modified: new Date().toISOString() };
        const poll = body.p_poll;
        state.polls = [{ ...poll, comment_mode: poll.commentMode, is_public: poll.isPublic ?? false, visibility_reviewed_at: new Date().toISOString(), owner_id: accountId, author_name: accountId, created_at: poll.createdAt, closed_at: poll.endsAt ?? null,
          poll_options: poll.options.map((o,i) => ({ id: o.id, poll_id: poll.id, label: o.name, image_url: o.imageUrl, position: i })) }];
        return reply(poll.id);
      }
      if (name === 'close_poll') state.polls[0].status = 'closed';
      if (name === 'set_poll_visibility') {
        const poll = state.polls.find((item) => item.id === body.p_poll_id && item.owner_id === accountId);
        if (poll) { poll.is_public = body.p_public; poll.visibility_reviewed_at = new Date().toISOString(); }
        return reply(null);
      }
      if (name === 'register_participant') return reply('70000000-0000-4000-8000-000000000001');
      if (name === 'get_poll_by_link') {
        const poll = state.polls.find((item) => item.id === body.p_poll_id);
        if (!poll) return reply(null);
        const votes = (state.votes ?? []).filter((vote) => vote.poll_id === poll.id);
        const comments = (state.comments ?? []).filter((comment) => comment.poll_id === poll.id &&
          (poll.status === 'closed' || poll.owner_id === accountId || comment.voter_id === accountId));
        return reply({ poll, votes, comments });
      }
      if (name === 'my_voted_polls') {
        const votes = (state.votes ?? []).filter((vote) => vote.voter_id === body.p_voter_id);
        const latestVoteByPoll = new Map(votes.map((vote) => [vote.poll_id, vote.created_at]));
        const rows = state.polls.filter((poll) => latestVoteByPoll.has(poll.id)).map((poll) => ({
          ...poll, last_voted_at: latestVoteByPoll.get(poll.id),
          votes: [{ count: (state.votes ?? []).filter((vote) => vote.poll_id === poll.id).length }],
        })).sort((a, b) => b.last_voted_at.localeCompare(a.last_voted_at) || b.id.localeCompare(a.id));
        const offset = Number(url.searchParams.get('offset') ?? 0);
        const limit = Number(url.searchParams.get('limit') ?? rows.length);
        return reply(rows.slice(offset, offset + limit));
      }
      if (name === 'submit_ballot') {
        const vote = { id: '90000000-0000-4000-8000-000000000001', poll_id: body.p_poll_id, voter_id: body.p_voter_id, ranking: body.p_ranking, created_at: new Date().toISOString() };
        state.votes = [...(state.votes ?? []).filter((item) => item.poll_id !== vote.poll_id || item.voter_id !== vote.voter_id), vote];
        const matchesVoter = (item) => item.poll_id === vote.poll_id && item.voter_id === vote.voter_id;
        const previous = state.comments?.find(matchesVoter);
        state.comments = (state.comments ?? []).filter((item) => !matchesVoter(item));
        if (body.p_comment?.trim()) {
          state.comments.push({
            id: previous?.id ?? crypto.randomUUID(), poll_id: vote.poll_id, voter_id: vote.voter_id,
            nickname: body.p_nickname, avatar: body.p_avatar, body: body.p_comment.trim(),
            option_id: vote.ranking[0], created_at: previous?.created_at ?? vote.created_at,
          });
        }
        return reply(null);
      }
      if (name === 'own_comments') {
        const pollId = url.searchParams.get('poll_id')?.slice(3);
        return reply((state.comments ?? []).filter((comment) =>
          accountId && body.p_voter_id === accountId && comment.voter_id === accountId && (!pollId || comment.poll_id === pollId)));
      }
      if (name === 'update_comment' || name === 'delete_comment') {
        const comment = state.comments?.find((item) => item.id === body.p_comment_id);
        const poll = state.polls.find((item) => item.id === comment?.poll_id);
        const author = accountId && body.p_voter_id === accountId && comment?.voter_id === accountId;
        if (!comment || !accountId || !(author || (name === 'delete_comment' && poll?.owner_id === accountId))) {
          return reject({ code: '42501', message: 'COMMENT_MANAGEMENT_FORBIDDEN' });
        }
        if (name === 'update_comment') {
          if (poll.status === 'closed' || (poll.closed_at && Date.parse(poll.closed_at) <= Date.now())) {
            return reject({ code: '22023', message: 'POLL_CLOSED' });
          }
          comment.body = body.p_body.trim();
        }
        else state.comments = state.comments.filter((item) => item.id !== comment.id);
        return reply(null);
      }
      return reply(null);
    }
    if (url.pathname.startsWith('/rest/v1/')) state.requests.push({ path: url.pathname, search: url.search, prefer: request.headers().prefer });
    if (url.pathname === '/rest/v1/polls') {
      let rows = state.polls;
      const idFilter = url.searchParams.get('id');
      if (idFilter?.startsWith('eq.')) rows = rows.filter((poll) => poll.id === idFilter.slice(3));
      const ownerFilter = url.searchParams.get('owner_id');
      const publicFilter = url.searchParams.get('is_public');
      const statusFilter = url.searchParams.get('status');
      const orFilter = url.searchParams.get('or');
      if (ownerFilter?.startsWith('eq.')) rows = rows.filter((poll) => poll.owner_id === ownerFilter.slice(3));
      rows = rows.filter((poll) => poll.is_public || poll.owner_id === accountId);
      if (publicFilter?.startsWith('eq.')) rows = rows.filter((poll) => String(poll.is_public) === publicFilter.slice(3));
      if (statusFilter?.startsWith('eq.')) rows = rows.filter((poll) => poll.status === statusFilter.slice(3));
      if (orFilter?.includes('status.eq.closed')) rows = rows.filter((poll) => poll.status === 'closed' || (poll.closed_at && Date.parse(poll.closed_at) <= Date.now()));
      if (orFilter?.includes('closed_at.is.null')) rows = rows.filter((poll) => !poll.closed_at || Date.parse(poll.closed_at) > Date.now());
      rows = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? rows.length);
      return reply(rows.slice(offset, offset + limit).map((poll) => ({ ...poll, votes: [{ count: (state.votes ?? []).filter((vote) => vote.poll_id === poll.id).length }] })));
    }
    if (url.pathname === '/rest/v1/votes') {
      let votes = state.votes ?? [];
      const voter = url.searchParams.get('voter_id');
      const poll = url.searchParams.get('poll_id');
      if (voter?.startsWith('eq.')) votes = votes.filter(vote => vote.voter_id === voter.slice(3));
      if (poll?.startsWith('eq.')) votes = votes.filter(vote => vote.poll_id === poll.slice(3));
      if (poll?.startsWith('in.(')) votes = votes.filter(vote => poll.slice(4, -1).split(',').includes(vote.poll_id));
      return reply(url.searchParams.get('select') === 'poll_id' ? votes.map(vote => ({ poll_id: vote.poll_id })) : votes);
    }
    if (url.pathname === '/rest/v1/poll_comments') {
      const pollId = url.searchParams.get('poll_id')?.slice(3);
      return reply((state.comments ?? []).filter((comment) => {
        const poll = state.polls.find((item) => item.id === comment.poll_id);
        return (!pollId || pollId === comment.poll_id) && (poll?.status === 'closed' || poll?.owner_id === accountId);
      }));
    }
    // Production still has no deployed profiles table: mirroring must never block a profile save.
    if (url.pathname === '/rest/v1/profiles') {
      (state.profileWrites ??= []).push({ method: request.method(), body: request.method() === 'GET' ? null : request.postDataJSON() });
      return route.fulfill({ status: 404, headers, body: JSON.stringify({
        code: 'PGRST205', message: "Could not find the table 'public.profiles' in the schema cache" }) });
    }
    return reply([]);
  });
  state.signIn = async (id = owner) => {
    accountId = id;
    user = { id, aud: 'authenticated', role: 'authenticated', email: 'test@example.invalid', user_metadata: avatar ? { nickname, avatar } : { nickname }, app_metadata: {}, is_anonymous: false };
    const access_token = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: id, role: 'authenticated', exp: Math.floor(Date.now()/1000)+3600 }) + '.' + encode({ signature: 'synthetic' });
    await page.evaluate(async (session) => {
      const { supabase } = await import('/src/lib/supabase/client.ts');
      const result = await supabase.auth.setSession(session);
      if (result.error) throw result.error;
    }, { access_token, refresh_token: 'synthetic-refresh-token' });
  };
  return state;
}
