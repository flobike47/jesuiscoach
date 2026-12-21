import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { setNavDirection } from '@/lib/navTransition';
import { CalendarDays, HeartPulse, Layers, LineChart, Sun, Users, type LucideIcon } from 'lucide-react';
import { useMe } from '@/hooks/useCoach';
import { Placeholder } from '@/components/ios';
import { IosInstallHint } from '@/components/common/IosInstallHint';
import { UpdateBanner } from '@/components/common/UpdateBanner';
import { NavProgress } from '@/components/common/NavProgress';
import { needsProfileOnboarding, PROFILE_ONBOARDING_PATH } from '@/lib/onboarding';
import { isWelcomeFlow, needsTermsAcceptance, TERMS_ACCEPT_PATH } from '@/lib/terms';

type Tab = { to: string; label: string; icon: LucideIcon; end?: boolean };

const COACH_TABS: Tab[] = [
  { to: '/', label: "Aujourd'hui", icon: Sun, end: true },
  { to: '/equipe', label: 'Équipe', icon: Users },
  { to: '/calendrier', label: 'Calendrier', icon: CalendarDays },
  { to: '/seances', label: 'Séances', icon: Layers },
];

const ATHLETE_TABS: Tab[] = [
  { to: '/', label: "Aujourd'hui", icon: Sun, end: true },
  { to: '/plan', label: 'Calendrier', icon: CalendarDays },
  { to: '/progres', label: 'Progrès', icon: LineChart },
  { to: '/recuperation', label: 'Récupération', icon: HeartPulse },
];

/** Coque de l'app : contenu + barre d'onglets translucide (le contenu défile dessous). */
export default function AppLayout() {
  const me = useMe();
  const location = useLocation();
  const tabs = me.data?.role === 'athlete' ? ATHLETE_TABS : me.data ? COACH_TABS : [];
  // Nouvel athlète : sa fiche profil d'abord, puis là où il allait (ex. « Bien démarrer »).
  // /me en échec (réseau, BFF redémarré, délai dépassé ; un 401 déconnecte
  // déjà) : sans lui les pages attendent pour toujours. On propose de réessayer.
  if (me.isError && !me.data) {
    return (
      <main>
        <div className="page" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 64px)' }}>
          <Placeholder
            title="Impossible de charger l’app"
            action={
              <button type="button" className="button tinted pressable" disabled={me.isFetching} onClick={() => me.refetch()}>
                {me.isFetching ? 'Nouvel essai…' : 'Réessayer'}
              </button>
            }
          >
            {me.error.message}
          </Placeholder>
        </div>
      </main>
    );
  }
  // Conditions d'utilisation d'abord (coach et athlète), puis la fiche profil
  // du nouvel athlète, puis là où il allait : chaque écran renvoie à `next`.
  if (needsTermsAcceptance(me.data, location.pathname)) {
    return <Navigate to={TERMS_ACCEPT_PATH} replace state={{ next: location.pathname + location.search }} />;
  }
  if (location.pathname !== TERMS_ACCEPT_PATH && needsProfileOnboarding(me.data, location.pathname)) {
    return <Navigate to={PROFILE_ONBOARDING_PATH} replace state={{ next: location.pathname + location.search }} />;
  }
  // Pendant les écrans d'accueil, pas d'onglets : ils y ramèneraient.
  const onboarding = isWelcomeFlow(location.pathname);
  return (
    <>
      <NavProgress />
      <main className="app-main">
        <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 16px' }}>
          <UpdateBanner />
          <IosInstallHint />
        </div>
        <Outlet />
      </main>
      {!onboarding && (
        <nav className="tab-bar" aria-label="Navigation principale">
          {/* Nom de l'app en tête de la barre latérale (grand écran seulement, styles.css). */}
          <span className="tab-bar-brand" aria-hidden>
            jesuiscoach
          </span>
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} viewTransition onClick={() => setNavDirection('tab')} className={({ isActive }) => (isActive ? 'active' : undefined)}>
              <Icon size={24} strokeWidth={1.8} aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
      )}
    </>
  );
}
