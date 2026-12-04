-- ============================================================================
-- Ressenti par sortie (détail d'une sortie réalisée)
-- ============================================================================
-- Un ressenti par athlète et par sortie, à côté du ressenti du jour
-- (`checkins`), qui ne change pas. Visible par l'athlète et ses coachs.
-- Ressenti et effort sont aussi envoyés sur la sortie Intervals.icu ; la note
-- reste dans l'app (la description Garmin / Strava n'est jamais touchée).
-- Pas de clé étrangère vers `activities` : la sortie peut ne pas y être copiée.
-- ============================================================================

create table activity_feedback (
  user_id       uuid not null references users(id) on delete cascade,
  activity_id   text not null check (length(activity_id) between 1 and 40),
  -- 1 = très mal … 5 = en pleine forme (échelle de l'app, comme `checkins`)
  feeling       smallint check (feeling between 1 and 5),
  -- Effort perçu (1 → 10)
  rpe           smallint check (rpe between 1 and 10),
  note          text check (length(note) <= 500),
  -- Dernières valeurs acceptées par Intervals.icu : rien n'est renvoyé tant
  -- que ressenti et effort n'ont pas changé depuis.
  sent_feeling  smallint,
  sent_rpe      smallint,
  sent_at       timestamptz,
  -- Dernier envoi manqué : 'scope' (reconnexion nécessaire), 'strava' (sortie
  -- non modifiable), 'quota', 'provider'. Effacé au prochain envoi réussi.
  sync_error    text check (sync_error in ('scope', 'strava', 'quota', 'provider')),
  updated_at    timestamptz not null default now(),
  primary key (user_id, activity_id),
  check (feeling is not null or rpe is not null or note is not null)
);
