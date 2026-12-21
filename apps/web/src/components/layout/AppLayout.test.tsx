import { describe, expect, it, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClientProvider, type UseQueryResult } from '@tanstack/react-query';
import AppLayout from './AppLayout';
import { createTestQueryClient } from '@/hooks/test-utils';
import type { Me } from '@/types';
import * as useCoachModule from '@/hooks/useCoach';

// Mock les dépendances qui gêneraient le rendu
vi.mock('@/components/common/IosInstallHint', () => ({
  IosInstallHint: () => null,
}));

vi.mock('@/components/common/UpdateBanner', () => ({
  UpdateBanner: () => null,
}));

// useNavigation exige le routeur de données ; ces tests utilisent MemoryRouter.
vi.mock('@/components/common/NavProgress', () => ({
  NavProgress: () => null,
}));

vi.mock('@/hooks/useCoach');

function createMeResult(role: 'coach' | 'athlete', name: string, profileOnboarded = true, termsAccepted = true): UseQueryResult<Me, Error> {
  const me: Me = { role, name, athleteId: 'test-id', demo: true, termsAccepted, profileOnboarded };
  return {
    data: me,
    isLoading: false,
    isError: false,
    isPending: false,
    error: null,
    status: 'success',
    fetchStatus: 'idle',
    isFetching: false,
    failureCount: 0,
    failureReason: null,
    isSuccess: true,
    isLoadingError: false,
    isRefetchError: false,
    isPlaceholderData: false,
    refetch: vi.fn(),
    remove: vi.fn(),
    dataUpdatedAt: Date.now(),
    errorUpdatedAt: 0,
    errorUpdateCount: 0,
    isFetched: true,
    isFetchedAfterMount: true,
    isRefetching: false,
    isStale: false,
  } as unknown as UseQueryResult<Me, Error>;
}

describe('AppLayout', () => {
  beforeEach(() => {
    // Réinitialiser les mocks avant chaque test
    vi.clearAllMocks();
    vi.mocked(useCoachModule.useMe).mockReturnValue(createMeResult('coach', 'Coach Démo'));
  });

  it('affiche 4 onglets pour un coach', () => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<div>Aujourd'hui</div>} />
              <Route path="/equipe" element={<div>Équipe</div>} />
              <Route path="/calendrier" element={<div>Calendrier</div>} />
              <Route path="/seances" element={<div>Séances</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    const links = within(nav).getAllByRole('link');

    expect(links).toHaveLength(4);
    expect(links[0]).toHaveTextContent("Aujourd'hui");
    expect(links[1]).toHaveTextContent('Équipe');
    expect(links[2]).toHaveTextContent('Calendrier');
    expect(links[3]).toHaveTextContent('Séances');
  });

  it('affiche 4 onglets pour un athlète', () => {
    vi.mocked(useCoachModule.useMe).mockReturnValue(createMeResult('athlete', 'Athlète Démo'));

    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<div>Aujourd'hui</div>} />
              <Route path="/plan" element={<div>Plan</div>} />
              <Route path="/progres" element={<div>Progrès</div>} />
              <Route path="/recuperation" element={<div>Récupération</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    const links = within(nav).getAllByRole('link');

    expect(links).toHaveLength(4);
    expect(links[0]).toHaveTextContent("Aujourd'hui");
    expect(links[1]).toHaveTextContent('Calendrier');
    expect(links[2]).toHaveTextContent('Progrès');
    expect(links[3]).toHaveTextContent('Récupération');
  });

  it('ne montre pas de lien Réglages dans la navigation principale', () => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<div>Aujourd'hui</div>} />
              <Route path="/equipe" element={<div>Équipe</div>} />
              <Route path="/calendrier" element={<div>Calendrier</div>} />
              <Route path="/seances" element={<div>Séances</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    const links = within(nav).getAllByRole('link');
    const labels = links.map((link) => link.textContent);

    expect(labels).not.toContain('Réglages');
  });

  it('a une aria-label "Navigation principale" sur la barre de navigation', () => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<div>Aujourd'hui</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(nav).toBeTruthy();
  });

  it('affiche un Outlet pour le contenu des routes', () => {
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<div data-testid="home-content">Contenu Aujourd'hui</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByTestId('home-content')).toBeInTheDocument();
  });

  it('envoie un nouvel athlète vers son profil, puis là où il allait', () => {
    vi.mocked(useCoachModule.useMe).mockReturnValue(createMeResult('athlete', 'Athlète Démo', false));
    function Next() {
      const { state } = useLocation();
      return <div>parcours vers {(state as { next: string }).next}</div>;
    }
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/bien-demarrer']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/bien-demarrer" element={<div>Bien démarrer</div>} />
              <Route path="/profil/bienvenue" element={<Next />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByText('parcours vers /bien-demarrer')).toBeInTheDocument();
    expect(screen.queryByText('Bien démarrer')).not.toBeInTheDocument();
  });

  it('envoie vers les conditions avant tout (coach compris), puis là où il allait', () => {
    vi.mocked(useCoachModule.useMe).mockReturnValue(createMeResult('coach', 'Coach Démo', true, false));
    function Next() {
      const { state } = useLocation();
      return <div>conditions puis {(state as { next: string }).next}</div>;
    }
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/equipe']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/equipe" element={<div>Équipe</div>} />
              <Route path="/accepter-conditions" element={<Next />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByText('conditions puis /equipe')).toBeInTheDocument();
  });

  it('nouvel athlète : les conditions passent avant le profil, sans onglets', () => {
    vi.mocked(useCoachModule.useMe).mockReturnValue(createMeResult('athlete', 'Athlète Démo', false, false));
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/accepter-conditions']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/accepter-conditions" element={<div>Écran des conditions</div>} />
              <Route path="/profil/bienvenue" element={<div>Parcours profil</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByText('Écran des conditions')).toBeInTheDocument();
    expect(screen.queryByText('Parcours profil')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Navigation principale' })).not.toBeInTheDocument();
  });

  it("/me en échec : propose de réessayer au lieu d'un chargement sans fin", () => {
    const refetch = vi.fn();
    vi.mocked(useCoachModule.useMe).mockReturnValue({
      ...createMeResult('athlete', 'Athlète Démo'),
      data: undefined,
      isError: true,
      isSuccess: false,
      status: 'error',
      error: new Error('Délai dépassé'),
      refetch,
    } as unknown as UseQueryResult<Me, Error>);
    render(
      <QueryClientProvider client={createTestQueryClient()}>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<div>page qui attend /me</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.queryByText('page qui attend /me')).not.toBeInTheDocument();
    expect(screen.getByText('Délai dépassé')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(refetch).toHaveBeenCalled();
  });
});
