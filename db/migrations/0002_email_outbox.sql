-- Every app email (alerts, digest) is written here first; the queue only carries the row id.
-- The worker sends a row once and stamps sent_at, so a repeated delivery can't send twice
-- and a forged queue request can't make up an email.
create table email_outbox (
  id uuid primary key default gen_random_uuid(),
  to_email text not null check (lower(to_email) like '%@tsbi.in'),
  subject text not null,
  body text not null,
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_outbox_unsent_idx on email_outbox (created_at) where sent_at is null;
