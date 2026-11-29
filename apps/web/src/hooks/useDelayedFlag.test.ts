import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useDelayedFlag } from './useDelayedFlag';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const setup = () => renderHook(({ active }) => useDelayedFlag(active, { delay: 150, minVisible: 300 }), { initialProps: { active: false } });

describe('useDelayedFlag', () => {
  it('ne montre rien pour un chargement plus court que le délai', () => {
    const { result, rerender } = setup();
    rerender({ active: true });
    act(() => vi.advanceTimersByTime(100));
    rerender({ active: false });
    act(() => vi.advanceTimersByTime(500));
    expect(result.current).toBe(false);
  });

  it('apparaît après le délai et reste visible au moins minVisible', () => {
    const { result, rerender } = setup();
    rerender({ active: true });
    act(() => vi.advanceTimersByTime(150));
    expect(result.current).toBe(true);
    // Fin de l'activité 50 ms après l'apparition : encore 250 ms affiché
    act(() => vi.advanceTimersByTime(50));
    rerender({ active: false });
    act(() => vi.advanceTimersByTime(200));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(50));
    expect(result.current).toBe(false);
  });

  it('disparaît tout de suite après un long chargement', () => {
    const { result, rerender } = setup();
    rerender({ active: true });
    act(() => vi.advanceTimersByTime(1000));
    rerender({ active: false });
    act(() => vi.advanceTimersByTime(0));
    expect(result.current).toBe(false);
  });
});
