// Before/after demo against the live Licensr API: the same paid x402 endpoint, four agents.
//   bun run demo
//   AGENT_PRIVATE_KEY=0x… CERT_UID=0x… bun run demo   # adds the certified agent that pays
// Optional: LICENSR_API (default https://licensr.evallens.io), PORT (default 4402),
// REVOKED_UID and STOLEN_UID to override the public Base mainnet certificates used below.
import type { Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createAcceptor } from "../src/acceptor";
import { getAndPay } from "../src/agent";
import { createGate } from "../src/gate";
import { DEFAULT_LICENSR_API, httpVerifier } from "../src/verifier";
import { fromB64 } from "../src/x402";

// Public Agent Certificates on Base mainnet (README, onchain activity, 2026-12-04).
const REVOKED_UID = process.env.REVOKED_UID ?? "0x4a4b14148218b979a3e86ff6da8b46154d5d00e7ae76ffb86d1235c5027f03c6";
const STOLEN_UID = process.env.STOLEN_UID ?? "0x1a2af4a9caf57eb1603333825a9953dce4ea96598ea323b84fa189c6ed09ec42";

const api = process.env.LICENSR_API ?? DEFAULT_LICENSR_API;
const gate = createGate({ verifier: httpVerifier(api) });
const acceptor = createAcceptor({ gate });
const server = Bun.serve({ port: Number(process.env.PORT ?? 4402), fetch: (r) => acceptor.handle(r) });
const url = `http://localhost:${server.port}/report`;

const line = (s = "") => console.log(s);
async function show(title: string, res: Response) {
  const body = (await res.clone().json().catch(() => ({}))) as { error?: { code: string; message: string } };
  const detail = body.error ? `${body.error.code}: ${body.error.message}` : res.headers.get("licensr-admission") ?? "";
  line(`   ${title}: HTTP ${res.status}  ${detail}`);
}

line(`Licensr acceptor gate demo. Paid endpoint ${url}, certificates checked at ${api}`);

line("\n1. Agent without a certificate");
await show("GET /report", await fetch(url));

const stranger = privateKeyToAccount(generatePrivateKey());
line("\n2. Agent presents a revoked certificate");
await show("GET /report", (await getAndPay({ account: stranger, certificateUid: REVOKED_UID }, url)).first);

line("\n3. Agent copies someone else's valid certificate UID and signs with its own key");
await show("GET /report", (await getAndPay({ account: stranger, certificateUid: STOLEN_UID }, url)).first);

const key = process.env.AGENT_PRIVATE_KEY as Hex | undefined;
const uid = process.env.CERT_UID;
if (key && uid) {
  const holder = privateKeyToAccount(key);
  line(`\n4. Certified agent ${holder.address} presents its own certificate`);
  const { first, paid } = await getAndPay({ account: holder, certificateUid: uid }, url);
  await show("GET /report", first);
  if (paid) {
    await show("GET /report + PAYMENT-SIGNATURE", paid);
    const s = paid.headers.get("payment-response");
    if (s) line(`   PAYMENT-RESPONSE: ${JSON.stringify(fromB64(s))}`);
  }
} else {
  line("\n4. Certified agent: set AGENT_PRIVATE_KEY and CERT_UID to show admission, 402 and payment");
}

server.stop(true);
