-- ============================================================================
-- Conditions d'utilisation acceptées et accord pour les données de santé.
--
-- terms_acceptances : une ligne par version acceptée (historique, preuve de
-- ce qui a été accepté et quand). La version courante est une constante du
-- BFF (src/terms.ts) : une nouvelle version est redemandée à tous.
-- Aucun compte existant n'est marqué : chacun accepte une fois.
--
-- data_sharing.health_consent_at : non nul = l'athlète autorise l'app à
-- enregistrer ses blessures et limitations (saisies par lui ou son coach),
-- depuis cette date. Nul = pas d'enregistrement possible ; retirer l'accord
-- efface les blessures (src/db/sharingRepo.ts, une transaction).
-- Colonne nullable sans défaut : rétrocompatible.
--
-- Pas de RLS : isolation dans src/db/repo.ts et src/db/sharingRepo.ts
-- (toujours filtrées par user_id).
-- ============================================================================

create table terms_acceptances (
  user_id      uuid not null references users(id) on delete cascade,
  version      text not null check (length(version) between 1 and 20),
  accepted_at  timestamptz not null default now(),
  primary key (user_id, version)
);

alter table data_sharing add column health_consent_at timestamptz;
