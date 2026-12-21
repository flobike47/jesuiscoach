import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, BedDouble, HeartPulse, Moon } from 'lucide-react';
import { Cell, MetricGrid, Page, Placeholder, Rings, Section, SkeletonList } from '@/components/ios';
import { useForme, useMe } from '@/hooks/useCoach';
import { useAthleteBack } from '@/hooks/useAthleteBack';
import { calibrationLeft, deviationLabel, formatSleep, STATUS_COLOR, staleLabel, statusLabel, weekdayInitial } from '@/lib/forme';
import { METRIC_COLORS } from '@/theme';
import type { FormeView as FormeData } from '@/types';

/**
 * Onglet « Forme » : récupération du matin (HRV, FC au repos, sommeil
 * comparés à la normale de l'athlète), sommeil, charge et conseil du jour.
 * Athlète : `/forme` (ses données). Coach : `/athletes/:id/forme`.
 */
export default function Forme() {
  const { id } = useParams();
  const me = useMe();
  const back = useAthleteBack(id);
  if (id) return <FormeScreen id={id} audience="coach" back={back} />;
  if (!me.data) return <Page title="Forme"><SkeletonList rows={5} avatar={false} /></Page>;
  return <FormeScreen id={me.data.athleteId} audience="athlete" />;
}

function FormeScreen({ id, audience, back }: { id: string; audience: 'athlete' | 'coach'; back?: { to: string; label: string } }) {
  const { data, isLoading, error } = useForme(id);
  return (
    <Page title="Forme" back={back} account={audience === 'athlete'}>
      {isLoading && <SkeletonList rows={5} avatar={false} />}
      {error && <Placeholder title="Forme indisponible">{(error as Error).message}</Placeholder>}
      {data && <FormeContent data={data} audience={audience} />}
    </Page>
  );
}

function FormeContent({ data, audience }: { data: FormeData; audience: 'athlete' | 'coach' }) {
  const { recovery, sleep, load, recommendation, alert } = data;
  return (
    <>
      {alert && (
        <div className="card" role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: 'color-mix(in srgb, var(--red) 14%, var(--cell))' }}>
          <AlertTriangle size={20} color="var(--red)" aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div className="headline">Surmenage possible</div>
            <div className="footnote">{alert.text}</div>
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: alert ? 12 : 0 }}>
        {recovery ? <RecoveryHero data={data} audience={audience} /> : <NoRecovery data={data} audience={audience} />}
        <div style={{ borderTop: '0.5px solid var(--separator)', marginTop: 14, paddingTop: 12 }}>
          <div className="headline">{recommendation.title}</div>
          <div className="footnote secondary">{recommendation.text}</div>
          {recommendation.formOnly && <div className="caption secondary" style={{ marginTop: 4 }}>D’après la Forme seulement.</div>}
        </div>
      </div>

      {recovery && (
        <Section header="Mesures du matin" footer={audience === 'athlete' ? 'Comparées à ta normale des 60 derniers jours.' : 'Comparées à la normale de l’athlète sur 60 jours.'}>
          <Measure icon={<HeartPulse size={18} color="var(--pink)" aria-hidden />} title="HRV" value={recovery.hrv != null ? `${recovery.hrv} ms` : '–'} normal={recovery.hrvNormal != null ? `${recovery.hrvNormal} ms` : null} z={recovery.components.hrv} />
          <Measure icon={<HeartPulse size={18} color="var(--red)" aria-hidden />} title="FC au repos" value={recovery.restingHr != null ? `${recovery.restingHr} bpm` : '–'} normal={recovery.restingHrNormal != null ? `${recovery.restingHrNormal} bpm` : null} z={recovery.components.restingHr} />
          <Measure icon={<Moon size={18} color="var(--indigo)" aria-hidden />} title="Sommeil" value={formatSleep(recovery.sleepSecs)} normal={recovery.sleepNeedSecs != null ? `besoin ${formatSleep(recovery.sleepNeedSecs)}` : null} z={recovery.components.sleep} />
        </Section>
      )}

      {sleep && (
        <Section header="Sommeil" footer="Régularité : stabilité de la durée des nuits sur 7 jours (les heures de coucher ne sont pas transmises).">
          <Cell leading={<BedDouble size={18} color="var(--indigo)" aria-hidden />} title="Besoin cette nuit" detail={<span className="tabular-nums">{formatSleep(sleep.needTonightSecs)}</span>} subtitle={`Base ${formatSleep(sleep.baseNeedSecs)}, plus la charge du jour et le rattrapage`} />
          <Cell title="Dernière nuit" detail={<span className="tabular-nums">{formatSleep(sleep.lastNightSecs)}{sleep.performance != null ? ` · ${sleep.performance} %` : ''}</span>} />
          <Cell title="Dette sur 7 nuits" detail={<span className="tabular-nums" style={{ color: sleep.debtSecs > 3 * 3600 ? 'var(--orange)' : undefined }}>{formatSleep(sleep.debtSecs)}</span>} />
          <Cell title="Régularité" detail={<span className="tabular-nums">{sleep.regularity != null ? `${sleep.regularity} / 100` : '–'}</span>} />
        </Section>
      )}

      <Section header="Charge et Forme" footer={load.source === 'app' ? 'Calculées par l’app sur toutes les sorties, quelle que soit la montre.' : 'Valeurs d’Intervals.icu (sorties pas encore copiées dans l’app).'}>
        <div style={{ padding: '12px 16px' }}>
          <MetricGrid
            items={[
              { label: 'Charge du jour', value: Math.round(load.today) },
              { label: 'Charge 7 jours', value: Math.round(load.last7) },
              { label: 'Forme', value: load.form != null ? signed(load.form) : '–', color: METRIC_COLORS.form },
              { label: 'Fitness', value: load.fitness != null ? Math.round(load.fitness) : '–', color: METRIC_COLORS.fitness },
              { label: 'Fatigue', value: load.fatigue != null ? Math.round(load.fatigue) : '–', color: METRIC_COLORS.fatigue },
            ]}
          />
        </div>
      </Section>

      {data.healthConsent && data.history.some((d) => d.score != null) && (
        <Section header="Récupération sur 30 jours">
          <div style={{ padding: '12px 16px' }}>
            <HistoryBars history={data.history} />
          </div>
        </Section>
      )}
    </>
  );
}

function RecoveryHero({ data, audience }: { data: FormeData; audience: 'athlete' | 'coach' }) {
  const r = data.recovery!;
  const color = STATUS_COLOR[r.status];
  const stale = staleLabel(r.date, data.date);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <div style={{ position: 'relative', width: 112, height: 112, flexShrink: 0 }}>
        <Rings rings={[{ progress: r.score / 100, color }]} size={112} stroke={12} label={`Récupération ${r.score} sur 100`} />
        <div aria-hidden style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          <span className="tabular-nums" style={{ fontSize: 34, fontWeight: 700, color }}>{r.score}</span>
        </div>
      </div>
      <div>
        <div className="caption secondary">Récupération</div>
        <div style={{ fontSize: 22, fontWeight: 700, color }}>{statusLabel(r.status, audience)}</div>
        {stale && <div className="caption secondary" style={{ marginTop: 4 }}>{stale}</div>}
      </div>
    </div>
  );
}

/** Pas de score : sans accord santé, en calibrage, ou montre sans HRV ni FC au repos. */
function NoRecovery({ data, audience }: { data: FormeData; audience: 'athlete' | 'coach' }) {
  if (!data.healthConsent) {
    return audience === 'athlete' ? (
      <div>
        <div className="headline">Récupération désactivée</div>
        <p className="footnote secondary" style={{ margin: '4px 0 8px' }}>
          HRV, FC au repos et sommeil sont des données de santé : l’app ne les utilise qu’avec ton accord (le même que pour les blessures).
        </p>
        <Link to="/profil/sante" className="footnote">Donner mon accord</Link>
      </div>
    ) : (
      <div>
        <div className="headline">Récupération non partagée</div>
        <p className="footnote secondary" style={{ margin: '4px 0 0' }}>L’athlète n’a pas donné son accord pour ses données de santé.</p>
      </div>
    );
  }
  const left = calibrationLeft(data.calibration);
  return (
    <div>
      <div className="headline">{left > 0 ? 'Calibrage en cours' : 'Pas de mesure récente'}</div>
      <p className="footnote secondary" style={{ margin: '4px 0 0' }}>
        {left > 0
          ? `Encore ${left} matin${left > 1 ? 's' : ''} de mesures pour établir la normale. Porte la montre la nuit.`
          : 'Aucune HRV ni FC au repos reçue depuis hier. Vérifie que la montre les envoie à Intervals.icu.'}
      </p>
    </div>
  );
}

function Measure({ icon, title, value, normal, z }: { icon: ReactNode; title: string; value: string; normal: string | null; z: number | null }) {
  const dev = deviationLabel(z);
  return (
    <Cell
      leading={icon}
      title={title}
      subtitle={dev ? <span style={{ color: dev.color }}>{dev.text}{normal ? ` · normale ${normal}` : ''}</span> : normal ? `normale ${normal}` : 'pas de mesure'}
      detail={<span className="tabular-nums">{value}</span>}
    />
  );
}

/** Barres des scores sur 30 jours, couleur de l'état ; un jour sans mesure reste un tiret gris. */
function HistoryBars({ history }: { history: FormeData['history'] }) {
  const h = 72;
  const w = 8;
  const gap = 3;
  const scored = history.filter((d) => d.score != null);
  const avg = Math.round(scored.reduce((s, d) => s + (d.score ?? 0), 0) / Math.max(1, scored.length));
  return (
    <div>
      <svg width="100%" viewBox={`0 0 ${history.length * (w + gap)} ${h + 14}`} role="img" aria-label={`Récupération sur 30 jours, moyenne ${avg}`}>
        {history.map((d, i) => {
          const x = i * (w + gap);
          if (d.score == null) return <rect key={d.date} x={x} y={h - 2} width={w} height={2} rx={1} fill="var(--fill-2)" />;
          const bh = Math.max(3, (d.score / 100) * h);
          return <rect key={d.date} x={x} y={h - bh} width={w} height={bh} rx={2} fill={STATUS_COLOR[d.status ?? 'yellow']} />;
        })}
        {history.map((d, i) =>
          i % 7 === (history.length - 1) % 7 ? (
            <text key={`t-${d.date}`} x={i * (w + gap) + w / 2} y={h + 12} textAnchor="middle" fontSize={9} fill="var(--label-2)">
              {weekdayInitial(d.date)}
            </text>
          ) : null,
        )}
      </svg>
      <div className="caption secondary" style={{ marginTop: 4 }}>Moyenne {avg} / 100</div>
    </div>
  );
}

const signed = (n: number) => (n > 0 ? `+${Math.round(n)}` : String(Math.round(n)));
