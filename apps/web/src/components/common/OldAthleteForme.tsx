import { Navigate, useParams } from 'react-router-dom';

/**
 * Ancienne adresse de l'onglet vu par le coach (`/athletes/:id/forme`, liens
 * des notifications déjà envoyées) → `/athletes/:id/recuperation`.
 */
export function OldAthleteForme() {
  const { id = '' } = useParams();
  return <Navigate to={`/athletes/${encodeURIComponent(id)}/recuperation`} replace />;
}
