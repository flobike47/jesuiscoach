import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, BedDouble, CalendarDays, HeartPulse, Moon, TrendingUp } from 'lucide-react';
import { Cell, Page, Placeholder, Rings, Section, SkeletonList } from '@/components/ios';
import { MorningCard } from '@/components/forme/MorningCard';
import { MorningGrid } from '@/components/forme/MorningGrid';
import { useForme, useMe } from '@/hooks/useCoach';
import { useAthleteBack } from '@/hooks/useAthleteBack';
import { formZone } from '@/lib/form';
import {
  adviceOf,
  calibrationLeft,
  formatSleep,
  measureLabel,
  MORNING_QUESTIONS,
  morningColor,
  morningWord,
  STATUS_COLOR,
  staleLabel,
  statusLabel,
  weekdayInitial,
  whySentence,
  type Audience,
  type Measure,
} from '@/lib/forme';
import type { FormeView as FormeData } from '@/types';

/**
 * Onglet « Récupération » : récupération du matin (HRV, FC au repos, sommeil
 * comparés à la normale de l'athlète), ressenti du matin, conseil du jour
 * avec la séance prévue, nuit à venir et Forme.
 * Athlète : `/recuperation` (ses données). Coach : `/athletes/:id/recuperation`.
 */
export default function Recuperation() {
  const { id } = useParams();
  const me = useMe();
  const back = useAthleteBack(id);
  if (id) return <RecoveryScreen id={id} audience="coach" back={back} />;
  if (!me.data) return <Page title="Récupération"><SkeletonList rows={5} avatar={false} /></Page>;
  return <RecoveryScreen id={me.data.athleteId} audience="athlete" />;
}

function RecoveryScreen({ id, audience, back }: { id: string; audience: Audience; back?: { to: string; label: string } }) {
  const { data, isLoading, error } = useForme(id);
  return (
    <Page title="Récupération" back={back} account={audience === 'athlete'}>
      {isLoading && <SkeletonList rows={5} avatar={false} />}
      {error && <Placeholder title="Récupération indisponible">{(error as Error).message}</Placeholder>}
      {data && <RecoveryContent data={data} audience={audience} athleteId={id} />}
    </Page>
  );
}

function RecoveryContent({ data, audience, athleteId }: { data: FormeData; audience: Audience; athleteId: string }) {
  const { recovery, sleep, load, alert, morning } = data;
  const [editing, setEditing] = useState(false);
  const athlete = audience === 'athlete';
  const askMorning = athlete && data.healthConsent && (!morning.today || editing);
  return (
    <>
      {alert && (
        <div className="card" role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: 'color-mix(in srgb, var(--red) 14%, var(--cell))', marginBottom: 12 }}>
          <AlertTriangle size={20} color="var(--red)" aria-hidden style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div className="headline">Surmenage possible</div>
            <div className="footnote">{alert.text}</div>
          </div>
        </div>
      )}

      {askMorning && <MorningCard key={morning.today?.day ?? 'new'} today={data.date} saved={morning.today} onDone={() => setEditing(false)} />}

      <div className="card" style={{ marginTop: askMorning ? 20 : 0 }}>
        {recovery ? <RecoveryHero data={data} audience={audience} /> : <NoRecovery data={data} audience={audience} />}
        <Advice data={data} audience={audience} athleteId={athleteId} />
      </div>

      {morning.today && !askMorning && athlete && (
        <Section
          header={
            <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              Ton ressenti ce matin
              <button type="button" className="pressable" onClick={() => setEditing(true)} style={{ color: 'var(--tint)', background: 'none', border: 'none', fontSize: 15, minHeight: 44, cursor: 'pointer', textTransform: 'none' }}>
                Modifier
              </button>
            </span>
          }
          footer="Ton coach le voit aussi."
        >
          {MORNING_QUESTIONS.map((q) => (
            <Cell
              key={q.field}
              title={q.label}
              detail={<span style={{ color: morningColor(morning.today![q.field]), fontWeight: morningColor(morning.today![q.field]) ? 600 : undefined }}>{morningWord(q.field, morning.today![q.field])}</span>}
            />
          ))}
          {morning.today.note && <Cell title="Ton mot" subtitle={morning.today.note} />}
        </Section>
      )}

      {!athlete && data.healthConsent && (
        <Section header="Son ressenti, 7 derniers matins" footer={morning.today ? undefined : 'Pas encore de ressenti saisi ce matin.'}>
          <MorningGrid days={morning.days} today={data.date} />
          {morning.today?.note && <Cell title="Son mot ce matin" subtitle={morning.today.note} />}
        </Section>
      )}

      {recovery && (
        <Section
          header="Mesures du matin"
          footer={`Comparées à ${athlete ? 'ta normale des 60 derniers jours' : 'sa normale des 60 derniers jours'}. La variabilité cardiaque (HRV) monte quand le corps est reposé ; la FC au repos, elle, baisse.`}
        >
          <MeasureRow measure="hrv" icon={<HeartPulse size={18} color="var(--pink)" aria-hidden />} title="Variabilité cardiaque" value={recovery.hrv != null ? `${recovery.hrv} ms` : '–'} normal={recovery.hrvNormal != null ? `normale ${recovery.hrvNormal} ms` : null} z={recovery.components.hrv} />
          <MeasureRow measure="restingHr" icon={<HeartPulse size={18} color="var(--red)" aria-hidden />} title="FC au repos" value={recovery.restingHr != null ? `${recovery.restingHr} bpm` : '–'} normal={recovery.restingHrNormal != null ? `normale ${recovery.restingHrNormal} bpm` : null} z={recovery.components.restingHr} />
          <MeasureRow
            measure="sleep"
            icon={<Moon size={18} color="var(--indigo)" aria-hidden />}
            title="Sommeil"
            value={formatSleep(recovery.sleepSecs)}
            normal={sleep?.performance != null && recovery.sleepNeedSecs != null ? `${sleep.performance} % ${athlete ? 'de ton' : 'de son'} besoin (${formatSleep(recovery.sleepNeedSecs)})` : null}
            z={recovery.components.sleep}
          />
        </Section>
      )}

      {sleep && (
        <Section header="Cette nuit" footer={`${athlete ? 'Ton' : 'Son'} besoin habituel (${formatSleep(sleep.baseNeedSecs)}), plus un peu pour la charge du jour et pour rattraper le retard.`}>
          <Cell leading={<BedDouble size={18} color="var(--indigo)" aria-hidden />} title="Durée à viser" detail={<span className="tabular-nums" style={{ color: 'var(--label)', fontWeight: 600 }}>{formatSleep(sleep.needTonightSecs)}</span>} />
          <Cell
            leading={<span aria-hidden style={{ width: 18 }} />}
            title="Sommeil en retard"
            subtitle="sur les 7 dernières nuits"
            detail={<span className="tabular-nums" style={{ color: sleep.debtSecs > 3 * 3600 ? 'var(--orange)' : undefined }}>{formatSleep(sleep.debtSecs)}</span>}
          />
        </Section>
      )}

      <Section header="Entraînement" footer={athlete ? 'La courbe de forme et la charge sont dans Progrès.' : 'Courbe de forme et charge sur sa fiche.'}>
        <Cell
          to={athlete ? '/progres' : `/athletes/${encodeURIComponent(athleteId)}`}
          leading={<TrendingUp size={18} color="var(--yellow)" aria-hidden />}
          title="Forme"
          subtitle={load.form != null ? (athlete ? formZone(load.form).athleteLabel : formZone(load.form).label) : 'Pas encore calculée'}
          detail={<span className="tabular-nums">{load.form != null ? signed(load.form) : '–'}</span>}
          chevron
        />
      </Section>

      {data.healthConsent && data.history.some((d) => d.score != null) && (
        <Section header="30 derniers jours">
          <div className="cell" style={{ display: 'block' }}>
            <HistoryBars history={data.history} />
          </div>
        </Section>
      )}
    </>
  );
}

function RecoveryHero({ data, audience }: { data: FormeData; audience: Audience }) {
  const r = data.recovery!;
  const color = STATUS_COLOR[r.status];
  const stale = staleLabel(r.date, data.date, audience);
  const why = whySentence(r, data.morning.today);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <div style={{ position: 'relative', width: 104, height: 104, flexShrink: 0 }}>
        <Rings rings={[{ progress: r.score / 100, color }]} size={104} stroke={11} label={`Récupération ${r.score} sur 100`} />
        <div aria-hidden style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
          <span className="tabular-nums" style={{ fontSize: 32, fontWeight: 700, color }}>{r.score}</span>
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 21, fontWeight: 700, lineHeight: 1.2, color }}>{statusLabel(r.status, audience)}</div>
        {why && <div style={{ marginTop: 6, fontSize: 15, lineHeight: 1.35, color: 'var(--label-2)' }}>{why}</div>}
        {stale && <div className="caption secondary" style={{ marginTop: 4 }}>{stale}</div>}
      </div>
    </div>
  );
}

/** Pas de score : sans accord santé, en calibrage, ou montre sans HRV ni FC au repos. */
function NoRecovery({ data, audience }: { data: FormeData; audience: Audience }) {
  const athlete = audience === 'athlete';
  if (!data.healthConsent) {
    return athlete ? (
      <div>
        <div className="headline">Récupération désactivée</div>
        <p className="footnote secondary" style={{ margin: '4px 0 8px' }}>
          HRV, FC au repos, sommeil et ressenti du matin sont des données de santé : l’app ne les utilise qu’avec ton accord (le même que pour les blessures).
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
  const why = whySentence(null, data.morning.today);
  let text: string;
  if (left > 0) text = athlete ? `Encore ${left} matin${left > 1 ? 's' : ''} de mesures pour établir ta normale. Porte la montre la nuit.` : `Encore ${left} matin${left > 1 ? 's' : ''} de mesures pour établir sa normale.`;
  else text = athlete ? 'Aucune mesure reçue depuis hier. Synchronise ta montre dans son app (Coros, Garmin…), la mesure arrive ensuite dans quelques minutes.' : 'Aucune mesure reçue depuis hier : sa montre n’a pas été synchronisée.';
  return (
    <div>
      <div className="headline">{left > 0 ? 'Calibrage en cours' : 'Pas de mesure récente'}</div>
      <p className="footnote secondary" style={{ margin: '4px 0 0' }}>{text}</p>
      {why && <p className="footnote" style={{ margin: '6px 0 0' }}>{why}</p>}
    </div>
  );
}

/** Conseil du jour et séance prévue : le plan du coach reste la référence. */
function Advice({ data, audience, athleteId }: { data: FormeData; audience: Audience; athleteId: string }) {
  const advice = adviceOf(data.recommendation, audience);
  const athlete = audience === 'athlete';
  const { workouts, rest } = data.planned;
  const plannedName = rest ? 'Repos' : workouts.join(' · ');
  return (
    <div style={{ borderTop: '0.5px solid var(--separator)', marginTop: 16, paddingTop: 14 }}>
      <div className="caption secondary" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.02em' }}>Conseil du jour</div>
      <div style={{ marginTop: 4, fontSize: 20, fontWeight: 600, letterSpacing: '-0.01em' }}>{advice.title}</div>
      <div style={{ marginTop: 4, fontSize: 15, lineHeight: 1.35, color: 'var(--label-2)' }}>{advice.text}</div>
      {data.recommendation.formOnly && <div className="caption secondary" style={{ marginTop: 4 }}>D’après la Forme{data.recommendation.feeling ? ' et le ressenti' : ''} seulement.</div>}
      {plannedName && (
        <div style={{ marginTop: 12, background: 'var(--fill)', borderRadius: 12, padding: 12, display: 'flex', gap: 12, alignItems: 'center' }}>
          <CalendarDays size={22} color="var(--tint)" aria-hidden style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="footnote secondary">{athlete ? 'Prévu par ton coach aujourd’hui' : 'Prévu aujourd’hui'}</div>
            <div className="headline" style={{ marginTop: 1 }}>{plannedName}</div>
            {athlete && !rest && data.recommendation.level !== 'hard' && (
              <div className="footnote" style={{ marginTop: 3 }}>Si les jambes ne suivent pas, préviens ton coach plutôt que de forcer.</div>
            )}
          </div>
        </div>
      )}
      {!athlete && plannedName && data.recommendation.level !== 'hard' && (
        <Link to={`/calendrier?athlete=${encodeURIComponent(athleteId)}`} className="button tinted pressable" style={{ marginTop: 10, minHeight: 44, borderRadius: 12, display: 'grid', placeItems: 'center', fontSize: 16, textDecoration: 'none' }}>
          Modifier dans le calendrier
        </Link>
      )}
    </div>
  );
}

function MeasureRow({ measure, icon, title, value, normal, z }: { measure: Measure; icon: ReactNode; title: string; value: string; normal: string | null; z: number | null }) {
  const dev = measureLabel(measure, z);
  return (
    <Cell
      leading={icon}
      title={title}
      subtitle={
        dev ? (
          <>
            <span style={{ color: dev.color, fontWeight: dev.color === 'var(--label-2)' ? undefined : 600 }}>{dev.text}</span>
            {normal ? ` · ${normal}` : ''}
          </>
        ) : (
          normal ?? 'pas de mesure'
        )
      }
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
