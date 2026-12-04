import { afterEach, describe, expect, it } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BlockEditor } from './BlockEditor';
import { newBlock, type Block } from '@/lib/workoutBlocks';
import type { Sport } from '@/lib/workout';

afterEach(cleanup);

function Harness({ initial, sport = 'Ride' }: { initial: Block[]; sport?: Sport }) {
  const [blocks, setBlocks] = useState(initial);
  return <BlockEditor blocks={blocks} sport={sport} onChange={setBlocks} />;
}

const openFirst = () => fireEvent.click(screen.getAllByRole('button', { expanded: false })[0]);

describe('zones en un toucher', () => {
  it('palier : Z2 remplit la plage de la zone, et la pastille est cochée', () => {
    render(<Harness initial={[newBlock('step')]} />);
    openFirst();
    fireEvent.click(screen.getByRole('radio', { name: /^Z2 Endurance/ }));
    expect(screen.getByText(/ · 56–75 %$/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /^Z2 Endurance/ })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: /^Z4 Seuil/ })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('Z2 Endurance · 56–75 % FTP')).toBeInTheDocument();
  });

  it('rampe : Z2 va du bas au haut de la zone', () => {
    render(<Harness initial={[newBlock('ramp')]} />);
    openFirst();
    fireEvent.click(screen.getByRole('radio', { name: /^Z2 Endurance/ }));
    expect(screen.getByText(/Rampe .* 56 → 75 %/)).toBeInTheDocument();
  });

  it('cible cardio : zones de FC seuil', () => {
    render(<Harness initial={[newBlock('step')]} />);
    openFirst();
    fireEvent.pointerDown(screen.getByRole('tab', { name: 'Cardio' }));
    fireEvent.click(screen.getByRole('radio', { name: /^Z2 Endurance/ }));
    expect(screen.getByRole('button', { name: /Palier : .*81–89 % FC/ })).toBeInTheDocument();
    expect(screen.getByText('Z2 Endurance · 81–89 % FC seuil')).toBeInTheDocument();
  });
});
