-- Require a recent email OTP for this account before removing password login.
create function public.remove_own_password() returns void
language plpgsql security definer set search_path='' as $$
begin
  if not exists (
    select 1 from jsonb_array_elements(auth.jwt()->'amr') method
    where method->>'method'='otp'
      and to_timestamp((method->>'timestamp')::bigint) >= now()-interval '5 minutes'
  ) then raise exception 'REAUTHENTICATION_REQUIRED' using errcode='42501'; end if;
  update auth.users set encrypted_password=null
    where id=auth.uid() and not is_anonymous and email_confirmed_at is not null
      and nullif(email,'') is not null and email=auth.jwt()->>'email';
  if not found then raise exception 'VERIFIED_EMAIL_REQUIRED' using errcode='42501'; end if;
end $$;
revoke all on function public.remove_own_password() from public,anon;
grant execute on function public.remove_own_password() to authenticated;
notify pgrst,'reload schema';
