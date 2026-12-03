-- Only @tsbi.in accounts, checked before every insert and every email change on auth.users.
-- The signup trigger alone missed two cases: an account with no email (phone or anonymous
-- sign-in, if ever switched on) and someone moving their account to a personal address
-- before leaving the company.

create function private.tsbi_only() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(lower(split_part(new.email, '@', 2)), '') <> 'tsbi.in' then
    raise exception 'Only TSBI email addresses can join';
  end if;
  return new;
end $$;

create trigger tsbi_only
  before insert or update of email on auth.users
  for each row execute function private.tsbi_only();

-- Keep the profile's email in step when someone moves to another TSBI address.
create function private.sync_profile_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end $$;

create trigger sync_profile_email
  after update of email on auth.users
  for each row when (new.email is distinct from old.email)
  execute function private.sync_profile_email();
