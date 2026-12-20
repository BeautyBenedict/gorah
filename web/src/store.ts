import { useSyncExternalStore } from 'react';

import { advance, createInvoice, issueProof, pay, seedState } from './engine';
import type { Criteria, State } from './engine';

// The app talks to one store. Today it is backed by the browser-only demo engine.
// A testnet-backed store (viem + Zama relayer SDK) will implement the same actions once the contracts are deployed.
export const MODE = 'demo' as const;

let state: State = seedState();
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  listeners.forEach((l) => {
    l();
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useGorah = () => useSyncExternalStore(subscribe, () => state);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const actions = {
  createInvoice: (label: string) => {
    set(createInvoice(state, label));
  },
  // The steps mirror what happens on chain, so the UI can show honest progress.
  async pay(invoiceId: string, payer: string, amount: number, onStep: (step: number) => void) {
    onStep(0); // encrypting the amount in the browser
    await wait(700);
    onStep(1); // sending it to the vault
    await wait(800);
    set(pay(state, invoiceId, payer, amount));
    onStep(2); // recorded
  },
  issue: (verifier: string, criteria: Criteria) => {
    set(issueProof(state, verifier, criteria));
  },
  advanceMonth: () => {
    set(advance(state, 30));
  },
  reset: () => {
    set(seedState());
  },
};
