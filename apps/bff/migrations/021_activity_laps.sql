-- ============================================================================
-- Tours (laps) d'une sortie, lus dans son fichier d'origine (.fit)
-- ============================================================================
-- Les séries d'une séance structurée (Garmin, Coros, MyWhoosh, Zwift…) sont
-- les tours écrits par le compteur, comme les affiche Strava. Le fichier
-- d'origine est téléchargé une fois (à la première ouverture du détail), lu en
-- mémoire puis jeté : seules les moyennes de chaque tour sont gardées ici
-- (début, durées, distance, puissance, cardio, cadence, vitesse, intensité,
-- déclencheur, étape de séance), jamais de position GPS.
-- ============================================================================

alter table activities
  add column laps        jsonb,
  -- missing : pas encore lu (ou en échec passager) ; stored : tours lus ;
  -- none : pas de fichier FIT lisible (TCX, GPX, fichier absent…).
  add column laps_status text not null default 'missing' check (laps_status in ('missing', 'stored', 'none'));
