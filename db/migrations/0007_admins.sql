-- Concierge admins by email. Someone on the list is an admin now if they've signed in,
-- or from their first sign-in if they haven't. To add one later: insert an email here in a new migration.
create table admin_emails (
  email text primary key check (email = lower(email) and email like '%@tsbi.in')
);
insert into admin_emails (email) values ('tech@tsbi.in');

update profiles set is_admin = true where email in (select email from admin_emails);

create function admin_by_email() returns trigger language plpgsql as $$
begin
  if exists (select 1 from admin_emails where email = new.email) then
    new.is_admin := true;
  end if;
  return new;
end $$;
create trigger profiles_admin_by_email before insert or update of email on profiles
  for each row execute function admin_by_email();
