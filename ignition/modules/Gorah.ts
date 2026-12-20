import { buildModule } from '@nomicfoundation/hardhat-ignition/modules';

// Deploys IncomeVault and ProofIssuer, then links them with the one-time setIssuer call.
// The confidential token address is a parameter: pass the ERC-7984 token you want to accept payments in.
export default buildModule('Gorah', (m) => {
  const token = m.getParameter<string>('token');
  const vault = m.contract('IncomeVault', [token]);
  const issuer = m.contract('ProofIssuer', [vault]);
  m.call(vault, 'setIssuer', [issuer]);
  return { vault, issuer };
});
