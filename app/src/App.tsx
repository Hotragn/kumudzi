import { Component, useEffect, useState, type ReactNode } from 'react';
import { isNamesKey } from '@kumudzi/sdk';
import { ClothPrints } from './cloth.tsx';
import { acceptNames, rememberKey, rememberPayee } from './device.ts';
import { ADDRESS, cleanName, readNames, readPerson } from './links.ts';
import { AbroadPage } from './pages/Abroad.tsx';
import { FundPage } from './pages/Fund.tsx';
import { HelperPage, ReceivePage } from './pages/Helper.tsx';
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
  const fund = page === 'f' ? rest[0] : undefined;
  const [, extra, detail, name, nickname] = rest;

  useEffect(() => {
    if (fund && detail && extra === 'with') {
      if (isNamesKey(detail)) rememberKey(fund, detail);
      acceptNames(readNames(name ?? ''));
      history.replaceState(null, '', `#/f/${fund}`);
    }
    if (fund && extra === 'pay-to' && ADDRESS.test(detail ?? '')) {
      rememberPayee(fund, { address: detail!, name: cleanName(name) ?? 'The funeral home' });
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
    if (fund && extra === 'for' && ADDRESS.test(detail ?? '')) return <AbroadPage id={fund} book={detail!} person={readPerson(name)} />;
    if (fund) {
      const asking = extra === 'let-in' && ADDRESS.test(detail ?? '') ? { address: detail!, name: cleanName(name) ?? 'Somebody' } : undefined;
      const replacing =
        extra === 'replace' && ADDRESS.test(detail ?? '') && ADDRESS.test(name ?? '') ? { old: detail!, address: name!, name: cleanName(nickname) ?? 'Somebody' } : undefined;
      return <FundPage key={fund} id={fund} asking={asking} replacing={replacing} payee={extra === 'pay-to'} />;
    }
    if (page === 'try') return <TryPage />;
    if (page === 'new') return <NewPage step={stepOf(rest[0])} helper={rest[0] === 'add' && ADDRESS.test(rest[1] ?? '') ? { address: rest[1]!, name: cleanName(rest[2]) ?? 'Helper' } : undefined} />;
    if (page === 'help') return <HelperPage fund={rest[0] ?? 'a fund'} founder={rest[1] ?? 'Somebody'} replacing={rest[3] ? { fund: rest[2]!, old: rest[3] } : undefined} />;
    if (page === 'receive' && rest[1]) return <ReceivePage name={rest[0]!} fund={rest[1]} />;
    return <HomePage />;
  }
}
