import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';

const USDC = 1_000_000n; // 6 decimals
const FAR_FUTURE = 2 ** 40;

void describe('Gorah: confidential income proof', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [deployer, worker, payer, verifier, stranger] = await viem.getWalletClients();

  async function setup() {
    const token = await viem.deployContract('MockConfidentialToken');
    const vault = await viem.deployContract('IncomeVault', [token.address]);
    const issuer = await viem.deployContract('ProofIssuer', [vault.address]);
    await vault.write.setIssuer([issuer.address], { account: deployer.account });

    // The payer holds 10,000 confidential USDC and lets the vault move it.
    const funds = await fhevm.helpers.encryptUint64({
      value: 10_000n * USDC,
      contractAddress: token.address,
      userAddress: payer.account.address,
    });
    await token.write.mint([payer.account.address, funds.externalEuint64, funds.inputProof], {
      account: payer.account,
    });
    await token.write.setOperator([vault.address, FAR_FUTURE], { account: payer.account });

    return { token, vault, issuer };
  }

  async function payInvoice(
    vault: Awaited<ReturnType<typeof setup>>['vault'],
    invoiceId: `0x${string}`,
    amount: bigint,
    from = payer,
  ) {
    await vault.write.createInvoice([invoiceId], { account: worker.account });
    const encrypted = await fhevm.helpers.encryptUint64({
      value: amount,
      contractAddress: vault.address,
      userAddress: from.account.address,
    });
    await vault.write.pay([invoiceId, encrypted.externalEuint64, encrypted.inputProof], { account: from.account });
  }

  const id = (n: number): `0x${string}` => `0x${n.toString(16).padStart(64, '0')}`;

  void it('lets only the worker decrypt their income total', async function () {
    const { vault } = await setup();
    await payInvoice(vault, id(1), 1_500n * USDC);

    const period = await vault.read.currentPeriod();
    const handle = await vault.read.periodIncome([worker.account.address, period]);
    const total = await fhevm.helpers.decryptUint64({
      euint64: handle,
      contractAddress: vault.address,
      userAddress: worker.account.address,
    });
    assert.equal(total, 1_500n * USDC);

    await assert.rejects(
      fhevm.helpers.decryptUint64({
        euint64: handle,
        contractAddress: vault.address,
        userAddress: stranger.account.address,
      }),
      /allowed|ACL|permission|authori[sz]ed/i,
    );
  });

  void it('lists invoices, payments and shared results without event scans', async function () {
    const { vault, issuer } = await setup();
    await payInvoice(vault, id(7), 900n * USDC);
    await vault.write.createInvoice([id(8)], { account: worker.account });

    assert.deepEqual(await vault.read.invoicesOf([worker.account.address]), [id(7), id(8)]);
    const payments = await vault.read.paymentsOf([worker.account.address]);
    assert.equal(payments.length, 1);
    assert.equal(payments[0].invoiceId, id(7));
    assert.equal(payments[0].payer.toLowerCase(), payer.account.address.toLowerCase());

    await issuer.write.issue(
      [verifier.account.address, { months: 1, minPayers: 1, minActiveMonths: 1, minAvgMonthly: 500n * USDC }],
      { account: worker.account },
    );
    assert.deepEqual(await issuer.read.attestationsFor([verifier.account.address]), [1n]);
    assert.deepEqual(await issuer.read.attestationsFor([stranger.account.address]), []);
  });

  void it('does not let an invoice be paid twice', async function () {
    const { vault } = await setup();
    await payInvoice(vault, id(2), 100n * USDC);

    const again = await fhevm.helpers.encryptUint64({
      value: 100n * USDC,
      contractAddress: vault.address,
      userAddress: payer.account.address,
    });
    await assert.rejects(
      vault.write.pay([id(2), again.externalEuint64, again.inputProof], { account: payer.account }),
      /already paid/,
    );
  });

  void it('approves a verifier and gives a limit when the criteria are met', async function () {
    const { vault, issuer } = await setup();
    await payInvoice(vault, id(3), 1_500n * USDC);

    await issuer.write.issue(
      [verifier.account.address, { months: 1, minPayers: 1, minActiveMonths: 1, minAvgMonthly: 1_000n * USDC }],
      { account: worker.account },
    );

    const attestation = await issuer.read.getAttestation([1n]);
    const approved = await fhevm.helpers.decryptBool({
      ebool: attestation.approved,
      contractAddress: issuer.address,
      userAddress: verifier.account.address,
    });
    const limit = await fhevm.helpers.decryptUint64({
      euint64: attestation.limit,
      contractAddress: issuer.address,
      userAddress: verifier.account.address,
    });
    assert.equal(approved, true);
    assert.equal(limit, 3n * 1_500n * USDC); // 3x average monthly income

    // A party that was not named cannot read the result.
    await assert.rejects(
      fhevm.helpers.decryptBool({
        ebool: attestation.approved,
        contractAddress: issuer.address,
        userAddress: stranger.account.address,
      }),
      /allowed|ACL|permission|authori[sz]ed/i,
    );
  });

  void it('declines, with a zero limit, when income is below the criteria', async function () {
    const { vault, issuer } = await setup();
    await payInvoice(vault, id(4), 500n * USDC);

    await issuer.write.issue(
      [verifier.account.address, { months: 1, minPayers: 1, minActiveMonths: 1, minAvgMonthly: 1_000n * USDC }],
      { account: worker.account },
    );

    const attestation = await issuer.read.getAttestation([1n]);
    const approved = await fhevm.helpers.decryptBool({
      ebool: attestation.approved,
      contractAddress: issuer.address,
      userAddress: verifier.account.address,
    });
    const limit = await fhevm.helpers.decryptUint64({
      euint64: attestation.limit,
      contractAddress: issuer.address,
      userAddress: verifier.account.address,
    });
    assert.equal(approved, false);
    assert.equal(limit, 0n);
  });

  void it('declines when there are fewer distinct payers than required', async function () {
    const { vault, issuer } = await setup();
    await payInvoice(vault, id(5), 5_000n * USDC);

    await issuer.write.issue(
      [verifier.account.address, { months: 1, minPayers: 2, minActiveMonths: 1, minAvgMonthly: 1_000n * USDC }],
      { account: worker.account },
    );

    const attestation = await issuer.read.getAttestation([1n]);
    const approved = await fhevm.helpers.decryptBool({
      ebool: attestation.approved,
      contractAddress: issuer.address,
      userAddress: verifier.account.address,
    });
    assert.equal(approved, false);
  });
});
