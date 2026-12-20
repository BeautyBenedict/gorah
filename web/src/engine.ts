// Demo engine: a plain-TypeScript simulation of IncomeVault and ProofIssuer.
// It mirrors the contract rules so the demo behaves like the real thing, but nothing here is encrypted.
// The UI is the only place that decides what each role is allowed to see.

export const PERIOD_DAYS = 30;
export const MAX_MONTHS = 12;
export const LIMIT_MULTIPLIER = 3;

export type Criteria = {
  months: number;
  minAvgMonthly: number;
  minPayers: number;
  minActiveMonths: number;
};

export type Party = { id: string; name: string; address: string };

export type Invoice = { id: string; label: string; worker: string; paid: boolean };
export type Payment = { invoiceId: string; payer: string; amount: number; day: number };
export type Proof = {
  id: number;
  worker: string;
  verifier: string;
  issuedDay: number;
  criteria: Criteria;
  approved: boolean;
  limit: number;
};

export type State = {
  day: number;
  invoices: Invoice[];
  payments: Payment[];
  proofs: Proof[];
  nextInvoice: number;
};

export const WORKER: Party = { id: 'ada', name: 'Ada', address: '0x7a3f…c91e' };

export const CLIENTS: Party[] = [
  { id: 'northwind', name: 'Northwind Labs', address: '0x51b2…08d4' },
  { id: 'fieldnote', name: 'Fieldnote GmbH', address: '0x93ce…7a10' },
  { id: 'brightly', name: 'Brightly Studio', address: '0x2d68…e5b3' },
];

export const LENDERS: Party[] = [
  { id: 'harbor', name: 'Harbor Credit', address: '0xa04c…1f72' },
  { id: 'lagoon', name: 'Lagoon Homes Agency', address: '0x6be9…d230' },
];

export const periodOf = (day: number) => Math.floor(day / PERIOD_DAYS);

export function seedState(): State {
  return {
    day: 76,
    nextInvoice: 1005,
    invoices: [
      { id: 'inv-1001', label: 'Landing page build', worker: WORKER.id, paid: true },
      { id: 'inv-1002', label: 'API integration', worker: WORKER.id, paid: true },
      { id: 'inv-1003', label: 'Design review', worker: WORKER.id, paid: true },
      { id: 'inv-1004', label: 'Logo refresh', worker: WORKER.id, paid: false },
    ],
    payments: [
      { invoiceId: 'inv-1001', payer: 'northwind', amount: 1800, day: 12 },
      { invoiceId: 'inv-1002', payer: 'fieldnote', amount: 1200, day: 41 },
      { invoiceId: 'inv-1003', payer: 'northwind', amount: 600, day: 58 },
    ],
    proofs: [],
  };
}

export function createInvoice(state: State, label: string): State {
  const id = `inv-${state.nextInvoice}`;
  return {
    ...state,
    nextInvoice: state.nextInvoice + 1,
    invoices: [...state.invoices, { id, label: label.trim() || 'Untitled invoice', worker: WORKER.id, paid: false }],
  };
}

export function pay(state: State, invoiceId: string, payer: string, amount: number): State {
  const invoice = state.invoices.find((i) => i.id === invoiceId);
  if (!invoice) throw new Error('Unknown invoice.');
  if (invoice.paid) throw new Error('This invoice is already paid.');
  if (!(amount > 0)) throw new Error('Enter an amount greater than zero.');
  return {
    ...state,
    invoices: state.invoices.map((i) => (i.id === invoiceId ? { ...i, paid: true } : i)),
    payments: [...state.payments, { invoiceId, payer, amount, day: state.day }],
  };
}

export type Evaluation = {
  total: number;
  average: number;
  activeMonths: number;
  payers: number;
  incomeOk: boolean;
  payersOk: boolean;
  consistentOk: boolean;
  approved: boolean;
  limit: number;
};

export function evaluate(state: State, c: Criteria): Evaluation {
  const current = periodOf(state.day);
  let total = 0;
  let activeMonths = 0;
  for (let i = 0; i < c.months; i++) {
    const period = current - i;
    const income = state.payments.filter((p) => periodOf(p.day) === period).reduce((sum, p) => sum + p.amount, 0);
    total += income;
    if (income > 0) activeMonths += 1;
  }
  const payers = new Set(state.payments.map((p) => p.payer)).size;
  const incomeOk = total >= c.minAvgMonthly * c.months;
  const payersOk = payers >= c.minPayers;
  const consistentOk = activeMonths >= c.minActiveMonths;
  const approved = incomeOk && payersOk && consistentOk;
  return {
    total,
    average: Math.round(total / c.months),
    activeMonths,
    payers,
    incomeOk,
    payersOk,
    consistentOk,
    approved,
    limit: approved ? Math.floor((total * LIMIT_MULTIPLIER) / c.months) : 0,
  };
}

export function validateCriteria(state: State, c: Criteria): string | null {
  if (c.months < 1 || c.months > MAX_MONTHS) return `Choose between 1 and ${MAX_MONTHS} months.`;
  if (periodOf(state.day) + 1 < c.months) return 'That window starts before the account existed. Pick fewer months.';
  if (c.minActiveMonths > c.months) return 'Active months cannot be more than the months in the window.';
  return null;
}

export function issueProof(state: State, verifier: string, c: Criteria): State {
  const problem = validateCriteria(state, c);
  if (problem) throw new Error(problem);
  const result = evaluate(state, c);
  const proof: Proof = {
    id: state.proofs.length + 1,
    worker: WORKER.id,
    verifier,
    issuedDay: state.day,
    criteria: c,
    approved: result.approved,
    limit: result.limit,
  };
  return { ...state, proofs: [...state.proofs, proof] };
}

export const advance = (state: State, days: number): State => ({ ...state, day: state.day + days });

export const money = (n: number) => n.toLocaleString('en-US');
