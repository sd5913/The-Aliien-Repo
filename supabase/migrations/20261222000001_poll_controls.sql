alter table public.polls
  add column deleted_at timestamptz,
  add column comment_mode text not null default 'afterClose'
    check (comment_mode in ('afterClose','afterVote','private','off'));
alter table public.poll_comments add column hidden boolean not null default false;

alter policy "polls visible" on public.polls
  using (deleted_at is null and (is_public or owner_id = (select auth.uid())));

create or replace function private.delete_poll(p_poll_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  update public.polls set deleted_at=now(), status='closed', is_public=false
    where id=p_poll_id and owner_id=auth.uid() and deleted_at is null and private.is_account_voter(auth.uid());
  if not found then raise exception 'NOT_POLL_OWNER' using errcode='42501'; end if;
end $$;

-- Both direct reads and link reads use the same audience rules.
create function private.comment_visible(p public.polls, c public.poll_comments)
returns boolean language sql stable security invoker set search_path='' as $$
  select p.deleted_at is null and c.poll_id=p.id and p.comment_mode <> 'off' and (
    p.owner_id=auth.uid() or c.voter_id=auth.uid() or
    (not c.hidden and p.comment_mode <> 'private' and (
      p.status='closed' or p.closed_at <= statement_timestamp() or
      (p.comment_mode='afterVote' and exists (
        select 1 from public.votes v where v.poll_id=p.id and v.voter_id=auth.uid()::text
      ))
    ))
  )
$$;

grant execute on function private.comment_visible(public.polls,public.poll_comments) to anon, authenticated;

alter policy "comments visible after close or to owner" on public.poll_comments
  using (exists(select 1 from public.polls p where p.id=poll_id and private.comment_visible(p,poll_comments)));

create function public.moderate_comment(p_comment_id uuid, p_hidden boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.poll_comments c set hidden=p_hidden
    from public.polls p where c.id=p_comment_id and p.id=c.poll_id
      and p.deleted_at is null and p.owner_id=auth.uid();
  if not found then raise exception 'NOT_POLL_OWNER' using errcode='42501'; end if;
end $$;
revoke all on function public.moderate_comment(uuid,boolean) from public,anon;
grant execute on function public.moderate_comment(uuid,boolean) to authenticated;

create or replace function private.save_poll(p_poll jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  target_poll_id uuid := (p_poll->>'id')::uuid;
  previous public.polls%rowtype;
  existing boolean;
  option_count int;
  new_deadline timestamptz := (p_poll->>'endsAt')::timestamptz;
begin
  if actor is null or not exists(select 1 from auth.users where id = actor and not is_anonymous) then
    raise exception 'ACCOUNT_REQUIRED' using errcode = '42501';
  end if;
  if target_poll_id is null or coalesce(length(btrim(p_poll->>'title')),0) not between 1 and 100
     or coalesce(p_poll->>'status','') not in ('open','closed')
     or coalesce(jsonb_typeof(p_poll->'options'),'') <> 'array' then
    raise exception 'INVALID_POLL' using errcode = '22023';
  end if;
  option_count := jsonb_array_length(p_poll->'options');
  if option_count not between 2 and 5 or exists(
    select 1 from jsonb_array_elements(p_poll->'options') o
    where coalesce(length(btrim(o->>'name')),0) not between 1 and 60 or o->>'id' is null
  ) or (select count(distinct (o->>'id')::uuid) from jsonb_array_elements(p_poll->'options') o) <> option_count then
    raise exception 'INVALID_OPTIONS' using errcode = '22023';
  end if;
  select * into previous from public.polls where id = target_poll_id for update;
  existing := found;
  if existing then
    if previous.owner_id is distinct from actor then raise exception 'NOT_POLL_OWNER' using errcode = '42501'; end if;
    if previous.status <> 'open' or (previous.closed_at is not null and previous.closed_at <= clock_timestamp()) then
      raise exception 'POLL_CLOSED' using errcode = '22023';
    end if;
    -- Prevent moving an option from another poll or removing an option with votes.
    if exists(select 1 from public.votes v where v.poll_id = target_poll_id and not exists(
      select 1 from jsonb_array_elements(p_poll->'options') o where o->>'id' = v.ranking->>0
    )) then raise exception 'VOTED_OPTION_CANNOT_BE_REMOVED' using errcode = '22023'; end if;
    update public.polls set title = btrim(p_poll->>'title'), description = p_poll->>'description',
      is_public = coalesce((p_poll->>'isPublic')::boolean, previous.is_public),
      status = p_poll->>'status', closed_at = case when p_poll->>'status' = 'closed' then clock_timestamp() else new_deadline end
    where id = target_poll_id;
  else
    if p_poll->>'status' <> 'open' or (new_deadline is not null and new_deadline <= clock_timestamp()) then
      raise exception 'INVALID_DEADLINE' using errcode = '22023';
    end if;
    insert into public.polls(id,title,description,status,owner_id,author_name,is_public,closed_at,comment_mode)
    values(target_poll_id,btrim(p_poll->>'title'),p_poll->>'description','open',actor,actor::text,coalesce((p_poll->>'isPublic')::boolean,true),new_deadline,coalesce(p_poll->>'commentMode','afterClose'));
  end if;
  if exists(select 1 from public.poll_options po join jsonb_array_elements(p_poll->'options') o
    on po.id = (o->>'id')::uuid where po.poll_id <> target_poll_id) then
    raise exception 'OPTION_BELONGS_TO_ANOTHER_POLL' using errcode = '42501';
  end if;
  insert into public.poll_options(id,poll_id,label,image_url,position,color_index)
    select (o->>'id')::uuid,target_poll_id,btrim(o->>'name'),o->>'imageUrl',ord::int - 1,(o->>'colorIndex')::smallint
    from jsonb_array_elements(p_poll->'options') with ordinality as x(o,ord)
  on conflict(id) do update set label = excluded.label, image_url = excluded.image_url, position = excluded.position,
    color_index = coalesce(excluded.color_index, public.poll_options.color_index);
  delete from public.poll_options po where po.poll_id = target_poll_id
    and po.id not in(select (o->>'id')::uuid from jsonb_array_elements(p_poll->'options') o);
  return target_poll_id;
end $$;

create or replace function private.get_poll_by_link(p_poll_id uuid, p_voter_id uuid default null, p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare target public.polls%rowtype;
begin
  select * into target from public.polls where id = p_poll_id;
  if not found then return null; end if;
  if target.deleted_at is not null then return jsonb_build_object('deleted',true); end if;
  return jsonb_build_object(
    'poll', to_jsonb(target) || jsonb_build_object('poll_options',
      coalesce((select jsonb_agg(to_jsonb(o) order by o.position) from public.poll_options o where o.poll_id=p_poll_id),'[]'::jsonb)),
    'votes', coalesce((select jsonb_agg(to_jsonb(v)) from public.votes v where v.poll_id=p_poll_id),'[]'::jsonb),
    'comments', coalesce((select jsonb_agg(to_jsonb(c) order by c.created_at) from public.poll_comments c
      where c.poll_id=p_poll_id and private.comment_visible(target,c)),'[]'::jsonb)
  );
end $$;

create or replace function private.own_comments(p_voter_id uuid,p_token text) returns setof public.poll_comments
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_account_voter(p_voter_id) then raise exception 'ACCOUNT_REQUIRED' using errcode='42501'; end if;
  return query select c.* from public.poll_comments c join public.polls p on p.id=c.poll_id where c.voter_id=p_voter_id and p.deleted_at is null;
end $$;

-- Page only polls the signed-in account voted in, excluding its own polls.
create or replace function private.recent_polls(p_page integer default 0) returns setof jsonb
language plpgsql stable security definer set search_path = '' as $$
declare account_id uuid := auth.uid();
begin
  if not private.is_account_voter(account_id) then
    raise exception 'ACCOUNT_REQUIRED' using errcode = '42501';
  end if;
  if p_page is null or p_page < 0 or p_page > 100000 then
    raise exception 'INVALID_PAGE' using errcode = '22023';
  end if;

  return query
  with participation as (
    select v.poll_id, max(v.created_at) as last_voted_at
    from public.votes v
    where v.voter_id = account_id::text
    group by v.poll_id
  ), page as (
    select activity.poll_id, activity.last_voted_at
    from participation activity
    join public.polls p on p.id = activity.poll_id
    where p.deleted_at is null and p.owner_id is distinct from account_id
    order by activity.last_voted_at desc, activity.poll_id desc
    limit 11 offset (p_page * 10)
  )
  select to_jsonb(p) || jsonb_build_object(
    'participated_by_current_identity', true,
    'poll_options', coalesce((
      select jsonb_agg(to_jsonb(o) order by o.position)
      from public.poll_options o where o.poll_id = p.id
    ), '[]'::jsonb),
    'votes', jsonb_build_array(jsonb_build_object('count', (
      select count(*) from public.votes v where v.poll_id = p.id
    )))
  )
  from page
  join public.polls p on p.id = page.poll_id
  order by page.last_voted_at desc, page.poll_id desc;
end $$;

-- Participation history stays available after manual closure or expiry.
-- Keep identity checks; do not filter by publication/status or cap history at five.
create or replace function private.my_voted_polls(p_voter_id uuid,p_token text) returns setof jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_account_voter(p_voter_id) then raise exception 'ACCOUNT_REQUIRED' using errcode='42501'; end if;
  return query with latest_votes as (
    select v.poll_id,max(v.created_at) as last_voted_at from public.votes v
      where v.voter_id=p_voter_id::text group by v.poll_id
  )
  select to_jsonb(p) || jsonb_build_object(
    'poll_options',coalesce((select jsonb_agg(to_jsonb(o) order by o.position) from public.poll_options o where o.poll_id=p.id),'[]'::jsonb),
    'votes',jsonb_build_array(jsonb_build_object('count',(select count(*) from public.votes all_votes where all_votes.poll_id=p.id))),
    'last_voted_at',latest_votes.last_voted_at
  ) from latest_votes join public.polls p on p.id=latest_votes.poll_id
    where p.deleted_at is null order by latest_votes.last_voted_at desc,p.id desc;
end $$;

-- Validate the account and poll before accepting a ballot and its optional comment.
create or replace function private.submit_ballot(p_poll_id uuid,p_voter_id uuid,p_token text,p_ranking jsonb,
  p_comment text,p_nickname text,p_avatar text) returns void
language plpgsql security definer set search_path='' as $$
declare target public.polls%rowtype;
begin
  if not private.is_account_voter(p_voter_id) then
    raise exception 'ACCOUNT_REQUIRED' using errcode='42501';
  end if;
  if coalesce(char_length(btrim(p_nickname)),0) not between 2 and 20
    or char_length(coalesce(p_comment,'')) > 200
    or p_avatar is null or char_length(p_avatar)>2048 then
    raise exception 'INVALID_COMMENT_PROFILE' using errcode='22023';
  end if;

  select * into target from public.polls where id=p_poll_id for update;
  if not found then raise exception 'POLL_NOT_FOUND' using errcode='22023'; end if;
  if target.owner_id=auth.uid() then
    raise exception 'POLL_OWNER_CANNOT_VOTE' using errcode='42501';
  end if;

  if target.comment_mode='off' and nullif(btrim(p_comment),'') is not null then
    raise exception 'COMMENTS_DISABLED' using errcode='42501';
  end if;
  -- Validation and the vote upsert share one transaction and one parent-row lock.
  perform private.submit_vote(p_poll_id,p_voter_id,p_token,p_ranking);
  if nullif(btrim(p_comment),'') is null then
    delete from public.poll_comments where poll_id=p_poll_id and voter_id=p_voter_id;
  else
    insert into public.poll_comments(poll_id,voter_id,nickname,avatar,body,option_id)
      values(p_poll_id,p_voter_id,btrim(p_nickname),p_avatar,btrim(p_comment),(p_ranking->>0)::uuid)
    on conflict(poll_id,voter_id) do update set nickname=excluded.nickname,avatar=excluded.avatar,
      body=excluded.body,option_id=excluded.option_id,updated_at=clock_timestamp();
  end if;
end $$;

notify pgrst,'reload schema';
