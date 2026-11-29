import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { setNavDirection } from '@/lib/navTransition';
import { CalendarDays, Layers, LineChart, Sun, Users, type LucideIcon } from 'lucide-react';
import { useMe } from '@/hooks/useCoach';
import { IosInstallHint } from '@/components/common/IosInstallHint';
import { UpdateBanner } from '@/components/common/UpdateBanner';
import { NavProgress } from '@/components/common/NavProgress';
import { needsProfileOnboarding, PROFILE_ONBOARDING_PATH } from '@/lib/onboarding';

type Tab = { to: string; label: string; icon: LucideIcon; end?: boolean };

const COACH_TABS: Tab[] = [
  { to: '/', label: "Aujourd'hui", icon: Sun, end: true },
  { to: '/equipe', label: 'Équipe', icon: Users },
  { to: '/calendrier', label: 'Calendrier', icon: CalendarDays },
  { to: '/seances', label: 'Séances', icon: Layers },
];

const ATHLETE_TABS: Tab[] = [
  { to: '/', label: "Aujourd'hui", icon: Sun, end: true },
  { to: '/plan', label: 'Plan', icon: CalendarDays },
  { to: '/progres', label: 'Progrès', icon: LineChart },
];

/** Coque de l'app : contenu + barre d'onglets translucide (le contenu défile dessous). */
export default function AppLayout() {
  const me = useMe();
  const location = useLocation();
  const tabs = me.data?.role === 'athlete' ? ATHLETE_TABS : me.data ? COACH_TABS : [];
  // Nouvel athlète : sa fiche profil d'abord, puis là où il allait (ex. « Bien démarrer »).
  if (needsProfileOnboarding(me.data, location.pathname)) {
    return <Navigate to={PROFILE_ONBOARDING_PATH} replace state={{ next: location.pathname + location.search }} />;
  }
  // Pendant le parcours d'accueil, pas d'onglets : ils y ramèneraient.
  const onboarding = location.pathname === PROFILE_ONBOARDING_PATH;
  return (
    <>
      <NavProgress />
      <main>
        <div style={{ maxWidth: 720, margin: '0 auto', padding: '0 16px' }}>
          <UpdateBanner />
          <IosInstallHint />
        </div>
        <Outlet />
      </main>
      {!onboarding && (
        <nav className="tab-bar" aria-label="Navigation principale">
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
