-- ============================================================================
-- Types de séance, heure, durée et effort visé (retours testeurs, 2 déc. 2026)
-- ============================================================================
-- Séances autres que vélo / course / natation : renfo (Strength, envoyée à
-- Intervals.icu en « WeightTraining »), mobilité (« Yoga ») et autre
-- (« Workout »). Le sport du profil (migration 006) ne change pas : ces types
-- ne concernent que le calendrier.
-- kind = 'meeting' : débriefing ou appel coach ↔ athlète, recopié en NOTE.
-- start_time : heure facultative (ordre des séances d'une même journée,
-- heure de début chez Intervals.icu).
-- duration_sec / target_rpe : durée et effort ressenti visé (1 à 10) des
-- séances sans structure (renfo, mobilité, autre).
-- Colonnes nullables sans défaut : rétrocompatibles. Pas de RLS : isolation
-- dans src/db/calendarRepo.ts (user_id).
-- ============================================================================

alter table calendar_events drop constraint calendar_events_sport_check;
alter table calendar_events add constraint calendar_events_sport_check
  check (sport in ('Ride', 'Run', 'Swim', 'Strength', 'Mobility', 'Other'));

alter table calendar_events drop constraint calendar_events_kind_check;
alter table calendar_events add constraint calendar_events_kind_check
  check (kind in ('workout', 'race', 'note', 'rest', 'meeting'));

alter table calendar_events add column start_time time;
alter table calendar_events add column duration_sec integer check (duration_sec between 60 and 86400);
alter table calendar_events add column target_rpe smallint check (target_rpe between 1 and 10);
