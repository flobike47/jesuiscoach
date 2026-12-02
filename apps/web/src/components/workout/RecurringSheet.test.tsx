import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/hooks/test-utils';
import { RecurringSheet } from './RecurringSheet';

const createSeries = vi.fn();
vi.mock('@/services/calendarApi', async (orig) => ({
  ...(await orig<typeof import('@/services/calendarApi')>()),
  calendarApi: { createSeries: (athleteId: string, body: unknown) => createSeries(athleteId, body) },
}));
vi.mock('@/hooks/useCoach', () => ({
  useTeam: () => ({
    data: {
      athletes: [
        { id: 'iB', name: 'Hugo' },
        { id: 'iC', name: 'Léa' },
      ],
    },
  }),
  useLibrary: () => ({ data: { folders: [] } }),
  useSavedWorkouts: () => ({ data: { workouts: [{ id: 's1', name: 'Sortie club', sport: 'Ride', description: '- 2h 70%' }] } }),
}));

/** La sortie club, tous les mardis, 3 semaines à partir du lundi 30 novembre, pour Hugo et Léa. */
function fillClubRide() {
  fireEvent.click(screen.getByText('Sortie club'));
  fireEvent.click(screen.getByRole('button', { name: 'mardi' }));
  fireEvent.change(screen.getByLabelText('À partir du'), { target: { value: '2026-11-30' } });
  // 8 semaines par défaut → 3.
  for (let i = 0; i < 5; i++) fireEvent.click(screen.getByRole('button', { name: 'Semaines : moins' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Hugo' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Léa' }));
}

describe('RecurringSheet', () => {
  beforeEach(() => {
    createSeries.mockReset().mockResolvedValue({ series: { id: 's' }, created: 3, skipped: [], errors: [] });
  });

  it('annonce le nombre de séances à créer avant envoi', () => {
    renderWithProviders(<RecurringSheet onClose={() => {}} />);
    fillClubRide();
    expect(screen.getByRole('status')).toHaveTextContent('3 occurrences × 2 athlètes = 6 séances à créer');
    expect(screen.getByText(/De mar\. 1 déc\. à mar\. 15 déc\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Programmer 6 séances' })).toBeEnabled();
  });

  it('crée une série par athlète (retours testeurs : séances récurrentes liées)', async () => {
    renderWithProviders(<RecurringSheet onClose={() => {}} />);
    fillClubRide();
    fireEvent.click(screen.getByRole('button', { name: 'Programmer 6 séances' }));
    await waitFor(() => expect(createSeries).toHaveBeenCalledTimes(2));
    const body = { kind: 'workout', sport: 'Ride', name: 'Sortie club', description: '- 2h 70%', weekdays: [1], startDay: '2026-11-30', weeks: 3 };
    expect(createSeries).toHaveBeenNthCalledWith(1, 'iB', body);
    expect(createSeries).toHaveBeenNthCalledWith(2, 'iC', body);
    expect(await screen.findByText('6 séances créées.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Séances programmées' })).toBeDisabled();
  });

  it('dit quels jours ont été sautés', async () => {
    createSeries.mockResolvedValueOnce({ series: { id: 's' }, created: 2, skipped: [{ day: '2026-12-08', reason: 'repos prescrit' }], errors: [] });
    renderWithProviders(<RecurringSheet onClose={() => {}} />);
    fillClubRide();
    fireEvent.click(screen.getByRole('button', { name: 'Programmer 6 séances' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Hugo : mar. 8 déc. sauté (repos prescrit)');
  });

  it('bloque un envoi au-delà de 120 séances', () => {
    renderWithProviders(<RecurringSheet onClose={() => {}} />);
    fireEvent.click(screen.getByText('Sortie club'));
    for (const day of ['lundi', 'mercredi', 'vendredi']) fireEvent.click(screen.getByRole('button', { name: day }));
    fireEvent.change(screen.getByLabelText('À partir du'), { target: { value: '2026-11-30' } });
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole('button', { name: 'Semaines : plus' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hugo' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Léa' }));
    // 3 jours × 12 semaines = 36 occurrences × 2 athlètes = 72 : passe.
    expect(screen.getByRole('button', { name: 'Programmer 72 séances' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'mardi' }));
    fireEvent.click(screen.getByRole('button', { name: 'jeudi' }));
    // 5 jours × 12 semaines = 60 occurrences : plus de 40 par envoi.
    expect(screen.getByRole('alert')).toHaveTextContent('60 séances : 40 au plus par envoi.');
    expect(screen.getByRole('button', { name: 'Programmer 120 séances' })).toBeDisabled();
  });
});
