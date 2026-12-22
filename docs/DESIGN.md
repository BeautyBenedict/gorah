# Gorah design

Private proof of income for people paid in stablecoins. Built for the Zama track ("Confidential Onchain Finance") of the BNB Chain Privacy Hackathon, on BNB Smart Chain testnet.

## The one scenario

A Nigerian developer is paid in USDC by a foreign client and applies for a small loan.

1. She creates an invoice and shares the link.
2. The client pays it in a confidential token. The amount is encrypted from the moment it leaves the client's wallet.
3. Each payment adds to an encrypted total for the current 30-day period.
4. When she applies, she asks for a result for that one lender, with public criteria (for example: 3 months, at least 1,000 USDC average, at least 2 different payers, income in at least 2 of the 3 months).
5. The contract checks the criteria on the encrypted totals. The lender can decrypt two values: approved yes/no, and an approved limit (3x average monthly income). Nothing else.

## Contracts

| Contract                | Job                                                                                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IncomeVault`           | Single-use invoices. Receives confidential-token payments, keeps encrypted per-period totals and an encrypted distinct-payer count per worker.             |
| `ProofIssuer`           | Takes public criteria from the worker, computes on the vault's encrypted totals, and grants decryption of the result to the worker and one named verifier. |
| `IConfidentialToken`    | The small part of ERC-7984 that Gorah uses (`setOperator`, `confidentialTransferFrom`).                                                                    |
| `MockConfidentialToken` | Test-only stand-in for the token. Not for deployment.                                                                                                      |

Where encryption is essential: the vault adds encrypted amounts, and the issuer compares encrypted sums with thresholds, counts active months, and selects the limit, all without decrypting. Remove the encryption and the worker's whole payment history is public.

## What stays private, and from whom

| Data                                                             | Worker           | Payer            | Chosen verifier | Everyone else |
| ---------------------------------------------------------------- | ---------------- | ---------------- | --------------- | ------------- |
| Payment amounts                                                  | Yes (own totals) | Own payment only | No              | No            |
| Per-period totals                                                | Yes              | No               | No              | No            |
| Distinct-payer count                                             | Yes              | No               | No              | No            |
| Approved yes/no                                                  | Yes              | No               | Yes             | No            |
| Approved limit                                                   | Yes              | No               | Yes             | No            |
| Invoice ids, worker and payer addresses, that a payment happened | Public           | Public           | Public          | Public        |
| Criteria used and when the result was issued                     | Public           | Public           | Public          | Public        |

Decryption is controlled by Zama's access-control list: the vault grants the worker (and the issuer contract) access to totals, and the issuer grants the worker and the named verifier access to the result.

## Known limits (say these out loud in the pitch)

1. **Counterparties are public.** Confidential tokens hide amounts, not who paid whom. Payer addresses are visible on-chain.
2. **Results do not expire on-chain.** Once a verifier can decrypt a result, that permission cannot be revoked. `issuedAt` is recorded so a verifier can apply its own freshness policy, but expiry is a policy, not a cryptographic guarantee.
3. **Self-payment.** A worker could pay their own invoices from other wallets. The minimum-distinct-payers criterion makes this harder, not impossible. Real mitigation needs payer identity or reputation, which is future work.
4. **Payer counting is approximate.** Each payer is counted on their first payment only, and only if something was actually moved. A payer whose first payment moved zero is not counted later.
5. **Fixed policy.** The limit multiplier (3x), the period length (30 days) and the 12-month window are constants.
6. **Token behaviour (resolved).** The vault relies on `confidentialTransferFrom` returning the amount actually moved, with permission for the caller to use it. The mock grants this, and the live smoke test confirmed the real BSC-testnet token does too.
7. **Lender adoption is unproven.** The verifier page is a demonstration. No lender accepts these results today.

## Not built yet

- Frontend (worker, client and verifier screens)
- Deployment scripts and a BNB-testnet deployment
- Tests against the real testnet token
- Multi-period tests with time travel
- Demo video and X thread

## Hackathon requirements (Zama track)

Functioning BSC-testnet deployment and live web demo, contract and frontend code with documentation, a three-minute video, and an X thread or article. Judged on use case, confidentiality design, functionality, user experience and mainnet readiness. Source: https://www.hackquest.io/hackathons/BNB-Privacy-Hackathon

## Deployment (BSC testnet, chain 97)

| Contract                                                                            | Address                                      |
| ----------------------------------------------------------------------------------- | -------------------------------------------- |
| IncomeVault                                                                         | `0xF678b0B4522B13479E1675c2e22d566F40C2D7b3` |
| ProofIssuer                                                                         | `0x64a2996d69A2CC63F736C6793a237B30890f5f19` |
| Payment token (cUSDCMock, taken from other hackathon repos, not yet verified by us) | `0xbD875FBC6048461f703691793049Da082CeF9e78` |

Redeployed on 2026-12-22 with on-chain lists (`invoicesOf`, `paymentsOf`, `attestationsFor`), because public BSC-testnet nodes reject or throttle wide event-log scans. The vault and issuer are linked with the one-time `setIssuer` call. Verified on 2026-12-21 with `scripts/smoke-bsc.mjs` (workflow "Smoke test on BSC testnet"): mint and wrap, create invoice, `setOperator`, encrypted `pay`, worker decrypts the period income and payer count, and a proof issued to a verifier decrypts to approved with a limit of 3x. The operator model and the ACL on the returned transfer handle work on the real token.
