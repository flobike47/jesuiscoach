import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';
import { renderPage } from '@/hooks/test-utils';
import type { AppEvent } from '@/services/calendarApi';
import { EditEventSheet, NewEventSheet } from './EventSheets';
import { CalendarView } from '@/pages/Calendar';

const { create, update, calendar } = vi.hoisted(() => ({
  create: vi.fn(async () => ({ event: {} })),
  update: vi.fn(async () => ({ event: {} })),
  calendar: { events: [] as AppEvent[] },
}));

vi.mock('@/hooks/useCalendarData', () => ({
  useGoals: () => ({ data: { races: [], goals: [] } }),
  useEventMutations: () => ({
    create: { mutateAsync: create, isPending: false },
    update: { mutateAsync: update, isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
    resync: { mutateAsync: vi.fn(), isPending: false },
  }),
}));
vi.mock('@/hooks/useCoach', () => ({
  useTeam: () => ({ data: { athletes: [{ id: 'a1', name: 'Léa' }] }, isLoading: false, error: null }),
  useCalendar: () => ({ data: { events: calendar.events, activities: [], doneEventIds: [] }, isLoading: false, error: null }),
  useMe: () => ({ data: { id: 'coach-1', name: 'Coach Test', role: 'coach' } }),
  useSavedWorkouts: () => ({ data: { workouts: [] } }),
}));
vi.mock('@/hooks/useCare', () => ({ useCare: () => ({ data: { days: [], exceptions: [] } }) }));

const today = dayjs().format('YYYY-MM-DD');

beforeEach(() => {
  create.mockClear();
  update.mockClear();
  calendar.events = [];
});

describe('NewEventSheet : séances personnalisées (retours testeurs)', () => {
  it('crée une renfo : durée, effort visé, consignes et heure, sans éditeur de paliers', async () => {
    renderPage(<NewEventSheet athleteId="a1" weekStart={dayjs()} defaultDay={dayjs()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Renfo' }));
    expect(screen.queryByLabelText("Mode d'édition")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Gainage' } });
    fireEvent.change(screen.getByLabelText('Heure (facultative)'), { target: { value: '18:30' } });
    fireEvent.click(screen.getByRole('radio', { name: '6, soutenu' }));
    fireEvent.change(screen.getByLabelText('Consignes de la séance'), { target: { value: '3 tours : squat × 12' } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({
      athleteId: 'a1',
      body: expect.objectContaining({ kind: 'workout', sport: 'Strength', name: 'Gainage', startTime: '18:30', targetRpe: 6, description: '3 tours : squat × 12', date: today }),
    });
  });

  it('crée un débriefing (sans sport) avec son heure', async () => {
    renderPage(<NewEventSheet athleteId="a1" weekStart={dayjs()} defaultDay={dayjs()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Débriefing' }));
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Bilan du bloc' } });
    fireEvent.change(screen.getByLabelText('Heure (facultative)'), { target: { value: '19:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    const body = (create.mock.calls[0] as unknown as [{ body: Record<string, unknown> }])[0].body;
    expect(body).toMatchObject({ kind: 'meeting', name: 'Bilan du bloc', startTime: '19:00' });
    expect(body.sport).toBeUndefined();
  });
});

describe('EditEventSheet : séance libre', () => {
  it('modifie la durée d’une renfo et n’envoie que ce qui a changé', async () => {
    const event: AppEvent = { id: '777', kind: 'workout', category: 'WORKOUT', type: 'Strength', name: 'Renfo', durationSec: 2700, targetRpe: 6, start_date_local: `${today}T18:00:00`, startTime: '18:00' };
    renderPage(<EditEventSheet athleteId="a1" event={event} weekStart={dayjs()} onClose={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'Renfo' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: '8, difficile' }));
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith({ athleteId: 'a1', eventId: '777', body: { targetRpe: 8 } });
  });
});

describe('CalendarView : plusieurs types dans la journée', () => {
  it('affiche la renfo avec sa durée et le débriefing avec son heure', () => {
    calendar.events = [
      { id: 's1', kind: 'workout', category: 'WORKOUT', type: 'Strength', name: 'Renfo gainage', durationSec: 2700, targetRpe: 6, start_date_local: `${today}T18:30:00`, startTime: '18:30' },
      { id: 'm1', kind: 'meeting', category: 'NOTE', name: 'Bilan du bloc', start_date_local: `${today}T19:00:00`, startTime: '19:00' },
    ];
    renderPage(<CalendarView />);
    expect(screen.getByText('Renfo gainage')).toBeInTheDocument();
    expect(screen.getByText('45 min · effort 6')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Débriefing Bilan du bloc à 19:00 : ouvrir' })).toBeInTheDocument();
  });
});

describe('plusieurs séances par jour (retours testeurs)', () => {
  it('« Enregistrer et en ajouter une autre » garde la feuille ouverte, même jour, champs vidés', async () => {
    const onClose = vi.fn();
    renderPage(<NewEventSheet athleteId="a1" weekStart={dayjs()} defaultDay={dayjs()} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Matin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer et en ajouter une autre' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(onClose).not.toHaveBeenCalled();
    expect(await screen.findByRole('status')).toHaveTextContent('« Matin » ajoutée');
    expect(screen.getByLabelText('Nom')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Soir' } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create).toHaveBeenLastCalledWith({ athleteId: 'a1', body: expect.objectContaining({ name: 'Soir', date: today }) });
    expect(onClose).toHaveBeenCalled();
  });

  it('propose « + » sur un jour qui a déjà une séance, et range la journée par heure', () => {
    calendar.events = [
      { id: 'e2', kind: 'workout', category: 'WORKOUT', type: 'Ride', name: 'Soir', start_date_local: `${today}T18:00:00`, startTime: '18:00' },
      { id: 'e1', kind: 'workout', category: 'WORKOUT', type: 'Ride', name: 'Matin', start_date_local: `${today}T07:00:00`, startTime: '07:00' },
    ];
    renderPage(<CalendarView />);
    const names = screen.getAllByRole('button', { name: /^(Matin|Soir) : ouvrir$/ }).map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Matin : ouvrir', 'Soir : ouvrir']);
    fireEvent.click(screen.getByRole('button', { name: `Ajouter le ${dayjs().format('dddd D MMMM')}` }));
    expect(screen.getByRole('dialog', { name: /Ajouter/ })).toBeInTheDocument();
  });
});
