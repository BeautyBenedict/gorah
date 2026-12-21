import { useState } from 'react';

import { Client } from './screens/Client';
import { Lender } from './screens/Lender';
import { Live } from './screens/Live';
import { Worker } from './screens/Worker';
import { MODE, actions, useGorah } from './store';
import { periodOf } from './engine';

type Tab = 'worker' | 'client' | 'lender';

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'worker', label: 'Worker', hint: 'Get paid, share a result' },
  { id: 'client', label: 'Client', hint: 'Pay an invoice' },
  { id: 'lender', label: 'Lender', hint: 'Read a result' },
];

export function App() {
  const [tab, setTab] = useState<Tab>('worker');
  const [live, setLive] = useState(false);
  const state = useGorah();

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="wordmark">gorah</span>
          <span className="tagline">Private proof of income</span>
        </div>
        <div className="mode" role="group" aria-label="Choose demo or testnet">
          <button
            className={live ? '' : 'is-on'}
            aria-pressed={!live}
            onClick={() => {
              setLive(false);
            }}
          >
            Demo
          </button>
          <button
            className={live ? 'is-on' : ''}
            aria-pressed={live}
            onClick={() => {
              setLive(true);
            }}
          >
            Testnet
          </button>
        </div>
        {live ? null : (
          <nav className="tabs" role="tablist" aria-label="Choose who you are in this demo">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? 'is-on' : ''}
                onClick={() => {
                  setTab(t.id);
                }}
              >
                <span>{t.label}</span>
                <small>{t.hint}</small>
              </button>
            ))}
          </nav>
        )}
      </header>

      {MODE === 'demo' && !live ? (
        <div className="demo-strip">
          <p>
            Demo mode: the contracts are simulated in your browser, nothing is encrypted yet. Day {state.day}, month{' '}
            {periodOf(state.day) + 1}.
          </p>
          <div className="demo-actions">
            <button className="btn-quiet" onClick={actions.advanceMonth}>
              Advance one month
            </button>
            <button className="btn-quiet" onClick={actions.reset}>
              Reset demo
            </button>
          </div>
        </div>
      ) : null}

      <main>
        {live ? <Live /> : null}
        {!live && tab === 'worker' ? <Worker /> : null}
        {!live && tab === 'client' ? <Client /> : null}
        {!live && tab === 'lender' ? <Lender /> : null}
      </main>

      <footer className="foot">
        <p>
          Gorah hides amounts, not people: payer addresses and payment dates are public. A shared result stays readable
          by its lender after it is issued, so lenders should check its date. Built for the BNB Chain Privacy Hackathon
          on Zama.
        </p>
      </footer>
    </div>
  );
}
