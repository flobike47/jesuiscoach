import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { AlignLeft, Bed, ChevronLeft, ChevronRight, MessageSquare, Search } from 'lucide-react';
import { Placeholder, SkeletonList } from '@/components/ios';
import { EditEventSheet, NewEventSheet } from '@/components/calendar/EventSheets';
import type { EntryChoice } from '@/components/calendar/SessionFields';
import { RestRangeSheet, RestSheet } from '@/components/calendar/RestDay';
import { isPrescribedRest, teamRestAsEvent } from '@/lib/restDay';
import { sessionSportOf } from '@/lib/sessionType';
import { TeamLoadChart } from '@/components/calendar/TeamLoadChart';
import { teamWorkoutAsEvent } from '@/lib/teamEvent';
import { useSavedWorkouts, useTeam } from '@/hooks/useCoach';
import { useEventMutations } from '@/hooks/useCalendarData';
import { useGroups, useTeamCalendar } from '@/hooks/useTeamPlanning';
import { canDrop, dropPreview, type DropPreview } from '@/lib/dragPlan';
import { formatDuration, formatLoad, dayShort } from '@/lib/format';
import { formZone } from '@/lib/form';
import { cellKind, filterByGroup, pillLabel, pillParts, sessionColor, textOn } from '@/lib/teamPlanning';
import { parseWorkout, TEMPLATES, workoutStats, type Sport } from '@/lib/workout';
import type { AppEvent } from '@/services/calendarApi';
import type { Group, TeamCalendarAthlete } from '@/types';

interface LibraryItem {
  key: string;
  name: string;
  description: string;
  sport: Sport;
  load: number;
  seconds: number;
}

/** « Autres » de la bibliothèque (maquette X) : déposés, ils ouvrent la feuille correspondante, déjà sur le jour et l'athlète. */
type OtherChoice = 'rest' | 'meeting' | 'note';
const OTHERS: Array<{ choice: OtherChoice; label: string; Icon: typeof Bed }> = [
  { choice: 'rest', label: 'Repos', Icon: Bed },
  { choice: 'meeting', label: 'Débriefing', Icon: MessageSquare },
  { choice: 'note', label: 'Note', Icon: AlignLeft },
];

/** Ce qu'on fait glisser : une séance de la bibliothèque, un « autre » (repos, débriefing, note) ou une séance déjà planifiée. */
type Drag =
  | { kind: 'library'; item: LibraryItem; x: number; y: number }
  | { kind: 'other'; choice: OtherChoice; label: string; x: number; y: number }
  | { kind: 'event'; athleteId: string; event: TeamCalendarAthlete['days'][number]['workouts'][number]; fromDate: string; x: number; y: number };

interface Undo {
  label: string;
  run: () => Promise<unknown>;
}

const SURVOL_MS = 150;
const UNDO_MS = 10_000;

function startOfWeek(d: dayjs.Dayjs): dayjs.Dayjs {
  return d.subtract((d.day() + 6) % 7, 'day').startOf('day');
}

const asLibraryItem = (key: string, name: string, description: string, sport: Sport): LibraryItem => {
  const s = workoutStats(parseWorkout(description));
  return { key, name, description, sport, load: s.load, seconds: s.seconds };
};

/**
 * Planning de l'équipe sur grand écran (iPad, ordinateur) : 2 semaines, la
 * bibliothèque à gauche, glisser-déposer pour planifier, déplacer (même
 * ligne) ou dupliquer (Alt / Option), annulable 10 s.
 */
export function TeamPlanningWide() {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(dayjs()));
  const from = weekStart.format('YYYY-MM-DD');
  // Une semaine par défaut (maquette X) : des cases assez larges pour le type de séance.
  const [span, setSpan] = useState<7 | 14 | 28>(7);
  const weeks = Array.from({ length: span / 7 }, (_, i) => i);
  const to = weekStart.add(span - 1, 'day').format('YYYY-MM-DD');
  const cal = useTeamCalendar(from, to);
  const groups = useGroups();
  const team = useTeam();
  const saved = useSavedWorkouts();
  const { create, update, remove } = useEventMutations();

  const [group, setGroup] = useState<Group | null>(null);
  const [search, setSearch] = useState('');
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [preview, setPreview] = useState<DropPreview | null>(null);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ athleteId: string; event: AppEvent; activityId?: string | null } | null>(null);
  /** Menu d'une case (clic droit, touche Menu, Maj+F10 ou Entrée) : maquette X. */
  const [menu, setMenu] = useState<{ athleteId: string; date: string; x: number; y: number } | null>(null);
  const [adding, setAdding] = useState<{ athleteId: string; date: string; choice: EntryChoice } | null>(null);
  const [resting, setResting] = useState<{ athleteId: string; date: string } | null>(null);
  const navigate = useNavigate();
  const hoverTimer = useRef<number | undefined>(undefined);
  const undoTimer = useRef<number | undefined>(undefined);

  const athletes = useMemo(
    () => [...filterByGroup(cal.data?.athletes ?? [], group)].sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    [cal.data, group],
  );
  const days = useMemo(() => Array.from({ length: span }, (_, i) => weekStart.add(i, 'day').format('YYYY-MM-DD')), [weekStart, span]);
  const today = dayjs().format('YYYY-MM-DD');

  const library = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mine = (saved.data?.workouts ?? []).map((w) => asLibraryItem(`saved-${w.id}`, w.name, w.description, w.sport));
    const types = TEMPLATES.map((t) => asLibraryItem(`app-${t.name}`, t.name, t.description, t.sport));
    return { mine: mine.filter((x) => !q || x.name.toLowerCase().includes(q)), types: types.filter((x) => !q || x.name.toLowerCase().includes(q)) };
  }, [saved.data, search]);

  const formOf = (id: string) => team.data?.athletes.find((a) => a.id === id)?.form ?? null;
  const weekLoad = (a: TeamCalendarAthlete, week: number) =>
    a.days.slice(week * 7, week * 7 + 7).reduce((s, d) => s + d.workouts.reduce((t, w) => t + (w.load ?? 0), 0), 0);
  // Charge habituelle ramenée à une semaine (le serveur la donne pour la période).
  const usualWeek = (a: TeamCalendarAthlete) => (a.load.usual != null && a.days.length ? (a.load.usual * 7) / a.days.length : null);
  const dayTotal = (date: string) =>
    athletes.reduce((s, a) => s + (a.days.find((d) => d.date === date)?.workouts.reduce((t, w) => t + (w.load ?? 0), 0) ?? 0), 0);

  /** Ouvre le menu d'une case à la souris ou au clavier. */
  const cellMenu = (a: TeamCalendarAthlete, date: string) => ({
    tabIndex: 0,
    onContextMenu: (e: ReactMouseEvent) => {
      e.preventDefault();
      setMenu({ athleteId: a.id, date, x: e.clientX, y: e.clientY });
    },
    onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
      if (e.key === 'ContextMenu' || e.key === 'Enter' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const r = e.currentTarget.getBoundingClientRect();
        setMenu({ athleteId: a.id, date, x: r.left + 8, y: r.bottom + 4 });
      }
    },
  });

  /* ---------- Glisser-déposer ---------- */

  const cellAt = (x: number, y: number): { athleteId: string; date: string } | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-cell]');
    if (!el?.dataset.cell) return null;
    const [athleteId, date] = el.dataset.cell.split('|');
    return { athleteId, date };
  };

  const draggedLoad = (d: Drag) => (d.kind === 'library' ? d.item.load : d.kind === 'other' ? 0 : (d.event.load ?? 0));
  /** Une séance ne va que sur un jour libre ; un débriefing ou une note, n'importe quel jour affiché. */
  const dropAllowed = (d: Drag | null, a: TeamCalendarAthlete, date: string) =>
    d?.kind === 'other' && d.choice !== 'rest' ? a.days.some((x) => x.date === date) : canDrop(a, date);

  const onMove = (e: ReactPointerEvent) => {
    if (!drag) return;
    setDrag({ ...drag, x: e.clientX, y: e.clientY });
    const cell = cellAt(e.clientX, e.clientY);
    const key = cell ? `${cell.athleteId}|${cell.date}` : null;
    if (key === hover) return;
    setHover(key);
    setPreview(null);
    window.clearTimeout(hoverTimer.current);
    const athlete = cell && athletes.find((a) => a.id === cell.athleteId);
    if (cell && athlete && drag.kind !== 'other' && canDrop(athlete, cell.date)) {
      hoverTimer.current = window.setTimeout(() => setPreview(dropPreview(athlete, cell.date, draggedLoad(drag))), SURVOL_MS);
    }
  };

  const endDrag = () => {
    window.clearTimeout(hoverTimer.current);
    setDrag(null);
    setHover(null);
    setPreview(null);
  };

  const offerUndo = (u: Undo) => {
    window.clearTimeout(undoTimer.current);
    setUndo(u);
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
  };

  const onDrop = async (e: ReactPointerEvent) => {
    const current = drag;
    const cell = cellAt(e.clientX, e.clientY);
    endDrag();
    if (!current || !cell) return;
    const athlete = athletes.find((a) => a.id === cell.athleteId);
    if (!athlete || !dropAllowed(current, athlete, cell.date)) return;
    if (current.kind === 'other') {
      // Rien n'est écrit ici : la feuille s'ouvre, déjà remplie, et c'est elle qui envoie.
      if (current.choice === 'rest') setResting({ athleteId: cell.athleteId, date: cell.date });
      else setAdding({ athleteId: cell.athleteId, date: cell.date, choice: current.choice });
      return;
    }
    setError(null);
    try {
      if (current.kind === 'library' || e.altKey) {
        // Nouvelle séance : depuis la bibliothèque, ou duplication (Alt) d'une séance planifiée.
        const src =
          current.kind === 'library'
            ? { name: current.item.name, description: current.item.description, sport: current.item.sport }
            : {
                name: current.event.name,
                description: current.event.description ?? '',
                sport: sessionSportOf(current.event.sport),
                // Une renfo dupliquée garde sa durée, son effort et son heure.
                startTime: current.event.startTime ?? null,
                durationSec: current.event.durationSec ?? null,
                targetRpe: current.event.targetRpe ?? null,
              };
        const { event } = await create.mutateAsync({ athleteId: cell.athleteId, body: { kind: 'workout', date: cell.date, ...src } });
        offerUndo({ label: `« ${src.name} » ajoutée pour ${athlete.name}`, run: () => remove.mutateAsync({ athleteId: cell.athleteId, eventId: String(event.id) }) });
      } else if (current.athleteId !== cell.athleteId) {
        // Vers un autre athlète (maquette X) : la séance est recréée chez lui, puis retirée de l'autre.
        const from = athletes.find((a) => a.id === current.athleteId);
        const body = {
          kind: 'workout' as const,
          name: current.event.name,
          description: current.event.description ?? '',
          sport: sessionSportOf(current.event.sport),
          startTime: current.event.startTime ?? null,
          durationSec: current.event.durationSec ?? null,
          targetRpe: current.event.targetRpe ?? null,
        };
        const { event } = await create.mutateAsync({ athleteId: cell.athleteId, body: { ...body, date: cell.date } });
        await remove.mutateAsync({ athleteId: current.athleteId, eventId: current.event.id });
        offerUndo({
          label: `« ${current.event.name} » passée de ${from?.name ?? 'l’athlète'} à ${athlete.name}`,
          run: async () => {
            await create.mutateAsync({ athleteId: current.athleteId, body: { ...body, date: current.fromDate } });
            await remove.mutateAsync({ athleteId: cell.athleteId, eventId: String(event.id) });
          },
        });
      } else {
        // Déplacement sur la même ligne.
        if (current.fromDate === cell.date) return;
        const eventId = current.event.id;
        await update.mutateAsync({ athleteId: cell.athleteId, eventId, body: { date: cell.date } });
        offerUndo({ label: `« ${current.event.name} » déplacée`, run: () => update.mutateAsync({ athleteId: cell.athleteId, eventId, body: { date: current.fromDate } }) });
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    if (!drag) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && endDrag();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drag]);

  useEffect(() => () => window.clearTimeout(undoTimer.current), []);

  const startDrag = (e: ReactPointerEvent<HTMLElement>, d: Drag) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag(d);
  };

  /* ---------- Rendu ---------- */

  const columns = `clamp(96px, 14%, 150px) ${weeks.map(() => 'repeat(7, minmax(0, 1fr)) 52px').join(' ')}`;

  return (
    <div className="wide-planner" onPointerMove={onMove} onPointerUp={onDrop} onPointerCancel={endDrag}>
      <aside className="wide-library card">
        <h2 className="title-2" style={{ fontSize: 20 }}>Bibliothèque</h2>
        <label className="search-field" style={{ marginTop: 10 }}>
          <Search size={15} color="var(--label-2)" aria-hidden />
          <input type="search" aria-label="Rechercher dans la bibliothèque" placeholder="Rechercher" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        {[
          { title: 'Mes séances', items: library.mine },
          { title: 'Séances types', items: library.types },
        ].map(
          (section) =>
            section.items.length > 0 && (
              <section key={section.title}>
                <h3 className="section-header wide-lib-header">{section.title}</h3>
                <div className="wide-lib-list">
                  {section.items.map((item) => (
                    <div
                      key={item.key}
                      className="wide-lib-item"
                      role="button"
                      tabIndex={0}
                      aria-label={`Glisser « ${item.name} » sur le planning`}
                      onPointerDown={(e) => startDrag(e, { kind: 'library', item, x: e.clientX, y: e.clientY })}
                    >
                      <span className="dot" style={{ background: sessionColor(item) }} aria-hidden />
                      <b>{item.name}</b>
                      <span className="footnote secondary tabular-nums">{item.load ? formatLoad(item.load) : formatDuration(item.seconds)}</span>
                    </div>
                  ))}
                </div>
              </section>
            ),
        )}
        <h3 className="section-header wide-lib-header">Autres</h3>
        <div className="wide-lib-list">
          {OTHERS.map(({ choice, label, Icon }) => (
            <div
              key={choice}
              className="wide-lib-item"
              role="button"
              tabIndex={0}
              aria-label={`Glisser « ${label} » sur le planning`}
              onPointerDown={(e) => startDrag(e, { kind: 'other', choice, label, x: e.clientX, y: e.clientY })}
            >
              <Icon size={15} color="var(--label-2)" aria-hidden />
              <b>{label}</b>
            </div>
          ))}
        </div>
        <h3 className="section-header wide-lib-header">Raccourcis</h3>
        <div className="wide-shortcuts footnote secondary">
          <span>Glisser : planifier ou déplacer · ⌥ : dupliquer</span>
          <span>Glisser sur une autre ligne : changer d’athlète</span>
          <span>Double-clic : modifier · Échap : annuler</span>
          <span>Clic droit sur une case : menu</span>
        </div>
      </aside>

      <section aria-label="Planning" style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" aria-label="Période précédente" onClick={() => setWeekStart((w) => w.subtract(span, 'day'))} style={{ color: 'var(--tint)', minWidth: 36, minHeight: 36 }}>
            <ChevronLeft size={20} />
          </button>
          <span className="headline">
            {dayjs(from).format('D MMM')} – {dayjs(to).format('D MMM')}
          </span>
          <button type="button" aria-label="Période suivante" onClick={() => setWeekStart((w) => w.add(span, 'day'))} style={{ color: 'var(--tint)', minWidth: 36, minHeight: 36 }}>
            <ChevronRight size={20} />
          </button>
          <div className="segmented" role="tablist" aria-label="Période affichée" style={{ width: 280 }}>
            <span className="segmented-thumb" aria-hidden style={{ width: 'calc((100% - 4px) / 3)', transform: `translateX(${[7, 14, 28].indexOf(span) * 100}%)` }} />
            {([
              [7, 'Semaine'],
              [14, '2 semaines'],
              [28, 'Mois'],
            ] as const).map(([n, label]) => (
              <button key={n} type="button" role="tab" aria-selected={span === n} onPointerDown={() => setSpan(n)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSpan(n)}>
                {label}
              </button>
            ))}
          </div>
          {/* Calé à droite par la marge auto (pas justify-content: flex-end, qui rogne le début quand la rangée déborde). */}
          <div className="chips" style={{ margin: '0 0 0 auto', padding: 0, flex: '0 1 auto', minWidth: 0 }}>
            <button type="button" className={group == null ? 'chip active' : 'chip'} aria-pressed={group == null} onClick={() => setGroup(null)}>
              Tous · {cal.data?.athletes.length ?? 0}
            </button>
            {(groups.data?.groups ?? []).map((g) => (
              <button key={g.id} type="button" className={group?.id === g.id ? 'chip active' : 'chip'} aria-pressed={group?.id === g.id} onClick={() => setGroup(group?.id === g.id ? null : g)}>
                {g.name} · {g.athleteIds.length}
              </button>
            ))}
          </div>
        </div>

        {cal.isLoading && <SkeletonList rows={6} avatar={false} />}
        {cal.error && <Placeholder title="Planning indisponible">{(cal.error as Error).message}</Placeholder>}

        {cal.data && (
          <div className={span === 7 ? 'wide-grid wide-grid--week' : 'wide-grid'} style={{ gridTemplateColumns: columns }}>
            <span />
            {weeks.map((week) => (
              <div key={week} style={{ display: 'contents' }}>
                {days.slice(week * 7, week * 7 + 7).map((d) => (
                  <span key={d} className="wide-head" style={d === today ? { color: 'var(--tint)', fontWeight: 700 } : undefined}>
                    {dayShort(d)} {dayjs(d).date()}
                  </span>
                ))}
                <span className="wide-head" style={{ fontWeight: 600 }}>
                  Σ sem.
                </span>
              </div>
            ))}

            {athletes.map((a) => (
              <div key={a.id} style={{ display: 'contents' }}>
                <div className="wide-name">
                  <span className="dot" style={{ background: formOf(a.id) == null ? 'var(--gray)' : formZone(formOf(a.id)!).color }} aria-hidden />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                  {a.ftp && <span className="wide-ftp caption secondary tabular-nums">{a.ftp} W</span>}
                </div>
                {a.error ? (
                  <span className="footnote secondary" style={{ gridColumn: `span ${weeks.length * 8}` }}>
                    Lecture impossible : {a.error}
                  </span>
                ) : (
                  weeks.map((week) => {
                    const load = weekLoad(a, week);
                    const usual = usualWeek(a);
                    return (
                      <div key={week} style={{ display: 'contents' }}>
                        {a.days.slice(week * 7, week * 7 + 7).map((day) => {
                          const kind = cellKind(day);
                          const w = day.workouts[0];
                          // Compétitions, débriefings et notes : visibles dans la case, à côté des séances.
                          const extras = [
                            ...day.races.map((r) => ({ id: r.id, text: `${r.priority ?? 'C'} · ${r.name}`, kind: 'race' as const })),
                            ...(day.others ?? []).map((o) => ({ id: o.id, text: `${o.startTime ? `${o.startTime} ` : ''}${o.name}`, kind: o.kind })),
                          ];
                          // Vue semaine (maquette X) : des pastilles dès qu'il y a quelque chose ; sinon, à partir de deux.
                          const stack = day.workouts.length + extras.length > (span === 7 ? 0 : 1);
                          const menuProps = cellMenu(a, day.date);
                          const bg = w
                            ? sessionColor(w)
                            : kind === 'rest'
                              ? 'color-mix(in srgb, var(--indigo) 22%, var(--cell))'
                              : kind === 'off'
                                ? 'repeating-linear-gradient(135deg, var(--fill-2) 0 2px, transparent 2px 7px)'
                                : kind === 'extra'
                                  ? 'var(--fill-2)'
                                  : 'var(--cell)';
                          const key = `${a.id}|${day.date}`;
                          const content = [...day.workouts.map((x) => x.name), ...extras.map((x) => x.text)];
                          const label = `${a.name}, ${dayjs(day.date).format('dddd D MMMM')} : ${content.length ? content.join(', ') : kind === 'rest' ? 'repos prescrit' : kind === 'off' ? 'indisponible' : kind === 'extra' ? 'sortie hors plan' : 'libre'}`;
                          const dropClass = hover === key ? (dropAllowed(drag, a, day.date) ? ' drop-ok' : ' drop-no') : '';
                          if (stack) {
                            // Plusieurs séances : une pastille par séance, chacune se glisse ou s'ouvre (double-clic).
                            return (
                              <div key={key} data-cell={key} className={`wide-cell stack${dropClass}`} title={label} aria-label={label} {...menuProps}>
                                {day.workouts.map((x) => {
                                  const pill = sessionColor(x);
                                  return (
                                    <div
                                      key={x.id}
                                      className="wide-pill"
                                      title={`${x.name} · ${pillLabel(x, true)}`}
                                      style={{ background: pill, color: textOn(pill) }}
                                      onPointerDown={(e) => startDrag(e, { kind: 'event', athleteId: a.id, event: x, fromDate: day.date, x: e.clientX, y: e.clientY })}
                                      onDoubleClick={() => setEditing({ athleteId: a.id, event: teamWorkoutAsEvent(x, day.date), activityId: x.activityId })}
                                    >
                                      {span === 7 ? <WeekPill w={x} /> : pillLabel(x, false)}
                                    </div>
                                  );
                                })}
                                {extras.map((x) => (
                                  <div key={x.id} className={`wide-pill wide-extra ${x.kind}`}>
                                    {x.text}
                                  </div>
                                ))}
                              </div>
                            );
                          }
                          const only = !w ? extras[0] : undefined;
                          return (
                            <div
                              key={key}
                              data-cell={key}
                              className={`wide-cell${dropClass}${only ? ` wide-extra ${only.kind}` : ''}`}
                              style={only ? undefined : { background: bg, color: w ? textOn(bg) : kind === 'rest' ? 'var(--indigo)' : 'var(--label)', cursor: w ? 'grab' : undefined }}
                              title={label}
                              aria-label={label}
                              {...menuProps}
                              onPointerDown={w ? (e) => startDrag(e, { kind: 'event', athleteId: a.id, event: w, fromDate: day.date, x: e.clientX, y: e.clientY }) : undefined}
                              onDoubleClick={
                                w
                                  ? () => setEditing({ athleteId: a.id, event: teamWorkoutAsEvent(w, day.date), activityId: w.activityId })
                                  : kind === 'rest' && day.rest
                                    ? () => setEditing({ athleteId: a.id, event: teamRestAsEvent(day.rest!, day.date) })
                                    : undefined
                              }
                            >
                              {w ? pillLabel(w, false) : only ? only.text : kind === 'rest' ? 'Repos' : kind === 'extra' ? '✓' : ''}
                            </div>
                          );
                        })}
                        <span className="wide-sum tabular-nums" style={{ color: usual && load > usual * 1.15 ? 'var(--orange)' : undefined }}>
                          {load ? formatLoad(load) : '–'}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            ))}

            <span className="wide-name footnote secondary">Charge équipe</span>
            {weeks.map((week) => (
              <div key={week} style={{ display: 'contents' }}>
                {days.slice(week * 7, week * 7 + 7).map((d) => (
                  <span key={d} className="wide-head tabular-nums">
                    {formatLoad(dayTotal(d)) === '0' ? '' : formatLoad(dayTotal(d))}
                  </span>
                ))}
                <span />
              </div>
            ))}
          </div>
        )}

        <p className="footnote secondary" style={{ marginTop: 12 }}>
          Les cases rayées viennent des disponibilités du profil ; les cases « Repos » sont des repos prescrits (double-clic pour les modifier).
        </p>
        {cal.data && <TeamLoadChart athletes={athletes} from={from} to={to} today={today} />}
        {error && (
          <p role="alert" className="footnote" style={{ color: 'var(--red)' }}>
            {error}
          </p>
        )}
      </section>

      {drag && (
        <div className="wide-ghost" style={{ left: drag.x + 12, top: drag.y + 12 }} aria-hidden>
          {drag.kind === 'library' ? drag.item.name : drag.kind === 'other' ? drag.label : drag.event.name}
          {drag.kind !== 'other' && <div className="caption">{formatLoad(draggedLoad(drag))} de charge</div>}
        </div>
      )}
      {drag && preview && (
        <div className="wide-preview" style={{ left: drag.x + 16, top: drag.y + 64 }} role="status">
          <b>{preview.title}</b>
          <div style={{ color: preview.overload ? 'var(--orange)' : 'var(--label-2)' }}>
            Charge semaine {preview.before} → {preview.after}
            {preview.pct ? ` (+${preview.pct} %)` : ''}
            {preview.overload ? ' · au-delà de l’habitude' : ''}
          </div>
          {preview.intenseEve && <div style={{ color: 'var(--orange)' }}>Séance intense la veille.</div>}
          {preview.sameDay > 0 && <div style={{ color: 'var(--label-2)' }}>S'ajoute à {preview.sameDay === 1 ? 'la séance' : `${preview.sameDay} séances`} déjà prévue{preview.sameDay > 1 ? 's' : ''} ce jour.</div>}
        </div>
      )}

      {undo && (
        <div className="wide-undo" role="status">
          <span>{undo.label}</span>
          <button
            type="button"
            onClick={async () => {
              const u = undo;
              setUndo(null);
              await u.run().catch((err: Error) => setError(err.message));
            }}
          >
            Annuler
          </button>
        </div>
      )}

      {menu && (
        <>
          <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 30 }} onClick={() => setMenu(null)} onContextMenu={(e) => (e.preventDefault(), setMenu(null))} />
          <div
            role="menu"
            aria-label={`${athletes.find((x) => x.id === menu.athleteId)?.name ?? ''}, ${dayjs(menu.date).format('dddd D MMMM')}`}
            className="wide-menu"
            style={{ left: Math.min(menu.x, window.innerWidth - 270), top: Math.min(menu.y, window.innerHeight - 260) }}
            onKeyDown={(e) => e.key === 'Escape' && setMenu(null)}
            ref={(el) => el?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()}
          >
            {(
              [
                ['Ajouter une séance…', () => setAdding({ athleteId: menu.athleteId, date: menu.date, choice: 'Ride' })],
                ['Prescrire du repos…', () => setResting({ athleteId: menu.athleteId, date: menu.date })],
                ['Ajouter un débriefing…', () => setAdding({ athleteId: menu.athleteId, date: menu.date, choice: 'meeting' })],
                ['Ajouter une note…', () => setAdding({ athleteId: menu.athleteId, date: menu.date, choice: 'note' })],
                [`Ouvrir le calendrier de ${athletes.find((x) => x.id === menu.athleteId)?.name ?? 'l’athlète'}`, () => navigate(`/calendrier?athlete=${encodeURIComponent(menu.athleteId)}`)],
              ] as Array<[string, () => void]>
            ).map(([label, run], i, all) => (
              <div key={label} style={{ display: 'contents' }}>
                {/* Ajouter… d'un côté, naviguer de l'autre (maquette X). */}
                {i === all.length - 1 && <div role="separator" className="wide-menu-sep" />}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    run();
                  }}
                >
                  {label}
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {adding && (
        <NewEventSheet
          athleteId={adding.athleteId}
          athleteName={athletes.find((x) => x.id === adding.athleteId)?.name}
          weekStart={startOfWeek(dayjs(adding.date))}
          defaultDay={dayjs(adding.date)}
          allowRest
          initialChoice={adding.choice}
          onClose={() => setAdding(null)}
        />
      )}
      {resting && (
        <RestRangeSheet
          athleteId={resting.athleteId}
          athleteName={athletes.find((x) => x.id === resting.athleteId)?.name}
          defaultFrom={resting.date}
          events={[]}
          onClose={() => setResting(null)}
        />
      )}
      {editing && isPrescribedRest(editing.event) && <RestSheet athleteId={editing.athleteId} event={editing.event} weekStart={weekStart} onClose={() => setEditing(null)} />}
      {editing && !isPrescribedRest(editing.event) && <EditEventSheet athleteId={editing.athleteId} event={editing.event} activityId={editing.activityId} weekStart={weekStart} onClose={() => setEditing(null)} />}
    </div>
  );
}

/** Pastille de la vue semaine : le type se masque quand les cases sont étroites (styles.css), la durée reste. */
function WeekPill({ w }: { w: Parameters<typeof pillParts>[0] }) {
  const p = pillParts(w);
  return (
    <>
      {p.done && '✓ '}
      {p.kind && <span className={p.duration ? 'pill-kind' : undefined}>{p.kind}{p.duration ? ' ' : ''}</span>}
      {p.duration ?? (p.kind ? '' : '·')}
    </>
  );
}
