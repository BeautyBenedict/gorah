import { createPublicClient, createWalletClient, custom, http, keccak256, toHex } from 'viem';
import type { Address, Hex } from 'viem';
import { bscTestnet } from 'viem/chains';

import { ADDRESSES, DEPLOY_BLOCK, RELAYER, RPC_URL, erc20Abi, issuerAbi, tokenAbi, vaultAbi } from './config';

type Eip1193 = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> };
declare global {
  interface Window {
    ethereum?: Eip1193;
    relayerSDK?: {
      initSDK: (o?: { tfheParams?: unknown; kmsParams?: unknown }) => Promise<boolean>;
      createInstance: (c: Record<string, unknown>) => Promise<Fhe>;
    };
  }
}

type Fhe = {
  createEncryptedInput: (
    contract: string,
    user: string,
  ) => { add64: (v: bigint) => void; encrypt: () => Promise<{ handles: Uint8Array[]; inputProof: Uint8Array }> };
  generateKeypair: () => { publicKey: string; privateKey: string };
  createEIP712: (
    publicKey: string,
    contracts: string[],
    start: number,
    days: number,
  ) => { domain: Record<string, unknown>; types: Record<string, unknown>; message: Record<string, unknown> };
  userDecrypt: (
    pairs: { handle: string; contractAddress: string }[],
    privateKey: string,
    publicKey: string,
    signature: string,
    contracts: string[],
    user: string,
    start: number,
    days: number,
  ) => Promise<Record<string, bigint | boolean | string>>;
};

export const pub = createPublicClient({ chain: bscTestnet, transport: http(RPC_URL) });
const ZERO_HANDLE = `0x${'0'.repeat(64)}`;
export const hasWallet = () => typeof window !== 'undefined' && window.ethereum !== undefined;

function wallet(account: Address) {
  if (!window.ethereum) throw new Error('No wallet found. Install MetaMask or open this page in a wallet browser.');
  return createWalletClient({ account, chain: bscTestnet, transport: custom(window.ethereum) });
}

export async function connect(): Promise<Address> {
  if (!window.ethereum) throw new Error('No wallet found. Install MetaMask or open this page in a wallet browser.');
  const accounts = (await window.ethereum.request({ method: 'eth_requestAccounts' })) as Address[];
  const account = accounts[0];
  if (!account) throw new Error('The wallet did not share an account.');
  try {
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x61' }] });
  } catch {
    await window.ethereum.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: '0x61',
          chainName: 'BNB Smart Chain Testnet',
          nativeCurrency: { name: 'Test BNB', symbol: 'tBNB', decimals: 18 },
          rpcUrls: [RPC_URL],
          blockExplorerUrls: ['https://testnet.bscscan.com'],
        },
      ],
    });
  }
  return account;
}

async function send(account: Address, p: Parameters<ReturnType<typeof wallet>['writeContract']>[0]) {
  const hash = await wallet(account).writeContract(p);
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('The transaction was rejected by the chain.');
  return hash;
}

// ---- Zama relayer (loaded from our own origin, see scripts/copy-relayer.mjs) ----
let fhePromise: Promise<Fhe> | undefined;
function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => {
      resolve();
    };
    s.onerror = () => {
      reject(new Error('Could not load the encryption library.'));
    };
    document.head.appendChild(s);
  });
}
export function fhe(): Promise<Fhe> {
  fhePromise ??= (async () => {
    const base = `${import.meta.env.BASE_URL}relayer/`;
    await loadScript(`${base}relayer-sdk-js.umd.cjs`);
    const sdk = window.relayerSDK;
    if (!sdk) throw new Error('The encryption library did not start.');
    const [tfhe, kms] = await Promise.all(
      ['tfhe_bg.wasm', 'kms_lib_bg.wasm'].map(async (f) => (await fetch(`${base}${f}`)).arrayBuffer()),
    );
    await sdk.initSDK({ tfheParams: tfhe, kmsParams: kms });
    return sdk.createInstance({ ...RELAYER, network: RPC_URL });
  })();
  fhePromise.catch(() => {
    fhePromise = undefined;
  });
  return fhePromise;
}

/** Decrypts handles the connected account is allowed to read. One wallet signature covers the whole batch. */
export async function decrypt(account: Address, contract: Address, handles: Hex[]) {
  const out = new Map<Hex, bigint | boolean>();
  const real = handles.filter((h) => h !== ZERO_HANDLE);
  handles.forEach((h) => {
    if (h === ZERO_HANDLE) out.set(h, 0n);
  });
  if (real.length === 0) return out;
  const f = await fhe();
  const { publicKey, privateKey } = f.generateKeypair();
  const start = Math.floor(Date.now() / 1000);
  const eip712 = f.createEIP712(publicKey, [contract], start, 1);
  const signature = await wallet(account).signTypedData({
    domain: eip712.domain,
    types: { UserDecryptRequestVerification: (eip712.types as Record<string, never>).UserDecryptRequestVerification },
    primaryType: 'UserDecryptRequestVerification',
    message: eip712.message,
  } as never);
  const res = await f.userDecrypt(
    real.map((handle) => ({ handle, contractAddress: contract })),
    privateKey,
    publicKey,
    signature.replace('0x', ''),
    [contract],
    account,
    start,
    1,
  );
  real.forEach((h) => {
    const v = res[h] ?? res[h.toLowerCase()];
    out.set(h, typeof v === 'boolean' ? v : BigInt(v ?? 0));
  });
  return out;
}

// ---- Event scans (chunked, because public nodes cap the block range of one query) ----
const CHUNK = 4_000n;
async function scan<T>(read: (from: bigint, to: bigint) => Promise<T[]>): Promise<T[]> {
  const latest = await pub.getBlockNumber();
  const ranges: [bigint, bigint][] = [];
  for (let from = DEPLOY_BLOCK; from <= latest; from += CHUNK)
    ranges.push([from, from + CHUNK - 1n > latest ? latest : from + CHUNK - 1n]);
  const out: T[] = [];
  for (let i = 0; i < ranges.length; i += 6) {
    const batch = await Promise.all(ranges.slice(i, i + 6).map(([a, b]) => read(a, b)));
    batch.forEach((r) => out.push(...r));
  }
  return out;
}

export type Invoice = { id: Hex; paid: boolean; payer?: Address; period?: number; block?: bigint };

export async function myInvoices(worker: Address): Promise<Invoice[]> {
  const created = await scan((fromBlock, toBlock) =>
    pub.getContractEvents({
      address: ADDRESSES.vault,
      abi: vaultAbi,
      eventName: 'InvoiceCreated',
      args: { worker },
      fromBlock,
      toBlock,
    }),
  );
  const paid = await scan((fromBlock, toBlock) =>
    pub.getContractEvents({
      address: ADDRESSES.vault,
      abi: vaultAbi,
      eventName: 'InvoicePaid',
      args: { worker },
      fromBlock,
      toBlock,
    }),
  );
  return created
    .map((e) => {
      const id = e.args.invoiceId as Hex;
      const p = paid.find((x) => x.args.invoiceId === id);
      return { id, paid: Boolean(p), payer: p?.args.payer, period: p?.args.period, block: e.blockNumber };
    })
    .reverse();
}

export const newInvoiceId = (worker: Address) => keccak256(toHex(`${worker}-${Date.now()}-${Math.random()}`));

export const createInvoice = (account: Address, id: Hex) =>
  send(account, {
    address: ADDRESSES.vault,
    abi: vaultAbi,
    functionName: 'createInvoice',
    args: [id],
    account,
    chain: bscTestnet,
  });

export async function getTestTokens(account: Address, amountUnits = 1_000n) {
  const amount = amountUnits * 10n ** 6n;
  const base = { account, chain: bscTestnet } as const;
  await send(account, {
    ...base,
    address: ADDRESSES.underlying,
    abi: erc20Abi,
    functionName: 'mint',
    args: [account, amount],
  });
  await send(account, {
    ...base,
    address: ADDRESSES.underlying,
    abi: erc20Abi,
    functionName: 'approve',
    args: [ADDRESSES.token, amount],
  });
  await send(account, {
    ...base,
    address: ADDRESSES.token,
    abi: tokenAbi,
    functionName: 'wrap',
    args: [account, amount],
  });
}

export async function payInvoice(account: Address, id: Hex, amountUnits: number, onStep: (n: number) => void) {
  const base = { account, chain: bscTestnet } as const;
  onStep(0);
  const f = await fhe();
  const input = f.createEncryptedInput(ADDRESSES.vault, account);
  input.add64(BigInt(Math.round(amountUnits * 1_000_000)));
  const { handles, inputProof } = await input.encrypt();
  onStep(1);
  const operator = await pub.readContract({
    address: ADDRESSES.token,
    abi: tokenAbi,
    functionName: 'isOperator',
    args: [account, ADDRESSES.vault],
  });
  if (!operator) {
    await send(account, {
      ...base,
      address: ADDRESSES.token,
      abi: tokenAbi,
      functionName: 'setOperator',
      args: [ADDRESSES.vault, Math.floor(Date.now() / 1000) + 3600],
    });
  }
  await send(account, {
    ...base,
    address: ADDRESSES.vault,
    abi: vaultAbi,
    functionName: 'pay',
    args: [id, toHex(handles[0] as Uint8Array), toHex(inputProof)],
  });
  onStep(2);
}

export type Totals = { period: number; income: bigint }[] & { payers?: bigint };

export async function myTotals(account: Address) {
  const current = Number(
    await pub.readContract({ address: ADDRESSES.vault, abi: vaultAbi, functionName: 'currentPeriod' }),
  );
  const periods = [current, current - 1, current - 2].filter((p) => p >= 0);
  const incomeHandles = await Promise.all(
    periods.map((p) =>
      pub.readContract({ address: ADDRESSES.vault, abi: vaultAbi, functionName: 'periodIncome', args: [account, p] }),
    ),
  );
  const countHandle = await pub.readContract({
    address: ADDRESSES.vault,
    abi: vaultAbi,
    functionName: 'payerCount',
    args: [account],
  });
  const values = await decrypt(account, ADDRESSES.vault, [...incomeHandles, countHandle] as Hex[]);
  return {
    months: periods.map((period, i) => ({ period, income: Number(values.get(incomeHandles[i] as Hex) ?? 0n) / 1e6 })),
    payers: Number(values.get(countHandle as Hex) ?? 0n),
  };
}

export type Criteria = { months: number; minPayers: number; minActiveMonths: number; minAvgMonthly: number };

export async function issueResult(account: Address, verifier: Address, c: Criteria) {
  await send(account, {
    address: ADDRESSES.issuer,
    abi: issuerAbi,
    functionName: 'issue',
    args: [
      verifier,
      {
        months: c.months,
        minPayers: c.minPayers,
        minActiveMonths: c.minActiveMonths,
        minAvgMonthly: BigInt(Math.round(c.minAvgMonthly * 1_000_000)),
      },
    ],
    account,
    chain: bscTestnet,
  });
}

export type Received = { id: bigint; worker: Address; block: bigint };

export async function resultsForMe(verifier: Address): Promise<Received[]> {
  const logs = await scan((fromBlock, toBlock) =>
    pub.getContractEvents({
      address: ADDRESSES.issuer,
      abi: issuerAbi,
      eventName: 'AttestationIssued',
      args: { verifier },
      fromBlock,
      toBlock,
    }),
  );
  return logs
    .map((l) => ({ id: l.args.id as bigint, worker: l.args.worker as Address, block: l.blockNumber }))
    .reverse();
}

export async function openResult(account: Address, id: bigint) {
  const a = await pub.readContract({
    address: ADDRESSES.issuer,
    abi: issuerAbi,
    functionName: 'getAttestation',
    args: [id],
  });
  const values = await decrypt(account, ADDRESSES.issuer, [a.approved, a.limit]);
  const payments = await scan((fromBlock, toBlock) =>
    pub.getContractEvents({
      address: ADDRESSES.vault,
      abi: vaultAbi,
      eventName: 'InvoicePaid',
      args: { worker: a.worker },
      fromBlock,
      toBlock,
    }),
  );
  return {
    worker: a.worker,
    issuedAt: Number(a.issuedAt),
    criteria: { ...a.criteria, minAvgMonthly: Number(a.criteria.minAvgMonthly) / 1e6 },
    approved: values.get(a.approved) === true,
    limit: Number(values.get(a.limit) ?? 0n) / 1e6,
    payments: payments.map((p) => ({
      invoice: p.args.invoiceId as Hex,
      payer: p.args.payer as Address,
      period: Number(p.args.period),
    })),
  };
}
