-- PostureLens Supabase PostgreSQL Schema
-- Stores only aggregated numeric telemetry and coaching reports (never raw video or frames).

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  target_role text not null,
  question_text text not null,
  duration_seconds int not null check (duration_seconds >= 15 and duration_seconds <= 1800),
  reliability_score numeric(3,2) not null check (reliability_score >= 0 and reliability_score <= 1),
  created_at timestamptz default now()
);

create table if not exists session_metrics (
  session_id uuid primary key references sessions(id) on delete cascade,
  camera_gaze_ratio numeric(3,2) not null check (camera_gaze_ratio >= 0 and camera_gaze_ratio <= 1),
  looking_down_streaks int not null default 0,
  smile_ratio numeric(3,2) not null check (smile_ratio >= 0 and smile_ratio <= 1),
  brow_tension_ratio numeric(3,2) not null check (brow_tension_ratio >= 0 and brow_tension_ratio <= 1),
  posture_slouch_seconds int not null default 0,
  hand_to_face_count int not null default 0,
  timeline_events jsonb not null default '[]'::jsonb
);

create table if not exists coaching_reports (
  session_id uuid primary key references sessions(id) on delete cascade,
  summary text not null,
  strengths jsonb not null,
  improvements jsonb not null,
  model_used text not null,
  created_at timestamptz default now()
);

alter table sessions enable row level security;
alter table session_metrics enable row level security;
alter table coaching_reports enable row level security;

create policy "Users manage own sessions"
  on sessions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users view own session metrics"
  on session_metrics for all
  using (exists (select 1 from sessions s where s.id = session_metrics.session_id and s.user_id = auth.uid()))
  with check (exists (select 1 from sessions s where s.id = session_metrics.session_id and s.user_id = auth.uid()));

create policy "Users view own coaching reports"
  on coaching_reports for all
  using (exists (select 1 from sessions s where s.id = coaching_reports.session_id and s.user_id = auth.uid()))
  with check (exists (select 1 from sessions s where s.id = coaching_reports.session_id and s.user_id = auth.uid()));
