-- Keep every existing comment read path on the same avatar as the account profile.
create or replace function private.comment_profile_avatar(p_metadata jsonb) returns text
language sql immutable set search_path = '' as $$
  select case
    when jsonb_typeof(p_metadata->'avatar') = 'string'
      and char_length(btrim(p_metadata->>'avatar')) between 1 and 2048
    then btrim(p_metadata->>'avatar')
    else '🌷'
  end;
$$;

create or replace function private.set_new_comment_avatar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare current_avatar text;
begin
  -- Serialize with profile updates before an upsert can lock the comment row.
  select private.comment_profile_avatar(u.raw_user_meta_data) into current_avatar
  from auth.users u
  where u.id = new.voter_id and not u.is_anonymous
  for share;
  if found then new.avatar := current_avatar; end if;
  return new;
end;
$$;

create or replace function private.sync_comment_avatars_after_profile_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare current_avatar text := private.comment_profile_avatar(new.raw_user_meta_data);
begin
  update public.poll_comments
  set avatar = current_avatar
  where voter_id = new.id and avatar is distinct from current_avatar;
  return new;
end;
$$;

revoke all on function private.comment_profile_avatar(jsonb),
  private.set_new_comment_avatar(), private.sync_comment_avatars_after_profile_update()
  from public, anon, authenticated;

create trigger set_new_comment_avatar
before insert on public.poll_comments
for each row execute function private.set_new_comment_avatar();

create trigger sync_comment_avatars_after_profile_update
after update of raw_user_meta_data on auth.users
for each row when (not new.is_anonymous
  and (old.raw_user_meta_data->'avatar') is distinct from (new.raw_user_meta_data->'avatar'))
execute function private.sync_comment_avatars_after_profile_update();

-- Repair existing account comments and leave historical guest comments intact.
update public.poll_comments c
set avatar = private.comment_profile_avatar(u.raw_user_meta_data)
from auth.users u
where c.voter_id = u.id and not u.is_anonymous
  and c.avatar is distinct from private.comment_profile_avatar(u.raw_user_meta_data);
