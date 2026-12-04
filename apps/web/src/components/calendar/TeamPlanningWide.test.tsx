import { describe, it, expect, vi, beforeEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import dayjs from 'dayjs';
import { TeamPlanningWide } from './TeamPlanningWide';
import { createTestQueryClient } from '@/hooks/test-utils';
import type { TeamCalendarAthlete, TeamCalendarDay } from '@/types';

vi.mock('@/hooks/useTeamPlanning');
vi.mock('@/hooks/useCoach');
vi.mock('@/hooks/useCalendarData');
vi.mock('@/components/calendar/EventSheets', () => ({
  EditEventSheet: () => null,
  NewEventSheet: ({ initialChoice, defaultDay }: { initialChoice: string; defaultDay: dayjs.Dayjs }) => (
    <div role="dialog" aria-label="Ajouter">
      {initialChoice} {defaultDay.format('YYYY-MM-DD')}
    </div>
  ),
}));
vi.mock('@/components/calendar/RestDay', () => ({
  RestSheet: () => null,
  RestRangeSheet: ({ defaultFrom }: { defaultFrom: string }) => <div role="dialog" aria-label="Prescrire du repos">{defaultFrom}</div>,
}));

import * as planning from '@/hooks/useTeamPlanning';
import * as coach from '@/hooks/useCoach';
import * as calendarData from '@/hooks/useCalendarData';

const query = <T,>(data: T) => ({ data, isLoading: false, error: null }) as never;
const monday = dayjs().subtract((dayjs().day() + 6) % 7, 'day');
const days = Array.from({ length: 14 }, (_, i) => monday.add(i, 'day').format('YYYY-MM-DD'));
const TUESDAY = monday.add(1, 'day');

const day = (date: string, i: number): TeamCalendarDay => ({
  date,
  availability: null,
  workouts: i === 1 ? [{ id: 'w1', name: 'Tempo', description: '- 60m 85%', sport: 'Ride', load: 72, seconds: 3600, done: false }] : [],
  races: i === 3 ? [{ id: 'r1', name: 'Rando gravel', priority: 'C' }] : [],
  others: i === 1 ? [{ id: 'm1', kind: 'meeting', name: 'Bilan', startTime: '19:00' }] : [],
  activities: [],
});
const ATHLETES: TeamCalendarAthlete[] = [
  { id: 'hugo', name: 'Hugo', ftp: 250, form: 0, groupIds: [], error: null, days: days.map(day), load: { planned: 72, done: 0, usual: null } },
];

function renderWide() {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter>
        <TeamPlanningWide />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TeamPlanningWide (maquette X)', () => {
  beforeEach(() => {
    vi.mocked(planning.useTeamCalendar).mockReturnValue(query({ from: days[0], to: days[13], athletes: ATHLETES }));
    vi.mocked(planning.useGroups).mockReturnValue(query({ groups: [] }));
    vi.mocked(coach.useTeam).mockReturnValue(query({ athletes: [], errors: [] }));
    vi.mocked(coach.useSavedWorkouts).mockReturnValue(query({ workouts: [] }));
    vi.mocked(calendarData.useEventMutations).mockReturnValue({ create: { mutateAsync: vi.fn() }, update: { mutateAsync: vi.fn() }, remove: { mutateAsync: vi.fn() } } as never);
  });

  it('montre séance, débriefing et compétition dans les cases', () => {
    renderWide();
    expect(screen.getByLabelText(`Hugo, ${TUESDAY.format('dddd D MMMM')} : Tempo, 19:00 Bilan`)).toBeInTheDocument();
    expect(screen.getByText('C · Rando gravel')).toBeInTheDocument();
  });

  it('ouvre le menu d’une case au clic droit, puis la feuille d’ajout sur le bon type et le bon jour', () => {
    renderWide();
    fireEvent.contextMenu(screen.getByLabelText(new RegExp(`^Hugo, ${TUESDAY.format('dddd D MMMM')}`)));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ajouter un débriefing…' }));
    expect(screen.getByRole('dialog', { name: 'Ajouter' })).toHaveTextContent(`meeting ${TUESDAY.format('YYYY-MM-DD')}`);
  });

  it('ouvre le même menu au clavier (Entrée), avec « Prescrire du repos »', () => {
    renderWide();
    const cell = screen.getByLabelText(new RegExp(`^Hugo, ${monday.format('dddd D MMMM')}`));
    fireEvent.keyDown(cell, { key: 'Enter' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Prescrire du repos…' }));
    expect(screen.getByRole('dialog', { name: 'Prescrire du repos' })).toHaveTextContent(monday.format('YYYY-MM-DD'));
  });

  it('vue semaine par défaut : pastilles avec le type de séance (maquette X)', () => {
    renderWide();
    expect(screen.getByRole('tab', { name: 'Semaine' })).toHaveAttribute('aria-selected', 'true');
    const pill = screen.getByTitle('Tempo · Tempo 1h');
    expect(pill).toHaveTextContent('Tempo 1h');
    // Le type se masque en CSS quand les cases sont étroites ; la durée reste.
    expect(pill.querySelector('.pill-kind')).toHaveTextContent('Tempo');
  });

  it('menu dans l’ordre de la maquette : séance, repos, débriefing, note, puis le calendrier', () => {
    renderWide();
    fireEvent.contextMenu(screen.getByLabelText(new RegExp(`^Hugo, ${monday.format('dddd D MMMM')}`)));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual([
      'Ajouter une séance…',
      'Prescrire du repos…',
      'Ajouter un débriefing…',
      'Ajouter une note…',
      'Ouvrir le calendrier de Hugo',
    ]);
  });

  it('« Autres » : déposer Repos ou Note ouvre la feuille sur ce jour, sans rien écrire', () => {
    const create = vi.fn();
    vi.mocked(calendarData.useEventMutations).mockReturnValue({ create: { mutateAsync: create }, update: { mutateAsync: vi.fn() }, remove: { mutateAsync: vi.fn() } } as never);
    renderWide();
    const cell = screen.getByLabelText(new RegExp(`^Hugo, ${monday.format('dddd D MMMM')}`));
    // jsdom ne calcule pas la mise en page : la case visée est donnée directement.
    document.elementFromPoint = () => cell;
    HTMLElement.prototype.setPointerCapture = () => {};
    const drop = (label: string) => {
      fireEvent.pointerDown(screen.getByRole('button', { name: `Glisser « ${label} » sur le planning` }), { button: 0, clientX: 1, clientY: 1 });
      fireEvent.pointerUp(cell, { clientX: 5, clientY: 5 });
    };
    drop('Repos');
    expect(screen.getByRole('dialog', { name: 'Prescrire du repos' })).toHaveTextContent(monday.format('YYYY-MM-DD'));
    drop('Note');
    expect(screen.getByRole('dialog', { name: 'Ajouter' })).toHaveTextContent(`note ${monday.format('YYYY-MM-DD')}`);
    expect(create).not.toHaveBeenCalled();
  });
});
