import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { calendarApi, type EventInput, type EventPatch, type GoalInput, type RestRangeInput, type SeriesInput, type SeriesPatch } from '@/services/calendarApi';

/** Données du calendrier, de la vue « Aujourd'hui » et des objectifs (BFF : routes/calendar.ts). */

export const useTeamToday = (date: string) => useQuery({ queryKey: ['team-today', date], queryFn: () => calendarApi.teamToday(date) });

export const useGoals = (athleteId: string | undefined) =>
  useQuery({ queryKey: ['goals', athleteId], queryFn: () => calendarApi.goals(athleteId!), enabled: Boolean(athleteId) });

/** Toute écriture du calendrier rafraîchit la semaine, l'équipe, le planning d'équipe et la vue du jour. */
export function useEventMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['calendar'] });
    qc.invalidateQueries({ queryKey: ['team'] });
    qc.invalidateQueries({ queryKey: ['team-today'] });
    qc.invalidateQueries({ queryKey: ['team-calendar'] });
    qc.invalidateQueries({ queryKey: ['goals'] });
  };
  const create = useMutation({ mutationFn: (v: { athleteId: string; body: EventInput }) => calendarApi.createEvent(v.athleteId, v.body), onSuccess: refresh });
  const update = useMutation({
    mutationFn: (v: { athleteId: string; eventId: string; body: EventPatch }) => calendarApi.updateEvent(v.athleteId, v.eventId, v.body),
    onSuccess: refresh,
  });
  // Si Intervals.icu refuse, le BFF garde la ligne (en erreur) et répond `ok: false` :
  // c'est un échec pour l'écran, sinon la feuille se ferme et la séance reste en place.
  const remove = useMutation({
    mutationFn: async (v: { athleteId: string; eventId: string }) => {
      const res = await calendarApi.deleteEvent(v.athleteId, v.eventId);
      if (!res.ok) throw new Error(res.error ?? 'Suppression chez Intervals.icu impossible. Réessaie.');
      return res;
    },
    onSettled: refresh,
  });
  const resync = useMutation({ mutationFn: (v: { athleteId: string; eventId: string }) => calendarApi.resyncEvent(v.athleteId, v.eventId), onSuccess: refresh });
  return { create, update, remove, resync };
}

/** Séries récurrentes : créer, modifier « celle-ci et les suivantes », arrêter. */
export function useSeriesMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['calendar'] });
    qc.invalidateQueries({ queryKey: ['series'] });
    qc.invalidateQueries({ queryKey: ['team-today'] });
    qc.invalidateQueries({ queryKey: ['team-calendar'] });
  };
  const create = useMutation({ mutationFn: (v: { athleteId: string; body: SeriesInput }) => calendarApi.createSeries(v.athleteId, v.body), onSettled: refresh });
  const update = useMutation({
    mutationFn: (v: { athleteId: string; seriesId: string; from: string; body: SeriesPatch }) => calendarApi.updateSeries(v.athleteId, v.seriesId, v.from, v.body),
    onSettled: refresh,
  });
  const stop = useMutation({ mutationFn: (v: { athleteId: string; seriesId: string; from: string }) => calendarApi.stopSeries(v.athleteId, v.seriesId, v.from), onSettled: refresh });
  return { create, update, stop };
}

/** Séries en cours de l'équipe (coach). */
export const useTeamSeries = (enabled = true) => useQuery({ queryKey: ['series', 'team'], queryFn: calendarApi.teamSeries, enabled });

/** Repos prescrit sur une période (coach). */
export function useRestRange() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { athleteId: string; body: RestRangeInput }) => calendarApi.restRange(v.athleteId, v.body),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['calendar'] });
      qc.invalidateQueries({ queryKey: ['team-calendar'] });
      qc.invalidateQueries({ queryKey: ['team-today'] });
    },
  });
}

export function useGoalMutations() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['goals'] });
  const create = useMutation({ mutationFn: (v: { athleteId: string; body: GoalInput & { title: string } }) => calendarApi.createGoal(v.athleteId, v.body), onSuccess: refresh });
  const update = useMutation({
    mutationFn: (v: { athleteId: string; goalId: string; body: GoalInput }) => calendarApi.updateGoal(v.athleteId, v.goalId, v.body),
    onSuccess: refresh,
  });
  const remove = useMutation({ mutationFn: (v: { athleteId: string; goalId: string }) => calendarApi.deleteGoal(v.athleteId, v.goalId), onSuccess: refresh });
  return { create, update, remove };
}
