// Run with PGLITE_MODULE pointing at a temporary @electric-sql/pglite install.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db = new PGlite();
await db.exec(`
create role anon; create role authenticated;
create schema auth; create schema storage; create schema extensions;
grant usage on schema auth,storage,public to anon,authenticated;
create table auth.users(id uuid primary key,aud text,role text,email text,is_anonymous boolean default false,raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claims',true)::jsonb->>'sub','')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb $$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
select set_config('request.jwt.claims','{}',false);
`);
const schema=fs.readFileSync('supabase/schema.sql','utf8');
await db.exec(schema.slice(0,schema.indexOf('-- Retain historical guest ballots/comments')));
// Seed pre-upgrade guest data to verify preservation and revocation together.
await db.exec(`insert into private.soft_participants(id,token_hash) values('70000000-0000-4000-8000-000000000001','archived');
insert into public.polls(id,title,status,is_public) values('90000000-0000-4000-8000-000000000001','Historical guest poll','closed',true);
insert into public.votes(poll_id,voter_id) values('90000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001');
insert into public.poll_comments(poll_id,voter_id,nickname,avatar,body) values('90000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','Historical guest','🐱','Preserved comment');`);
const migration=fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_account_only_participation.sql'));
await db.exec(fs.readFileSync('supabase/migrations/'+migration,'utf8'));
const ownerVotingMigration=fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_prevent_poll_owner_voting.sql'));
await db.exec(fs.readFileSync('supabase/migrations/'+ownerVotingMigration,'utf8'));
const recentMigration=fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_retain_participated_polls.sql'));
await db.exec(fs.readFileSync('supabase/migrations/'+recentMigration,'utf8'));
const paginationMigration=fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_recent_polls_pagination.sql'));
await db.exec(fs.readFileSync('supabase/migrations/'+paginationMigration,'utf8'));
const closedCommentMigration=fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_lock_comment_edits_after_poll_closes.sql'));
await db.exec(fs.readFileSync('supabase/migrations/'+closedCommentMigration,'utf8'));
const participatedOnlyMigration=fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_recent_participated_polls_only.sql'));
await db.exec(fs.readFileSync('supabase/migrations/'+participatedOnlyMigration,'utf8'));
const avatarMigration=fs.readFileSync('supabase/migrations/20261202152505_sync_comment_author_avatars.sql','utf8');
await db.exec(`begin;
insert into auth.users(id,raw_user_meta_data) values('71000000-0000-4000-8000-000000000001','{"avatar":"https://example.invalid/current.png"}');
insert into public.polls(id,title,status) values('91000000-0000-4000-8000-000000000001','Comment backfill test','closed');
insert into public.poll_comments(poll_id,voter_id,nickname,avatar,body) values('91000000-0000-4000-8000-000000000001','71000000-0000-4000-8000-000000000001','Account author','🐱','Stored before upgrade');
${avatarMigration}
do $$ begin
  assert (select avatar from public.poll_comments where poll_id='91000000-0000-4000-8000-000000000001')='https://example.invalid/current.png', 'Migration backfills an existing account comment';
  assert (select avatar from public.poll_comments where poll_id='90000000-0000-4000-8000-000000000001')='🐱', 'Migration preserves historical guest comments';
end $$;
rollback;`);
await db.exec(avatarMigration);
console.log('Passed: existing account avatar backfill and historical guest preservation.');
await db.exec(`do $$ begin
  assert (select count(*) from public.votes where poll_id='90000000-0000-4000-8000-000000000001')=1;
  assert (select count(*) from public.poll_comments where poll_id='90000000-0000-4000-8000-000000000001')=1;
  assert not has_function_privilege('anon','private.submit_vote(uuid,uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','private.delete_comment(uuid,uuid,text)','execute');
end $$;`);

for (const file of ['account_only.sql', 'permissions.sql', 'comments.sql', 'comment_avatar_sync.sql', 'recent_polls.sql', 'recent_pagination.sql']) {
  try { await db.exec(fs.readFileSync('supabase/tests/'+file,'utf8')); }
  catch(e) { console.error(file, e.message, e.where, e.detail); process.exit(1); }
  console.log('Passed: '+file);
}
console.log('Passed: embedded PostgreSQL migration and account-only permission tests.');
await db.close();
