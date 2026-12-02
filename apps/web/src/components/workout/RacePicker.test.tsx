import { describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen } from '@testing-library/react';
import dayjs from 'dayjs';
import { renderWithProviders } from '@/hooks/test-utils';
import { RacePicker } from './RacePicker';

const inSix = dayjs().add(42, 'day').format('YYYY-MM-DD');
vi.mock('@/hooks/useCoach', () => ({ useTeam: () => ({ data: { athletes: [{ id: 'iB', name: 'Hugo' }, { id: 'iC', name: 'Léa' }] }, isLoading: false }) }));
vi.mock('@/hooks/useCalendarData', () => ({
  useGoals: (id?: string) => ({
    data: id === 'iB' ? { races: [{ id: 'r1', name: 'Grand Fond', date: inSix, racePriority: 'A', raceDistanceM: null, raceGoal: null, syncStatus: 'synced' }, { id: 'old', name: 'Passée', date: '2020-01-01', racePriority: 'C', raceDistanceM: null, raceGoal: null, syncStatus: 'synced' }], goals: [] } : { races: [], goals: [] },
    isLoading: false,
  }),
}));
vi.mock('@/components/calendar/RaceBlockSheet', () => ({
  RaceBlockSheet: ({ athleteId, race }: { athleteId: string; race: { name: string } }) => <div role="dialog" aria-label="Bloc">{athleteId} · {race.name}</div>,
}));

describe('RacePicker : « Préparer une course » depuis Programmes', () => {
  it('choisit l’athlète, puis une compétition à venir, et ouvre le bloc', () => {
    renderWithProviders(<RacePicker onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Hugo/ }));
    expect(screen.queryByText(/Passée/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Grand Fond · priorité A/ }));
    expect(screen.getByRole('dialog', { name: 'Bloc' })).toHaveTextContent('iB · Grand Fond');
  });

  it('dit quand l’athlète n’a pas de compétition à venir', () => {
    renderWithProviders(<RacePicker onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Léa/ }));
    expect(screen.getByText(/Aucune compétition à venir/)).toBeInTheDocument();
  });
});
