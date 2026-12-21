// Copies Zama's browser bundle and its wasm files next to the app so they load from our own origin.
import { cpSync, mkdirSync, existsSync } from 'node:fs';

const from = new URL('../node_modules/@zama-fhe/relayer-sdk/bundle/', import.meta.url);
const to = new URL('../public/relayer/', import.meta.url);
if (!existsSync(from)) {
  console.error('Run npm install first: @zama-fhe/relayer-sdk is missing.');
  process.exit(1);
}
mkdirSync(to, { recursive: true });
for (const f of ['relayer-sdk-js.umd.cjs', 'tfhe_bg.wasm', 'kms_lib_bg.wasm']) cpSync(new URL(f, from), new URL(f, to));
console.log('Copied relayer bundle to public/relayer');
