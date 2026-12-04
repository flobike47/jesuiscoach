import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkoutComposer } from './WorkoutComposer';

const mutation = vi.hoisted(() => ({ mutateAsync: vi.fn(), mutate: vi.fn(), isPending: false }));
vi.mock('@/hooks/useCoach', () => {
  return {
    useTeam: () => ({
      data: {
        athletes: [
          { id: 'a', name: 'Alex', ftp: 250 },
          { id: 'b', name: 'Bea', ftp: 230 },
        ],
        errors: [],
      },
    }),
    useSaveWorkout: () => mutation,
    useDeleteSavedWorkout: () => mutation,
    useMarkUsed: () => mutation,
    useSavedWorkouts: () => ({
      data: { workouts: [{ id: 'w9', name: 'Seuil', sport: 'Ride', description: '- 10m 97%', favorite: false, sentCount: 12, lastSentAt: '2026-12-01T08:00:00Z', updatedAt: '2026-11-20T08:00:00Z' }] },
    }),
  };
});
vi.mock('@/hooks/useCare', () => ({
  useSendWorkout: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useWorkoutCheck: () => ({ data: undefined }),
  useDebounced: <T,>(v: T) => v,
  useAssignSuggest: () => ({ data: { suggestions: [] }, isLoading: false }),
}));
vi.mock('@/hooks/useTeamPlanning', () => ({ useGroups: () => ({ data: { groups: [] } }) }));

const draft = { key: 'k', name: 'Nouvelle séance', description: '', sport: 'Ride' as const, quick: true };

describe('WorkoutComposer', () => {
  afterEach(cleanup);
  beforeEach(() => {
    render(<WorkoutComposer draft={draft} onClose={() => {}} />);
  });

  it('lit une ligne, affiche ce qui a été compris et propose le nom', () => {
    fireEvent.change(screen.getByLabelText('Décris-la en une ligne'), { target: { value: '3x12 SS r4' } });
    expect(screen.getByLabelText('Ce qui a été compris')).toHaveTextContent('3× 12 min');
    expect(screen.getByLabelText('Nom de la séance')).toHaveValue('Sweet spot 3×12');
  });

  it('garde le nom retouché à la main', () => {
    fireEvent.change(screen.getByLabelText('Nom de la séance'), { target: { value: 'Mon SST' } });
    fireEvent.change(screen.getByLabelText('Décris-la en une ligne'), { target: { value: '3x12 SS r4' } });
    expect(screen.getByLabelText('Nom de la séance')).toHaveValue('Mon SST');
  });

  it('applique la variante longue (une répétition de plus)', () => {
    fireEvent.change(screen.getByLabelText('Décris-la en une ligne'), { target: { value: '3x12 SS r4' } });
    fireEvent.click(screen.getByRole('radio', { name: /Longue/ }));
    expect(screen.getByRole('radio', { name: /Longue/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /Longue/ })).toHaveTextContent('4 répétitions');
  });

  it("passe à l'étape d'attribution puis revient", () => {
    fireEvent.change(screen.getByLabelText('Décris-la en une ligne'), { target: { value: '3x12 SS r4' } });
    fireEvent.click(screen.getByRole('button', { name: /Attribuer/ }));
    // Maquette L : le nom de la séance en titre, « ‹ Séance » à gauche ; personne de choisi : on le dit.
    expect(screen.getByRole('dialog', { name: 'Sweet spot 3×12' })).toBeInTheDocument();
    expect(screen.getByText(/Choisis pour qui/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choisis des athlètes' })).toBeDisabled();
    // « Même jour » d'abord, mais le meilleur jour pour chacun reste le choix par défaut.
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Même jour pour tous', 'Meilleur jour pour chacun']);
    expect(screen.getByRole('tab', { name: 'Meilleur jour pour chacun' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.pointerDown(screen.getByRole('tab', { name: 'Même jour pour tous' }));
    expect(screen.getByLabelText('Date')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Séance/ }));
    expect(screen.getByLabelText('Décris-la en une ligne')).toBeInTheDocument();
  });
});

describe('WorkoutComposer ouvert sur l’attribution', () => {
  afterEach(cleanup);

  it('coche d’avance les athlètes reçus (le groupe visé par une suggestion)', () => {
    render(<WorkoutComposer draft={{ key: 's', name: 'Seuil 3×10', description: '- 10m 97%', sport: 'Ride', assign: true, athleteIds: ['b'] }} onClose={() => {}} />);
    fireEvent.pointerDown(screen.getByRole('tab', { name: 'Même jour pour tous' }));
    expect(screen.getByRole('checkbox', { name: 'Bea' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('checkbox', { name: 'Alex' })).toHaveAttribute('aria-checked', 'false');
  });
});

describe('WorkoutComposer : éditeur de structure', () => {
  afterEach(cleanup);

  it('garde le bloc ouvert et le champ actif quand on le modifie (retour testeurs)', () => {
    render(<WorkoutComposer draft={{ key: 'b', name: 'Endurance', description: '- 10m 70%', sport: 'Ride' }} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /^Palier :/ }));
    const title = screen.getByLabelText('Titre du bloc (facultatif)');
    // Chaque frappe change la longueur du texte : l'éditeur ne doit pas être recréé.
    fireEvent.change(title, { target: { value: 'É' } });
    fireEvent.change(screen.getByLabelText('Titre du bloc (facultatif)'), { target: { value: 'Échauffement' } });
    expect(screen.getByLabelText('Titre du bloc (facultatif)')).toBe(title);
    expect(screen.getByRole('button', { name: /^Palier :/ })).toHaveAttribute('aria-expanded', 'true');
  });

  it('reste en mode texte sur le même champ pendant la saisie (retour testeurs)', () => {
    render(<WorkoutComposer draft={{ key: 't', name: 'Endurance', description: '- 10m 70%', sport: 'Ride' }} onClose={() => {}} />);
    fireEvent.pointerDown(screen.getByRole('tab', { name: 'Texte' }));
    const area = screen.getByLabelText('Structure de la séance');
    fireEvent.change(area, { target: { value: '- 10m 70%\n- 1' } });
    fireEvent.change(screen.getByLabelText('Structure de la séance'), { target: { value: '- 10m 70%\n- 15m 80%' } });
    expect(screen.getByLabelText('Structure de la séance')).toBe(area);
    expect(screen.getByRole('tab', { name: 'Texte' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('WorkoutComposer › Enregistrer', () => {
  afterEach(() => {
    cleanup();
    mutation.mutateAsync.mockReset();
  });

  it('enregistre puis ferme l’éditeur, en signalant la séance au parent', async () => {
    mutation.mutateAsync.mockResolvedValue({ id: 'w1' });
    const onClose = vi.fn();
    const onSaved = vi.fn();
    render(<WorkoutComposer draft={{ key: 'e', name: 'Seuil', description: '- 10m 97%', sport: 'Run' }} onClose={onClose} onSaved={onSaved} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Enregistrer' })[0]);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(mutation.mutateAsync).toHaveBeenCalledWith({ id: undefined, name: 'Seuil', sport: 'Run', description: '- 10m 97%' });
    expect(onSaved).toHaveBeenCalledWith({ id: 'w1', sport: 'Run', updated: false });
  });

  it('modifie une séance déjà enregistrée', async () => {
    mutation.mutateAsync.mockResolvedValue({ id: 'w9' });
    const onSaved = vi.fn();
    render(<WorkoutComposer draft={{ key: 'm', name: 'Seuil', description: '- 10m 97%', sport: 'Ride', savedId: 'w9' }} onClose={() => {}} onSaved={onSaved} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Enregistrer' })[1]);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ id: 'w9', sport: 'Ride', updated: true }));
    expect(mutation.mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ id: 'w9' }));
  });

  it('reste ouvert et affiche l’erreur si l’enregistrement échoue', async () => {
    mutation.mutateAsync.mockRejectedValue(new Error('Serveur indisponible'));
    const onClose = vi.fn();
    render(<WorkoutComposer draft={{ key: 'x', name: 'Seuil', description: '- 10m 97%', sport: 'Ride' }} onClose={onClose} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Enregistrer' })[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Serveur indisponible');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('ne ferme pas une séance sans palier lisible', () => {
    const onClose = vi.fn();
    render(<WorkoutComposer draft={{ key: 'v', name: 'Vide', description: '', sport: 'Ride' }} onClose={onClose} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Enregistrer' })[0]);
    expect(screen.getByRole('alert')).toHaveTextContent('aucun palier lisible');
    expect(mutation.mutateAsync).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('WorkoutComposer dans la page (maquette Y)', () => {
  afterEach(cleanup);

  it('le nom en titre, Enregistrer et Attribuer… en haut seulement, et l’usage de la séance', () => {
    const onClose = vi.fn();
    render(<WorkoutComposer draft={{ key: 'y', name: 'Seuil', description: '- 10m 97%', sport: 'Ride', savedId: 'w9' }} onClose={onClose} inline />);
    expect(screen.getByRole('region', { name: 'Seuil' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Seuil' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Enregistrer' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Attribuer…' })).toHaveLength(1);
    expect(screen.getByText(/^12 fois · dernière le 1 /)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('le titre suit le nom tapé', () => {
    render(<WorkoutComposer draft={{ key: 'z', name: 'Seuil', description: '- 10m 97%', sport: 'Ride' }} onClose={() => {}} inline />);
    fireEvent.change(screen.getByLabelText('Nom de la séance'), { target: { value: 'Seuil 2×20' } });
    expect(screen.getByRole('heading', { name: 'Seuil 2×20' })).toBeInTheDocument();
    expect(screen.queryByText(/fois · dernière/)).not.toBeInTheDocument();
  });
});
