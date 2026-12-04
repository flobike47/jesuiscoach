import { useState } from 'react';
import dayjs from 'dayjs';
import { NumberStepper } from '@/components/common/NumberStepper';
import { StructureEditor, WorkoutSummary } from '@/components/workout/StructureEditor';
import { CheckCircle2, Lock } from 'lucide-react';
import { Cell, DateRow, Segmented, Sheet } from '@/components/ios';
import { useActivityLink } from '@/hooks/useActivityLink';
import { useEventMutations, useSeriesMutations } from '@/hooks/useCalendarData';
import { weekdayOf } from '@/lib/batchSend';
import { SERIES_MAX_OCCURRENCES, seriesDays } from '@/lib/recurrence';
import { RepeatFields, type RepeatValue } from './RepeatFields';
import { convertForSport } from '@/lib/workoutBlocks';
import { eventTime, isEndurance, SESSION_SPORTS, sessionSportOf, type SessionSport } from '@/lib/sessionType';
import type { AppEvent, EventInput, EventPatch, RacePriority } from '@/services/calendarApi';
import { DEFAULT_FREE_MINUTES, DurationRow, EntryTypePicker, FreeSessionFields, TimeField, TimeRow, type EntryChoice } from './SessionFields';

/** Passage d'un sport à l'autre : la structure suit entre sports d'endurance ; sinon le texte reste (consignes). */
function convertDescription(text: string, from: SessionSport, to: SessionSport): string {
  return isEndurance(from) && isEndurance(to) ? convertForSport(text, to) : text;
}

/** Les sept jours de la semaine, pour choisir une date. */
export function DayPicker({ weekStart, value, onChange }: { weekStart: dayjs.Dayjs; value: string; onChange: (key: string) => void }) {
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, textAlign: 'center' }} role="radiogroup" aria-label="Jour de la semaine">
        {Array.from({ length: 7 }, (_, i) => {
          const d = weekStart.add(i, 'day');
          const key = d.format('YYYY-MM-DD');
          const on = key === value;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={d.format('dddd D MMMM')}
              onClick={() => onChange(key)}
              className="pressable"
              style={{ minHeight: 56, borderRadius: 10, background: on ? 'var(--tint)' : 'var(--fill)', color: on ? '#fff' : undefined }}
            >
              <div className="caption" style={{ opacity: 0.8 }}>{d.format('dd').slice(0, 1).toUpperCase()}</div>
              <div style={{ fontWeight: 600 }} className="tabular-nums">
                {d.date()}
              </div>
            </button>
          );
        })}
      </div>
      <div className="group" style={{ marginTop: 8 }}>
        <DateRow title="Autre date" label="Autre date" value={value} onChange={onChange} required />
      </div>
    </>
  );
}

type EditKind = 'workout' | 'race' | 'note' | 'meeting';

const EDIT_TITLES: Record<EditKind, string> = { workout: 'Séance', race: 'Compétition', note: 'Note', meeting: 'Débriefing' };
const THE: Record<EditKind, string> = { workout: 'la séance', race: 'la compétition', note: 'la note', meeting: 'le débriefing' };
const OF: Record<EditKind, string> = { workout: 'de la séance', race: 'de la compétition', note: 'de la note', meeting: 'du débriefing' };

/** Séance, compétition, débriefing ou note : le formulaire n'est pas le même. */
function editKindOf(event: AppEvent): EditKind {
  if (event.category?.startsWith('RACE_') || event.kind === 'race') return 'race';
  if (event.kind === 'meeting') return 'meeting';
  if (event.category === 'NOTE' || event.kind === 'note') return 'note';
  return 'workout';
}

const minutesOf = (sec: number | null | undefined) => (sec ? Math.round(sec / 60) : null);

/**
 * Feuille d'un événement du calendrier : nom, heure, date, suppression ; pour une
 * séance, son type et sa structure (vélo, course, natation) ou sa durée, son effort
 * visé et ses consignes (renfo, mobilité, autre) ; pour une note ou un débriefing,
 * son texte. `activityId` : la sortie qui réalise la séance (lien).
 */
export function EditEventSheet({
  athleteId,
  event,
  weekStart,
  onClose,
  initialDate,
  activityId,
  locked = false,
}: {
  athleteId: string;
  event: AppEvent;
  weekStart: dayjs.Dayjs;
  onClose: () => void;
  initialDate?: string;
  activityId?: string | null;
  /** Séance prévue par le coach, vue par l'athlète : il peut la reporter, pas la modifier ni la supprimer. */
  locked?: boolean;
}) {
  const { update, remove } = useEventMutations();
  const series = useSeriesMutations();
  const activityLink = useActivityLink();
  const kind = editKindOf(event);
  /** Occurrence d'une série : choix « cette séance » / « celle-ci et les suivantes » (maquette R). */
  const [ask, setAsk] = useState<{ mode: 'save'; patch: EventPatch } | { mode: 'delete' } | null>(null);
  const current = event.start_date_local.slice(0, 10);
  const initialSport = sessionSportOf(event.type);
  const initialTime = eventTime(event) ?? '';
  const [name, setName] = useState(event.name ?? '');
  const [sport, setSport] = useState<SessionSport>(initialSport);
  const [description, setDescription] = useState(event.description ?? '');
  const [date, setDate] = useState(initialDate ?? current);
  const [time, setTime] = useState(initialTime);
  const [minutes, setMinutes] = useState<number | null>(minutesOf(event.durationSec));
  const [effort, setEffort] = useState<number | null>(event.targetRpe ?? null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = update.isPending || remove.isPending || series.update.isPending || series.stop.isPending;
  const eventId = String(event.id);
  const done = activityId ? activityLink(athleteId, activityId) : null;

  const changeSport = (next: EntryChoice) => {
    const to = next as SessionSport;
    if (to === sport) return;
    setDescription(convertDescription(description, sport, to));
    setSport(to);
  };

  const save = async () => {
    setError(null);
    if (!name.trim()) return setError('Le nom est requis.');
    const patch: EventPatch = {};
    if (date !== current) patch.date = date;
    if (locked) {
      // Seul le report est permis (le BFF refuse tout autre changement : 403).
      if (!patch.date) return onClose();
      try {
        await update.mutateAsync({ athleteId, eventId, body: patch });
        onClose();
      } catch (e) {
        setError((e as Error).message);
      }
      return;
    }
    if (time !== initialTime) patch.startTime = time || null;
    if (name.trim() !== (event.name ?? '')) patch.name = name.trim();
    if (kind === 'workout' && sport !== initialSport) patch.sport = sport;
    if (kind === 'workout') {
      // Séance en paliers : la durée vient de la structure, pas de durée ni d'effort saisis.
      const durationSec = isEndurance(sport) || minutes == null ? null : minutes * 60;
      const targetRpe = isEndurance(sport) ? null : effort;
      if (durationSec !== (event.durationSec ?? null)) patch.durationSec = durationSec;
      if (targetRpe !== (event.targetRpe ?? null)) patch.targetRpe = targetRpe;
    }
    if (kind !== 'race' && description !== (event.description ?? '')) patch.description = description;
    if (Object.keys(patch).length === 0) return onClose();
    // Occurrence d'une série, et pas seulement déplacée : on demande la portée.
    if (event.seriesId && Object.keys(patch).some((k) => k !== 'date')) return setAsk({ mode: 'save', patch });
    try {
      await update.mutateAsync({ athleteId, eventId, body: patch });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** « Celle-ci et les suivantes » : la série (gabarit + occurrences à venir) ; un déplacement ne vaut que pour celle-ci. */
  const saveFollowing = async (patch: EventPatch) => {
    if (!event.seriesId) return;
    setAsk(null);
    setError(null);
    const { date: moved, ...rest } = patch;
    try {
      const res = await series.update.mutateAsync({ athleteId, seriesId: event.seriesId, from: current, body: rest });
      if (moved) await update.mutateAsync({ athleteId, eventId, body: { date: moved } });
      if (res.errors.length) return setError(res.errors.map((x) => `${dayjs(x.day).format('dd D MMM')} : ${x.error}`).join(' · '));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const saveThisOne = async (patch: EventPatch) => {
    setAsk(null);
    setError(null);
    try {
      await update.mutateAsync({ athleteId, eventId, body: patch });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  /** « Arrêter la série » à partir de cette séance : elle et les suivantes disparaissent. */
  const stopFollowing = async () => {
    if (!event.seriesId) return;
    setAsk(null);
    setError(null);
    try {
      const res = await series.stop.mutateAsync({ athleteId, seriesId: event.seriesId, from: current });
      if (res.errors.length) return setError(res.errors.map((x) => `${dayjs(x.day).format('dd D MMM')} : ${x.error}`).join(' · '));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const destroy = async () => {
    if (event.seriesId && !confirmDelete) return setAsk({ mode: 'delete' });
    if (!confirmDelete) return setConfirmDelete(true);
    setError(null);
    try {
      await remove.mutateAsync({ athleteId, eventId });
      onClose();
    } catch (e) {
      // La ligne reste (en erreur) : on garde la feuille ouverte, un nouvel essai relance la suppression.
      setConfirmDelete(false);
      setError((e as Error).message);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={EDIT_TITLES[kind]}
      action={
        <button type="button" onClick={save} disabled={busy} style={{ color: 'var(--tint)', fontWeight: 600, minHeight: 44 }}>
          {update.isPending ? 'Envoi…' : 'OK'}
        </button>
      }
    >
      {done && (
        <div className="group" style={{ marginBottom: 12 }}>
          <Cell
            to={done.to}
            state={done.state}
            leading={<CheckCircle2 size={22} color="var(--green)" aria-hidden />}
            inset={46}
            title="Voir la sortie réalisée"
            subtitle="Puissance, cardio, zones et intervalles"
          />
        </div>
      )}
      {locked && (
        <>
          <p className="footnote secondary" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '0 4px 10px' }}>
            <Lock size={13} aria-hidden /> Prévue par ton coach : tu peux la reporter, pas la modifier.
          </p>
          <div className="group" style={{ padding: '12px 16px' }}>
            <div className="headline">{event.name ?? 'Séance'}</div>
            {initialTime && <div className="footnote secondary">{initialTime}</div>}
          </div>
          {kind === 'workout' && isEndurance(sport) && event.description && (
            <div style={{ marginTop: 12 }}>
              <WorkoutSummary description={event.description} sport={sport} />
            </div>
          )}
          {(!(kind === 'workout' && isEndurance(sport)) || !event.description) && event.description && (
            <p style={{ whiteSpace: 'pre-wrap', margin: '12px 4px 0', fontSize: 15 }}>{event.description}</p>
          )}
        </>
      )}
      {!locked && kind === 'workout' && (
        <div style={{ marginBottom: 12 }}>
          <EntryTypePicker value={sport} onChange={changeSport} choices={SESSION_SPORTS} />
        </div>
      )}
      {!locked && (
        <div className="group">
          <input className="field" aria-label={`Nom ${OF[kind]}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </div>
      )}
      {!locked && kind !== 'race' && <TimeField value={time} onChange={setTime} />}
      {!locked && kind === 'workout' && isEndurance(sport) && (
        <>
          <h3 className="section-header">Structure</h3>
          <StructureEditor key={sport} description={description} sport={sport} onChange={setDescription} />
        </>
      )}
      {!locked && kind === 'workout' && !isEndurance(sport) && (
        <FreeSessionFields minutes={minutes} onMinutes={setMinutes} effort={effort} onEffort={setEffort} instructions={description} onInstructions={setDescription} />
      )}
      {!locked && (kind === 'note' || kind === 'meeting') && (
        <div className="group" style={{ marginTop: 12 }}>
          <textarea
            className="field"
            aria-label={kind === 'meeting' ? 'Ordre du jour' : 'Texte de la note'}
            placeholder={kind === 'meeting' ? 'Ordre du jour, lien de visio (facultatif)' : 'Texte (facultatif)'}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={4000}
          />
        </div>
      )}

      <h3 className="section-header">Déplacer au</h3>
      <DayPicker weekStart={weekStart} value={date} onChange={setDate} />
      <p className="section-footer">
        {kind === 'workout'
          ? 'La séance est mise à jour dans Intervals.icu, puis sur la montre ou le compteur à leur prochaine synchro.'
          : 'Le calendrier est mis à jour dans Intervals.icu.'}
      </p>

      {!locked && (
        <div className="group" style={{ marginTop: 28 }}>
          <button type="button" className="cell" onClick={destroy} disabled={busy} style={{ color: 'var(--red)', justifyContent: 'center' }}>
            {remove.isPending ? 'Suppression…' : confirmDelete ? 'Confirmer la suppression' : `Supprimer ${THE[kind]}`}
          </button>
        </div>
      )}
      {confirmDelete && !remove.isPending && (
        <p className="section-footer">
          {kind === 'workout'
            ? done
              ? "La séance prévue disparaîtra du calendrier ; la sortie réalisée est conservée."
              : "La séance disparaîtra du calendrier de l'athlète et de sa montre."
            : kind === 'meeting'
              ? "Il disparaîtra du calendrier de l'athlète."
              : "Elle disparaîtra du calendrier de l'athlète."}
        </p>
      )}

      {error && (
        <p role="alert" className="footnote" style={{ color: 'var(--red)', margin: '12px 4px 0' }}>
          {error}
        </p>
      )}

      {ask && (
        <Sheet open onClose={() => setAsk(null)} title="Séance récurrente ↻">
          <p className="footnote secondary" style={{ margin: '0 4px 12px', lineHeight: 1.4 }}>
            {ask.mode === 'save'
              ? 'Cette séance fait partie d’une série. Une séance modifiée seule garde ↻ mais ne suit plus les changements de la série.'
              : 'Cette séance fait partie d’une série.'}
          </p>
          <div className="group">
            {ask.mode === 'save' ? (
              <>
                <button type="button" className="cell" style={{ color: 'var(--tint)', justifyContent: 'center' }} onClick={() => saveThisOne(ask.patch)}>
                  Cette séance seulement
                </button>
                <button type="button" className="cell" style={{ color: 'var(--tint)', justifyContent: 'center' }} onClick={() => saveFollowing(ask.patch)}>
                  Celle-ci et les suivantes
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="cell"
                  style={{ color: 'var(--red)', justifyContent: 'center' }}
                  onClick={() => {
                    setAsk(null);
                    setConfirmDelete(true);
                  }}
                >
                  Supprimer cette séance seulement
                </button>
                <button type="button" className="cell" style={{ color: 'var(--red)', justifyContent: 'center' }} onClick={stopFollowing}>
                  Arrêter la série à partir de celle-ci
                </button>
              </>
            )}
          </div>
          <div className="group" style={{ marginTop: 12 }}>
            <button type="button" className="cell" style={{ justifyContent: 'center', fontWeight: 600, color: 'var(--tint)' }} onClick={() => setAsk(null)}>
              Annuler
            </button>
          </div>
        </Sheet>
      )}
    </Sheet>
  );
}

const NEW_CHOICES: readonly EntryChoice[] = ['Ride', 'Run', 'Swim', 'Strength', 'Mobility', 'meeting', 'Other', 'race', 'rest', 'note'];

/**
 * Feuille d'ajout (maquettes O et P) : une séance (vélo, course, natation en
 * paliers ; renfo, mobilité, autre en durée + consignes), un débriefing, une
 * compétition (A/B/C), une note ou, pour le coach (`allowRest`), un repos prescrit.
 */
export function NewEventSheet({
  athleteId,
  athleteName,
  weekStart,
  defaultDay,
  onClose,
  allowRest = false,
  initialChoice = 'Ride',
}: {
  athleteId: string;
  /** Pour qui (coach) : « Pour Camille · jeudi 3 décembre ». Absent : l'athlète ajoute pour lui-même. */
  athleteName?: string;
  weekStart: dayjs.Dayjs;
  defaultDay: dayjs.Dayjs;
  onClose: () => void;
  allowRest?: boolean;
  /** Type présélectionné (menu du planning : « Ajouter un débriefing », « Ajouter une note »). */
  initialChoice?: EntryChoice;
}) {
  const { create } = useEventMutations();
  const series = useSeriesMutations();
  const [choice, setChoice] = useState<EntryChoice>(initialChoice);
  const [repeat, setRepeat] = useState<RepeatValue>(() => ({ on: false, weekdays: [weekdayOf(defaultDay.format('YYYY-MM-DD'))], weeks: 4 }));
  const [name, setName] = useState('');
  const [date, setDate] = useState(defaultDay.format('YYYY-MM-DD'));
  const [time, setTime] = useState('');
  const [description, setDescription] = useState('');
  const [minutes, setMinutes] = useState<number | null>(() => DEFAULT_FREE_MINUTES[initialChoice as SessionSport] ?? null);
  const [effort, setEffort] = useState<number | null>(null);
  const [priority, setPriority] = useState<RacePriority>('B');
  const [km, setKm] = useState<number | null>(null);
  const [goalText, setGoalText] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** Le choix du jour s'ouvre sur « changer » : la date est déjà dans la ligne « Pour … ». */
  const [pickingDay, setPickingDay] = useState(false);
  /** Dernier ajout quand on enchaîne (« Enregistrer et en ajouter une autre »). */
  const [added, setAdded] = useState<string | null>(null);
  const isSession = (SESSION_SPORTS as readonly string[]).includes(choice);
  const sport = isSession ? (choice as SessionSport) : null;

  const pick = (next: EntryChoice) => {
    if (next === choice) return;
    // La structure suit d'un sport d'endurance à l'autre ; ailleurs, le texte reste tel quel.
    if (sport && (SESSION_SPORTS as readonly string[]).includes(next)) setDescription(convertDescription(description, sport, next as SessionSport));
    // Durée proposée (renfo 45 min, mobilité 30 min) tant qu'aucune n'est saisie.
    if (minutes == null) setMinutes(DEFAULT_FREE_MINUTES[next as SessionSport] ?? null);
    setChoice(next);
  };

  /** `again` : la feuille reste ouverte, même jour et même type, champs vidés. */
  const save = async (again = false) => {
    setError(null);
    setAdded(null);
    // Un repos sans nom s'appelle « Repos » (le BFF le nomme).
    if (!name.trim() && choice !== 'rest') return setError('Le nom est requis.');
    const kind = sport ? 'workout' : (choice as Exclude<EntryChoice, SessionSport>);
    const body: EventInput = { kind, date, name: name.trim() };
    if (kind !== 'rest' && time) body.startTime = time;
    if (sport) {
      Object.assign(body, { sport, description });
      if (!isEndurance(sport)) Object.assign(body, { durationSec: minutes ? minutes * 60 : null, targetRpe: effort });
    }
    if (kind === 'race') Object.assign(body, { racePriority: priority, raceDistanceM: km ? Math.round(km * 1000) : null, raceGoal: goalText.trim() || null });
    if (kind === 'note' || kind === 'rest' || kind === 'meeting') Object.assign(body, { description: description || null });
    // Série récurrente : séance ou débriefing, certains jours de la semaine, pendant N semaines.
    if (repeat.on && (kind === 'workout' || kind === 'meeting')) {
      if (repeat.weekdays.length === 0) return setError('Choisis au moins un jour de la semaine.');
      if (seriesDays(date, repeat.weekdays, repeat.weeks).length > SERIES_MAX_OCCURRENCES) return setError(`${SERIES_MAX_OCCURRENCES} séances au plus par série.`);
      try {
        const res = await series.create.mutateAsync({ athleteId, body: { ...body, kind, weekdays: repeat.weekdays, startDay: date, weeks: repeat.weeks } });
        const notes = [
          ...res.skipped.map((x) => `${dayjs(x.day).format('dd D MMM')} sauté (${x.reason})`),
          ...res.errors.map((x) => `${dayjs(x.day).format('dd D MMM')} : ${x.error}`),
        ];
        // Tout est passé : on ferme ; sinon on montre ce qui a été sauté ou n'a pas pu partir.
        if (notes.length === 0 && !again) return onClose();
        setAdded(`${body.name} ↻ ${res.created} séance${res.created > 1 ? 's' : ''}${notes.length ? ` — ${notes.join(' · ')}` : ''}`);
      } catch (e) {
        setError((e as Error).message);
      }
      return;
    }
    try {
      await create.mutateAsync({ athleteId, body });
      if (!again) return onClose();
      setAdded(body.name || 'Repos');
      setName('');
      setDescription('');
      setTime('');
      setMinutes(DEFAULT_FREE_MINUTES[choice as SessionSport] ?? null);
      setEffort(null);
      setKm(null);
      setGoalText('');
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const pending = create.isPending || series.create.isPending;
  const repeating = repeat.on && (sport != null || choice === 'meeting');
  const count = repeating ? seriesDays(date, repeat.weekdays, repeat.weeks).length : 1;
  const free = sport != null && !isEndurance(sport);

  return (
    <Sheet
      open
      onClose={onClose}
      title={sport ? 'Nouvelle séance' : 'Ajouter'}
      footer={
        <>
          {added && (
            <p role="status" className="footnote" style={{ color: 'var(--green)', margin: 0 }}>
              {added.includes('↻') ? added : `« ${added} » ajoutée le ${dayjs(date).format('D MMMM')}. Ajoute la suivante.`}
            </p>
          )}
          {error && (
            <p role="alert" className="footnote" style={{ color: 'var(--red)', margin: 0 }}>
              {error}
            </p>
          )}
          <button type="button" className="button filled block pressable" onClick={() => save()} disabled={pending}>
            {pending ? 'Envoi…' : count > 1 ? `Ajouter ${count} séances` : 'Ajouter'}
          </button>
          <button type="button" className="pressable" onClick={() => save(true)} disabled={pending} style={{ color: 'var(--tint)', fontWeight: 600, minHeight: 44 }}>
            Enregistrer et en ajouter une autre
          </button>
        </>
      }
    >
      <p className="footnote secondary" style={{ margin: '0 4px 12px' }}>
        {athleteName && (
          <>
            Pour <b style={{ color: 'var(--label)' }}>{athleteName}</b> ·{' '}
          </>
        )}
        <span>{dayjs(date).format('dddd D MMMM')}</span> ·{' '}
        <button type="button" aria-expanded={pickingDay} onClick={() => setPickingDay((v) => !v)} style={{ color: 'var(--tint)', fontSize: 'inherit', minHeight: 32 }}>
          {pickingDay ? 'fermer' : 'changer'}
        </button>
      </p>
      {pickingDay && (
        <div style={{ marginBottom: 12 }}>
          <DayPicker weekStart={weekStart} value={date} onChange={setDate} />
        </div>
      )}
      <h3 className="section-header" style={{ marginTop: 0 }}>Type</h3>
      <EntryTypePicker value={choice} onChange={pick} choices={NEW_CHOICES.filter((c) => allowRest || c !== 'rest')} />
      <div className="group" style={{ marginTop: 12 }}>
        <label className="cell picker-row">
          <span>Nom</span>
          <input
            className="field"
            aria-label="Nom"
            placeholder={choice === 'rest' ? 'Repos' : 'obligatoire'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            style={{ flex: 1, minWidth: 0, padding: 0, textAlign: 'right', color: 'var(--label-2)' }}
          />
        </label>
        {choice !== 'rest' && <TimeRow value={time} onChange={setTime} />}
        {free && <DurationRow minutes={minutes} onMinutes={setMinutes} />}
      </div>

      {sport && isEndurance(sport) && (
        <>
          <h3 className="section-header">Structure</h3>
          <StructureEditor key={sport} description={description} sport={sport} onChange={setDescription} />
        </>
      )}

      {sport && !isEndurance(sport) && (
        <FreeSessionFields minutes={minutes} onMinutes={setMinutes} effort={effort} onEffort={setEffort} instructions={description} onInstructions={setDescription} showDuration={false} />
      )}

      {choice === 'meeting' && (
        <>
          <div className="group" style={{ marginTop: 12 }}>
            <textarea className="field" aria-label="Ordre du jour" placeholder="Ordre du jour, lien de visio (facultatif)" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
          </div>
          <p className="section-footer">Un rendez-vous avec l'athlète : visible dans son calendrier, rien n'est envoyé à la montre.</p>
        </>
      )}

      {(sport || choice === 'meeting') && <RepeatFields start={date} value={repeat} onChange={setRepeat} />}

      {choice === 'race' && (
        <>
          <h3 className="section-header">Priorité</h3>
          <Segmented<RacePriority>
            label="Priorité"
            value={priority}
            onChange={setPriority}
            options={[
              { value: 'A', label: 'A' },
              { value: 'B', label: 'B' },
              { value: 'C', label: 'C' },
            ]}
          />
          <div style={{ marginTop: 12 }}>
            <NumberStepper label="Distance" value={km} onChange={setKm} min={0} max={1000} step={1} unit="km" />
          </div>
          <div className="group" style={{ marginTop: 12 }}>
            <input className="field" aria-label="Objectif" placeholder="Objectif (ex. finir en 4 h 30)" value={goalText} onChange={(e) => setGoalText(e.target.value)} maxLength={200} />
          </div>
        </>
      )}

      {choice === 'rest' && (
        <>
          <div className="group" style={{ marginTop: 12 }}>
            <input className="field" aria-label="Consigne du repos" placeholder="Consigne (facultatif)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
          </div>
          <p className="section-footer">Un repos prescrit : aucune séance ne sera proposée ce jour-là. L'athlète le voit dans son calendrier.</p>
        </>
      )}

      {choice === 'note' && (
        <div className="group" style={{ marginTop: 12 }}>
          <input className="field" aria-label="Texte de la note" placeholder="Texte (facultatif)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
        </div>
      )}

    </Sheet>
  );
}
