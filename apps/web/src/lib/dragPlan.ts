/**
 * Logique pure pour le glisser-déposer sur le planning d'équipe (grand écran).
 * Pas de React, testable indépendamment.
 */

import type { TeamCalendarAthlete } from '@/types';
import { dominantColor } from '@/lib/teamPlanning';

export interface WeekLoadData {
  before: number;
  after: number;
  pct: number;
}

/**
 * Calcule l'évolution de la charge semaine après ajout d'une séance.
 * @param athlete Athlète avec load.planned et days[]
 * @param weekIndex Index du jour dans la période (0-27) : on prend sa semaine
 * @param addedLoad Charge de la séance à ajouter
 * @returns { before, after, pct : pourcentage d'augmentation }
 */
export function weekLoadAfter(
  athlete: TeamCalendarAthlete,
  weekIndex: number,
  addedLoad: number,
): WeekLoadData {
  // Semaine du jour visé : 0-6, 7-13, 14-20, 21-27 (vues 1, 2 ou 4 semaines).
  const startIdx = Math.floor(Math.max(0, weekIndex) / 7) * 7;
  const endIdx = startIdx + 7;
  const daysInWeek = athlete.days.slice(startIdx, endIdx);

  // Somme des charges planifiées dans cette semaine
  const before = daysInWeek.reduce((sum, day) => {
    const dayLoad = day.workouts.reduce((s, w) => s + (w.load ?? 0), 0);
    return sum + dayLoad;
  }, 0);

  const after = before + addedLoad;
  const pct = before > 0 ? Math.round(((after - before) / before) * 100) : 0;

  return { before, after, pct };
}

/**
 * Vérifie s'il y a une séance intense (orange ou rouge) la veille d'une date donnée.
 * @param athlete Athlète avec days[]
 * @param date Date au format YYYY-MM-DD
 * @returns true si la veille a une séance orange/rouge
 */
export function intenseEve(athlete: TeamCalendarAthlete, date: string): boolean {
  const dateObj = new Date(date);
  if (dateObj.toString() === 'Invalid Date') return false;

  dateObj.setDate(dateObj.getDate() - 1);
  const prevDate = dateObj.toISOString().split('T')[0];

  const prevDay = athlete.days.find((d) => d.date === prevDate);
  if (!prevDay || prevDay.workouts.length === 0) return false;

  // Une des séances de la veille est orange/rouge (dominantColor renvoie une variable CSS).
  return prevDay.workouts.some((w) => {
    const color = dominantColor(w.description);
    return color === 'var(--orange)' || color === 'var(--red)';
  });
}

/**
 * Vérifie si une case peut recevoir une séance : un jour disponible, sans
 * repos prescrit. Un jour qui a déjà une séance l'accepte (plusieurs séances
 * par jour) ; l'aperçu le signale.
 */
export function canDrop(athlete: TeamCalendarAthlete, date: string): boolean {
  const day = athlete.days.find((d) => d.date === date);
  if (!day) return false;
  return day.availability === null && !day.rest;
}

/**
 * Génère le texte d'aperçu de dépose (nom athlète, jour, charge, avertissements).
 * @param athlete Athlète
 * @param date Date au format YYYY-MM-DD
 * @param addedLoad Charge de la séance à ajouter
 * @param weekIndex Semaine (0-6 ou 7-13)
 * @returns Texte HTML à afficher dans la bulle d'aperçu
 */
export interface DropPreview {
  /** « Hugo · mercredi 2 » */
  title: string;
  before: number;
  after: number;
  /** Hausse en % de la charge de la semaine. */
  pct: number;
  /** La semaine dépasserait la charge habituelle de plus de 15 %. */
  overload: boolean;
  /** Une séance intense la veille. */
  intenseEve: boolean;
  /** Séances déjà prévues ce jour-là. */
  sameDay: number;
}

/** Aperçu d'une dépose : données structurées, le composant les met en forme. */
export function dropPreview(athlete: TeamCalendarAthlete, date: string, addedLoad: number): DropPreview {
  const dayIndex = athlete.days.findIndex((d) => d.date === date);
  const { before, after, pct } = weekLoadAfter(athlete, Math.max(0, dayIndex), addedLoad);
  const d = new Date(`${date}T12:00:00Z`);
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', timeZone: 'UTC' }).format(d);
  const usual = athlete.load.usual;
  return {
    title: `${athlete.name} · ${day}`,
    before: Math.round(before),
    after: Math.round(after),
    pct,
    overload: usual != null && after > usual * 1.15,
    intenseEve: intenseEve(athlete, date),
    sameDay: athlete.days[dayIndex]?.workouts.length ?? 0,
  };
}
