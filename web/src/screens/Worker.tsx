import { useState } from 'react';
import type { FormEvent } from 'react';

import { Field, Sealed, Segmented, Sheet } from '../components/ui';
import { CLIENTS, LENDERS, PERIOD_DAYS, WORKER, evaluate, money, periodOf, validateCriteria } from '../engine';
import type { Criteria } from '../engine';
import { actions, useGorah } from '../store';

type View = 'you' | 'lender';

const clientName = (id: string) => CLIENTS.find((c) => c.id === id)?.name ?? id;
const clientAddress = (id: string) => CLIENTS.find((c) => c.id === id)?.address ?? '';

export function Worker() {
  const state = useGorah();
  const [view, setView] = useState<View>('you');
  const sealed = view === 'lender';

  const current = periodOf(state.day);
  const months = [current, current - 1, current - 2].filter((p) => p >= 0);
  const incomeOf = (period: number) =>
    state.payments.filter((p) => periodOf(p.day) === period).reduce((sum, p) => sum + p.amount, 0);
  const payers = new Set(state.payments.map((p) => p.payer)).size;
  const payments = [...state.payments].sort((a, b) => b.day - a.day);
  const openInvoices = state.invoices.filter((i) => !i.paid);

  return (
    <div className="screen">
      <div className="intro">
        <h1>Prove what you earn. Show nothing else.</h1>
        <p>
          You are paid in stablecoins. Clients pay your invoices, the amounts stay encrypted, and when a lender asks,
          you share one yes-or-no result instead of your whole wallet.
        </p>
      </div>

      <div className="worker-grid">
        <Sheet
          title={`Statement for ${WORKER.name}`}
          className="statement"
          aside={
            <Segmented<View>
              label="Choose who is looking at this statement"
              value={view}
              onChange={setView}
              options={[
                { value: 'you', label: 'What you see' },
                { value: 'lender', label: 'What a lender sees' },
              ]}
            />
          }
        >
          <p className="sheet-note">
            {sealed
              ? 'A lender can see who paid you and when. Every amount is sealed.'
              : `Only you can read the amounts. Account ${WORKER.address}.`}
          </p>

          <table className="ledger">
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Paid by</th>
                <th scope="col">Invoice</th>
                <th scope="col" className="num">
                  Amount (USDC)
                </th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.invoiceId}>
                  <td>{p.day}</td>
                  <td>
                    {clientName(p.payer)}
                    <span className="addr">{clientAddress(p.payer)}</span>
                  </td>
                  <td>{p.invoiceId}</td>
                  <td className="num">
                    <Sealed value={money(p.amount)} sealed={sealed} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <dl className="totals">
            {months.map((p) => (
              <div key={p}>
                <dt>
                  Month {p + 1}
                  {p === current ? ' (this month)' : ''}
                  <span className="addr">
                    days {p * PERIOD_DAYS} to {p * PERIOD_DAYS + PERIOD_DAYS - 1}
                  </span>
                </dt>
                <dd>
                  <Sealed value={money(incomeOf(p))} sealed={sealed} />
                </dd>
              </div>
            ))}
            <div>
              <dt>Different people who paid you</dt>
              <dd>
                <Sealed value={String(payers)} sealed={sealed} width={2} />
              </dd>
            </div>
          </dl>
        </Sheet>

        <div className="worker-side">
          <CreateInvoice open={openInvoices.length} />
          <IssueResult />
        </div>
      </div>
    </div>
  );
}

function CreateInvoice({ open }: { open: number }) {
  const [label, setLabel] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    actions.createInvoice(label);
    setLabel('');
  };
  return (
    <Sheet title="Ask for a payment">
      <form onSubmit={submit} className="form">
        <Field
          label="What is it for?"
          hint="Your client sees this. The amount is up to them, and only you can read it."
        >
          <input
            value={label}
            onChange={(e) => {
              setLabel(e.target.value);
            }}
            placeholder="Logo refresh, March retainer"
            maxLength={60}
          />
        </Field>
        <button type="submit" className="btn">
          Create invoice
        </button>
        <p className="muted">
          {open === 0
            ? 'No unpaid invoices.'
            : `${open} unpaid invoice${open === 1 ? '' : 's'}. Open the Client tab to pay one.`}
        </p>
      </form>
    </Sheet>
  );
}

function IssueResult() {
  const state = useGorah();
  const [lender, setLender] = useState(LENDERS[0]?.id ?? '');
  const [c, setC] = useState<Criteria>({ months: 3, minAvgMonthly: 1000, minPayers: 2, minActiveMonths: 2 });
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<number | null>(null);

  const set = (key: keyof Criteria) => (e: { target: { value: string } }) => {
    setC({ ...c, [key]: Number(e.target.value) });
    setError(null);
    setIssued(null);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = validateCriteria(state, c);
    if (problem) {
      setError(problem);
      return;
    }
    try {
      actions.issue(lender, c);
      setIssued(state.proofs.length + 1);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    }
  };

  const lenderName = LENDERS.find((l) => l.id === lender)?.name ?? '';
  const mine = issued === null ? undefined : state.proofs.find((p) => p.id === issued);
  const preview = evaluate(state, c);

  return (
    <Sheet title="Share a result with a lender">
      <form onSubmit={submit} className="form">
        <Field label="Who is asking?">
          <select
            value={lender}
            onChange={(e) => {
              setLender(e.target.value);
              setIssued(null);
            }}
          >
            {LENDERS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="pair">
          <Field label="Months to look at">
            <select value={c.months} onChange={set('months')}>
              {[1, 2, 3, 4, 6].map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Months with income">
            <input type="number" min={0} max={c.months} value={c.minActiveMonths} onChange={set('minActiveMonths')} />
          </Field>
        </div>
        <div className="pair">
          <Field label="Average per month (USDC)">
            <input type="number" min={0} step={50} value={c.minAvgMonthly} onChange={set('minAvgMonthly')} />
          </Field>
          <Field label="Different payers">
            <input type="number" min={0} value={c.minPayers} onChange={set('minPayers')} />
          </Field>
        </div>
        <p className="muted">These requirements are public. The lender learns only whether you meet them.</p>
        <button type="submit" className="btn">
          Share a result with {lenderName}
        </button>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        {mine ? (
          <p className="result" role="status">
            {mine.approved
              ? `Done. ${lenderName} can read: approved, up to ${money(mine.limit)} USDC.`
              : `Done. ${lenderName} can read: not approved. ${reason(preview)}`}
          </p>
        ) : null}
      </form>
    </Sheet>
  );
}

function reason(e: ReturnType<typeof evaluate>): string {
  const missing: string[] = [];
  if (!e.incomeOk) missing.push('income is below the average they asked for');
  if (!e.payersOk) missing.push('fewer different payers than they asked for');
  if (!e.consistentOk) missing.push('too few months with income');
  return missing.length ? `Only you can see why: ${missing.join(', ')}.` : '';
}
