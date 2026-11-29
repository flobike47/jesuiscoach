import { useIsFetching } from '@tanstack/react-query';
import { useNavigation } from 'react-router-dom';
import { useDelayedFlag } from '@/hooks/useDelayedFlag';

/**
 * Fine barre de chargement en haut de l'écran, façon Safari. Active pendant
 * le chargement d'une page (chunk lazy : l'ancien écran reste affiché) et
 * pendant un premier chargement de données sans rien à montrer. Les
 * rafraîchissements en arrière-plan (données déjà affichées) ne la montrent
 * pas. Exige le routeur de données (RouterProvider).
 */
export function NavProgress() {
  const navigation = useNavigation();
  const firstLoads = useIsFetching({ predicate: (q) => q.state.data === undefined });
  const visible = useDelayedFlag(navigation.state !== 'idle' || firstLoads > 0);
  return (
    <div className={visible ? 'nav-progress active' : 'nav-progress'} role="progressbar" aria-label="Chargement" aria-hidden={!visible}>
      <span />
    </div>
  );
}
