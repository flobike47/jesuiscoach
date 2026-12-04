import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';
import { renderPage } from '@/hooks/test-utils';
import type { AppEvent } from '@/services/calendarApi';
import { EditEventSheet, NewEventSheet } from './EventSheets';
import { CalendarView } from '@/pages/Calendar';

const { create, update, calendar, seriesCreate, seriesUpdate } = vi.hoisted(() => ({
  create: vi.fn(async () => ({ event: {} })),
  update: vi.fn(async () => ({ event: {} })),
  seriesCreate: vi.fn(async () => ({ series: { id: 's1' }, created: 4, skipped: [], errors: [] })),
  seriesUpdate: vi.fn(async () => ({ updated: 3, errors: [] })),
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
  useSeriesMutations: () => ({
    create: { mutateAsync: seriesCreate, isPending: false },
    update: { mutateAsync: seriesUpdate, isPending: false },
    stop: { mutateAsync: vi.fn(), isPending: false },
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
  seriesCreate.mockClear();
  seriesUpdate.mockClear();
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
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({
      athleteId: 'a1',
      body: expect.objectContaining({ kind: 'workout', sport: 'Strength', name: 'Gainage', startTime: '18:30', targetRpe: 6, description: '3 tours : squat × 12', date: today }),
    });
  });

  it('renfo : 45 min proposées (maquette P), modifiables', async () => {
    renderPage(<NewEventSheet athleteId="a1" weekStart={dayjs()} defaultDay={dayjs()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Renfo' }));
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Gainage' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith({ athleteId: 'a1', body: expect.objectContaining({ sport: 'Strength', durationSec: 2700 }) });
  });

  it('« Pour Léa · date · changer » : le choix du jour s’ouvre à la demande (maquette O)', async () => {
    renderPage(<NewEventSheet athleteId="a1" athleteName="Léa" weekStart={dayjs()} defaultDay={dayjs()} onClose={vi.fn()} />);
    expect(screen.getByText('Léa')).toBeInTheDocument();
    expect(screen.getByText(dayjs().format('dddd D MMMM'))).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Jour de la semaine' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'changer' }));
    const other = dayjs().add(1, 'day');
    fireEvent.change(screen.getByLabelText('Autre date'), { target: { value: other.format('YYYY-MM-DD') } });
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Seuil' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ athleteId: 'a1', body: expect.objectContaining({ date: other.format('YYYY-MM-DD') }) }));
  });

  it('crée un débriefing (sans sport) avec son heure', async () => {
    renderPage(<NewEventSheet athleteId="a1" weekStart={dayjs()} defaultDay={dayjs()} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Débriefing' }));
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Bilan du bloc' } });
    fireEvent.change(screen.getByLabelText('Heure (facultative)'), { target: { value: '19:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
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

describe('NewEventSheet : durée totale pendant la construction (retours testeurs)', () => {
  it('affiche la durée totale et la Charge, recalculées à chaque modification', () => {
    renderPage(<NewEventSheet athleteId="a1" weekStart={dayjs()} defaultDay={dayjs()} onClose={vi.fn()} />);
    expect(screen.queryByText('Durée totale')).not.toBeInTheDocument();
    fireEvent.pointerDown(screen.getByRole('tab', { name: 'Texte' }));
    fireEvent.change(screen.getByLabelText('Structure de la séance'), { target: { value: '- 15m 60%\n- 30m 75%' } });
    expect(screen.getByText('Durée totale').parentElement).toHaveTextContent(/45 min · Charge \d+/);
    fireEvent.change(screen.getByLabelText('Structure de la séance'), { target: { value: '- 15m 60%\n- 1h 75%' } });
    expect(screen.getByText('Durée totale').parentElement).toHaveTextContent(/1 h 15 · Charge \d+/);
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
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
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
    expect(screen.getByRole('dialog', { name: 'Nouvelle séance' })).toBeInTheDocument();
  });
});

describe('séances récurrentes (retours testeurs)', () => {
  it('« Répéter » crée une série : jours de la semaine et nombre de semaines', async () => {
    const onClose = vi.fn();
    renderPage(<NewEventSheet athleteId="a1" weekStart={dayjs()} defaultDay={dayjs()} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Sweet spot' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Répéter' }));
    const wd = (dayjs().day() + 6) % 7;
    expect(screen.getAllByRole('button', { pressed: true }).length).toBeGreaterThan(0);
    // 4 semaines, un jour par semaine : le bouton annonce les 4 séances.
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter 4 séances' }));
    await waitFor(() => expect(seriesCreate).toHaveBeenCalled());
    expect(create).not.toHaveBeenCalled();
    expect(seriesCreate).toHaveBeenCalledWith({ athleteId: 'a1', body: expect.objectContaining({ kind: 'workout', sport: 'Ride', name: 'Sweet spot', weekdays: [wd], startDay: today, weeks: 4 }) });
    expect(onClose).toHaveBeenCalled();
  });

  it('modifier une séance d’une série demande la portée ; « celle-ci et les suivantes » modifie la série', async () => {
    const event: AppEvent = { id: 'e1', kind: 'workout', category: 'WORKOUT', type: 'Strength', name: 'Renfo', seriesId: 's1', durationSec: 1800, start_date_local: `${today}T00:00:00` };
    renderPage(<EditEventSheet athleteId="a1" event={event} weekStart={dayjs()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Nom de la séance'), { target: { value: 'Renfo haut du corps' } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Celle-ci et les suivantes' }));
    await waitFor(() => expect(seriesUpdate).toHaveBeenCalled());
    expect(seriesUpdate).toHaveBeenCalledWith({ athleteId: 'a1', seriesId: 's1', from: today, body: { name: 'Renfo haut du corps' } });
    expect(update).not.toHaveBeenCalled();
  });

  it('« Cette séance seulement » ne modifie que l’occurrence', async () => {
    const event: AppEvent = { id: 'e1', kind: 'workout', category: 'WORKOUT', type: 'Strength', name: 'Renfo', seriesId: 's1', start_date_local: `${today}T00:00:00` };
    renderPage(<EditEventSheet athleteId="a1" event={event} weekStart={dayjs()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Nom de la séance'), { target: { value: 'Exception' } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cette séance seulement' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ athleteId: 'a1', eventId: 'e1', body: { name: 'Exception' } }));
    expect(seriesUpdate).not.toHaveBeenCalled();
  });
});

describe('athlète : séance prévue par son coach (retours testeurs)', () => {
  it('se reporte, mais ne se modifie ni ne se supprime', async () => {
    const event: AppEvent = { id: 'e9', kind: 'workout', category: 'WORKOUT', type: 'Ride', name: 'Seuil 2×20', createdBy: 'coach', description: '- 20m 95%', start_date_local: `${today}T00:00:00` };
    renderPage(<EditEventSheet athleteId="a1" event={event} weekStart={dayjs()} onClose={vi.fn()} locked />);
    expect(screen.getByText(/Prévue par ton coach/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Nom de la séance')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Supprimer/ })).not.toBeInTheDocument();
    const other = dayjs().add(1, 'day');
    fireEvent.change(screen.getByLabelText('Autre date'), { target: { value: other.format('YYYY-MM-DD') } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ athleteId: 'a1', eventId: 'e9', body: { date: other.format('YYYY-MM-DD') } }));
  });
});
