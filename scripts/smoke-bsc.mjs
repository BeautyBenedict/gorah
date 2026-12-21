// Live smoke test on BSC testnet. Run from the "Smoke test on BSC testnet" workflow.
// One wallet plays worker, client and lender. Each step logs on its own so one run shows how far things get.
import { readFileSync } from 'node:fs';
import { createPublicClient, createWalletClient, http, parseAbi, keccak256, toHex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { bscTestnet } from 'viem/chains';
import { createInstance } from '@zama-fhe/relayer-sdk/node';

const RPC = process.env.BSC_TESTNET_RPC_URL;
const KEY = process.env.BSC_TESTNET_PRIVATE_KEY;
const TOKEN = process.env.TOKEN;
const VAULT = process.env.VAULT;
const ISSUER = process.env.ISSUER;
const abi = (name) => JSON.parse(readFileSync(`artifacts/contracts/${name}.sol/${name}.json`, 'utf8')).abi;

const account = privateKeyToAccount(KEY.startsWith('0x') ? KEY : `0x${KEY}`);
const pub = createPublicClient({ chain: bscTestnet, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: bscTestnet, transport: http(RPC) });

const tokenAbi = parseAbi([
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function underlying() view returns (address)',
  'function rate() view returns (uint256)',
  'function wrap(address to, uint256 amount) returns (bytes32)',
  'function setOperator(address operator, uint48 until)',
  'function isOperator(address holder, address spender) view returns (bool)',
  'function confidentialBalanceOf(address) view returns (bytes32)',
]);
const erc20Abi = parseAbi([
  'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)',
  'function mint(address to, uint256 amount)',
  'function approve(address spender, uint256 amount) returns (bool)',
]);

let failed = 0;
async function step(name, fn) {
  try {
    const out = await fn();
    console.log(`PASS ${name}`, out ?? '');
    return out;
  } catch (e) {
    failed += 1;
    console.log(`FAIL ${name}:`, (e.shortMessage ?? e.message ?? String(e)).slice(0, 400));
    return undefined;
  }
}
const send = async (p) => {
  const hash = await wallet.writeContract(p);
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== 'success') throw new Error(`reverted ${hash}`);
  return hash;
};

console.log('wallet', account.address);
console.log('balance (wei)', await pub.getBalance({ address: account.address }));

await step('token info', async () => {
  const [name, symbol, decimals, underlying, rate] = await Promise.all(
    ['name', 'symbol', 'decimals', 'underlying', 'rate'].map((fn) =>
      pub.readContract({ address: TOKEN, abi: tokenAbi, functionName: fn }),
    ),
  );
  return { name, symbol, decimals, underlying, rate };
});
const underlying = await pub
  .readContract({ address: TOKEN, abi: tokenAbi, functionName: 'underlying' })
  .catch(() => undefined);

const AMOUNT = 2_000n * 10n ** 6n; // 2,000 units at 6 decimals
await step('mint underlying (public faucet?)', async () =>
  send({ address: underlying, abi: erc20Abi, functionName: 'mint', args: [account.address, AMOUNT] }),
);
await step('underlying balance', async () =>
  pub.readContract({ address: underlying, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] }),
);
await step('approve + wrap into confidential token', async () => {
  await send({ address: underlying, abi: erc20Abi, functionName: 'approve', args: [TOKEN, AMOUNT] });
  return send({ address: TOKEN, abi: tokenAbi, functionName: 'wrap', args: [account.address, AMOUNT] });
});

const fhe = await step('create relayer instance', async () =>
  createInstance({
    chainId: 97,
    gatewayChainId: 10901,
    network: RPC,
    relayerUrl: 'https://relayer.testnet.zama.org',
    aclContractAddress: '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36',
    kmsContractAddress: '0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB',
    inputVerifierContractAddress: '0xDd378841F0125656b97818d9d371e1027Df4c424',
    verifyingContractAddressDecryption: '0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478',
    verifyingContractAddressInputVerification: '0x483b9dE06E4E4C7D35CCf5837A1668487406D955',
  }),
);

const invoiceId = keccak256(toHex(`smoke-${Date.now()}`));
await step('createInvoice', () =>
  send({ address: VAULT, abi: abi('IncomeVault'), functionName: 'createInvoice', args: [invoiceId] }),
);
await step('setOperator(vault)', () =>
  send({
    address: TOKEN,
    abi: tokenAbi,
    functionName: 'setOperator',
    args: [VAULT, Math.floor(Date.now() / 1000) + 3600],
  }),
);
await step('pay (encrypted amount)', async () => {
  const input = fhe.createEncryptedInput(VAULT, account.address);
  input.add64(750n * 10n ** 6n);
  const { handles, inputProof } = await input.encrypt();
  return send({
    address: VAULT,
    abi: abi('IncomeVault'),
    functionName: 'pay',
    args: [invoiceId, toHex(handles[0]), toHex(inputProof)],
  });
});

async function userDecrypt(handle, contract) {
  const { publicKey, privateKey } = fhe.generateKeypair();
  const start = Math.floor(Date.now() / 1000);
  const eip712 = fhe.createEIP712(publicKey, [contract], start, 1);
  const signature = await wallet.signTypedData({
    domain: eip712.domain,
    types: { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
    primaryType: 'UserDecryptRequestVerification',
    message: eip712.message,
  });
  const res = await fhe.userDecrypt(
    [{ handle, contractAddress: contract }],
    privateKey,
    publicKey,
    signature.replace('0x', ''),
    [contract],
    account.address,
    start,
    1,
  );
  return res[handle];
}

const period = await pub
  .readContract({ address: VAULT, abi: abi('IncomeVault'), functionName: 'currentPeriod' })
  .catch(() => 0);
await step('read my period income (decrypt)', async () => {
  const h = await pub.readContract({
    address: VAULT,
    abi: abi('IncomeVault'),
    functionName: 'periodIncome',
    args: [account.address, period],
  });
  return String(await userDecrypt(h, VAULT));
});
await step('read my payer count (decrypt)', async () => {
  const h = await pub.readContract({
    address: VAULT,
    abi: abi('IncomeVault'),
    functionName: 'payerCount',
    args: [account.address],
  });
  return String(await userDecrypt(h, VAULT));
});
await step('issue proof for myself as lender', async () => {
  await send({
    address: ISSUER,
    abi: abi('ProofIssuer'),
    functionName: 'issue',
    args: [account.address, { months: 1, minPayers: 1, minActiveMonths: 1, minAvgMonthly: 500n * 10n ** 6n }],
  });
  const att = await pub.readContract({
    address: ISSUER,
    abi: abi('ProofIssuer'),
    functionName: 'getAttestation',
    args: [1n],
  });
  return {
    approved: String(await userDecrypt(att.approved, ISSUER)),
    limit: String(await userDecrypt(att.limit, ISSUER)),
  };
});

console.log(failed === 0 ? 'ALL STEPS PASSED' : `${failed} STEP(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
