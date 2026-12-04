import { describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '@/hooks/test-utils';
import { Sheet } from './index';

const wrap = (ui: React.ReactNode) => (
  <QueryClientProvider client={createTestQueryClient()}>
    <MemoryRouter>{ui}</MemoryRouter>
  </QueryClientProvider>
);

describe('Sheet (lot ordinateur)', () => {
  it('entre le focus dans la feuille, le garde (Tab boucle) et se ferme par Échap', () => {
    const onClose = vi.fn();
    render(
      wrap(
        <Sheet open onClose={onClose} title="Test" action={<button type="button">OK</button>}>
          <input aria-label="Champ" />
        </Sheet>,
      ),
    );
    const dialog = screen.getByRole('dialog', { name: 'Test' });
    expect(dialog).toHaveFocus();
    const field = screen.getByLabelText('Champ');
    field.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('ne vole pas le focus du champ quand le parent se redessine (nouvel onClose)', () => {
    const { rerender } = render(wrap(<Sheet open onClose={() => {}} title="Test"><input aria-label="Champ" /></Sheet>));
    const field = screen.getByLabelText('Champ');
    field.focus();
    rerender(wrap(<Sheet open onClose={() => {}} title="Test"><input aria-label="Champ" /></Sheet>));
    expect(field).toHaveFocus();
  });

  it('en ligne : dans la page, sans dialogue ni fond', () => {
    const onClose = vi.fn();
    render(wrap(<Sheet open inline onClose={onClose} title="Éditeur">contenu</Sheet>));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Éditeur' })).toHaveTextContent('contenu');
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('en ligne : Échap ferme aussi l’éditeur', () => {
    const onClose = vi.fn();
    render(wrap(<Sheet open inline onClose={onClose} title="Éditeur">contenu</Sheet>));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('en ligne : Échap ferme la feuille ouverte par-dessus, pas l’éditeur', () => {
    const closeInline = vi.fn();
    const closeModal = vi.fn();
    render(
      wrap(
        <>
          <Sheet open inline onClose={closeInline} title="Éditeur">contenu</Sheet>
          <Sheet open onClose={closeModal} title="Choisir une sortie">liste</Sheet>
        </>,
      ),
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeModal).toHaveBeenCalledTimes(1);
    expect(closeInline).not.toHaveBeenCalled();
  });
});
