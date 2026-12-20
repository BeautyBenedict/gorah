import { useState } from 'react';
import type { FormEvent } from 'react';

import { Field, Segmented, Sheet } from '../components/ui';
import { CLIENTS, WORKER, money } from '../engine';
import { actions, useGorah } from '../store';

const STEPS = ['Encrypting the amount in your browser', 'Sending it to the vault', 'Recorded'];

export function Client() {
  const state = useGorah();
  const [client, setClient] = useState(CLIENTS[0]?.id ?? '');
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('750');
  const [step, setStep] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastPaid, setLastPaid] = useState<string | null>(null);

  const open = state.invoices.filter((i) => !i.paid);
  const chosen = open.find((i) => i.id === invoiceId) ?? open[0];
  const busy = step !== null && step < 2;
  const me = CLIENTS.find((c) => c.id === client);
  const mine = state.payments.filter((p) => p.payer === client).sort((a, b) => b.day - a.day);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    setError(null);
    try {
      await actions.pay(chosen.id, client, Number(amount), setStep);
      setLastPaid(chosen.id);
      setInvoiceId('');
    } catch (err) {
      setStep(null);
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  return (
    <div className="screen">
      <div className="intro">
        <h1>Pay an invoice. Keep the amount between you and {WORKER.name}.</h1>
        <p>
          Payments use a confidential token. The amount is encrypted before it leaves your browser, so the chain records
          that you paid, and nothing about how much.
        </p>
      </div>

      <div className="client-grid">
        <Sheet title="Pay an invoice">
          <form onSubmit={(e) => void submit(e)} className="form">
            <Field label="You are paying as">
              <Segmented
                label="Choose which client you are"
                value={client}
                onChange={setClient}
                options={CLIENTS.map((c) => ({ value: c.id, label: c.name }))}
              />
            </Field>

            {open.length === 0 ? (
              <p className="muted">
                There is nothing to pay. Ask {WORKER.name} for an invoice (use the Worker tab), then come back.
              </p>
            ) : (
              <>
                <Field label="Invoice">
                  <select
                    value={chosen?.id ?? ''}
                    onChange={(e) => {
                      setInvoiceId(e.target.value);
                    }}
                  >
                    {open.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.id}: {i.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Amount (USDC)" hint="You choose this. Only you and Ada will ever be able to read it.">
                  <input
                    type="number"
                    min={1}
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                    }}
                  />
                </Field>
                <button type="submit" className="btn" disabled={busy}>
                  {busy ? 'Paying…' : 'Pay invoice'}
                </button>
              </>
            )}

            {step !== null ? (
              <ol className="steps" aria-live="polite">
                {STEPS.map((label, i) => (
                  <li key={label} className={i < step ? 'is-done' : i === step ? 'is-now' : ''}>
                    {label}
                  </li>
                ))}
              </ol>
            ) : null}
            {error ? (
              <p className="error" role="alert">
                {error}
              </p>
            ) : null}
            {step === 2 && lastPaid ? (
              <p className="result" role="status">
                Paid {lastPaid}. {WORKER.name} has been credited.
              </p>
            ) : null}
          </form>
        </Sheet>

        <Sheet title="What the chain shows about your payments">
          <div className="split">
            <div>
              <h3>Anyone can see</h3>
              <ul className="plain">
                <li>Your address {me?.address}</li>
                <li>That you paid an invoice, and when</li>
                <li>The invoice number</li>
              </ul>
            </div>
            <div>
              <h3>Only you and {WORKER.name} can see</h3>
              <ul className="plain">
                <li>How much you paid</li>
              </ul>
            </div>
          </div>
          <table className="ledger compact">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Invoice</th>
                <th scope="col" className="num">
                  You paid (USDC)
                </th>
              </tr>
            </thead>
            <tbody>
              {mine.length === 0 ? (
                <tr>
                  <td colSpan={3} className="muted">
                    {me?.name} has not paid anything yet.
                  </td>
                </tr>
              ) : (
                mine.map((p) => (
                  <tr key={p.invoiceId}>
                    <td>{p.day}</td>
                    <td>{p.invoiceId}</td>
                    <td className="num">{money(p.amount)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </Sheet>
      </div>
    </div>
  );
}
