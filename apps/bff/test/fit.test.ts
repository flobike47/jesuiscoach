import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readFitLaps, type FitLap } from '../src/lib/fit.js';
import { workoutLaps } from '../src/lib/laps.js';

/** Fichiers écrits avec l'encodeur du SDK FIT officiel de Garmin (indépendant du lecteur testé). */
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/fit/${name}`, import.meta.url)));

describe('lecture des tours d’un fichier FIT', () => {
  it('course structurée (étapes, intensités, champ développeur sur les points)', () => {
    const laps = readFitLaps(fixture('structured-run.fit'))!;
    expect(laps).toHaveLength(10);
    expect(laps[0]).toEqual({ start: 0, elapsed: 600, timer: 600, distance: 1700, watts: null, heartrate: 128, cadence: 82, speed: 2.83, intensity: 'warmup', trigger: 'time', step: 0 });
    expect(laps[3]).toMatchObject({ start: 900, elapsed: 200, timer: 180, intensity: 'active', step: 1 });
    expect(laps.at(-1)).toMatchObject({ intensity: 'cooldown', step: 3 });
  });

  it('accepte un fichier gzip ; refuse ce qui n’est pas un FIT ou est tronqué', () => {
    expect(readFitLaps(new Uint8Array(gzipSync(fixture('autolap-ride.fit'))))).toHaveLength(7);
    expect(readFitLaps(new TextEncoder().encode('<?xml version="1.0"?><TrainingCenterDatabase/>'))).toBeNull();
    expect(readFitLaps(new Uint8Array([0x50, 0x4b, 3, 4]))).toBeNull();
    const fit = fixture('structured-run.fit');
    expect(readFitLaps(fit.slice(0, 600))).toBeNull();
  });
});

/** Tours de la séance MyWhoosh d'un testeur (valeurs relevées dans le .fit) : aucune intensité, ni étape. */
const mywhoosh: FitLap[] = [
  [0, 240, 123],
  [240, 60, 153],
  [300, 60, 235],
  [360, 60, 175],
  [420, 60, 279],
  [480, 60, 141],
  [540, 60, 300],
  [600, 60, 133],
  [660, 420, 224],
  [1080, 120, 125],
].map(([start, secs, watts]) => ({ start, elapsed: secs, timer: secs, distance: null, watts, heartrate: null, cadence: 85, speed: 9, intensity: 'active', trigger: 'manual', step: null }));

describe('tours → séries', () => {
  it('séance MyWhoosh : échauffement, 3 × (1:00 / 1:00), effort de 7 min, retour au calme', () => {
    const laps = workoutLaps(mywhoosh)!;
    expect(laps.map((l) => l.kind)).toEqual(['warmup', 'recovery', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'work', 'cooldown']);
    expect(laps[2].set).toBe('3 × (1:00 / 1:00)');
    expect(laps.map((l) => l.rep)).toEqual([null, null, 1, null, 2, null, 3, null, null, null]);
  });

  it('séance Garmin / Coros : intensités du compteur, 4 × (3:00 / 2:00)', () => {
    const laps = workoutLaps(readFitLaps(fixture('structured-run.fit'))!)!;
    expect(laps.map((l) => l.kind)).toEqual(['warmup', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'work', 'recovery', 'cooldown']);
    expect(laps[1].set).toBe('4 × (3:00 / 2:00)');
  });

  it('auto-lap tous les 5 km : ignoré', () => {
    expect(workoutLaps(readFitLaps(fixture('autolap-ride.fit'))!)).toBeNull();
  });

  it('même auto-lap, mais sortie liée à une séance prévue : gardé', () => {
    expect(workoutLaps(readFitLaps(fixture('autolap-ride.fit'))!, true)).toHaveLength(7);
  });

  it('étapes fermées au temps sans intensité (durées différentes) : gardées', () => {
    const timed = mywhoosh.map((l) => ({ ...l, trigger: 'time' as const }));
    expect(workoutLaps(timed)).toHaveLength(10);
  });

  it('dernière répétition sans récup derrière : comptée dans la série', () => {
    const laps = workoutLaps(
      [
        [0, 600, 150],
        [600, 300, 280],
        [900, 120, 140],
        [1020, 300, 285],
        [1320, 120, 140],
        [1440, 300, 290],
        [1740, 600, 150],
      ].map(([start, secs, watts]) => ({ ...mywhoosh[0], start, elapsed: secs, timer: secs, watts })),
    )!;
    expect(laps[1].set).toBe('3 × (5:00 / 2:00)');
    expect(laps.filter((l) => l.rep != null).map((l) => l.rep)).toEqual([1, 2, 3]);
  });

  it('un seul tour, ou tours tous au même niveau', () => {
    expect(workoutLaps([mywhoosh[0]])).toBeNull();
    const flat = workoutLaps(mywhoosh.slice(0, 3).map((l) => ({ ...l, watts: 200 })))!;
    expect(flat.map((l) => l.kind)).toEqual(['work', 'work', 'work']);
  });
});
