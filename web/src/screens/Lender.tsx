import { useState } from 'react';

import { Sealed, Segmented, Sheet, Stamp } from '../components/ui';
import { CLIENTS, LENDERS, WORKER, money } from '../engine';
import { useGorah } from '../store';

const clientName = (id: string) => CLIENTS.find((c) => c.id === id)?.name ?? id;
const clientAddress = (id: string) => CLIENTS.find((c) => c.id === id)?.address ?? '';

export function Lender() {
  const state = useGorah();
  const [lenderId, setLenderId] = useState(LENDERS[0]?.id ?? '');
  const [picked, setPicked] = useState<number | null>(null);

  const lender = LENDERS.find((l) => l.id === lenderId);
  const proofs = state.proofs.filter((p) => p.verifier === lenderId);
  const proof = proofs.find((p) => p.id === picked) ?? proofs[proofs.length - 1];
  const payments = [...state.payments].sort((a, b) => b.day - a.day);

  return (
    <div className="screen">
      <div className="intro">
        <h1>One answer, and nothing behind it.</h1>
        <p>
          When {WORKER.name} shares a result with you, you can read two things: whether she meets your requirements, and
          the limit that follows. Her amounts, monthly totals and income pattern stay sealed.
        </p>
      </div>

      <div className="lender-bar">
        <Segmented
          label="Choose which lender you are"
          value={lenderId}
          onChange={(v) => {
            setLenderId(v);
            setPicked(null);
          }}
          options={LENDERS.map((l) => ({ value: l.id, label: l.name }))}
        />
      </div>

      {!proof ? (
        <Sheet title="Results shared with you">
          <p className="empty">
            Nothing yet. Ask {WORKER.name} to share a result with {lender?.name}. She can do that from the Worker tab.
          </p>
        </Sheet>
      ) : (
        <div className="lender-grid">
          <Sheet title={`Result for ${WORKER.name}`} className="verdict">
            <Stamp approved={proof.approved}>
              {proof.approved ? `Limit ${money(proof.limit)} USDC` : 'Limit 0 USDC'}
            </Stamp>
            <h3>Requirements you set</h3>
            <dl className="facts">
              <div>
                <dt>Months looked at</dt>
                <dd>{proof.criteria.months}</dd>
              </div>
              <div>
                <dt>Average per month at least</dt>
                <dd>{money(proof.criteria.minAvgMonthly)} USDC</dd>
              </div>
              <div>
                <dt>Different payers at least</dt>
                <dd>{proof.criteria.minPayers}</dd>
              </div>
              <div>
                <dt>Months with income at least</dt>
                <dd>{proof.criteria.minActiveMonths}</dd>
              </div>
            </dl>
            <p className="muted">
              Issued on day {proof.issuedDay}. You can keep reading this result after that day, so apply your own rule
              for how recent it needs to be.
            </p>
            {proofs.length > 1 ? (
              <div className="older">
                <span className="field-label">Earlier results</span>
                <Segmented
                  label="Choose a result"
                  value={String(proof.id)}
                  onChange={(v) => {
                    setPicked(Number(v));
                  }}
                  options={proofs.map((p) => ({ value: String(p.id), label: `Day ${p.issuedDay}` }))}
                />
              </div>
            ) : null}
          </Sheet>

          <Sheet title={`What ${lender?.name} can see of ${WORKER.name}'s statement`} className="statement">
            <p className="sheet-note">Payers and dates are public on the chain. The amounts are sealed.</p>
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
                      <Sealed sealed width={6} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="totals">
              <div>
                <dt>Monthly totals</dt>
                <dd>
                  <Sealed sealed width={7} />
                </dd>
              </div>
              <div>
                <dt>Income pattern</dt>
                <dd>
                  <Sealed sealed width={7} />
                </dd>
              </div>
            </dl>
          </Sheet>
        </div>
      )}
    </div>
  );
}
