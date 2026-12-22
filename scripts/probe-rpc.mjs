// Finds which public BSC testnet RPCs allow event queries and how wide a block range they accept.
import { createPublicClient, http, parseAbi } from 'viem';
import { bscTestnet } from 'viem/chains';

const abi = parseAbi(['event InvoiceCreated(bytes32 indexed invoiceId, address indexed worker)']);
const urls = [
  'https://bsc-testnet-rpc.publicnode.com',
  'https://data-seed-prebsc-1-s1.binance.org:8545',
  'https://data-seed-prebsc-2-s1.binance.org:8545',
  'https://bsc-testnet.public.blastapi.io',
  'https://rpc.ankr.com/bsc_testnet_chapel',
  'https://bsc-testnet.drpc.org',
];
for (const url of urls) {
  const c = createPublicClient({ chain: bscTestnet, transport: http(url, { retryCount: 0, timeout: 15000 }) });
  let latest;
  try {
    latest = await c.getBlockNumber();
  } catch (e) {
    console.log(url, 'no block number:', (e.shortMessage ?? e.message).slice(0, 80));
    continue;
  }
  const results = [];
  for (const span of [500n, 1000n, 5000n, 20000n, 100000n]) {
    try {
      await c.getContractEvents({
        address: process.env.VAULT,
        abi,
        eventName: 'InvoiceCreated',
        fromBlock: latest - span,
        toBlock: latest,
      });
      results.push(`${span}:ok`);
    } catch (e) {
      results.push(`${span}:${(e.shortMessage ?? e.message).slice(0, 50)}`);
    }
  }
  console.log(url, results.join(' | '));
}
