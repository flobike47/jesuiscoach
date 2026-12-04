import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { FormGauge } from '@/components/ios';

vi.mock('@/hooks/useCoach', () => ({ useMe: () => ({ data: undefined }) }));

const point = (form: number, i: number) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, fitness: 60, fatigue: 60 - form });

describe('FormGauge (maquette B)', () => {
  afterEach(cleanup);

  it('fiche athlète : zones nommées, « depuis N jours » et courbe de forme', () => {
    render(<FormGauge form={-34} fitness={62} fatigue={96} audience="coach" series={[-5, -15, -20, -32, -34].map(point)} />);
    expect(screen.getByText('Surcharge')).toBeInTheDocument();
    expect(screen.getByText('depuis 2 jours')).toBeInTheDocument();
    for (const l of ['Risque', 'Productif', 'Neutre', 'Frais', 'Repos']) expect(screen.getByText(l)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Forme sur 5 jours, de −5 à −34, surcharge depuis 2 jours' })).toBeInTheDocument();
  });

  it('écran de l’athlète : inchangé, sans courbe ni noms de zone', () => {
    render(<FormGauge form={-12} fitness={50} fatigue={62} audience="athlete" />);
    expect(screen.queryByText('Risque')).not.toBeInTheDocument();
    expect(screen.getByText('−30 à −10')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^Forme sur/ })).not.toBeInTheDocument();
  });
});
