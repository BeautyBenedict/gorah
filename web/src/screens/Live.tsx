import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Address, Hex } from 'viem';
import { isAddress } from 'viem';

import { Field, Sealed, Sheet, Stamp } from '../components/ui';
import * as chain from '../chain/chain';
import { ADDRESSES, EXPLORER } from '../chain/config';

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const message = (e: unknown) =>
  e instanceof Error ? ((e as { shortMessage?: string }).shortMessage ?? e.message) : 'Something went wrong.';

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

export function Live() {
  const [account, setAccount] = useState<Address | null>(null);
  const connectAction = useAction();

  return (
    <div className="screen">
      <div className="intro">
        <h1>The real thing, on BNB testnet.</h1>
        <p>
          Every amount below is encrypted by Zama before it reaches the chain. You sign with your own wallet, and you
          pay test BNB for gas. Nothing here is real money.
        </p>
      </div>

      <Sheet title="Your wallet">
        {account ? (
          <p className="muted">
            Connected as <strong>{short(account)}</strong> on BNB Smart Chain Testnet. Contracts:{' '}
            <a href={`${EXPLORER}/address/${ADDRESSES.vault}`} target="_blank" rel="noreferrer">
              IncomeVault
            </a>
            ,{' '}
            <a href={`${EXPLORER}/address/${ADDRESSES.issuer}`} target="_blank" rel="noreferrer">
              ProofIssuer
            </a>
            .
          </p>
        ) : (
          <div className="form">
            <p className="muted">
              Connect a wallet to start. You can use one wallet for every role below, or switch accounts between them.
            </p>
            <button
              className="btn"
              disabled={connectAction.busy}
              onClick={() => void connectAction.run(async () => setAccount(await chain.connect()))}
            >
              {connectAction.busy ? 'Connecting…' : 'Connect wallet'}
            </button>
            {connectAction.error ? <p className="error">{connectAction.error}</p> : null}
          </div>
        )}
      </Sheet>

      {account ? (
        <>
          <div className="worker-grid">
            <WorkerPanel account={account} />
            <div className="worker-side">
              <ClientPanel account={account} />
            </div>
          </div>
          <LenderPanel account={account} />
        </>
      ) : null}
    </div>
  );
}

function WorkerPanel({ account }: { account: Address }) {
  const [label, setLabel] = useState('');
  const [invoices, setInvoices] = useState<chain.Invoice[] | null>(null);
  const [totals, setTotals] = useState<Awaited<ReturnType<typeof chain.myTotals>> | null>(null);
  const [verifier, setVerifier] = useState('');
  const [c, setC] = useState<chain.Criteria>({ months: 1, minAvgMonthly: 500, minPayers: 1, minActiveMonths: 1 });
  const [done, setDone] = useState<string | null>(null);
  const a = useAction();

  const refresh = () => chain.myInvoices(account).then(setInvoices);
  const set = (k: keyof chain.Criteria) => (e: { target: { value: string } }) => {
    setC({ ...c, [k]: Number(e.target.value) });
  };

  const create = (e: FormEvent) => {
    e.preventDefault();
    void a.run(async () => {
      const id = chain.newInvoiceId(account);
      await chain.createInvoice(account, id);
      setLabel('');
      await refresh();
    });
  };

  return (
    <Sheet title="Worker: get paid and share a result">
      <div className="form">
        <form onSubmit={create} className="form">
          <Field
            label="New invoice"
            hint="You get an invoice code to send to your client. The amount is theirs to choose, and only you can read it."
          >
            <input
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
              }}
              placeholder="Optional note for yourself"
              maxLength={60}
            />
          </Field>
          <button className="btn" type="submit" disabled={a.busy}>
            {a.busy ? 'Working…' : 'Create invoice'}
          </button>
        </form>

        <div>
          <button
            className="btn-quiet"
            disabled={a.busy}
            onClick={() => void a.run(async () => void (await refresh()))}
          >
            Load my invoices
          </button>
        </div>
        {invoices ? (
          invoices.length === 0 ? (
            <p className="empty">No invoices yet.</p>
          ) : (
            <table className="ledger compact">
              <thead>
                <tr>
                  <th scope="col">Invoice code</th>
                  <th scope="col">Status</th>
                  <th scope="col">Paid by</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <code className="code" title={i.id}>
                        {i.id}
                      </code>
                      {!i.paid ? (
                        <button
                          className="btn-quiet"
                          onClick={() => {
                            void navigator.clipboard.writeText(i.id).catch(() => undefined);
                          }}
                        >
                          Copy
                        </button>
                      ) : null}
                    </td>
                    <td>{i.paid ? 'Paid' : 'Waiting'}</td>
                    <td>{i.payer ? short(i.payer) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : null}

        <h3>Your totals</h3>
        <p className="muted">Only you can read these. Your wallet will ask you to sign a request to decrypt them.</p>
        <div>
          <button
            className="btn-quiet"
            disabled={a.busy}
            onClick={() => void a.run(async () => setTotals(await chain.myTotals(account)))}
          >
            Reveal my totals
          </button>
        </div>
        {totals ? (
          <dl className="totals">
            {totals.months.map((m) => (
              <div key={m.period}>
                <dt>Month {m.period + 1}</dt>
                <dd>
                  <Sealed value={m.income.toLocaleString('en-US')} sealed={false} />
                </dd>
              </div>
            ))}
            <div>
              <dt>Different people who paid you</dt>
              <dd>{totals.payers}</dd>
            </div>
          </dl>
        ) : null}

        <h3>Share a result with a lender</h3>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            setDone(null);
            if (!isAddress(verifier)) {
              void a.run(() => Promise.reject(new Error('Enter the lender’s wallet address (0x…).')));
              return;
            }
            void a.run(async () => {
              await chain.issueResult(account, verifier, c);
              setDone('Done. The lender can now open the result from their wallet.');
            });
          }}
        >
          <Field label="Lender's wallet address">
            <input
              value={verifier}
              onChange={(e) => {
                setVerifier(e.target.value.trim());
              }}
              placeholder="0x…"
            />
          </Field>
          <div className="pair">
            <Field label="Months to look at">
              <input type="number" min={1} max={12} value={c.months} onChange={set('months')} />
            </Field>
            <Field label="Months with income">
              <input type="number" min={0} max={12} value={c.minActiveMonths} onChange={set('minActiveMonths')} />
            </Field>
          </div>
          <div className="pair">
            <Field label="Average per month (USDC)">
              <input type="number" min={0} value={c.minAvgMonthly} onChange={set('minAvgMonthly')} />
            </Field>
            <Field label="Different payers">
              <input type="number" min={0} value={c.minPayers} onChange={set('minPayers')} />
            </Field>
          </div>
          <button className="btn" type="submit" disabled={a.busy}>
            Share result
          </button>
        </form>
        {a.error ? (
          <p className="error" role="alert">
            {a.error}
          </p>
        ) : null}
        {done ? <p className="result">{done}</p> : null}
      </div>
    </Sheet>
  );
}

const STEPS = ['Encrypting the amount in your browser', 'Approving and sending to the vault', 'Recorded'];

function ClientPanel({ account }: { account: Address }) {
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('750');
  const [step, setStep] = useState<number | null>(null);
  const [funded, setFunded] = useState(false);
  const a = useAction();

  return (
    <Sheet title="Client: pay an invoice">
      <div className="form">
        <p className="muted">Paying uses a confidential test token. If you have none, get some first.</p>
        <div>
          <button
            className="btn-quiet"
            disabled={a.busy}
            onClick={() =>
              void a.run(async () => {
                await chain.getTestTokens(account);
                setFunded(true);
              })
            }
          >
            Get 1,000 test tokens
          </button>
          {funded ? <span className="result"> Added.</span> : null}
        </div>
        <Field label="Invoice code">
          <input
            value={code}
            onChange={(e) => {
              setCode(e.target.value.trim());
            }}
            placeholder="0x…"
          />
        </Field>
        <Field label="Amount (USDC)" hint="Encrypted before it leaves your browser.">
          <input
            type="number"
            min={1}
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
            }}
          />
        </Field>
        <button
          className="btn"
          disabled={a.busy}
          onClick={() => {
            if (!/^0x[0-9a-fA-F]{64}$/.test(code)) {
              void a.run(() => Promise.reject(new Error('The invoice code is 0x followed by 64 characters.')));
              return;
            }
            void a.run(async () => {
              await chain.payInvoice(account, code as Hex, Number(amount), setStep);
            });
          }}
        >
          {a.busy ? 'Paying…' : 'Pay invoice'}
        </button>
        {step !== null ? (
          <ol className="steps" aria-live="polite">
            {STEPS.map((label, i) => (
              <li key={label} className={i < step ? 'is-done' : i === step ? 'is-now' : ''}>
                {label}
              </li>
            ))}
          </ol>
        ) : null}
        {a.error ? (
          <p className="error" role="alert">
            {a.error}
          </p>
        ) : null}
        {step === 2 ? <p className="result">Paid. The worker can now see the amount, and nobody else can.</p> : null}
      </div>
    </Sheet>
  );
}

function LenderPanel({ account }: { account: Address }) {
  const [list, setList] = useState<chain.Received[] | null>(null);
  const [open, setOpen] = useState<Awaited<ReturnType<typeof chain.openResult>> | null>(null);
  const a = useAction();

  return (
    <Sheet title="Lender: read a result">
      <div className="form">
        <p className="muted">
          Results shared with this wallet. Opening one asks your wallet to sign a decrypt request.
        </p>
        <div>
          <button
            className="btn-quiet"
            disabled={a.busy}
            onClick={() => void a.run(async () => setList(await chain.resultsForMe(account)))}
          >
            Find results shared with me
          </button>
        </div>
        {list ? (
          list.length === 0 ? (
            <p className="empty">Nothing yet. Ask the worker to share a result with {short(account)}.</p>
          ) : (
            <ul className="plain">
              {list.map((r) => (
                <li key={String(r.id)}>
                  Result {String(r.id)} from {short(r.worker)}{' '}
                  <button
                    className="btn-quiet"
                    disabled={a.busy}
                    onClick={() => void a.run(async () => setOpen(await chain.openResult(account, r.id)))}
                  >
                    Open
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : null}
        {a.error ? (
          <p className="error" role="alert">
            {a.error}
          </p>
        ) : null}
        {open ? (
          <div className="lender-grid">
            <div>
              <Stamp approved={open.approved}>
                {open.approved ? `Limit ${open.limit.toLocaleString('en-US')} USDC` : 'Limit 0 USDC'}
              </Stamp>
              <p className="muted">
                Requirements: {open.criteria.months} month(s), average at least{' '}
                {open.criteria.minAvgMonthly.toLocaleString('en-US')} USDC, {open.criteria.minPayers} payer(s),{' '}
                {open.criteria.minActiveMonths} month(s) with income. Issued{' '}
                {new Date(open.issuedAt * 1000).toLocaleDateString()}. A result stays readable after it is issued, so
                check its date.
              </p>
            </div>
            <table className="ledger compact">
              <thead>
                <tr>
                  <th scope="col">Month</th>
                  <th scope="col">Paid by</th>
                  <th scope="col" className="num">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {open.payments.map((p) => (
                  <tr key={p.invoice}>
                    <td>{p.period + 1}</td>
                    <td>{short(p.payer)}</td>
                    <td className="num">
                      <Sealed sealed width={6} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
