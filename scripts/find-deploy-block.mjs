// Prints the block where the vault was linked to the issuer, so the web app knows where to start scanning events.
import { createPublicClient, http, parseAbi } from 'viem';
import { bscTestnet } from 'viem/chains';

const pub = createPublicClient({ chain: bscTestnet, transport: http(process.env.BSC_TESTNET_RPC_URL) });
const abi = parseAbi(['event IssuerSet(address indexed issuer)']);
const latest = await pub.getBlockNumber();
for (let to = latest; to > latest - 200_000n; to -= 4_000n) {
  const logs = await pub.getContractEvents({
    address: process.env.VAULT,
    abi,
    eventName: 'IssuerSet',
    fromBlock: to - 3_999n,
    toBlock: to,
  });
  if (logs.length > 0) {
    console.log('DEPLOY_BLOCK', logs[0].blockNumber.toString());
    process.exit(0);
  }
}
console.log('DEPLOY_BLOCK not found');
process.exit(1);
