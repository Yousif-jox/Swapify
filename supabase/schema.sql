-- Swapify tables in Supabase Postgres.
-- Paste this once in the Supabase SQL Editor (https://supabase.com/dashboard/project/ouwbbnjfyxlmpairqpyq/sql/new) and click Run.
-- The app fills these tables from its SQLite database after every change and keeps them in sync.

create table if not exists public.users (
  id bigint primary key,
  name text not null,
  email text not null unique,
  pass_hash text not null,
  role text not null default 'student',
  status text not null default 'unverified',
  faculty text default '',
  year integer default 1,
  bio text default '',
  color text default '#6366f1',
  created_at text not null,
  verified_at text,
  approved_at text,
  reject_reason text,
  deletion_requested_at text
);

create table if not exists public.verification_codes (
  id bigint primary key,
  user_id bigint not null,
  purpose text not null,
  code text not null,
  payload text,
  expires_at text not null,
  attempts integer not null default 0,
  created_at text not null
);

create table if not exists public.auth_tokens (
  token text primary key,
  user_id bigint not null,
  created_at text not null
);

create table if not exists public.revoked_tokens (
  token text primary key,
  expires_at text not null,
  created_at text not null
);

create table if not exists public.categories (
  id bigint primary key,
  name text not null unique,
  active integer not null default 1,
  created_at text not null
);

create table if not exists public.policy_versions (
  id bigint primary key,
  version integer not null,
  starting_credits integer not null,
  min_price integer not null,
  max_price integer not null,
  author_id bigint,
  created_at text not null
);

create table if not exists public.skills (
  id bigint primary key,
  owner_id bigint not null,
  title text not null,
  category_id bigint not null,
  description text default '',
  price integer not null,
  level text default 'Beginner',
  format text default 'Online',
  status text not null default 'active',
  created_at text not null
);

create table if not exists public.availability (
  id bigint primary key,
  skill_id bigint not null,
  day integer not null,
  start_time text not null,
  end_time text not null
);

create table if not exists public.interests (
  id bigint primary key,
  user_id bigint not null,
  category_id bigint not null,
  skill_name text default '',
  created_at text not null
);

create table if not exists public.favourites (
  user_id bigint not null,
  teacher_id bigint not null,
  created_at text not null,
  primary key (user_id, teacher_id)
);

create table if not exists public.match_dismissals (
  user_id bigint not null,
  teacher_id bigint not null,
  created_at text not null,
  primary key (user_id, teacher_id)
);

create table if not exists public.sessions (
  id bigint primary key,
  skill_id bigint not null,
  learner_id bigint not null,
  teacher_id bigint not null,
  date text not null,
  start_time text not null,
  end_time text not null,
  price integer not null,
  topic text default '',
  meeting_link text default '',
  location text default '',
  status text not null default 'requested',
  created_at text not null,
  expires_at text not null,
  reschedule_date text,
  reschedule_start text,
  reschedule_end text,
  reschedule_by bigint,
  reschedule_at text,
  confirmed_learner integer not null default 0,
  confirmed_teacher integer not null default 0,
  completed_at text,
  decline_reason text
);

create table if not exists public.ledger (
  id bigint primary key,
  user_id bigint not null,
  delta integer not null,
  type text not null,
  ref text default '',
  idem text not null unique,
  note text default '',
  created_at text not null
);

create table if not exists public.ratings (
  id bigint primary key,
  session_id bigint not null,
  rater_id bigint not null,
  ratee_id bigint not null,
  rater_role text not null,
  stars integer not null,
  review text default '',
  created_at text not null,
  unique (session_id, rater_role)
);

create table if not exists public.messages (
  id bigint primary key,
  session_id bigint not null,
  sender_id bigint not null,
  text text not null,
  created_at text not null,
  read_at text
);

create table if not exists public.notifications (
  id bigint primary key,
  user_id bigint not null,
  kind text not null,
  title text not null,
  body text default '',
  link text default '',
  read_at text,
  created_at text not null
);

create table if not exists public.notification_mutes (
  user_id bigint not null,
  kind text not null,
  primary key (user_id, kind)
);

create table if not exists public.reports (
  id bigint primary key,
  reporter_id bigint not null,
  target_type text not null,
  target_id bigint not null,
  reason text not null,
  details text default '',
  status text not null default 'open',
  decision text,
  resolved_by bigint,
  created_at text not null,
  resolved_at text
);

create table if not exists public.appeals (
  id bigint primary key,
  user_id bigint not null,
  message text not null,
  status text not null default 'open',
  decided_by bigint,
  decision_note text,
  created_at text not null,
  decided_at text
);

create table if not exists public.audit_log (
  id bigint primary key,
  actor_id bigint,
  action text not null,
  target text default '',
  detail text default '',
  created_at text not null
);

create table if not exists public.badges (
  id bigint primary key,
  user_id bigint not null,
  badge integer not null,
  sessions_count integer not null,
  created_at text not null,
  unique (user_id, badge)
);

create table if not exists public.blocks (
  user_id bigint not null,
  blocked_id bigint not null,
  created_at text not null,
  primary key (user_id, blocked_id)
);

create table if not exists public.exports (
  id bigint primary key,
  admin_id bigint not null,
  token text not null unique,
  expires_at text not null,
  created_at text not null
);

create table if not exists public.reminders (
  session_id bigint primary key,
  sent_at text not null
);

-- Added later: the time a reschedule proposal was made (it expires after 24 hours).
alter table public.sessions add column if not exists reschedule_at text;

-- Lock the tables down: only the server key (service_role) can read or write them.
alter table public.users enable row level security;
alter table public.verification_codes enable row level security;
alter table public.auth_tokens enable row level security;
alter table public.revoked_tokens enable row level security;
alter table public.categories enable row level security;
alter table public.policy_versions enable row level security;
alter table public.skills enable row level security;
alter table public.availability enable row level security;
alter table public.interests enable row level security;
alter table public.favourites enable row level security;
alter table public.match_dismissals enable row level security;
alter table public.sessions enable row level security;
alter table public.ledger enable row level security;
alter table public.ratings enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_mutes enable row level security;
alter table public.reports enable row level security;
alter table public.appeals enable row level security;
alter table public.audit_log enable row level security;
alter table public.badges enable row level security;
alter table public.blocks enable row level security;
alter table public.exports enable row level security;
alter table public.reminders enable row level security;

-- The server key (service_role) reads and writes these tables through the REST API.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

-- Let the REST API see the new tables right away.
notify pgrst, 'reload schema';
