import { parseAbi } from 'viem';

export const RPC_URL = 'https://bsc-testnet-rpc.publicnode.com';
export const CHAIN_ID = 97;
export const EXPLORER = 'https://testnet.bscscan.com';

export const ADDRESSES = {
  token: '0xbD875FBC6048461f703691793049Da082CeF9e78',
  underlying: '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC',
  vault: '0xF678b0B4522B13479E1675c2e22d566F40C2D7b3',
  issuer: '0x64a2996d69A2CC63F736C6793a237B30890f5f19',
} as const;

export const RELAYER = {
  chainId: 97,
  gatewayChainId: 10901,
  relayerUrl: 'https://relayer.testnet.zama.org',
  aclContractAddress: '0x9Adac873Ae2f737AF011f0778305Cff0B220ac36',
  kmsContractAddress: '0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB',
  inputVerifierContractAddress: '0xDd378841F0125656b97818d9d371e1027Df4c424',
  verifyingContractAddressDecryption: '0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478',
  verifyingContractAddressInputVerification: '0x483b9dE06E4E4C7D35CCf5837A1668487406D955',
} as const;

export const vaultAbi = parseAbi([
  'function createInvoice(bytes32 invoiceId)',
  'function pay(bytes32 invoiceId, bytes32 encryptedAmount, bytes inputProof)',
  'function periodIncome(address worker, uint32 period) view returns (bytes32)',
  'function payerCount(address worker) view returns (bytes32)',
  'function currentPeriod() view returns (uint32)',
  'function invoices(bytes32) view returns (address worker, bool paid)',
  'function invoicesOf(address worker) view returns (bytes32[])',
  'function paymentsOf(address worker) view returns ((bytes32 invoiceId, address payer, uint32 period, uint64 paidAt)[])',
  'event InvoiceCreated(bytes32 indexed invoiceId, address indexed worker)',
  'event InvoicePaid(bytes32 indexed invoiceId, address indexed worker, address indexed payer, uint32 period)',
]);

export const issuerAbi = parseAbi([
  'function issue(address verifier, (uint8 months, uint8 minPayers, uint8 minActiveMonths, uint64 minAvgMonthly) criteria) returns (uint256)',
  'function getAttestation(uint256 id) view returns ((address worker, address verifier, uint64 issuedAt, (uint8 months, uint8 minPayers, uint8 minActiveMonths, uint64 minAvgMonthly) criteria, bytes32 approved, bytes32 limit))',
  'function attestationsFor(address verifier) view returns (uint256[])',
  'event AttestationIssued(uint256 indexed id, address indexed worker, address indexed verifier)',
]);

export const tokenAbi = parseAbi([
  'function wrap(address to, uint256 amount) returns (bytes32)',
  'function setOperator(address operator, uint48 until)',
  'function isOperator(address holder, address spender) view returns (bool)',
]);

export const erc20Abi = parseAbi([
  'function balanceOf(address) view returns (uint256)',
  'function mint(address to, uint256 amount)',
  'function approve(address spender, uint256 amount) returns (bool)',
]);
