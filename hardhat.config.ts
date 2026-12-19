import fhevmPlugin from '@fhevm/hardhat-plugin-v3';
import hardhatToolboxViemPlugin from '@nomicfoundation/hardhat-toolbox-viem';
import { resolve } from 'node:path';

import { configVariable, defineConfig } from 'hardhat/config';

// Offline / restricted networks: set USE_NPM_SOLC=1 to compile with the official solc build from the npm
// package instead of downloading the compiler from binaries.soliditylang.org.
const compilerPath = process.env.USE_NPM_SOLC === '1' ? resolve('node_modules/solc/soljson.js') : undefined;
const compilerOverride = compilerPath === undefined ? {} : { path: compilerPath };

export default defineConfig({
  plugins: [hardhatToolboxViemPlugin, fhevmPlugin],
  solidity: {
    profiles: {
      default: {
        version: '0.8.27',
        ...compilerOverride,
      },
      production: {
        version: '0.8.27',
        ...compilerOverride,
        settings: {
          optimizer: {
            enabled: true,
            runs: 200,
          },
        },
      },
    },
  },
  networks: {
    hardhatMainnet: {
      type: 'edr-simulated',
      chainType: 'l1',
    },
    localhost: {
      type: 'http',
      chainType: 'l1',
      chainId: 31337,
      url: 'http://127.0.0.1:8545',
    },
    bscTestnet: {
      type: 'http',
      chainType: 'l1',
      chainId: 97,
      url: configVariable('BSC_TESTNET_RPC_URL'),
      accounts: [configVariable('BSC_TESTNET_PRIVATE_KEY')],
    },
  },
  verify: {
    etherscan: {
      apiKey: configVariable('BSCSCAN_API_KEY'),
    },
  },
});
