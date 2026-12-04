import { useMemo } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Segmented } from '@/components/ios';
import { activitySport } from '@/lib/activityMetrics';
import { formatClock } from '@/lib/format';
import { useLocalSettings } from '@/store/localSettings';
import type { ActivityStreams, IntervalView } from '@/types';

type Key = 'watts' | 'hr' | 'cadence' | 'speed' | 'altitude';

interface Channel {
  key: Key;
  label: string;
  color: string;
  /** Courbe pleine (puissance, altitude) ou simple trait. */
  area?: boolean;
  /** Allure : plus bas = plus rapide, l'axe est retourné. */
  reversed?: boolean;
  /** Échelle resserrée sur les valeurs (altitude : le relief, pas le niveau de la mer). */
  tight?: boolean;
  format: (v: number) => string;
}

type Point = { t: number } & Partial<Record<Key, number | null>>;

const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, '0')}`;
const xTick = (t: number) => `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}`;
const axisTick = { fill: 'var(--label-2)', fontSize: 11 };

/**
 * Courbes d'une sortie selon son sport : vélo en vitesse (km/h), course en
 * allure (min/km), natation en allure aux 100 m. Une vitesse d'arrêt ne
 * devient pas une allure (le trait s'interrompt au lieu de partir à l'infini).
 */
function channelsFor(type: string | null, cadenceUnit: string): Channel[] {
  const sport = activitySport(type);
  const speed: Channel =
    sport === 'Run'
      ? { key: 'speed', label: 'Allure', color: 'var(--blue)', reversed: true, format: (v) => `${mmss(v)} /km` }
      : sport === 'Swim'
        ? { key: 'speed', label: 'Allure', color: 'var(--blue)', reversed: true, format: (v) => `${mmss(v)} /100 m` }
        : { key: 'speed', label: 'Vitesse', color: 'var(--blue)', format: (v) => `${v.toLocaleString('fr-FR')} km/h` };
  return [
    { key: 'watts', label: 'Puissance', color: 'var(--indigo)', area: true, format: (v) => `${v} W` },
    { key: 'hr', label: 'Cardio', color: 'var(--red)', format: (v) => `${v} bpm` },
    speed,
    { key: 'cadence', label: 'Cadence', color: 'var(--teal)', format: (v) => `${v} ${cadenceUnit}` },
    { key: 'altitude', label: 'Altitude', color: 'var(--green)', area: true, tight: true, format: (v) => `${Math.round(v)} m` },
  ];
}

/** Vitesse (m/s) → valeur tracée : km/h à vélo, secondes au km ou aux 100 m en course et natation. */
function speedValue(v: number | null | undefined, type: string | null): number | null {
  if (v == null) return null;
  const sport = activitySport(type);
  if (sport === 'Run') return v >= 1 ? Math.round(1000 / v) : null;
  if (sport === 'Swim') return v >= 0.3 ? Math.round(100 / v) : null;
  return Math.round(v * 36) / 10;
}

/**
 * Courbes d'une sortie, superposées (effort et cardio sur un même graphe) ou
 * séparées (un graphe par mesure, infobulles synchronisées). Le choix est
 * mémorisé sur l'appareil. Les intervalles sont surlignés partout.
 */
export function ActivityCharts({ streams, intervals, type }: { streams: ActivityStreams; intervals: IntervalView[]; type: string | null }) {
  const layout = useLocalSettings((s) => s.chartLayout);
  const setLayout = useLocalSettings((s) => s.setChartLayout);
  const sport = activitySport(type);

  const points = useMemo<Point[]>(
    () =>
      streams.time.map((t, i) => ({
        t,
        watts: streams.watts?.[i] ?? null,
        hr: streams.heartrate?.[i] ?? null,
        cadence: streams.cadence?.[i] ?? null,
        speed: speedValue(streams.velocity?.[i], type),
        altitude: streams.altitude?.[i] ?? null,
      })),
    [streams, type],
  );

  const channels = useMemo(() => {
    const present = (k: Key) => points.some((p) => p[k] != null);
    const altitudes = points.map((p) => p.altitude).filter((v): v is number => v != null);
    // Une piscine n'a pas de relief : l'altitude n'apparaît que si elle varie.
    const hilly = altitudes.length > 0 && Math.max(...altitudes) - Math.min(...altitudes) >= 5;
    return channelsFor(type, sport === 'Run' ? 'pas/min' : 'rpm').filter((c) => present(c.key) && (c.key !== 'altitude' || hilly));
  }, [points, type, sport]);

  if (points.length < 2 || channels.length === 0) {
    return <p className="section-footer">Pas de courbe pour cette sortie.</p>;
  }

  // Superposé : l'effort (puissance, sinon vitesse ou allure) et le cardio.
  const effort = channels.find((c) => c.key === 'watts') ?? channels.find((c) => c.key === 'speed');
  const hr = channels.find((c) => c.key === 'hr');
  const overlay = [effort, hr].filter((c): c is Channel => Boolean(c));
  const canSplit = channels.length > overlay.length || overlay.length > 1;
  const split = canSplit && layout === 'split';

  return (
    <div className="card">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
        <div className="caption secondary">{split ? 'Courbes' : overlay.map((c) => c.label).join(' et ')}</div>
        {canSplit && (
          <div style={{ width: 200 }}>
            <Segmented<'overlay' | 'split'>
              label="Affichage des courbes"
              value={layout}
              onChange={setLayout}
              options={[
                { value: 'overlay', label: 'Superposé' },
                { value: 'split', label: 'Séparé' },
              ]}
            />
          </div>
        )}
      </div>

      {split ? (
        <div style={{ display: 'grid', gap: 10 }}>
          {channels.map((c, i) => (
            <SingleChart key={c.key} points={points} channel={c} intervals={intervals} last={i === channels.length - 1} />
          ))}
        </div>
      ) : (
        <OverlayChart points={points} effort={effort ?? null} hr={hr ?? null} intervals={intervals} />
      )}

      <div className="caption secondary" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', justifyContent: 'center', marginTop: 6 }}>
        {(split ? [] : overlay).map((c) => (
          <Swatch key={c.key} color={c.color} label={c.label} />
        ))}
        {intervals.length > 0 && <Swatch color="var(--yellow)" label="Intervalles" block />}
      </div>
    </div>
  );
}

function OverlayChart({ points, effort, hr, intervals }: { points: Point[]; effort: Channel | null; hr: Channel | null; intervals: IntervalView[] }) {
  const label = [effort?.label, hr?.label].filter(Boolean).join(' et ');
  return (
    <div style={{ height: 190 }} role="img" aria-label={`${label} au fil de la sortie, intervalles surlignés`}>
      <ResponsiveContainer>
        <ComposedChart data={points} margin={{ top: 6, right: 0, bottom: 0, left: -14 }}>
          <CartesianGrid vertical={false} stroke="var(--separator)" strokeDasharray="2 4" />
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={xTick} tick={axisTick} axisLine={false} tickLine={false} minTickGap={40} />
          {effort && (
            <YAxis
              yAxisId="main"
              reversed={effort.reversed}
              domain={effort.reversed ? ['dataMin - 10', 'dataMax + 10'] : undefined}
              tickFormatter={effort.reversed ? mmss : undefined}
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              width={effort.reversed ? 48 : 40}
            />
          )}
          {hr && <YAxis yAxisId="hr" orientation="right" domain={['dataMin - 10', 'dataMax + 5']} hide={Boolean(effort)} tick={axisTick} axisLine={false} tickLine={false} width={34} />}
          {intervals.map((iv, i) => (
            <ReferenceArea key={i} x1={iv.start} x2={iv.end} yAxisId={effort ? 'main' : 'hr'} fill="var(--yellow)" fillOpacity={0.18} ifOverflow="hidden" />
          ))}
          <Tooltip
            contentStyle={{ background: 'var(--cell-2)', border: 'none', borderRadius: 10, fontSize: 13 }}
            labelFormatter={(t: number) => formatClock(t)}
            formatter={(v: number, k: string) => {
              const c = k === 'hr' ? hr : effort;
              return c ? [c.format(v), c.label] : [String(v), k];
            }}
          />
          {effort &&
            (effort.area ? (
              <Area yAxisId="main" type="monotone" dataKey={effort.key} stroke={effort.color} strokeWidth={1.5} fill={effort.color} fillOpacity={0.2} isAnimationActive={false} connectNulls={false} />
            ) : (
              <Line yAxisId="main" type="monotone" dataKey={effort.key} stroke={effort.color} strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls={false} />
            ))}
          {hr && <Line yAxisId="hr" type="monotone" dataKey="hr" stroke={hr.color} strokeWidth={1.5} dot={false} isAnimationActive={false} />}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Un graphe par mesure, même axe du temps ; l'infobulle suit le doigt sur tous (syncId). */
function SingleChart({ points, channel: c, intervals, last }: { points: Point[]; channel: Channel; intervals: IntervalView[]; last: boolean }) {
  return (
    <div>
      <div className="caption" style={{ color: c.color, fontWeight: 600, marginBottom: 2 }}>
        {c.label}
      </div>
      <div style={{ height: last ? 110 : 90 }} role="img" aria-label={`${c.label} au fil de la sortie`}>
        <ResponsiveContainer>
          <ComposedChart data={points} syncId="sortie" margin={{ top: 4, right: 0, bottom: 0, left: -6 }}>
            <CartesianGrid vertical={false} stroke="var(--separator)" strokeDasharray="2 4" />
            <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={xTick} tick={axisTick} axisLine={false} tickLine={false} minTickGap={40} hide={!last} />
            <YAxis
              yAxisId="v"
              reversed={c.reversed}
              domain={c.tight ? ['dataMin - 10', 'dataMax + 10'] : ['auto', 'auto']}
              tickFormatter={c.reversed ? mmss : (v: number) => String(Math.round(v))}
              tick={axisTick}
              axisLine={false}
              tickLine={false}
              width={44}
              tickCount={3}
            />
            {intervals.map((iv, i) => (
              <ReferenceArea key={i} x1={iv.start} x2={iv.end} yAxisId="v" fill="var(--yellow)" fillOpacity={0.18} ifOverflow="hidden" />
            ))}
            <Tooltip
              contentStyle={{ background: 'var(--cell-2)', border: 'none', borderRadius: 10, fontSize: 13 }}
              labelFormatter={(t: number) => formatClock(t)}
              formatter={(v: number) => [c.format(v), c.label]}
            />
            {c.area ? (
              <Area
                yAxisId="v"
                type="monotone"
                dataKey={c.key}
                baseValue={c.tight ? 'dataMin' : undefined}
                stroke={c.color}
                strokeWidth={1.5}
                fill={c.color}
                fillOpacity={0.18}
                isAnimationActive={false}
                connectNulls={false}
              />
            ) : (
              <Line yAxisId="v" type="monotone" dataKey={c.key} stroke={c.color} strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls={false} />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Swatch({ color, label, block }: { color: string; label: string; block?: boolean }) {
  return (
    <span>
      <span
        style={{ display: 'inline-block', width: 10, height: block ? 10 : 3, borderRadius: 2, background: color, opacity: block ? 0.5 : 1, verticalAlign: 'middle', marginRight: 5 }}
      />
      {label}
    </span>
  );
}
