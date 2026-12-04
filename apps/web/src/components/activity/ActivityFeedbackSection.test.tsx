import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ActivityFeedback } from '@/types';
import { ActivityFeedbackSection } from './ActivityFeedbackSection';

const mutation = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
vi.mock('@/hooks/useCoach', () => ({ useSaveActivityFeedback: () => mutation }));

afterEach(() => {
  cleanup();
  mutation.mutateAsync.mockReset();
});

const saved = (over: Partial<ActivityFeedback> = {}): ActivityFeedback => ({ feeling: 4, rpe: 7, note: 'Jambes lourdes', sync: 'sent', source: 'app', ...over });
const mine = (feedback: ActivityFeedback | null) =>
  render(<ActivityFeedbackSection athleteId="iB" activityId="a1" feedback={feedback} editable />);

describe('ressenti sur sa sortie (athlète)', () => {
  it('saisi puis enregistré : ressenti, effort et note', async () => {
    mutation.mutateAsync.mockResolvedValue({ feedback: saved() });
    const { rerender } = mine(null);
    fireEvent.pointerDown(screen.getByRole('radio', { name: 'Bien' }));
    fireEvent.pointerDown(screen.getByRole('radio', { name: '7' }));
    fireEvent.click(screen.getByText('Ajouter un mot'));
    fireEvent.change(screen.getByLabelText('Un mot pour ton coach'), { target: { value: '  Jambes lourdes ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith({ feeling: 4, rpe: 7, note: 'Jambes lourdes' }));
    // Le détail reçoit le ressenti enregistré : plus rien à enregistrer, l'état de l'envoi s'affiche.
    rerender(<ActivityFeedbackSection athleteId="iB" activityId="a1" feedback={saved()} editable />);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Enregistrer' })).not.toBeInTheDocument());
    expect(screen.getByText(/aussi sur ta sortie Intervals.icu/)).toBeInTheDocument();
  });

  it('effort seul accepté ; rien du tout refusé', async () => {
    mine(null);
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choisis ton ressenti, ton effort ou écris un mot.');
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole('radio', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(mutation.mutateAsync).toHaveBeenCalledWith({ feeling: null, rpe: 5, note: null }));
  });

  it('déjà enregistré : pas de bouton tant que rien ne change, et l’état de l’envoi à Intervals.icu', () => {
    mine(saved({ sync: 'reconnect' }));
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).not.toBeInTheDocument();
    expect(screen.getByText(/déconnecte-toi puis reconnecte-toi/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Bien' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.pointerDown(screen.getByRole('radio', { name: 'En forme' }));
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument();
  });

  it('repris de la sortie Intervals.icu : pré-rempli, à enregistrer', () => {
    mine(saved({ note: null, source: 'intervals' }));
    expect(screen.getByText('Repris de ta sortie Intervals.icu.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument();
  });
});

describe('ressenti de l’athlète (coach, lecture seule)', () => {
  const coach = (feedback: ActivityFeedback | null) =>
    render(<ActivityFeedbackSection athleteId="iB" activityId="a1" feedback={feedback} editable={false} />);

  it('affiche ressenti, effort et note, sans formulaire', () => {
    coach(saved());
    expect(screen.getByText('Bien')).toBeInTheDocument();
    expect(screen.getByText('7 · Dur')).toBeInTheDocument();
    expect(screen.getByText('Jambes lourdes')).toBeInTheDocument();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('rien de saisi', () => {
    coach(null);
    expect(screen.getByText('Pas encore de ressenti sur cette sortie')).toBeInTheDocument();
  });
});
