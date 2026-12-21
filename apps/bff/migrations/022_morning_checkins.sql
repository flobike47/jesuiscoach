-- ============================================================================
-- Ressenti du matin (onglet Récupération et écran « Aujourd'hui »)
-- ============================================================================
-- Un ressenti par athlète et par jour (le dernier saisi remplace le
-- précédent), visible par l'athlète et ses coachs. Échelles de 1 à 4, de la
-- meilleure à la moins bonne valeur (mêmes échelles que les champs wellness
-- d'Intervals.icu, sans dépendre de lui : rien n'y est envoyé).
--
-- Stress, humeur, fatigue : données de santé. Une ligne ne peut être
-- enregistrée qu'avec l'accord santé de l'athlète (vérifié dans la requête
-- d'écriture, src/db/morningRepo.ts) ; retirer l'accord efface toutes ses
-- lignes (src/db/sharingRepo.ts, même transaction). Pas de RLS : requêtes
-- toujours filtrées par user_id.
-- ============================================================================

create table morning_checkins (
  user_id     uuid not null references users(id) on delete cascade,
  day         date not null,
  -- 1 = fraîches … 4 = très lourdes
  soreness    smallint check (soreness between 1 and 4),
  -- 1 = reposé … 4 = épuisé
  fatigue     smallint check (fatigue between 1 and 4),
  -- 1 = calme … 4 = très élevé
  stress      smallint check (stress between 1 and 4),
  -- 1 = super … 4 = mauvaise
  mood        smallint check (mood between 1 and 4),
  -- 1 = à fond … 4 = aucune
  motivation  smallint check (motivation between 1 and 4),
  note        text check (length(note) <= 500),
  updated_at  timestamptz not null default now(),
  primary key (user_id, day),
  check (soreness is not null or fatigue is not null or stress is not null or mood is not null or motivation is not null)
);
