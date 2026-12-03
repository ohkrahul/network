-- Another concierge admin (an admin now if signed in, otherwise from their first sign-in).
insert into admin_emails (email) values ('rahulkumar@tsbi.in') on conflict do nothing;
update profiles set is_admin = true where email = 'rahulkumar@tsbi.in';
