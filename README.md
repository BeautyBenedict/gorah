# gorah

Private proof of income for stablecoin-paid workers. Get paid through an invoice, keep your income encrypted, and prove only what a lender or landlord needs to see. Built on Zama FHE, BNB Smart Chain testnet.

**Status:** hackathon entry in progress (BNB Chain Privacy Hackathon, Zama track). Testnet only. Not audited.

## The problem

Freelancers and remote workers in Nigeria are increasingly paid in USDC or USDT. Proving that income to a lender, landlord or foreign bank usually means exposing a wallet or an entire statement. Gorah lets a worker prove a specific claim ("income meets this threshold, from at least N payers") and nothing more.

## How it works

1. The worker creates an invoice. The client pays it with a confidential token.
2. The vault adds each payment to an encrypted total per 30-day period.
3. The worker asks for a result for one named verifier, using public criteria.
4. The issuer checks the criteria on encrypted data. The verifier can decrypt approved yes/no and an approved limit, and nothing else.

Full design, visibility table and known limits: [docs/DESIGN.md](docs/DESIGN.md).

## Run the tests

Requires Node 22.23.4 or newer.

```sh
npm install
npm test
```

If your network blocks the Solidity compiler download site, compile with the official compiler from npm instead:

```sh
USE_NPM_SOLC=1 npm test
```

## Deploy to BNB testnet

Copy `.env.example`, set the values (or use `npx hardhat keystore set`), then deploy. Deployment scripts are not written yet.

## Credits

Tooling files (Hardhat, TypeScript and lint configuration) start from [zama-ai/fhevm-hardhat-template](https://github.com/zama-ai/fhevm-hardhat-template), which is BSD-3-Clause-Clear licensed. Gorah's contracts and tests are MIT licensed.

## Deploy to BSC testnet

Keys never go in the repo. In the GitHub repo settings, add the secrets `BSC_TESTNET_RPC_URL` and `BSC_TESTNET_PRIVATE_KEY` (a fresh testnet-only wallet funded with test BNB). Then run the **Deploy to BSC testnet** workflow from the Actions tab and give it the address of the ERC-7984 token to accept. It compiles, runs the tests, deploys `IncomeVault` and `ProofIssuer`, and links them.
