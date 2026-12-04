import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import dayjs from 'dayjs';
import { CalendarView } from './Calendar';

// Mocke les hooks
const calData = vi.hoisted(() => ({ events: [] as Array<Record<string, unknown>>, done: [] as string[] }));
vi.mock('@/hooks/useCoach', () => ({
  useTeam: () => ({ data: { athletes: [] }, isLoading: false, error: null }),
  useCalendar: () => ({
    data: {
      events: calData.events,
      activities: [],
      doneEventIds: calData.done,
    },
    isLoading: false,
    error: null,
  }),
  useMe: () => ({ id: 'coach-1', name: 'Coach Test' }),
}));

vi.mock('@/hooks/useCare', () => ({
  useCare: () => ({
    data: {
      days: [
        { weekday: 0, available: true }, // lundi
        { weekday: 1, available: true }, // mardi
        { weekday: 2, available: true }, // mercredi
        { weekday: 3, available: true }, // jeudi
        { weekday: 4, available: true }, // vendredi
        { weekday: 5, available: true }, // samedi
        { weekday: 6, available: true }, // dimanche
      ],
      exceptions: [],
    },
    isLoading: false,
    error: null,
  }),
}));

vi.mock('@/hooks/useCalendarData', () => ({
  useGoals: () => ({ data: { races: [], goals: [] } }),
  useEventMutations: () => ({
    create: { mutateAsync: vi.fn(), isPending: false },
    update: { mutateAsync: vi.fn(), isPending: false },
    remove: { mutateAsync: vi.fn(), isPending: false },
    resync: { mutateAsync: vi.fn(), isPending: false },
  }),
  useSeriesMutations: () => ({
    create: { mutateAsync: vi.fn(), isPending: false },
    update: { mutateAsync: vi.fn(), isPending: false },
    stop: { mutateAsync: vi.fn(), isPending: false },
  }),
}));

describe('CalendarView - vue semaine', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient();
    calData.events = [];
    calData.done = [];
  });
  afterEach(cleanup);

  const renderWeek = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <CalendarView fixed={{ id: 'athlete-1', title: 'Mon Plan' }} account={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it('jour vide : un seul « Ajouter », pas de « + » en plus (maquette C)', () => {
    renderWeek();
    expect(screen.getAllByRole('button', { name: 'Ajouter' })).toHaveLength(7);
    expect(screen.queryAllByRole('button', { name: /^Ajouter le / })).toHaveLength(0);
  });

  it('séance sans structure : durée sous le nom, pas de « / 0 prévue », « + » pour en ajouter une autre', () => {
    // Un autre jour de la semaine qu'aujourd'hui (aujourd'hui, la séance passe dans la carte « Aujourd'hui »).
    const monday = dayjs().subtract((dayjs().day() + 6) % 7, 'day');
    const other = monday.isSame(dayjs(), 'day') ? monday.add(1, 'day') : monday;
    calData.events = [
      { id: 'r1', category: 'WORKOUT', type: 'WeightTraining', start_date_local: `${other.format('YYYY-MM-DD')}T18:30:00`, name: 'Renfo gainage + jambes', description: '3 tours', durationSec: 2700, targetRpe: 6 },
    ];
    renderWeek();
    expect(screen.getByText('45 min · effort 6')).toBeInTheDocument();
    expect(screen.queryByText(/prévue$/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Ajouter le ${other.format('dddd D MMMM')}` })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Ajouter' })).toHaveLength(6);
  });

  it('séance structurée : charge prévue et « durée · charge » sous le nom', () => {
    const today = dayjs().format('YYYY-MM-DD');
    calData.events = [{ id: 's1', category: 'WORKOUT', type: 'Ride', start_date_local: `${today}T00:00:00`, name: 'Seuil', description: '- 60m 100%' }];
    renderWeek();
    expect(screen.getByText('1:00 · charge 100')).toBeInTheDocument();
    expect(screen.getByText(/\/ 100 prévue/)).toBeInTheDocument();
  });

  it('affiche 7 lignes de jour même sans événement', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <CalendarView fixed={{ id: 'athlete-1', title: 'Mon Plan' }} account={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Cherche les jours de la semaine (lu, ma, me, je, ve, sa, di)
    const days = ['lu', 'ma', 'me', 'je', 've', 'sa', 'di'];
    for (const day of days) {
      expect(screen.getByText(day)).toBeInTheDocument();
    }
  });

  it('affiche un bouton Ajouter pour un jour libre sans événement', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <CalendarView fixed={{ id: 'athlete-1', title: 'Mon Plan' }} account={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    // Cherche tous les boutons Ajouter
    const buttons = screen.getAllByRole('button', { name: /Ajouter/i });
    // Il devrait y avoir au moins un bouton "Ajouter" pour un jour sans événement
    expect(buttons.length).toBeGreaterThan(0);
  });

  it('affiche la charge de la semaine', () => {
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <CalendarView fixed={{ id: 'athlete-1', title: 'Mon Plan' }} account={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const chargeElements = screen.getAllByText('Charge de la semaine');
    expect(chargeElements.length).toBeGreaterThan(0);
  });
});

describe('CalendarView - carte « Aujourd’hui » de l’athlète (maquette T)', () => {
  afterEach(cleanup);
  const today = dayjs().format('YYYY-MM-DD');
  const seuil = { id: 's1', category: 'WORKOUT', type: 'Ride', start_date_local: `${today}T00:00:00`, name: 'Seuil 2×20', description: '- 60m 100%', createdBy: 'coach' };
  const bilan = { id: 'm1', category: 'NOTE', kind: 'meeting', start_date_local: `${today}T19:00:00`, name: 'Bilan du bloc' };
  const renderView = (fixed: boolean) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <CalendarView fixed={fixed ? { id: 'athlete-1', title: 'Mon calendrier' } : undefined} account={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it('la séance du jour en tête, avec Reporter / Voir le détail et le débriefing, sans la répéter dans la semaine', () => {
    calData.events = [seuil, bilan];
    calData.done = [];
    renderView(true);
    const card = screen.getByRole('region', { name: 'Aujourd’hui' });
    expect(card).toHaveTextContent('Seuil 2×20');
    expect(card).toHaveTextContent('1:00 · charge 100');
    expect(card).toHaveTextContent('Prévue par ton coach');
    expect(card).toHaveTextContent('19:00 · Bilan du bloc');
    expect(screen.getAllByText('Seuil 2×20')).toHaveLength(1);
    expect(screen.queryByText('Repos habituel')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reporter' }));
    expect(screen.getByText(/tu peux la reporter/)).toBeInTheDocument();
  });

  it('pas de carte quand la séance du jour est faite', () => {
    calData.events = [seuil];
    calData.done = ['s1'];
    renderView(true);
    expect(screen.queryByRole('region', { name: 'Aujourd’hui' })).not.toBeInTheDocument();
    expect(screen.getByText('Seuil 2×20')).toBeInTheDocument();
  });
});
