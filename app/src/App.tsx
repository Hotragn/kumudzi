import { Component, useEffect, useState, type ReactNode } from 'react';
import { ClothPrints } from './cloth.tsx';
import { acceptDetails, acceptNames } from './device.ts';
import { ADDRESS, cleanName, readNames } from './links.ts';
import { FundPage } from './pages/Fund.tsx';
import { HelperPage } from './pages/Helper.tsx';
import { HomePage } from './pages/Home.tsx';
import { NewPage, stepOf } from './pages/New.tsx';
import { TryPage } from './pages/Try.tsx';

const decode = (part: string) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return '';
  }
};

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
  return hash.replace(/^#\/?/, '').split('/').map(decode).filter(Boolean);
}

/** If a page breaks, the visitor can still get out of it. */
class Mishap extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="page notice" role="alert">
        <h1>This page stopped working</h1>
        <p>Nothing you sent is lost. The fund itself is not on this device.</p>
        <button type="button" className="main" onClick={() => location.reload()}>
          Open it again
        </button>
      </div>
    );
  }
}

export function App() {
  const [page, ...rest] = useRoute();
  // Links from the first version of the site started with "s".
  const fund = page === 'f' || page === 's' ? rest[0] : undefined;
  const [, extra, detail, name] = rest;

  useEffect(() => {
    if (fund && detail && (extra === 'about' || extra === 'with')) {
      if (extra === 'about') acceptDetails(detail);
      acceptNames(readNames(extra === 'with' ? detail : (name ?? '')));
      history.replaceState(null, '', `#/f/${fund}`);
    }
  }, [fund, extra, detail, name]);

  return (
    <>
      <ClothPrints />
      <header className="top">
        <a className="brand" href="#/">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M0 0h11v11H0z" fill="#b32a30" />
            <path d="M13 0h11v11H13z" fill="#24386f" />
            <path d="M0 13h11v11H0z" fill="#1d6a4b" />
            <path d="M13 13h11v11H13z" fill="#f2b51d" />
          </svg>
          Kumudzi
        </a>
        {page && page !== 'new' && <a href="#/new">Start a fund</a>}
      </header>
      <main>
        <Mishap key={[page, ...rest].join('/')}>{screen()}</Mishap>
      </main>
    </>
  );

  function screen() {
    if (fund) {
      const asking = extra === 'let-in' && ADDRESS.test(detail ?? '') ? { address: detail!, name: cleanName(name) ?? 'Somebody' } : undefined;
      return <FundPage key={fund} id={fund} asking={asking} />;
    }
    if (page === 'try') return <TryPage />;
    if (page === 'new') return <NewPage step={stepOf(rest[0])} helper={rest[0] === 'add' && ADDRESS.test(rest[1] ?? '') ? { address: rest[1]!, name: cleanName(rest[2]) ?? 'Helper' } : undefined} />;
    if (page === 'help') return <HelperPage fund={rest[0] ?? 'a fund'} founder={rest[1] ?? 'Somebody'} />;
    return <HomePage />;
  }
}
