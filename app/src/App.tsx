import { useEffect, useState } from 'react';
import { FoundPage } from './pages/Found.tsx';
import { HomePage } from './pages/Home.tsx';
import { SocietyPage } from './pages/SocietyPage.tsx';
import { acceptDetails } from './device.ts';

function useRoute(): string[] {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const update = () => {
      setHash(location.hash);
      scrollTo(0, 0);
    };
    addEventListener('hashchange', update);
    return () => removeEventListener('hashchange', update);
  }, []);
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean);
}

export function App() {
  const [page, id, extra] = useRoute();
  const society = page === 's' ? id : undefined;

  useEffect(() => {
    // A shared link can carry a person's details. They stay on this device.
    if (society && extra && !extra.startsWith('admit-')) {
      acceptDetails(society, extra);
      history.replaceState(null, '', `#/s/${society}`);
    }
  }, [society, extra]);

  return (
    <>
      <header className="top">
        <a className="brand" href="#/">
          Kumudzi
        </a>
        <nav aria-label="Main">
          <a href="#/found">Start a society</a>
        </nav>
        <span className="network">Stellar testnet</span>
      </header>
      <main>
        {society ? <SocietyPage key={society} id={society} asking={extra?.match(/^admit-([GC][A-Z2-7]{55})$/)?.[1]} /> : page === 'found' ? <FoundPage /> : <HomePage />}
      </main>
    </>
  );
}
