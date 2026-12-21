-- One private row per account. Keep the revision on clear to reject stale writes.
create table private.creation_drafts (
  account_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  content jsonb,
  modified_at timestamptz not null default now(),
  check (octet_length(content::text) <= 65536)
);
revoke all on private.creation_drafts from public,anon,authenticated;

create function public.creation_draft(p_account uuid, p_revision uuid default null,
  p_content jsonb default null, p_write boolean default false, p_modified timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  d private.creation_drafts;
  conflict boolean := false;
begin
  if not private.is_account_voter(p_account) then raise exception 'ACCOUNT_REQUIRED'; end if;
  insert into private.creation_drafts(account_id) values(p_account) on conflict do nothing;
  select * into d from private.creation_drafts where account_id=p_account for update;
  if d.content is not null and d.modified_at <= now()-interval '7 days' then
    update private.creation_drafts set content=null,revision=gen_random_uuid()
      where account_id=p_account returning * into d;
  end if;
  if p_write then
    if d.revision is distinct from p_revision then
      conflict := true;
    else
      update private.creation_drafts set revision=gen_random_uuid(),content=p_content,
        modified_at=least(now(),p_modified) where account_id=p_account returning * into d;
    end if;
  end if;
  return jsonb_build_object('revision',d.revision,'content',d.content,'modified',d.modified_at,'conflict',conflict);
end $$;
revoke all on function public.creation_draft(uuid,uuid,jsonb,boolean,timestamptz) from public,anon;
grant execute on function public.creation_draft(uuid,uuid,jsonb,boolean,timestamptz) to authenticated;

-- Serialize the last revision check and publication against other devices.
create function public.publish_draft(p_poll jsonb, p_revision uuid)
returns uuid language plpgsql security definer set search_path='' as $$
begin
  perform 1 from private.creation_drafts
    where account_id=auth.uid() and revision=p_revision
      and content->>'pollId'=p_poll->>'id' and modified_at>now()-interval '7 days'
    for update;
  if not found or exists (select 1 from public.polls where id=(p_poll->>'id')::uuid) then
    raise exception 'STALE_DRAFT' using errcode='22023';
  end if;
  return private.save_poll(p_poll);
end $$;
revoke all on function public.publish_draft(jsonb,uuid) from public,anon;
grant execute on function public.publish_draft(jsonb,uuid) to authenticated;

-- Invalidate the matching draft inside the publication transaction.
create function private.clear_published_draft() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update private.creation_drafts set content=null, revision=gen_random_uuid()
    where account_id=new.owner_id and content->>'pollId'=new.id::text;
  return new;
end $$;
create trigger clear_published_draft after insert on public.polls
  for each row execute function private.clear_published_draft();

create table private.flow_events (
  event text not null check(event in ('login','publish','vote')),
  result text not null check(result in ('success','failure')),
  recorded_at timestamptz not null default now()
);
revoke all on private.flow_events from public,anon,authenticated;
create function public.record_flow(p_event text,p_success boolean) returns void
language sql security definer set search_path='' as $$
  insert into private.flow_events(event,result)
  values(p_event,case when p_success then 'success' else 'failure' end)
$$;
revoke all on function public.record_flow(text,boolean) from public;
grant execute on function public.record_flow(text,boolean) to anon,authenticated;
create view private.daily_flow_metrics as
  select (recorded_at at time zone 'UTC')::date as day,event,count(*) as attempts,
    count(*) filter(where result='success') as successes,
    round(avg((result='success')::int)*100,2) as success_percent
  from private.flow_events group by 1,2;
revoke all on private.daily_flow_metrics from public,anon,authenticated;
notify pgrst,'reload schema';
