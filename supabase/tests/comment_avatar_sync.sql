begin;

create temporary table avatar_sync_state as select
  gen_random_uuid() as author_id, gen_random_uuid() as unrelated_id, gen_random_uuid() as owner_id,
  gen_random_uuid() as public_poll_id, gen_random_uuid() as link_poll_id,
  gen_random_uuid() as active_poll_id, gen_random_uuid() as active_option_id;
grant select on avatar_sync_state to anon, authenticated;

insert into auth.users(id,aud,role,email,is_anonymous,raw_user_meta_data)
select id,'authenticated','authenticated',id::text||'@example.invalid',false,
  jsonb_build_object('avatar',case when id=s.author_id then 'https://example.invalid/old.png' else '🐰' end)
from avatar_sync_state s cross join lateral unnest(array[s.author_id,s.unrelated_id,s.owner_id]) id;

insert into public.polls(id,title,status,owner_id,is_public)
select public_poll_id,'Public results','closed',owner_id,true from avatar_sync_state
union all select link_poll_id,'Link-only results','closed',owner_id,false from avatar_sync_state
union all select active_poll_id,'Active poll','open',owner_id,true from avatar_sync_state;

insert into public.poll_options(id,poll_id,label,position)
select active_option_id,active_poll_id,'Option A',0 from avatar_sync_state;

insert into public.poll_comments(poll_id,voter_id,nickname,avatar,body)
select public_poll_id,author_id,'Original name','🐱','Existing public comment' from avatar_sync_state
union all select link_poll_id,author_id,'Original name','🐱','Existing link comment' from avatar_sync_state
union all select public_poll_id,unrelated_id,'Other author','🐱','Other comment' from avatar_sync_state;

create temporary table original_comments as select id, to_jsonb(c)-'avatar' as contents
from public.poll_comments c join avatar_sync_state s on c.voter_id=s.author_id;

update auth.users u set raw_user_meta_data=jsonb_build_object('avatar','https://example.invalid/new-crop.png')
from avatar_sync_state s where u.id=s.author_id;

do $$ begin
  assert (select count(*) from public.poll_comments c join avatar_sync_state s on c.voter_id=s.author_id
    where c.avatar='https://example.invalid/new-crop.png')=2, 'Both existing comments follow the saved crop';
  assert (select count(*) from original_comments original join public.poll_comments c on c.id=original.id
    where to_jsonb(c)-'avatar'=original.contents)=2, 'Profile updates preserve all other comment fields';
  assert (select c.avatar from public.poll_comments c join avatar_sync_state s on c.voter_id=s.unrelated_id)='🐰', 'Other author remains unchanged';
  assert not has_function_privilege('authenticated','private.comment_profile_avatar(jsonb)','execute');
  assert not has_function_privilege('authenticated','private.sync_comment_avatars_after_profile_update()','execute');
  assert not has_function_privilege('anon','private.set_new_comment_avatar()','execute');
end $$;

select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
do $$ declare s record; begin
  select * into s from pg_temp.avatar_sync_state;
  assert (select avatar from public.poll_comments where poll_id=s.public_poll_id and voter_id=s.author_id)='https://example.invalid/new-crop.png', 'A fresh visitor reads the new avatar';
  assert (select count(*) from public.poll_comments where poll_id=s.link_poll_id)=0, 'Direct access to unlisted comments is unchanged';
  assert (public.get_poll_by_link(s.link_poll_id)->'comments'->0->>'avatar')='https://example.invalid/new-crop.png', 'Link-only results use the same avatar';
end $$;
reset role;

select set_config('request.jwt.claims',jsonb_build_object('sub',author_id,'role','authenticated')::text,true) from avatar_sync_state;
set local role authenticated;
do $$ declare s record; begin
  select * into s from pg_temp.avatar_sync_state;
  perform public.submit_ballot(s.active_poll_id,s.author_id,'',jsonb_build_array(s.active_option_id),
    'New comment from a stale session','Original name','https://example.invalid/old.png');
  assert (select avatar from public.own_comments(s.author_id,'') where poll_id=s.active_poll_id)='https://example.invalid/new-crop.png', 'New comments ignore stale client avatars';
  perform public.submit_ballot(s.active_poll_id,s.author_id,'',jsonb_build_array(s.active_option_id),
    'Resubmitted comment','Original name','https://example.invalid/old.png');
  assert (select avatar from public.own_comments(s.author_id,'') where poll_id=s.active_poll_id)='https://example.invalid/new-crop.png', 'Upserts also use the current avatar';
end $$;
reset role;

update auth.users u set raw_user_meta_data=u.raw_user_meta_data-'avatar'
from avatar_sync_state s where u.id=s.author_id;
do $$ begin
  assert (select count(*) from public.poll_comments c join avatar_sync_state s on c.voter_id=s.author_id
    where c.avatar='🌷')=3, 'Clearing the avatar restores the profile default';
end $$;

rollback;
