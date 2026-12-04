import { Cell, Section } from '@/components/ios';
import { FeedbackForm } from '@/components/workout/FeedbackForm';
import { FEELINGS, RPE_LABELS } from '@/components/workout/feelings';
import { useSaveActivityFeedback } from '@/hooks/useCoach';
import type { ActivityFeedback, FeedbackSync } from '@/types';

/** Où en est le ressenti : chez le coach toujours, sur la sortie Intervals.icu selon l'envoi. */
const SYNC_FOOTER: Record<FeedbackSync, string> = {
  none: 'Envoyé à ton coach.',
  sent: 'Envoyé à ton coach. Ressenti et effort sont aussi sur ta sortie Intervals.icu.',
  pending: 'Envoyé à ton coach. Envoi à Intervals.icu en attente.',
  reconnect:
    'Envoyé à ton coach. Pour l’ajouter aussi à ta sortie Intervals.icu, déconnecte-toi puis reconnecte-toi (Réglages) en cochant « Mise à jour des activités » sur l’écran d’Intervals.icu.',
  unsupported: 'Envoyé à ton coach. Sortie importée de Strava : Intervals.icu ne permet pas d’y ajouter ton ressenti.',
  failed: 'Envoyé à ton coach. Intervals.icu ne l’a pas pris : nouvel essai au prochain enregistrement.',
};

/**
 * Ressenti sur une sortie : l'athlète le saisit (ou le corrige) sur SES
 * sorties ; le coach le lit. La note ne quitte pas l'app.
 */
export function ActivityFeedbackSection({
  athleteId,
  activityId,
  feedback,
  editable,
}: {
  athleteId: string;
  activityId: string;
  feedback: ActivityFeedback | null;
  editable: boolean;
}) {
  if (!editable) return <FeedbackReadOnly feedback={feedback} />;
  return <FeedbackEditor athleteId={athleteId} activityId={activityId} feedback={feedback} />;
}

function FeedbackEditor({ athleteId, activityId, feedback }: { athleteId: string; activityId: string; feedback: ActivityFeedback | null }) {
  const save = useSaveActivityFeedback(athleteId, activityId);
  const saved = feedback?.source === 'app';
  return (
    <FeedbackForm
      header="Mon ressenti"
      initial={feedback}
      saved={saved}
      withEffort
      requireFeeling={false}
      submitLabel="Enregistrer"
      savedFooter={feedback ? (saved ? SYNC_FOOTER[feedback.sync] : 'Repris de ta sortie Intervals.icu.') : undefined}
      pending={save.isPending}
      onSubmit={(value) => save.mutateAsync(value)}
    />
  );
}

function FeedbackReadOnly({ feedback }: { feedback: ActivityFeedback | null }) {
  const feeling = FEELINGS.find((f) => f.value === feedback?.feeling);
  return (
    <Section header="Ressenti de l’athlète" footer={feedback?.source === 'intervals' ? 'Saisi dans Intervals.icu.' : undefined}>
      {!feedback && <Cell title={<span className="secondary">Pas encore de ressenti sur cette sortie</span>} />}
      {feeling && (
        <Cell
          leading={<feeling.icon size={22} color={feeling.color} aria-hidden />}
          inset={52}
          title="Ressenti"
          detail={<span style={{ color: feeling.color, fontWeight: 600 }}>{feeling.label}</span>}
        />
      )}
      {feedback?.rpe != null && <Cell title="Effort perçu" detail={<span className="tabular-nums">{`${feedback.rpe} · ${RPE_LABELS[feedback.rpe]}`}</span>} />}
      {feedback?.note && <Cell title={<span style={{ whiteSpace: 'pre-wrap' }}>{feedback.note}</span>} />}
    </Section>
  );
}
