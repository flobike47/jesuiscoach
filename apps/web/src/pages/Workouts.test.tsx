import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import dayjs from 'dayjs';
import Workouts from './Workouts';

// Deux athlètes du groupe « Route », sans aucune séance de qualité sur les 20 jours lus.
const calendar = vi.hoisted(() => ({ athletes: [] as unknown[] }));
calendar.athletes = ['a', 'b'].map((id) => ({
  id,
  name: id,
  ftp: 250,
  form: 0,
  groupIds: ['r'],
  error: null,
  load: { planned: 0, done: 0, usual: null },
  days: Array.from({ length: 20 }, (_, i) => ({
    date: dayjs().subtract(13, 'day').add(i, 'day').format('YYYY-MM-DD'),
    availability: null,
    races: [],
    activities: [],
    workouts: [],
  })),
}));

const savedList = vi.hoisted(() => ({ workouts: [] as unknown[] }));
vi.mock('@/hooks/useCoach', () => ({
  useMe: () => ({ data: { role: 'coach', name: 'Coach' } }),
  useLibrary: () => ({ data: { folders: [] }, isError: false }),
  usePlans: () => ({ data: { plans: [] } }),
  useSavedWorkouts: () => ({ data: { workouts: savedList.workouts } }),
  useToggleFavorite: () => ({ mutate: vi.fn() }),
}));
const series = vi.hoisted(() => ({ stop: vi.fn(async () => ({ removed: 3, errors: [] })) }));
vi.mock('@/hooks/useCalendarData', () => ({
  useTeamSeries: () => ({
    data: { series: [{ id: 's1', athleteId: 'a', athleteName: 'Hugo', kind: 'workout', sport: 'Strength', name: 'Renfo gainage', weekdays: [1, 3], startDay: '2026-12-01', endDay: '2026-12-24', startTime: '18:30', remaining: 3, createdBy: 'coach', stoppedAt: null }] },
    isLoading: false,
  }),
  useSeriesMutations: () => ({ stop: { mutateAsync: series.stop, isPending: false } }),
}));
vi.mock('@/hooks/useTeamPlanning', () => ({
  useTeamCalendar: () => ({ data: { athletes: calendar.athletes } }),
  useGroups: () => ({ data: { groups: [{ id: 'r', name: 'Route', athleteIds: ['a', 'b'] }] } }),
}));
// La feuille de création est testée à part : on ne regarde ici que ce qu'elle reçoit.
vi.mock('@/components/workout/WorkoutComposer', () => ({
  WorkoutComposer: ({
    draft,
    inline,
    onClose,
    onSaved,
  }: {
    draft: { name: string; assign?: boolean; athleteIds?: string[]; description: string };
    inline?: boolean;
    onClose: () => void;
    onSaved?: (w: { id: string; sport: string; updated: boolean }) => void;
  }) => (
    <div role={inline ? 'region' : 'dialog'} aria-label={draft.name}>
      {draft.assign ? 'attribuer' : 'séance'} · {(draft.athleteIds ?? []).join(',')} · {draft.description}
      <button
        type="button"
        onClick={() => {
          onSaved?.({ id: 'w1', sport: 'Run', updated: false });
          onClose();
        }}
      >
        simuler l’enregistrement
      </button>
    </div>
  ),
}));
// Grand écran ou téléphone, au choix du test.
const screenSize = vi.hoisted(() => ({ wide: false }));
vi.mock('@/lib/mediaQuery', async (orig) => ({ ...(await orig<typeof import('@/lib/mediaQuery')>()), useWide: () => screenSize.wide }));
vi.mock('@/components/workout/FromActivitySheet', () => ({
  FromActivitySheet: ({ onPick }: { onPick: (d: { name: string; description: string }) => void }) => (
    <button type="button" onClick={() => onPick({ name: 'Seuil du mardi (reprise)', description: '- 12m 92%' })}>
      choisir la sortie
    </button>
  ),
}));

afterEach(cleanup);

const renderPage = () =>
  render(
    <MemoryRouter>
      <Workouts />
    </MemoryRouter>,
  );

describe('Workouts', () => {
  it('suggère la qualité délaissée et ouvre l’attribution avec le groupe déjà coché', () => {
    renderPage();
    const message = screen.getByText(/^Le groupe Route n’a pas fait de séance de seuil depuis plus de \d+ jours\.$/);
    // Chaque ligne de la bibliothèque a aussi son action « Planifier » : on vise celle de la carte suggérée.
    fireEvent.click(within(message.closest('.card') as HTMLElement).getByRole('button', { name: 'Planifier' }));
    expect(screen.getByRole('dialog', { name: 'Seuil 3×10' })).toHaveTextContent('attribuer · a,b ·');
  });

  it('« D’une sortie » ouvre la séance reprise dans la feuille de création', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: /D’une sortie/ }));
    fireEvent.click(screen.getByRole('button', { name: 'choisir la sortie' }));
    expect(screen.getByRole('dialog', { name: 'Seuil du mardi (reprise)' })).toHaveTextContent('séance · · - 12m 92%');
  });
});

describe('Workouts : onglet Récurrences (retours testeurs)', () => {
  afterEach(cleanup);

  it('liste les séries en cours de l’équipe et les arrête après confirmation', async () => {
    render(
      <MemoryRouter initialEntries={['/seances?onglet=recurrences']}>
        <Workouts />
      </MemoryRouter>,
    );
    expect(screen.getByRole('tab', { name: 'Récurrences' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Renfo gainage')).toBeInTheDocument();
    expect(screen.getByText(/^Renfo · mar\., jeu\. · 18:30 · jusqu’au 24 .* · 3 à venir$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }));
    expect(series.stop).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    expect(series.stop).toHaveBeenCalledWith({ athleteId: 'a', seriesId: 's1', from: dayjs().format('YYYY-MM-DD') });
  });

  it('montre les programmes dans leur onglet', () => {
    render(
      <MemoryRouter initialEntries={['/seances?onglet=programmes']}>
        <Workouts />
      </MemoryRouter>,
    );
    expect(screen.getByText('Créer un programme')).toBeInTheDocument();
    expect(screen.queryByLabelText('Rechercher une séance')).not.toBeInTheDocument();
  });
});

describe('Workouts sur grand écran (maquette Y)', () => {
  afterEach(() => {
    cleanup();
    screenSize.wide = false;
  });

  it('ouvre l’éditeur à droite de la bibliothèque, dans la page', () => {
    screenSize.wide = true;
    render(
      <MemoryRouter>
        <Workouts />
      </MemoryRouter>,
    );
    expect(screen.getByText('Choisis une séance')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /En une ligne/ }));
    expect(screen.getByRole('region', { name: 'Nouvelle séance' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Enregistrer ferme l’éditeur et signale la séance dans la liste, sur son sport', () => {
    screenSize.wide = true;
    savedList.workouts = [{ id: 'w1', name: 'Fractionné 10×400', sport: 'Run', description: '- 10m 70% Pace', favorite: false, sentCount: 0 }];
    render(
      <MemoryRouter>
        <Workouts />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: /En une ligne/ }));
    fireEvent.click(screen.getByRole('button', { name: 'simuler l’enregistrement' }));
    expect(screen.queryByRole('region', { name: 'Nouvelle séance' })).not.toBeInTheDocument();
    expect(screen.getByText('Choisis une séance')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Course' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Fractionné 10×400').closest('[data-saved-id]')).toHaveClass('just-saved');
    expect(screen.getByRole('status')).toHaveTextContent('Séance enregistrée dans « Mes séances ».');
    savedList.workouts = [];
  });
});
