import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import dayjs from 'dayjs';
import 'dayjs/locale/fr';
import { DateRow, Switch, TimeInput } from './Fields';

dayjs.locale('fr');
afterEach(cleanup);

describe('contrôles iOS', () => {
  it('date lisible, sélecteur natif nommé ; une date effacée est ignorée si obligatoire', () => {
    const onChange = vi.fn();
    const year = dayjs().year();
    render(<DateRow title="Du" label="Du" value={`${year}-12-21`} onChange={onChange} required />);
    expect(screen.getByText(dayjs(`${year}-12-21`).format('dddd D MMMM'))).toBeInTheDocument();
    const input = screen.getByLabelText('Du');
    fireEvent.change(input, { target: { value: `${year}-12-22` } });
    expect(onChange).toHaveBeenCalledWith(`${year}-12-22`);
    fireEvent.change(input, { target: { value: '' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("année affichée hors de l'année en cours ; vide : texte d'invite", () => {
    const next = dayjs().year() + 1;
    const { rerender } = render(<DateRow title="Date" label="Date" value={`${next}-03-01`} onChange={() => {}} />);
    expect(screen.getByText(new RegExp(`1 mars ${next}`))).toBeInTheDocument();
    rerender(<DateRow title="Date" label="Date" placeholder="Facultative" value="" onChange={() => {}} />);
    expect(screen.getByText('Facultative')).toBeInTheDocument();
  });

  it('heure facultative : effaçable', () => {
    const onChange = vi.fn();
    render(<TimeInput label="Heure" value="07:30" onChange={onChange} />);
    expect(screen.getByText('07:30')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Heure'), { target: { value: '' } });
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('interrupteur : rôle switch, état et bascule', () => {
    const onChange = vi.fn();
    render(<Switch label="Répéter" checked={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Répéter' });
    expect(sw).not.toBeChecked();
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
