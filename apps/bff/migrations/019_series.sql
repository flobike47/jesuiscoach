-- ============================================================================
-- Séances récurrentes : série enregistrée (retours testeurs, 2 déc. 2026)
-- ============================================================================
-- Une série = le gabarit d'une séance (type, nom, consignes, heure…) et sa
-- règle : jours de la semaine (0 = lundi … 6 = dimanche) entre start_day et
-- end_day (12 semaines au plus). Ses occurrences sont des lignes ordinaires
-- de calendar_events (series_id), recopiées vers Intervals.icu comme les
-- autres. Modifier une seule occurrence la détache (series_detached) : elle
-- garde son lien, mais les modifications « celle-ci et les suivantes » ne la
-- touchent plus.
-- Suppression de la série (compte supprimé) : les occurrences restent, sans
-- lien (on delete set null). Pas de RLS : isolation par user_id
-- (src/db/calendarRepo.ts).
-- ============================================================================

create table calendar_series (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references users(id) on delete cascade,   -- l'athlète
  created_by    text not null check (created_by in ('athlete', 'coach')),
  kind          text not null check (kind in ('workout', 'meeting')),
  sport         text check (sport in ('Ride', 'Run', 'Swim', 'Strength', 'Mobility', 'Other')),
  name          text not null check (length(name) between 1 and 120),
  description   text check (length(description) <= 4000),
  start_time    time,
  duration_sec  integer check (duration_sec between 60 and 86400),
  target_rpe    smallint check (target_rpe between 1 and 10),
  weekdays      smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  start_day     date not null,
  end_day       date not null,
  stopped_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_day >= start_day and end_day - start_day < 84),
  check (kind <> 'workout' or sport is not null)
);
create index calendar_series_user_idx on calendar_series (user_id, end_day);

alter table calendar_events add column series_id uuid references calendar_series(id) on delete set null;
alter table calendar_events add column series_detached boolean not null default false;
create index calendar_events_series_idx on calendar_events (series_id, day) where series_id is not null;
