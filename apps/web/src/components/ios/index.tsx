import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Check, Circle, X, Diamond, AlertTriangle } from 'lucide-react';
import { useSheetDrag } from '@/hooks/useSheetDrag';
import { setNavDirection } from '@/lib/navTransition';
import { usePrefersReducedMotion } from '@/components/common/usePrefersReducedMotion';
import { useMe } from '@/hooks/useCoach';
import { formCurve, formZone, gaugePosition, zoneSinceLabel, ZONE_SHORT_LABELS, type FormPoint, type FormZone } from '@/lib/form';
import { useWide } from '@/lib/mediaQuery';
import { signed } from '@/lib/format';
import { METRIC_COLORS } from '@/theme';

export { CheckMark, DateInput, DateRow, Switch, TimeInput } from './Fields';

/**
 * Composants iOS de l'app (liste groupée, titre large, segmenté, anneau,
 * feuille). Styles dans styles.css ; principes dans .claude/skills/apple-design.
 */

/* ---------- Page à grand titre ---------- */

interface PageProps {
  title: string;
  /** Lien retour (« ‹ Équipe »). */
  back?: { to: string; label: string };
  actions?: ReactNode;
  /** Affiche un lien vers les réglages en haut à droite (avatar avec initiales). */
  account?: boolean;
  /** Sous le grand titre (avatar, sous-titre…). */
  header?: ReactNode;
  /** Grand écran : page élargie (1280 px) au lieu de la colonne de 720 px. */
  wide?: boolean;
  children: ReactNode;
}

/**
 * Le grand titre défile avec le contenu ; quand il disparaît, le titre
 * compact apparaît dans la barre translucide (comme UINavigationBar).
 */
export function Page({ title, back, actions, account, header, wide, children }: PageProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [compact, setCompact] = useState(false);
  const me = useMe();

  useEffect(() => {
    const el = titleRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setCompact(!e.isIntersecting), { rootMargin: '-44px 0px 0px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const finalActions = (
    <>
      {actions}
      {account && me.data && (
        <Link to="/reglages" viewTransition onClick={() => setNavDirection('forward')} aria-label="Réglages" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 36, height: 36, borderRadius: '50%', background: 'var(--fill-2)', color: 'var(--label)', textDecoration: 'none', fontSize: 14, fontWeight: 600 }}>
          {me.data.name.split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase()}
        </Link>
      )}
    </>
  );

  return (
    <div className={wide ? 'page page--wide' : 'page'}>
      <div className={compact ? 'nav-bar compact' : 'nav-bar'} style={{ '--nav-title-opacity': compact ? 1 : 0 } as CSSProperties}>
        <div>
          {back && (
            <Link to={back.to} viewTransition onClick={() => setNavDirection('back')} className="nav-back">
              <ChevronLeft size={26} strokeWidth={2.2} aria-hidden />
              {back.label}
            </Link>
          )}
        </div>
        <span className="nav-title" aria-hidden>
          {title}
        </span>
        <div className="nav-actions">{finalActions}</div>
      </div>
      <h1 ref={titleRef} className="large-title" style={{ margin: '4px 0 12px' }}>
        {title}
      </h1>
      {header}
      {children}
    </div>
  );
}

/* ---------- Liste groupée ---------- */

export function Section({ header, footer, children }: { header?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <section>
      {header && <h2 className="section-header">{header}</h2>}
      <div className="group">{children}</div>
      {footer && <p className="section-footer">{footer}</p>}
    </section>
  );
}

interface CellProps {
  title: ReactNode;
  subtitle?: ReactNode;
  detail?: ReactNode;
  leading?: ReactNode;
  to?: string;
  /** État de navigation passé avec `to` (ex. l'écran de retour). */
  state?: unknown;
  onClick?: () => void;
  chevron?: boolean;
  /** Alignement du séparateur avec le texte quand il y a un élément à gauche. */
  inset?: number;
}

export function Cell({ title, subtitle, detail, leading, to, state, onClick, chevron, inset }: CellProps) {
  const content = (
    <>
      {leading}
      <div className="cell-body">
        <div className="cell-title">{title}</div>
        {subtitle && <div className="cell-subtitle">{subtitle}</div>}
      </div>
      {detail && <div className="cell-detail">{detail}</div>}
      {(chevron ?? Boolean(to)) && <ChevronRight size={18} className="chevron" aria-hidden />}
    </>
  );
  const style = inset ? ({ '--separator-inset': `${inset}px` } as CSSProperties) : undefined;
  if (to) {
    return (
      <Link to={to} state={state} viewTransition onClick={() => setNavDirection('forward')} className="cell" style={{ ...style, color: 'inherit' }}>
        {content}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" className="cell" style={style} onClick={onClick}>
        {content}
      </button>
    );
  }
  return (
    <div className="cell" style={style}>
      {content}
    </div>
  );
}

/* ---------- Contrôle segmenté ---------- */

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  // Aucune option choisie (valeur hors liste) : pas de curseur, rien ne paraît sélectionné.
  const found = options.findIndex((o) => o.value === value);
  const index = Math.max(0, found);
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      <span
        className="segmented-thumb"
        aria-hidden
        style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${index * 100}%)`, opacity: found === -1 ? 0 : undefined }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          // Bascule dès l'appui : la réponse n'attend pas le relâcher.
          onPointerDown={() => onChange(o.value)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Anneaux de progression ---------- */

export interface RingSpec {
  /** 0 → 1 (au-delà, l'anneau reste plein). */
  progress: number;
  color: string;
}

/** Anneaux concentriques façon app Forme. */
export function Rings({ rings, size = 76, stroke = 9, label }: { rings: RingSpec[]; size?: number; stroke?: number; label: string }) {
  const c = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
      {rings.map((r, i) => {
        const radius = c - stroke / 2 - i * (stroke + 2);
        const len = 2 * Math.PI * radius;
        const p = Math.max(0, Math.min(1, r.progress));
        return (
          <g key={i} transform={`rotate(-90 ${c} ${c})`}>
            <circle cx={c} cy={c} r={radius} fill="none" stroke={r.color} strokeOpacity={0.22} strokeWidth={stroke} />
            <circle
              cx={c}
              cy={c}
              r={radius}
              fill="none"
              stroke={r.color}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={len}
              strokeDashoffset={len * (1 - p)}
            />
          </g>
        );
      })}
    </svg>
  );
}

/* ---------- Avatar ---------- */

const AVATAR_COLORS = ['var(--blue)', 'var(--indigo)', 'var(--purple)', 'var(--orange)', 'var(--teal)', 'var(--green)', 'var(--pink)'];

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const color = AVATAR_COLORS[[...name].reduce((s, ch) => s + ch.charCodeAt(0), 0) % AVATAR_COLORS.length];
  return (
    <span className="avatar" style={{ background: color, width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {initials}
    </span>
  );
}

/* ---------- Feuille ---------- */

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Action principale à droite de l'en-tête (« Envoyer »). */
  action?: ReactNode;
  /** Dans la page (colonne de droite sur grand écran) : ni fond, ni geste, ni portail. */
  inline?: boolean;
  /** Bouton de gauche à la place d'« Annuler » (« ‹ Séance » : retour à l'étape d'avant). */
  leading?: ReactNode;
  /** Pied fixe sous le contenu qui défile : bouton principal (« Ajouter 6 séances »). */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Feuille modale qui monte du bas, avec poignée. Se ferme en la tirant vers
 * le bas (élan projeté, lib/sheetGesture.ts), par « Annuler », Échap ou le fond.
 * Sur grand écran : dialogue centré (styles.css), sans geste, le focus y reste.
 * `inline` : rendue dans la page (éditeur en colonne de droite) ; Échap la ferme aussi.
 */
export function Sheet({ open, onClose, title, action, inline, leading, footer, children }: SheetProps) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const wide = useWide();
  // Le glisser vers le bas n'a de sens que pour une feuille en bas d'un écran tactile.
  useSheetDrag(node, { open: open && !wide && !inline, onDismiss: onClose, reducedMotion });
  // onClose change souvent (fonction fléchée du parent) : une ref évite de relancer
  // l'effet à chaque rendu, ce qui volerait le focus du champ en cours de saisie.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open || !inline) return;
    // Dans la page : Échap ferme aussi l'éditeur, sauf si une feuille modale est
    // ouverte par-dessus (c'est elle qu'Échap ferme alors).
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.sheet[role="dialog"]')) return;
      onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, inline]);

  useEffect(() => {
    if (!open || inline) return;
    // Le focus entre dans la feuille et y reste (Tab boucle) ; il revient ensuite où il était.
    const before = document.activeElement as HTMLElement | null;
    node?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onCloseRef.current();
      if (e.key !== 'Tab' || !node) return;
      const items = [...node.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [open, inline, node]);

  if (!open) return null;
  if (inline) {
    return (
      <section className="sheet-inline" aria-label={title}>
        {/* Maquette Y : titre à gauche, actions à droite ; Échap ou × pour fermer. */}
        <div className="sheet-header">
          {leading}
          <h2 className="sheet-inline-title">{title}</h2>
          {action && <div className="sheet-inline-actions">{action}</div>}
          <button type="button" className="sheet-inline-close pressable" onClick={onClose} aria-label="Fermer">
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </section>
    );
  }
  return createPortal(
    <>
      <div className="sheet-scrim" data-sheet-scrim onClick={onClose} />
      <div ref={setNode} className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <span className="sheet-grabber" aria-hidden />
        <div className="sheet-header">
          {leading ?? (
            <button type="button" onClick={onClose} style={{ color: 'var(--tint)', justifySelf: 'start', minHeight: 44 }}>
              Annuler
            </button>
          )}
          <span className="headline">{title}</span>
          <div>{action}</div>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </div>
    </>,
    document.body,
  );
}

/* ---------- États vides / erreurs ---------- */

export function Placeholder({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--label-2)' }}>
      <p className="headline" style={{ color: 'var(--label)', margin: '0 0 6px' }}>
        {title}
      </p>
      {children && <p className="footnote" style={{ margin: 0 }}>{children}</p>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}

/* ---------- Badge de statut ---------- */

type StatusType = 'done' | 'planned' | 'missed' | 'extra' | 'watch';

const STATUS_SPECS: Record<StatusType, { icon: ReactNode; label: string; color: string; bg: string }> = {
  done: {
    label: 'Faite',
    color: 'var(--green)',
    bg: 'color-mix(in srgb, var(--green) 16%, transparent)',
    icon: <Check size={12} strokeWidth={3.2} aria-hidden />,
  },
  planned: {
    label: 'Prévue',
    color: 'var(--blue)',
    bg: 'color-mix(in srgb, var(--blue) 16%, transparent)',
    icon: <Circle size={11} strokeWidth={3} aria-hidden />,
  },
  missed: {
    label: 'Manquée',
    color: 'var(--red)',
    bg: 'color-mix(in srgb, var(--red) 16%, transparent)',
    icon: <X size={11} strokeWidth={3.2} aria-hidden />,
  },
  extra: {
    label: 'Hors plan',
    color: 'var(--label-2)',
    bg: 'var(--fill-2)',
    icon: <Diamond size={11} strokeWidth={3} aria-hidden />,
  },
  watch: {
    label: 'À surveiller',
    color: 'var(--orange)',
    bg: 'color-mix(in srgb, var(--orange) 16%, transparent)',
    icon: <AlertTriangle size={12} strokeWidth={2.6} aria-hidden />,
  },
};

export function StatusBadge({ status }: { status: StatusType }) {
  const spec = STATUS_SPECS[status];
  return (
    <span
      className="status-badge"
      style={{
        color: spec.color,
        background: spec.bg,
      }}
    >
      {spec.icon}
      {spec.label}
    </span>
  );
}

/* ---------- Grille de métriques ---------- */

export function MetricGrid({ items }: { items: Array<{ label: string; value: ReactNode; color?: string }> }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '12px 8px' }}>
      {items.map((item, i) => (
        <div key={i}>
          <div className="caption secondary">{item.label}</div>
          <div className="metric" style={{ color: item.color }}>
            {item.value}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- Squelettes de chargement ---------- */

export function Skeleton({ width, height, radius = 6 }: { width?: string | number; height?: string | number; radius?: number }) {
  const reducedMotion = usePrefersReducedMotion();
  return (
    <div
      style={{
        background: 'var(--fill)',
        borderRadius: `${radius}px`,
        width,
        height,
        animation: reducedMotion ? undefined : 'pulse 2s ease-in-out infinite',
      }}
    />
  );
}

export function SkeletonList({ rows = 4, avatar = true }: { rows?: number; avatar?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {avatar && <Skeleton width={36} height={36} radius={50} />}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Skeleton width="40%" height={12} />
            <Skeleton width="70%" height={10} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- Jauge de forme ---------- */

export function FormGauge({
  form,
  fitness,
  fatigue,
  audience = 'coach',
  series,
}: {
  form: number;
  fitness: number;
  fatigue: number;
  audience?: 'coach' | 'athlete';
  /** Historique (fiche athlète, maquette B) : « depuis N jours » et courbe de forme. */
  series?: FormPoint[];
}) {
  const zone = formZone(form);
  const position = gaugePosition(form);
  const since = series ? zoneSinceLabel(series, form) : null;

  return (
    <div style={{ padding: '12px 0' }}>
      {series && (
        <div className="footnote secondary" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
          <span>Forme</span>
          {since && <span>{since}</span>}
        </div>
      )}
      {/* Mot d'état en couleur */}
      <div
        style={{
          fontSize: 24,
          fontWeight: 700,
          color: zone.color,
          marginBottom: 10,
        }}
      >
        {audience === 'coach' ? zone.label : zone.athleteLabel}
      </div>

      {/* Phrase de conseil */}
      <p style={{ fontSize: 13, lineHeight: 1.45, margin: '0 0 12px', color: 'var(--label-2)' }}>
        {zone.advice}
      </p>

      {/* Jauge avec segments et curseur */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.2fr 1.6fr 1fr 1.3fr 0.9fr',
          gap: '3px',
          height: 8,
          marginBottom: 6,
          position: 'relative',
        }}
        role="img"
        aria-label={`Forme ${form} : ${zone.label}`}
      >
        {/* Segments de couleur */}
        {(['var(--red)', 'var(--green)', 'var(--gray)', 'var(--blue)', 'var(--yellow)'] as const).map((color, i) => (
          <span
            key={i}
            style={{
              background: color,
              borderRadius: i === 0 ? '4px 2px 2px 4px' : i === 4 ? '2px 4px 4px 2px' : '2px',
            }}
          />
        ))}

        {/* Curseur blanc */}
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: `${position}%`,
            top: '-5px',
            width: 4,
            height: 18,
            borderRadius: 2,
            background: 'var(--label)',
            boxShadow: '0 0 0 2px var(--cell)',
            transform: 'translateX(-50%)',
          }}
        />
      </div>

      {/* Libellés des zones sous la jauge */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.2fr 1.6fr 1fr 1.3fr 0.9fr',
          gap: '3px',
          marginBottom: 12,
          fontSize: 11,
          color: 'var(--label-2)',
        }}
      >
        {audience === 'coach' ? (
          ZONE_SHORT_LABELS.map((l) => <span key={l}>{l}</span>)
        ) : (
          <>
            <span>&lt; −30</span>
            <span>−30 à −10</span>
            <span>−10 à 5</span>
            <span>5 à 25</span>
            <span>&gt; 25</span>
          </>
        )}
      </div>

      {/* Métriques */}
      <MetricGrid
        items={[
          { label: 'Fitness', value: Math.round(fitness), color: METRIC_COLORS.fitness },
          { label: 'Fatigue', value: Math.round(fatigue), color: METRIC_COLORS.fatigue },
          { label: 'Forme', value: signed(form) },
        ]}
      />
      {series && <FormCurve series={series} since={since} />}
    </div>
  );
}

const BAND_COLORS: Record<FormZone['key'], string> = {
  risk: 'var(--red)',
  productive: 'var(--green)',
  neutral: 'var(--gray)',
  fresh: 'var(--blue)',
  transition: 'var(--yellow)',
};

/** Forme jour par jour (fitness − fatigue) sur les bandes des zones, dernier point dans la couleur de sa zone (maquette B). */
function FormCurve({ series, since }: { series: FormPoint[]; since: string | null }) {
  const W = 300;
  const H = 92;
  const c = formCurve(series, W, H);
  if (!c) return null;
  const first = series[0].fitness - series[0].fatigue;
  const label = `Forme sur ${series.length} jours, de ${signed(first)} à ${signed(c.last.form)}${since ? `, ${formZone(c.last.form).label.toLowerCase()} ${since}` : ''}`;
  return (
    <div style={{ position: 'relative', marginTop: 12 }}>
      <svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label} style={{ display: 'block', borderRadius: 8 }}>
        {c.bands.map((b) => (
          <rect key={b.key} x={0} y={b.y} width={W} height={b.h} fill={`color-mix(in srgb, ${BAND_COLORS[b.key]} 12%, transparent)`} />
        ))}
        <path d={c.path} fill="none" stroke="var(--label)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Point en HTML : un cercle SVG serait déformé par preserveAspectRatio="none". */}
      <span
        aria-hidden
        style={{
          position: 'absolute',
          right: 0,
          top: `${(c.last.y / H) * 100}%`,
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: formZone(c.last.form).color,
          transform: 'translate(50%, -50%)',
        }}
      />
    </div>
  );
}
