import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

/**
 * Mise en page des pages légales publiques (confidentialité, conditions) :
 * lisibles sans connexion, version française puis anglaise (#english).
 */
export function LegalPage({ children }: { children: ReactNode }) {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 'calc(env(safe-area-inset-top, 0px) + 32px) 20px calc(env(safe-area-inset-bottom, 0px) + 48px)', lineHeight: 1.55 }}>
      <nav style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 24 }} className="footnote">
        <Link to="/">← Je suis coach</Link>
        <a href="#english" lang="en">English version ↓</a>
      </nav>
      {children}
    </main>
  );
}

/** Éditeur et contact, communs aux pages légales. */
export const CONTACT = 'flobordignon@hotmail.fr';
export const OWNER = 'Florian Bordignon';
export const SITE = 'https://jesuiscoach.fb-cloud.fr';

export function Mail() {
  return <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;
}

/** Séparateur entre la version française et l'anglaise. */
export function LegalDivider() {
  return <hr style={{ border: 0, borderTop: '0.5px solid var(--separator)', margin: '48px 0' }} />;
}

export function H2({ children }: { children: ReactNode }) {
  return (
    <h2 className="headline" style={{ fontSize: 19, margin: '28px 0 8px', letterSpacing: '-0.01em' }}>
      {children}
    </h2>
  );
}

export function P({ children }: { children: ReactNode }) {
  return <p style={{ margin: '0 0 12px', fontSize: 16 }}>{children}</p>;
}

export function List({ items }: { items: ReactNode[] }) {
  return (
    <ul style={{ margin: '0 0 12px', paddingLeft: 20, fontSize: 16 }}>
      {items.map((item, i) => (
        <li key={i} style={{ marginBottom: 6 }}>
          {item}
        </li>
      ))}
    </ul>
  );
}
