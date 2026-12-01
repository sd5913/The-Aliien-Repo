create or replace function private.update_comment(p_comment_id uuid, p_voter_id uuid, p_token text, p_body text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  target_poll_id uuid;
  poll_status text;
  poll_deadline timestamptz;
  comment_author uuid;
begin
  if not private.is_account_voter(p_voter_id) then
    raise exception 'ACCOUNT_REQUIRED' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_body)), 0) not between 1 and 200 then
    raise exception 'INVALID_COMMENT' using errcode = '22023';
  end if;

  select poll_id into target_poll_id from public.poll_comments where id = p_comment_id;
  if not found then
    raise exception 'COMMENT_NOT_FOUND' using errcode = '22023';
  end if;

  -- Use the same parent-first lock order as ballot submission and poll closure.
  select status, closed_at into poll_status, poll_deadline
    from public.polls where id = target_poll_id for update;
  select voter_id into comment_author from public.poll_comments where id = p_comment_id for update;
  if not found or comment_author is distinct from p_voter_id then
    raise exception 'NOT_COMMENT_AUTHOR' using errcode = '42501';
  end if;
  if poll_status <> 'open' or (poll_deadline is not null and poll_deadline <= clock_timestamp()) then
    raise exception 'POLL_CLOSED' using errcode = '22023';
  end if;

  update public.poll_comments set body = btrim(p_body), updated_at = clock_timestamp() where id = p_comment_id;
end $$;
