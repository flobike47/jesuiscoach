import { useState } from 'react';
import dayjs from 'dayjs';
import { Bed } from 'lucide-react';
import { Sheet } from '@/components/ios';
import { DayPicker } from '@/components/calendar/EventSheets';
import { useEventMutations, useRestRange } from '@/hooks/useCalendarData';
import { PRESCRIBED_REST_LABEL, restDetail } from '@/lib/restDay';
import type { AppEvent, EventPatch } from '@/services/calendarApi';

/**
 * Repos prescrit par le coach : carte du calendrier et feuille de modification.
 * Visuellement distinct du « Repos habituel » (gris, venu des disponibilités) :
 * fond indigo teinté et icône de lit.
 */

const restTint = 'color-mix(in srgb, var(--indigo) 16%, transparent)';

/** Carte d'un repos prescrit. Sans `onEdit` (athlète), elle est en lecture seule. */
export function RestCard({ event, onEdit }: { event: AppEvent; onEdit?: () => void }) {
  const detail = restDetail(event);
  const content = (
    <>
      <Bed size={16} color="var(--indigo)" aria-hidden style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--indigo)' }}>{PRESCRIBED_REST_LABEL}</span>
        {detail && <span style={{ fontSize: 13, color: 'var(--label-2)' }}>{detail}</span>}
      </span>
    </>
  );
  const style = { background: restTint, borderRadius: 12, padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left' as const, minHeight: 44, width: '100%' };
  return onEdit ? (
    <button type="button" className="pressable" onClick={onEdit} aria-label={`${PRESCRIBED_REST_LABEL}${detail ? ` : ${detail}` : ''}, modifier`} style={style}>
      {content}
    </button>
  ) : (
    <div style={style}>{content}</div>
  );
}

/** Feuille d'un repos prescrit : consigne, date, ou suppression (coach). */
export function RestSheet({ athleteId, event, weekStart, onClose }: { athleteId: string; event: AppEvent; weekStart: dayjs.Dayjs; onClose: () => void }) {
  const { update, remove } = useEventMutations();
  const current = event.start_date_local.slice(0, 10);
  const [description, setDescription] = useState(event.description ?? '');
  const [date, setDate] = useState(current);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = update.isPending || remove.isPending;
  const eventId = String(event.id);

  const save = async () => {
    setError(null);
    const patch: EventPatch = {};
    if (date !== current) patch.date = date;
    if (description.trim() !== (event.description ?? '')) patch.description = description.trim() || null;
    if (Object.keys(patch).length === 0) return onClose();
    try {
      await update.mutateAsync({ athleteId, eventId, body: patch });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const destroy = async () => {
    if (!confirmDelete) return setConfirmDelete(true);
    setError(null);
    try {
      await remove.mutateAsync({ athleteId, eventId });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={PRESCRIBED_REST_LABEL}
      action={
        <button type="button" onClick={save} disabled={busy} style={{ color: 'var(--tint)', fontWeight: 600, minHeight: 44 }}>
          {update.isPending ? 'Envoi…' : 'OK'}
        </button>
      }
    >
      <div className="group">
        <input className="field" aria-label="Consigne du repos" placeholder="Consigne (facultatif)" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
      </div>
      <p className="section-footer">Aucune séance ne sera proposée ce jour-là. Le repos apparaît aussi comme une note dans Intervals.icu.</p>

      <h3 className="section-header">Déplacer au</h3>
      <DayPicker weekStart={weekStart} value={date} onChange={setDate} />

      <div className="group" style={{ marginTop: 28 }}>
        <button type="button" className="cell" onClick={destroy} disabled={busy} style={{ color: 'var(--red)', justifyContent: 'center' }}>
          {remove.isPending ? 'Suppression…' : confirmDelete ? 'Confirmer la suppression' : 'Supprimer le repos'}
        </button>
      </div>

      {error && (
        <p role="alert" className="footnote" style={{ color: 'var(--red)', margin: '12px 4px 0' }}>
          {error}
        </p>
      )}
    </Sheet>
  );
}

/**
 * Repos sur une période (maquette S) : un repos par jour, du… au… (31 jours au
 * plus), avec l'option de retirer les séances déjà prévues. `events` : ce que
 * la vue a chargé, pour annoncer les séances concernées.
 */
export function RestRangeSheet({ athleteId, athleteName, defaultFrom, events, onClose }: { athleteId: string; athleteName?: string; defaultFrom: string; events: AppEvent[]; onClose: () => void }) {
  const restRange = useRestRange();
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(dayjs(defaultFrom).add(6, 'day').format('YYYY-MM-DD'));
  const [reason, setReason] = useState('');
  const [replace, setReplace] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const days = dayjs(to).diff(dayjs(from), 'day') + 1;
  const planned = events.filter((e) => e.category === 'WORKOUT' && e.start_date_local.slice(0, 10) >= from && e.start_date_local.slice(0, 10) <= to);
  const problem = days < 1 ? 'La fin doit suivre le début.' : days > 31 ? '31 jours au plus d’un coup.' : null;

  const run = async () => {
    setError(null);
    try {
      const res = await restRange.mutateAsync({ athleteId, body: { from, to, reason: reason.trim() || null, replace } });
      if (res.errors.length) return setError(res.errors.map((x) => `${dayjs(x.day).format('dd D MMM')} : ${x.error}`).join(' · '));
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Sheet open onClose={onClose} title="Prescrire du repos">
      {athleteName && <p className="footnote secondary" style={{ margin: '0 4px 10px' }}>Pour {athleteName}</p>}
      <div className="group">
        <label className="cell" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span>Du</span>
          <input type="date" aria-label="Du" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} style={{ background: 'transparent', border: 0, color: 'var(--label-2)', font: 'inherit' }} />
        </label>
        <label className="cell" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span>Au</span>
          <input type="date" aria-label="Au" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} style={{ background: 'transparent', border: 0, color: 'var(--label-2)', font: 'inherit' }} />
        </label>
      </div>
      <div className="group" style={{ marginTop: 12 }}>
        <input className="field" aria-label="Motif" placeholder="Motif (ex. coupure de Noël)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={4000} />
      </div>
      <div className="group" style={{ marginTop: 12 }}>
        <label className="cell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ display: 'flex', flexDirection: 'column' }}>
            <span>Retirer les séances prévues</span>
            <span className="footnote secondary">sinon elles restent, à côté du repos</span>
          </span>
          <input type="checkbox" role="switch" aria-label="Retirer les séances prévues" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
        </label>
      </div>
      {replace && planned.length > 0 && (
        <p className="section-footer">
          Retirées (séances déjà faites exceptées) : {planned.map((e) => `${dayjs(e.start_date_local).format('dd D')} ${e.name ?? 'Séance'}`).join(' · ')}
          {days > 7 ? ' … et celles des semaines suivantes.' : '.'}
        </p>
      )}
      <p className="section-footer">Les jours de repos s’affichent dans son calendrier et sur son écran Aujourd’hui ; les séances récurrentes les sautent.</p>
      {problem && (
        <p role="alert" className="footnote" style={{ color: 'var(--orange)', margin: '8px 4px 0' }}>
          {problem}
        </p>
      )}
      <button type="button" className="button filled block pressable" style={{ marginTop: 14 }} disabled={restRange.isPending || problem != null} onClick={run}>
        {restRange.isPending ? 'Envoi…' : `Prescrire ${days > 1 ? `${days} jours` : '1 jour'} de repos`}
      </button>
      {error && (
        <p role="alert" className="footnote" style={{ color: 'var(--red)', margin: '12px 4px 0' }}>
          {error}
        </p>
      )}
    </Sheet>
  );
}
