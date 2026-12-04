import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import dayjs from 'dayjs';
import { CalendarView } from './Calendar';

// Mocke les hooks
const calData = vi.hoisted(() => ({ events: [] as Array<Record<string, unknown>> }));
vi.mock('@/hooks/useCoach', () => ({
  useTeam: () => ({ data: { athletes: [] }, isLoading: false, error: null }),
  useCalendar: () => ({
    data: {
      events: calData.events,
      activities: [],
      doneEventIds: [],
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
    const today = dayjs().format('YYYY-MM-DD');
    calData.events = [
      { id: 'r1', category: 'WORKOUT', type: 'WeightTraining', start_date_local: `${today}T18:30:00`, name: 'Renfo gainage + jambes', description: '3 tours', durationSec: 2700, targetRpe: 6 },
    ];
    renderWeek();
    expect(screen.getByText('45 min · effort 6')).toBeInTheDocument();
    expect(screen.queryByText(/prévue$/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Ajouter le ${dayjs().format('dddd D MMMM')}` })).toBeInTheDocument();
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
