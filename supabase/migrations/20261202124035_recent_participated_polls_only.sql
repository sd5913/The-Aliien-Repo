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
    where p.owner_id is distinct from account_id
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
