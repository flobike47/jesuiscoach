import { useParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { Cell, MetricGrid, Page, Placeholder, Section, SkeletonList } from '@/components/ios';
import { ActivityCharts } from '@/components/activity/ActivityCharts';
import { ActivityFeedbackSection } from '@/components/activity/ActivityFeedbackSection';
import { ZoneBar } from '@/components/common/ZoneBar';
import { useActivityDetail, useMe } from '@/hooks/useCoach';
import { useAthleteBack } from '@/hooks/useAthleteBack';
import { activityTiles, intervalFigures } from '@/lib/activityMetrics';
import { formatClock, formatHours } from '@/lib/format';
import { ZONE_COLORS } from '@/theme';
import type { ActivityView } from '@/types';

/** Détail d'une sortie : chiffres clés, courbes, ressenti, intervalles, zones. */
export default function ActivityDetail() {
  const { id, activityId } = useParams();
  const back = useAthleteBack(id);
  const { data, isLoading, error } = useActivityDetail(id, activityId);

  return (
    <Page
      title={data?.activity.name ?? 'Sortie'}
      back={back}
      header={
        data && (
          <p className="footnote secondary" style={{ margin: '-6px 0 12px' }}>
            {dayjs(data.activity.date).format('dddd D MMMM · HH:mm')}
          </p>
        )
      }
    >
      {isLoading && <SkeletonList rows={4} avatar={false} />}
      {error && <Placeholder title="Sortie indisponible">{error.message}</Placeholder>}
      {data && <Detail view={data} athleteId={id!} />}
    </Page>
  );
}

function Detail({ view, athleteId }: { view: ActivityView; athleteId: string }) {
  const a = view.activity;
  const { streams } = view;
  const { data: me } = useMe();

  return (
    <>
      <div className="card">
        {/* Chiffres du sport de la sortie : pas de watts pour une course ou une natation. */}
        <MetricGrid items={activityTiles(a)} />
      </div>

      <ActivityCharts streams={streams} intervals={view.intervals} type={a.type} />

      {/* Ressenti : modifiable sur ses propres sorties, en lecture pour le coach. */}
      {me && (
        <ActivityFeedbackSection
          key={a.id}
          athleteId={athleteId}
          activityId={a.id}
          feedback={view.feedback ?? null}
          editable={me.athleteId === athleteId}
        />
      )}

      {(view.intervals.length > 0 || a.decoupling != null) && (
        <Section header="Intervalles" footer={a.decoupling != null ? 'Dérive cardio : hausse du cardio à puissance égale entre la 1re et la 2e moitié. Au-delà de 5 %, l’endurance est encore à construire.' : undefined}>
          {view.intervals.map((iv, i) => (
            <Cell
              key={i}
              title={<span className="tabular-nums">{`${i + 1} · ${formatClock(iv.duration)}`}</span>}
              detail={
                <span className="tabular-nums">{intervalFigures(iv, a.type)}</span>
              }
            />
          ))}
          {a.decoupling != null && (
            <Cell
              title={<span className="secondary">Dérive cardio</span>}
              detail={<span className="tabular-nums" style={{ color: a.decoupling > 5 ? 'var(--orange)' : 'var(--green)' }}>{`${a.decoupling.toLocaleString('fr-FR')} %`}</span>}
            />
          )}
        </Section>
      )}

      {(view.powerZones || view.hrZones) && (
        <Section header="Temps par zone">
          {view.powerZones && <ZoneRow label="Puissance" seconds={view.powerZones} />}
          {view.hrZones && <ZoneRow label="Cardio" seconds={view.hrZones} />}
        </Section>
      )}
    </>
  );
}

function ZoneRow({ label, seconds }: { label: string; seconds: number[] }) {
  return (
    <div style={{ padding: '10px 16px' }}>
      <div className="footnote secondary" style={{ marginBottom: 6 }}>
        {label}
      </div>
      <ZoneBar seconds={seconds} />
      <div className="caption secondary tabular-nums" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 10px', marginTop: 6 }}>
        {seconds.map((s, i) =>
          s > 0 ? (
            <span key={i}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: ZONE_COLORS[i], marginRight: 4 }} />
              Z{i + 1} {formatHours(s)}
            </span>
          ) : null,
        )}
      </div>
    </div>
  );
}
