import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { ActivityView, PlanWorkout, Sport } from '@/types';

/** Données du coach (via le BFF, jamais d'appel direct à Intervals.icu). */

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: api.me, staleTime: 5 * 60_000 });

export const useTeam = (enabled = true) => useQuery({ queryKey: ['team'], queryFn: api.team, enabled });

export const useFeed = () => useQuery({ queryKey: ['feed'], queryFn: api.feed });

export const useAthleteOverview = (id: string | undefined) =>
  useQuery({ queryKey: ['athlete', id], queryFn: () => api.athleteOverview(id!), enabled: Boolean(id) });

/** Onglet Récupération : la wellness change au plus quelques fois par jour (cache BFF de 30 min). */
export const useForme = (id: string | undefined) =>
  useQuery({ queryKey: ['forme', id], queryFn: () => api.forme(id!), enabled: Boolean(id), staleTime: 10 * 60_000 });

/** Tableaux de bord avancés : données lentes à changer, gardées 10 min. */
export const usePower = (id: string | undefined) =>
  useQuery({ queryKey: ['power', id], queryFn: () => api.power(id!), enabled: Boolean(id), staleTime: 10 * 60_000 });

export const useZones = (id: string | undefined) =>
  useQuery({ queryKey: ['zones', id], queryFn: () => api.zones(id!), enabled: Boolean(id), staleTime: 10 * 60_000 });

/** Une sortie terminée ne change plus : pas de relecture automatique. */
/** Clé du détail d'une sortie (lecture et mise à jour du ressenti). */
const activityKey = (id: string | undefined, activityId: string | undefined) => ['activity', id, activityId] as const;

export const useActivityDetail = (id: string | undefined, activityId: string | undefined) =>
  useQuery({
    queryKey: activityKey(id, activityId),
    queryFn: () => api.activity(id!, activityId!),
    enabled: Boolean(id && activityId),
    staleTime: Infinity,
  });

export const useCalendar = (id: string | undefined, from: string, to: string) =>
  useQuery({ queryKey: ['calendar', id, from, to], queryFn: () => api.calendar(id!, from, to), enabled: Boolean(id) });

export function useAssignWorkout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.assignWorkout,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['calendar'] });
      qc.invalidateQueries({ queryKey: ['team'] });
    },
  });
}

/* ---------- Planification ---------- */

/** Bibliothèque Intervals.icu du coach (déjà en cache 30 min côté serveur). */
export const useLibrary = () => useQuery({ queryKey: ['library'], queryFn: api.library, staleTime: 10 * 60_000 });

/* ---------- Mes séances (enregistrées sans envoi) ---------- */

export const useSavedWorkouts = () => useQuery({ queryKey: ['saved-workouts'], queryFn: api.savedWorkouts });

/** Crée (sans id) ou met à jour (avec id) une séance enregistrée. */
export function useSaveWorkout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id?: string; name: string; sport: Sport; description: string }) =>
      id ? api.updateSavedWorkout(id, body) : api.createSavedWorkout(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['saved-workouts'] }),
  });
}

export function useDeleteSavedWorkout() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.deleteSavedWorkout, onSuccess: () => qc.invalidateQueries({ queryKey: ['saved-workouts'] }) });
}

export function useToggleFavorite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; favorite: boolean }) => api.setSavedFavorite(v.id, v.favorite),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['saved-workouts'] }),
  });
}

export function useMarkUsed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; count: number }) => api.markSavedUsed(v.id, v.count),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['saved-workouts'] }),
  });
}

export const usePlans = () => useQuery({ queryKey: ['plans'], queryFn: api.plans });

export function useSavePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id?: string; name: string; workouts: PlanWorkout[] }) =>
      v.id ? api.updatePlan(v.id, { name: v.name, workouts: v.workouts }) : api.createPlan({ name: v.name, workouts: v.workouts }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['plans'] }),
  });
}

export function useDeletePlan() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.deletePlan, onSuccess: () => qc.invalidateQueries({ queryKey: ['plans'] }) });
}

export function useApplyPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; athleteIds: string[]; startDate: string }) => api.applyPlan(v.id, { athleteIds: v.athleteIds, startDate: v.startDate }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['calendar'] });
      qc.invalidateQueries({ queryKey: ['team'] });
    },
  });
}

/** Déplacer / supprimer une séance prévue : le calendrier et l'équipe sont relus. */
export function useEditEvent() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['calendar'] });
    qc.invalidateQueries({ queryKey: ['team'] });
  };
  const move = useMutation({
    mutationFn: (v: { athleteId: string; eventId: string; date: string }) => api.moveEvent(v.athleteId, v.eventId, v.date),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (v: { athleteId: string; eventId: string }) => api.deleteEvent(v.athleteId, v.eventId),
    onSuccess: refresh,
  });
  return { move, remove };
}

/* ---------- Parcours athlète ---------- */

export const useToday = () => useQuery({ queryKey: ['today'], queryFn: api.today });

/** Ressenti de l'athlète connecté sur une de ses sorties : le détail affiché est mis à jour sans relecture. */
export function useSaveActivityFeedback(athleteId: string | undefined, activityId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { feeling: number | null; rpe: number | null; note: string | null }) => api.saveActivityFeedback(activityId!, body),
    onSuccess: ({ feedback }) => {
      qc.setQueryData<ActivityView>(activityKey(athleteId, activityId), (old) => (old ? { ...old, feedback } : old));
      // Pastilles des listes du coach et de la fiche athlète.
      void qc.invalidateQueries({ queryKey: ['feed'] });
      void qc.invalidateQueries({ queryKey: ['athlete', athleteId] });
    },
  });
}

/** Ressenti du matin : relu par « Aujourd'hui » et par l'onglet Récupération (le conseil en dépend). */
export function useSaveMorning() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.saveMorning,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['today'] });
      void qc.invalidateQueries({ queryKey: ['forme'] });
    },
  });
}

export function useSaveCheckin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.saveCheckin,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['today'] }),
  });
}
