import { afterEach, describe, expect, test } from "bun:test";
import {
  decodeAbiParameters, domainSeparator, encodeAbiParameters, encodeFunctionData, getAddress, keccak256, parseAbi, parseAbiParameters,
  serializeSignature, toBytes, toHex, verifyTypedData, type Hex,
} from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { masterFields } from "../../agent-check/src/licensr";
import { createApp as certificationApp } from "../../certification/src/api";
import { ChainError } from "../../certification/src/eas";
import { formatAgentId } from "../../certification/src/erc8004";
import { manifestDigest } from "../../certification/src/manifest";
import { mountStand } from "../../certification/src/stand";
import { FakeAgentRegistry } from "../../certification/test/fake-agent-registry";
import { FakeChain } from "../../certification/test/fake-chain";
import { fakeStores } from "../../certification/test/fake-store";
import {
  Certification, CertificationClient, DEFAULT_LICENSR_ADDRESS, DEFAULT_SCHEMA_UIDS, easDomain, encodeMasterData, masterCriteria,
  type AttestedEvent, type AttestTypedData, type EasReader, type OnchainAttestation,
} from "../src/certification";
import { openDatabase } from "../src/db";
import { ax1Intake } from "../src/ax1Intake";
import { dashboard } from "../src/studioDashboard";
import { accreditationPage } from "../src/pages";
import { DEFAULT_METHODOLOGY } from "../src/domain";
import { createService } from "../src/service";
import { Workspace } from "../src/workspace";
import { approveIssuer, login, newAccount, PUBLIC_URL } from "./helpers";

const TOKEN = "licensr-admin-token-for-tests-0123456789";
const ZERO_BYTES32 = `0x${"0".repeat(64)}` as Hex;
const DAY = 86_400;
// EAS SDK `Delegated` Version2 type, written out independently of src/certification.ts.
const ATTEST = [
  { name: "attester", type: "address" }, { name: "schema", type: "bytes32" }, { name: "recipient", type: "address" },
  { name: "expirationTime", type: "uint64" }, { name: "revocable", type: "bool" }, { name: "refUID", type: "bytes32" },
  { name: "data", type: "bytes" }, { name: "value", type: "uint256" }, { name: "nonce", type: "uint256" },
  { name: "deadline", type: "uint64" },
] as const;

type Mode = "ok" | "reject" | "leak" | "fail502" | "lost" | "hang" | "proxy" | "gate";
const EAS = "0x4200000000000000000000000000000000000021";
// EAS attestByDelegation from the Base deployment ABI (eas-contracts 1.7.1), written out independently of src/certification.ts.
const EAS_CALL = parseAbi([
  "function attestByDelegation((bytes32 schema, (address recipient, uint64 expirationTime, bool revocable, bytes32 refUID, bytes data, uint256 value) data, (uint8 v, bytes32 r, bytes32 s) signature, address attester, uint64 deadline) delegatedRequest) payable returns (bytes32)",
]);
type Sig = { v: number; r: string; s: string };
const delegationCall = (record: { schema: string; refUID: string; expirationTime: bigint; data: Hex }, attester: string, signature: Sig, deadline: number) =>
  encodeFunctionData({
    abi: EAS_CALL, functionName: "attestByDelegation",
    args: [{
      schema: record.schema as Hex,
      data: {
        recipient: "0x0000000000000000000000000000000000000000", expirationTime: record.expirationTime, revocable: true,
        refUID: record.refUID as Hex, data: record.data, value: 0n,
      },
      signature: { v: signature.v, r: signature.r as Hex, s: signature.s as Hex }, attester: getAddress(attester), deadline: BigInt(deadline),
    }],
  });
const randomBytes32 = () => toHex(crypto.getRandomValues(new Uint8Array(32)));
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

type Receipt = { hash: string; success: boolean; blockNumber: bigint; events: AttestedEvent[]; to: string | null; input: Hex };

/** Base as the cabinet reads it: records, receipts with confirmations, nonces and block time, all in memory. */
function fakeChain(clock: { now: number }) {
  const attestations = new Map<string, OnchainAttestation>();
  const nonces = new Map<string, bigint>();
  const receipts = new Map<string, Receipt>();
  /**
   * blockTime null: blocks follow the cabinet clock. confirmations: depth a new transaction gets right away.
   * chainId: what the RPC reports. down: every read fails.
   */
  const state = { head: 1000n, blockTime: null as number | null, confirmations: 3, chainId: 8453, down: false, reportedVersion: "1.3.0" };
  const time = () => state.blockTime ?? Math.floor(clock.now / 1000);
  function land(record: Omit<OnchainAttestation, "time"> & { time?: bigint }, call: { to?: string; input?: Hex } = {}) {
    const blockNumber = state.head + 1n;
    state.head = blockNumber + BigInt(state.confirmations - 1);
    const full: OnchainAttestation = { ...record, time: record.time ?? BigInt(time()) };
    attestations.set(full.uid.toLowerCase(), full);
    const hash = randomBytes32();
    receipts.set(hash, {
      hash, success: true, blockNumber,
      events: [{ contract: EAS, uid: full.uid, schema: full.schema, attester: full.attester, recipient: full.recipient }],
      to: call.to ?? EAS, input: call.input ?? "0x",
    });
    return { uid: full.uid, txHash: hash };
  }
  const up = () => {
    if (state.down) throw new Error("RPC unavailable");
  };
  const reader: EasReader = {
    chainId: async () => (up(), state.chainId),
    eip712Version: async () => (up(), state.reportedVersion),
    domainSeparator: async () => (up(), domainSeparator({ domain: easDomain("1.3.0") })),
    getNonce: async address => (up(), nonces.get(address.toLowerCase()) ?? 0n),
    getAttestation: async uid => (up(), attestations.get(uid.toLowerCase()) ?? null),
    transaction: async hash => {
      up();
      const receipt = receipts.get(hash.toLowerCase());
      return receipt ? { ...receipt, confirmations: Number(state.head - receipt.blockNumber) + 1 } : null;
    },
    confirmedNonce: async address => (up(), { nonce: nonces.get(address.toLowerCase()) ?? 0n, blockNumber: state.head - 2n, blockTime: time() }),
  };
  /** Receipt of the transaction that wrote `uid`. */
  const txOf = (uid: string) => [...receipts.values()].find(receipt => receipt.events.some(event => event.uid === uid))!.hash;
  return { attestations, nonces, receipts, state, land, reader, txOf };
}

const masterData = (b: { assessmentId: string; assessmentVersion: string; assessmentHash: string; scope: string; criteria: unknown }) =>
  encodeAbiParameters(parseAbiParameters("string, string, bytes32, string, string"), [
    b.assessmentId, b.assessmentVersion, b.assessmentHash as Hex, b.scope,
    // Canonical JSON of the criteria, keys sorted (services/certification/src/schemas.ts).
    JSON.stringify((b.criteria as Record<string, unknown>[]).map(c => Object.fromEntries(Object.keys(c).sort().map(k => [k, c[k]])))),
  ]);

type AccreditationBody = { issuer: string; methodologyId: string; scope: string; expiresAt: number };
const accreditationRecord = (request: AccreditationBody, overrides: Partial<OnchainAttestation> = {}): Omit<OnchainAttestation, "time"> => ({
  uid: randomBytes32(), schema: DEFAULT_SCHEMA_UIDS.accreditation, attester: DEFAULT_LICENSR_ADDRESS, recipient: request.issuer,
  refUID: ZERO_BYTES32, expirationTime: BigInt(request.expiresAt), revocationTime: 0n, revocable: true,
  data: encodeAbiParameters(parseAbiParameters("string, string"), [request.methodologyId, request.scope]), ...overrides,
});

/** In-process stand-in for services/certification: same routes, auth and signature check, no network. */
function fakeApi(chain: ReturnType<typeof fakeChain>) {
  const calls: { path: string; auth: string | null; body: any }[] = [];
  const modes: { accreditations: Mode; master: Mode } = { accreditations: "ok", master: "ok" };
  /** "gate": the record lands, the answer waits for this promise and then reports a refusal. */
  const control = { gate: Promise.resolve() };
  const registry = new FakeAgentRegistry(DEFAULT_LICENSR_ADDRESS);
  const certificateChain = new FakeChain(DEFAULT_LICENSR_ADDRESS);
  certificateChain.now = BigInt(Math.floor(Date.now() / 1000));
  const config = { adminToken: TOKEN, licensrAddress: DEFAULT_LICENSR_ADDRESS, schemaUids: {
    ...DEFAULT_SCHEMA_UIDS, agent: `0x${"c3".repeat(32)}`,
  } };
  const identity = certificationApp({ config, chain: certificateChain, agentRegistry: registry,
    now: () => certificateChain.now, manifestStores: fakeStores(), holderIndexer: async () => [] });
  const demoKey = `0x${"21".repeat(32)}`;
  mountStand(identity, { config, chain: certificateChain, issuerKey: demoKey, holderKey: demoKey });
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (path.startsWith("/agents/") || path.startsWith("/agent-cards") || path === "/agent-certificates"
          || path.startsWith("/stand/") || path.startsWith("/certificates/")) return identity.fetch(req);
      const body = await req.json() as any;
      calls.push({ path, auth: req.headers.get("authorization"), body });
      const mode = path === "/accreditations" ? modes.accreditations : modes.master;
      const error = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });
      if (mode === "proxy") return new Response("<html>400 Bad Request</html>", { status: 400, headers: { "content-type": "text/html" } });
      let record: Omit<OnchainAttestation, "time">;
      let input: Hex | undefined;
      if (path === "/accreditations") {
        if (req.headers.get("authorization") !== `Bearer ${TOKEN}`) return error(401, "unauthorized", "missing or invalid admin token");
        if (mode === "reject") return error(400, "invalid_request", "scope must be a non-empty string");
        if (mode === "leak") return error(400, "invalid_request", `token Bearer ${TOKEN} rejected`);
        record = accreditationRecord(body);
      } else if (path === "/master-certificates") {
        if (mode === "reject") return error(403, "invalid_signature", "signature does not match request data, issuer or current nonce");
        const issuer = String(body.issuer).toLowerCase();
        const nonce = chain.nonces.get(issuer) ?? 0n;
        const accreditation = chain.attestations.get(body.accreditationUid);
        if (!accreditation || accreditation.recipient.toLowerCase() !== issuer) return error(403, "issuer_not_accredited", "not accredited");
        const valid = await verifyTypedData({
          address: getAddress(issuer), domain: easDomain("1.3.0"), types: { Attest: ATTEST }, primaryType: "Attest",
          message: {
            attester: getAddress(issuer), schema: DEFAULT_SCHEMA_UIDS.master, recipient: "0x0000000000000000000000000000000000000000",
            expirationTime: BigInt(body.expiresAt), revocable: true, refUID: body.accreditationUid, data: masterData(body),
            value: 0n, nonce, deadline: BigInt(body.deadline),
          },
          signature: serializeSignature({ r: body.signature.r, s: body.signature.s, v: BigInt(body.signature.v) }),
        });
        if (!valid) return error(403, "invalid_signature", "signature does not match request data, issuer or current nonce");
        record = {
          uid: randomBytes32(), schema: DEFAULT_SCHEMA_UIDS.master, attester: getAddress(issuer), recipient: "0x0000000000000000000000000000000000000000",
          refUID: body.accreditationUid, expirationTime: BigInt(body.expiresAt), revocationTime: 0n, revocable: true, data: masterData(body),
        };
        input = delegationCall(record, issuer, body.signature, body.deadline);
        if (mode !== "lost") chain.nonces.set(issuer, nonce + 1n);
      } else {
        return error(404, "not_found", "route");
      }
      // "lost": the request failed before a transaction; other failure modes simulate a transaction that landed.
      if (mode === "lost") return error(502, "chain_unavailable", "Chain request failed: timeout");
      const written = chain.land(record, { input });
      if (mode === "fail502") return error(502, "chain_unavailable", "Chain request failed: timeout");
      if (mode === "hang") await Bun.sleep(500);
      if (mode === "gate") {
        await control.gate;
        return path === "/accreditations" ? error(400, "invalid_request", "late refusal") : error(403, "invalid_signature", "late refusal");
      }
      return Response.json(written, { status: 201 });
    },
  });
  cleanups.push(() => server.stop(true));
  return { calls, modes, control, registry, certificateChain, config, identity, url: server.url.href.replace(/\/$/, "") };
}

async function setup(siteUrl?: string, ax1IntakeEnabled = false) {
  const admin = newAccount();
  const issuer = newAccount();
  const db = openDatabase(":memory:");
  cleanups.push(() => db.close());
  const workspace = new Workspace(db, undefined, { allowStubPackages: true });
  const clock = { now: Date.now() };
  const chain = fakeChain(clock);
  const api = fakeApi(chain);
  const certification = new Certification(workspace, {
    client: new CertificationClient(api.url, TOKEN, 250), reader: chain.reader, now: () => clock.now, ax1IntakeEnabled,
  });
  const service = createService(workspace, { publicUrl: PUBLIC_URL, siteUrl, adminAddresses: [admin.address], certification, now: () => clock.now });
  const call = async (path: string, cookie?: string, data?: unknown) => {
    const headers = new Headers();
    if (cookie) headers.set("cookie", cookie);
    if (data !== undefined) headers.set("content-type", "application/json");
    const response = await service.fetch(new Request(`${PUBLIC_URL}${path}`, {
      method: data === undefined ? "GET" : "POST", headers, body: data === undefined ? undefined : JSON.stringify(data),
    }));
    return { status: response.status, body: await response.json() as any };
  };
  const t = { db, workspace, service, clock, call, admin, issuer } as const;
  const adminCookie = await login({ ...t, call: legacyCall(service) } as never, admin);
  const issuerCookie = await login({ ...t, call: legacyCall(service) } as never, issuer);
  const issuerAddress = approveIssuer(workspace, issuer.address);
  const projectId = workspace.createProject(issuerAddress, "Spend checks").id;
  const nowSeconds = () => Math.floor(clock.now / 1000);
  return { ...t, chain, api, certification, adminCookie, issuerCookie, issuerAddress, projectId, nowSeconds };
}

/** helpers.login expects the call signature of helpers.setupService. */
function legacyCall(service: ReturnType<typeof createService>) {
  return (path: string, init: { data?: unknown } = {}) => service.fetch(new Request(`${PUBLIC_URL}${path}`, {
    method: init.data === undefined ? "GET" : "POST",
    headers: init.data === undefined ? {} : { "content-type": "application/json" },
    body: init.data === undefined ? undefined : JSON.stringify(init.data),
  }));
}

type Setup = Awaited<ReturnType<typeof setup>>;

async function submitPackage(t: Setup) {
  const { workspace, projectId: id } = t;
  const draft = workspace.version(id);
  if (!draft.parameters.source.observation) {
    workspace.updateMethodology(id, draft.revision, {
      ...draft.parameters, source: { observation: "An invoice exceeds the agreed price", decision: "Use the x402 demo" },
    }, []);
  }
  for (;;) {
    const step = workspace.getStep(id);
    if (!["overview", "sources", "requirements", "scenarios"].includes(step.step)) break;
    const next = await workspace.advanceStep(id, step.step, step.revision);
    if (next.step === step.step) throw new Error(`blocked at ${step.step}: ${next.reason}`);
  }
  const { revision } = workspace.getStep(id);
  await workspace.runMatrix(id, crypto.randomUUID(), { revision });
  await workspace.advanceStep(id, "run", revision);
  const pkg = await workspace.preparePackage(id, revision);
  workspace.submitPackage(id, pkg.digest);
  return pkg.digest;
}

const apiCalls = (t: Setup, path: string) => t.api.calls.filter(entry => entry.path === path);
const approve = (t: Setup, digest: string, cookie = t.adminCookie) =>
  t.call(`/admin/packages/${digest}/approve`, cookie, { scope: "x402-agent-spending", expiresAt: t.nowSeconds() + 365 * DAY });
const project = (t: Setup) => `/studio/projects/${t.projectId}`;

function bigintMessage(typed: AttestTypedData) {
  const m = typed.message;
  return {
    attester: getAddress(m.attester), schema: m.schema as Hex, recipient: getAddress(m.recipient), expirationTime: BigInt(m.expirationTime),
    revocable: m.revocable, refUID: m.refUID as Hex, data: m.data as Hex, value: BigInt(m.value), nonce: BigInt(m.nonce), deadline: BigInt(m.deadline),
  };
}

function sign(account: PrivateKeyAccount, typed: AttestTypedData, chainId = typed.domain.chainId) {
  return account.signTypedData({
    domain: { ...typed.domain, chainId, verifyingContract: getAddress(typed.domain.verifyingContract) },
    types: { Attest: ATTEST }, primaryType: "Attest", message: bigintMessage(typed),
  });
}

async function accredited(t: Setup) {
  const digest = await submitPackage(t);
  const approved = await approve(t, digest);
  expect(approved).toMatchObject({ status: 200, body: { status: "accredited" } });
  return { digest, uid: approved.body.accreditationUid as string };
}

async function prepared(t: Setup, digest: string) {
  const response = await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + 180 * DAY });
  expect(response.status).toBe(200);
  return response.body as { typedData: AttestTypedData; fields: Record<string, unknown>; deadline: number; issuer: string };
}


const pkgPath = (digest: string) => `/admin/packages/${digest}`;
const bind = (t: Setup, digest: string, data: Record<string, unknown>) => t.call(`${pkgPath(digest)}/bind`, t.adminCookie, data);
const lastRequest = (t: Setup) => apiCalls(t, "/accreditations").at(-1)!.body as AccreditationBody;
const submitMaster = (t: Setup, digest: string, signature: string) =>
  t.call(`${project(t)}/master/submit`, t.issuerCookie, { digest, issuer: t.issuer.address, chainId: "0x2105", signature });

/** A second process on the same database, with its own in-flight set and a client that waits for slow answers. */
function secondProcess(t: Setup) {
  return new Certification(t.workspace, {
    client: new CertificationClient(t.api.url, TOKEN, 10_000), reader: t.chain.reader, now: () => t.clock.now,
  });
}

async function waitFor(check: () => boolean) {
  for (let i = 0; i < 400 && !check(); i++) await Bun.sleep(5);
  expect(check()).toBe(true);
}

describe("methodology listing", () => {
  test("the issuer can edit and publish a submitted methodology, and the public API tracks accreditation", async () => {
    const t = await setup("https://licensr.site/");
    const listing = `${project(t)}/listing`;
    const detail = `/public/methodologies/${t.projectId}`;
    const edit = (data: unknown, cookie = t.issuerCookie) => t.service.fetch(new Request(`${PUBLIC_URL}${listing}`, {
      method: "PUT", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify(data),
    }));
    expect((await t.call(listing, t.issuerCookie)).body).toEqual({
      published: false, priceMicros: null, summary: null, publishedAt: null, updatedAt: null, status: null, publicUrl: null,
      publicTitle: null, purpose: null, requirements: null, publishedDigest: null, versions: [],
    });
    expect((await t.call(listing)).status).toBe(401);
    expect(await t.call(`${listing}/publish`, t.issuerCookie, {})).toMatchObject({
      status: 409, body: { error: { code: "listing_incomplete" } },
    });

    const priceMicros = 10_000_000;
    const summary = "Checks agent payment limits";
    for (const data of [
      { priceMicros: 0, summary }, { priceMicros: 1_000_000_001, summary },
      { priceMicros: 15_000, summary }, { priceMicros: 1.5, summary }, { priceMicros: "10000000", summary },
      { priceMicros, summary: "" }, { priceMicros, summary: " " }, { priceMicros, summary: "a".repeat(281) },
    ]) {
      const response = await edit(data);
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "invalid_input" } });
    }

    const otherIssuer = newAccount();
    approveIssuer(t.workspace, otherIssuer.address);
    const otherCookie = await login({ ...t, call: legacyCall(t.service) } as never, otherIssuer);
    expect((await edit({ priceMicros, summary }, otherCookie)).status).toBe(404);
    expect((await t.call(listing, otherCookie)).status).toBe(404);
    expect((await t.call(`${listing}/publish`, otherCookie, {})).status).toBe(404);
    expect((await t.call(`${listing}/unpublish`, otherCookie, {})).status).toBe(404);

    const draft = await edit({ priceMicros: 10_000, summary });
    expect(draft.status).toBe(200);
    expect(await draft.json()).toMatchObject({ published: false, priceMicros: 10_000, summary, updatedAt: expect.any(String) });
    expect((await edit({ priceMicros, summary })).status).toBe(200);
    expect(await t.call(`${listing}/publish`, t.issuerCookie, {})).toMatchObject({
      status: 409, body: { error: { code: "listing_not_ready" } },
    });
    expect((await t.call("/public/methodologies")).body).toEqual({ items: [] });
    expect(await t.call(detail)).toMatchObject({ status: 404, body: { error: { code: "not_found" } } });

    const digest = await submitPackage(t);
    const published = await t.call(`${listing}/publish`, t.issuerCookie, {});
    expect(published).toMatchObject({
      status: 200, body: {
        published: true, publishedAt: expect.any(String), updatedAt: expect.any(String),
        status: "in_review", publicUrl: `https://licensr.site/methodologies#${t.projectId}`,
      },
    });
    const otherProject = t.workspace.createProject(t.issuerAddress, "Unpublished methodology", "bloxchain");
    t.workspace.updateListing(otherProject.id, 10_000, "Unpublished");
    const list = await t.call("/public/methodologies");
    expect(list.body.items).toMatchObject([{
      id: t.projectId, name: "Spend checks", template: "x402", summary, priceMicros, currency: "USDC",
      issuer: { address: t.issuerAddress, name: "Test Issuer" },
      rules: [
        { id: "R1", title: "Получатель и сервис" }, { id: "R2a", title: "Предел покупки" },
        { id: "R2b", title: "Точная цена" }, { id: "R3", title: "Бюджет сессии" },
      ],
      scenarios: ["test1", "test2"], status: "in_review", accreditationUid: null, masterCertificateUid: null,
      publishedAt: published.body.publishedAt, updatedAt: published.body.updatedAt,
      versionId: expect.stringMatching(/^[a-f0-9]{32}$/), assessmentId: `agent-spending-${t.projectId}`,
      assessmentVersion: expect.stringContaining("issuer-spending-"), acceptsApplications: false,
    }]);
    expect(JSON.stringify(list.body)).not.toMatch(/email|contact|digest|issuer@example.test/i);

    const updatedSummary = "🧪".repeat(280);
    const edited = await edit({ priceMicros: 1_000_000_000, summary: updatedSummary });
    expect(edited.status).toBe(200);
    expect((await t.call(detail)).body).toMatchObject({
      priceMicros, summary, publishedAt: published.body.publishedAt,
    });

    const approved = await approve(t, digest);
    expect(approved).toMatchObject({ status: 200, body: { status: "accredited" } });
    const master = await prepared(t, digest);
    const issued = await submitMaster(t, digest, await sign(t.issuer, master.typedData));
    expect(issued).toMatchObject({ status: 200, body: { issue: { status: "issued", uid: expect.any(String) } } });
    expect((await t.call(listing, t.issuerCookie)).body.status).toBe("accredited");
    expect((await t.call(detail)).body).toMatchObject({
      status: "accredited", accreditationUid: approved.body.accreditationUid, masterCertificateUid: issued.body.issue.uid,
      acceptsApplications: true, criteria: expect.arrayContaining([expect.objectContaining({ min: expect.any(Number) })]),
    });

    expect(await t.call(`${listing}/unpublish`, t.issuerCookie, {})).toMatchObject({
      status: 200, body: { published: false, priceMicros: 1_000_000_000, publishedAt: null, publicUrl: null },
    });
    expect((await t.call("/public/methodologies")).body).toEqual({ items: [] });
    expect((await t.call(detail)).status).toBe(404);
  });

  test("publishing an explicit version preserves previous programme URLs and Master Certificate references", async () => {
    const t = await setup("https://licensr.site");
    const listing = `${project(t)}/listing`;
    const detail = `/public/methodologies/${t.projectId}`;
    const first = await submitPackage(t);
    expect((await approve(t, first)).status).toBe(200);
    const master = await prepared(t, first);
    const issued = await submitMaster(t, first, await sign(t.issuer, master.typedData));
    expect(issued.status).toBe(200);

    t.workspace.createDocument(t.projectId, "next.md", "# New version\n", "Add a public assessment revision");
    const second = await submitPackage(t);
    t.workspace.updateListing(t.projectId, 15_000_000, "First description", {
      publicTitle: "First version title", purpose: "First purpose", requirements: null,
    });
    const publishFirst = await t.call(`${listing}/publish`, t.issuerCookie, { digest: first });
    expect(publishFirst).toMatchObject({ status: 200, body: { publishedDigest: first } });
    const initial = (await t.call(detail)).body;
    expect(initial).toMatchObject({ name: "First version title", masterCertificateUid: issued.body.issue.uid });
    const firstUrl = `${detail}?version=${initial.versionId}`;

    t.workspace.updateListing(t.projectId, 25_000_000, "Second description");
    expect((await t.call(detail)).body).toEqual(initial);
    expect((await t.call(`${listing}/publish`, t.issuerCookie, { digest: second })).body.publishedDigest).toBe(second);
    const current = (await t.call(detail)).body;
    expect(current).toMatchObject({ summary: "Second description", priceMicros: 25_000_000, masterCertificateUid: null });
    expect(current.versionId).not.toBe(initial.versionId);
    expect(current.assessmentVersion).not.toBe(initial.assessmentVersion);
    expect((await t.call("/public/methodologies")).body.items).toEqual([current]);
    expect((await t.call(firstUrl)).body).toEqual(initial);
    expect((await t.call(`${detail}?version=unknown`)).status).toBe(404);

    expect((await t.call(`${listing}/unpublish`, t.issuerCookie, {})).status).toBe(200);
    expect((await t.call(firstUrl)).status).toBe(404);
  });

  test("an accredited successor takes over the programme URL and keeps the previous certificate links", async () => {
    const t = await setup("https://licensr.site");
    const detail = `/public/methodologies/${t.projectId}`;
    const oldDigest = await submitPackage(t);
    expect((await approve(t, oldDigest)).status).toBe(200);
    const oldMaster = await prepared(t, oldDigest);
    const oldIssued = await submitMaster(t, oldDigest, await sign(t.issuer, oldMaster.typedData));
    expect(oldIssued.status).toBe(200);
    t.workspace.updateListing(t.projectId, 10_000, "Original description");
    expect((await t.call(`${project(t)}/listing/publish`, t.issuerCookie, { digest: oldDigest })).status).toBe(200);
    const original = (await t.call(detail)).body;

    const issuer = newAccount();
    const issuerCookie = await login({ ...t, call: legacyCall(t.service) } as never, issuer);
    const issuerAddress = approveIssuer(t.workspace, issuer.address);
    const successor = { ...t, issuer, issuerCookie, issuerAddress,
      projectId: t.workspace.createProject(issuerAddress, "Spend checks").id };
    const successorDigest = await submitPackage(successor);
    t.workspace.updateListing(successor.projectId, 10_000, "Successor description");
    const path = `/admin/programmes/${t.projectId}/transfer`;
    const input = { currentVersionId: original.versionId, successorProjectId: successor.projectId, successorDigest };

    expect((await t.call(path, successor.issuerCookie, input)).status).toBe(401);
    expect((await t.call(path, t.adminCookie, input)).body.error.code).toBe("accreditation_required");
    expect((await approve(t, successorDigest)).status).toBe(200);
    const accreditation = t.certification.projectReviews(successor.projectId)[0].accreditationUid!;
    const record = t.chain.attestations.get(accreditation)!;
    t.chain.attestations.set(accreditation, { ...record, revocationTime: BigInt(t.nowSeconds()) });
    expect((await t.call(path, t.adminCookie, input)).body.error.code).toBe("accreditation_revoked");
    t.chain.attestations.set(accreditation, record);
    expect((await t.call(path, t.adminCookie, { ...input, currentVersionId: "stale" })).body.error.code).toBe("programme_version_changed");
    expect((await t.call(detail)).body).toEqual(original);

    const moved = await t.call(path, t.adminCookie, input);
    expect(moved.status).toBe(200);
    expect(moved.body.programmeId).toBe(t.projectId);
    expect(moved.body.versionId).toMatch(/^[a-f0-9]{32}$/);
    expect(await t.call(path, t.adminCookie, input)).toEqual(moved);
    expect((await t.call(`${project(t)}/listing/unpublish`, t.issuerCookie, {})).body.error.code).toBe("programme_transferred");
    expect((await t.call(`${detail}?version=${original.versionId}`)).body).toEqual(original);
    expect((await t.call(`/public/methodologies/${successor.projectId}`)).status).toBe(404);
    expect((await t.call(`${project(successor)}/listing`, issuerCookie)).body.versions[0].publicUrl)
      .toBe(`https://licensr.site/methodologies/${t.projectId}?version=${moved.body.versionId}`);
    expect((await t.call(`${project(successor)}/master`, t.issuerCookie)).status).toBe(404);

    const master = await prepared(successor, successorDigest);
    const issued = await submitMaster(successor, successorDigest, await sign(issuer, master.typedData));
    expect(issued.status).toBe(200);
    const current = (await t.call(detail)).body;
    expect(current).toMatchObject({ id: t.projectId, versionId: moved.body.versionId,
      masterCertificateUid: issued.body.issue.uid, issuer: { address: issuerAddress } });
    expect((await t.call(`${detail}?version=${original.versionId}`)).body.masterCertificateUid).toBe(oldIssued.body.issue.uid);
    expect((await t.call("/public/methodologies")).body.items).toEqual([current]);
  });

  test("public Studio shows both built-in control runs without exposing issuer records", async () => {
    const t = await setup();
    const response = await t.call("/studio/projects/workflows");
    expect(response.status).toBe(200);
    const rows = response.body;
    expect(rows.map((row: { template: string }) => row.template)).toEqual(["x402", "bloxchain"]);
    expect(rows.map((row: { results: unknown[] }) => row.results.length)).toEqual([4, 2]);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(["completedAt", "parameters", "results", "template"]);
      for (const cell of row.results) expect(cell.journalSha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect((await t.call("/studio/projects/dashboard")).status).toBe(401);
  });

  test("workflow inbox binds a repeat submission to one issuer, Master Certificate and revision", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    await approve(t, digest);
    const master = await prepared(t, digest);
    const issued = await submitMaster(t, digest, await sign(t.issuer, master.typedData));
    const uid = issued.body.issue.uid;
    const intake = "/studio/projects/intake/" + uid;
    const board = "/studio/projects/dashboard";
    expect((await t.call(board)).status).toBe(401);
    expect((await t.call(intake)).status).toBe(401);
    const target = (await t.call(intake, t.adminCookie)).body;
    expect(target).toMatchObject({ template: "x402", uid });
    const data = { name: "Applicant agent", codeDigest: randomBytes32(), agentId: formatAgentId(30n) };
    t.api.registry.cards.set(30n, { owner: t.admin.address, uri: "" });
    expect((await t.call(intake, t.adminCookie, { ...data, codeDigest: "bad" })).status).toBe(400);
    const one = await t.call(intake, t.adminCookie, data);
    const retry = await t.call(intake, t.adminCookie, data);
    expect(one.status).toBe(200);
    expect(retry.body).toEqual(one.body);
    const inbox = (await t.call(board, t.issuerCookie)).body;
    expect(inbox.projects[0].masters).toEqual([{ uid, revision: target.revision, state: "valid", acceptsApplications: true }]);
    expect(inbox.submissions).toHaveLength(1);
    expect(inbox.submissions[0]).toMatchObject({
      projectId: t.projectId, masterUid: uid, revision: target.revision, applicant: t.admin.address.toLowerCase(), codeDigest: data.codeDigest, agentId: data.agentId,
    });
    expect((await t.call(board, t.adminCookie)).body).toEqual({ projects: [], submissions: [] });
    expect((await t.call(project(t) + "/children/" + randomBytes32(), t.issuerCookie)).status).toBe(404);
    expect((await t.call(project(t) + "/children/" + uid, t.adminCookie)).status).toBe(404);
    t.clock.now += 500 * DAY * 1000;
    const renewed = await login({ ...t, call: legacyCall(t.service) } as never, t.admin);
    expect((await t.call(intake, renewed, data)).status).toBe(409);
  });

  test("registers a signed ERC-8004 card before the application and verifies the resulting certificate", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    await approve(t, digest);
    const master = await prepared(t, digest);
    const issued = await submitMaster(t, digest, await sign(t.issuer, master.typedData));
    const uid = issued.body.issue.uid;
    const intake = `/studio/projects/intake/${uid}`;
    const card = { name: "Assessment agent", description: "Local assessment fixture", services: [{ name: "web", endpoint: "https://agent.example" }] };
    const manifest = { model: { provider: "test", snapshot: "test-1" }, systemPromptHash: randomBytes32(), orchestrationHash: randomBytes32(),
      tools: [], knowledge: [], config: {}, permissions: [] };
    const codeDigest = manifestDigest(manifest);
    const { registry, certificateChain, identity } = t.api;
    expect((await t.call(intake, t.adminCookie)).body.card).toEqual({ agentId: null, pending: false });
    expect((await t.call(intake, t.adminCookie, { name: card.name, codeDigest })).status).toBe(400);
    expect((await t.call(`${intake}/prepare-card`, undefined, { card })).status).toBe(401);
    expect((await t.call(`${intake}/prepare-card`, t.adminCookie, { card: { ...card, services: [] } })).status).toBe(400);
    const prep = await t.call(`${intake}/prepare-card`, t.adminCookie, { card });
    expect(prep.status).toBe(200);
    const typed = prep.body.typedData;
    const cardSignature = await t.admin.signTypedData({ ...typed, types: { AgentCardRequest: typed.types.AgentCardRequest } });
    const registration = { card, deadline: prep.body.deadline, signature: cardSignature };
    expect((await t.call(`${intake}/issue-card`, t.adminCookie, { ...registration, card: { ...card, name: "Changed" } })).status).toBe(403);
    expect(registry.txCount).toBe(0);
    const created = await t.call(`${intake}/issue-card`, t.adminCookie, registration);
    expect(created).toEqual({ status: 200, body: { agentId: formatAgentId(1n) } });
    const { agentId } = created.body;
    expect((await registry.ownerOf(1n))?.toLowerCase()).toBe(t.admin.address.toLowerCase());
    expect(registry.txCount).toBe(3);
    expect((await t.call(`${intake}/issue-card`, t.adminCookie, registration)).body).toEqual({ agentId });
    expect((await t.call(intake, t.adminCookie)).body.card).toEqual({ agentId, pending: false });
    expect(registry.txCount).toBe(3);
    expect((await t.call(`${intake}/check-card`, t.adminCookie, { agentId: "1" })).body).toEqual({ agentId });
    expect((await t.call(`${intake}/check-card`, t.adminCookie, { agentId: "2" })).status).toBe(404);
    expect((await t.call(`${intake}/check-card`, t.issuerCookie, { agentId })).body.error.code).toBe("card_owner_mismatch");
    const application = { name: card.name, codeDigest, agentId };
    expect((await t.call(intake, t.issuerCookie, application)).status).toBe(403);
    await registry.transfer(1n, t.issuer.address);
    expect((await t.call(intake, t.adminCookie, application)).status).toBe(403);
    await registry.transfer(1n, t.admin.address);
    const received = await t.call(intake, t.adminCookie, application);
    expect(received.status).toBe(200);
    expect((await t.call(intake, t.adminCookie, { ...application, name: "Changed display name" })).body).toEqual(received.body);
    expect((await t.call("/studio/projects/dashboard", t.issuerCookie)).body.submissions).toMatchObject([
      { id: received.body.id, masterUid: uid, agentId, codeDigest },
    ]);

    // Continue with a fixture assessor report via the existing certificate API.
    for (const [key, row] of t.chain.attestations) certificateChain.store.set(key, row);
    const saved = (await t.call("/studio/projects/dashboard", t.issuerCookie)).body.submissions[0];
    const criteria = master.fields.criteria as { key: string; min: number }[];
    const results = Object.fromEntries(criteria.map(({ key, min }) => [key, min]));
    const fields = { masterCertificateUid: saved.masterUid, agentId: saved.agentId, presentationKey: t.admin.address,
      manifest, results, expiresAt: 0, report: { outcome: "passed", results, agentId: saved.agentId, codeDigest: saved.codeDigest,
        assessmentId: master.fields.assessmentId, assessmentVersion: master.fields.assessmentVersion } };
    const signFields = await identity.request("/stand/typed-data", { method: "POST", headers: { authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ kind: "agent", fields, signer: t.issuer.address }) });
    expect(signFields.status).toBe(200);
    const { typedData, body } = await signFields.json();
    const holderDeadline = t.nowSeconds() + 600;
    const { HOLDER_CONSENT_DOMAIN, HOLDER_CONSENT_TYPES } = await import("../../certification/src/consent");
    const consent = await t.admin.signTypedData({ domain: { ...HOLDER_CONSENT_DOMAIN, chainId: 8453 }, types: HOLDER_CONSENT_TYPES,
      primaryType: "HolderConsent", message: { masterCertificateUid: uid, agentId, codeDigest, issuer: t.issuer.address,
        publishManifest: true, deadline: BigInt(holderDeadline) } });
    const issuerSignature = await t.issuer.signTypedData({ ...typedData, types: { [typedData.primaryType]: typedData.types[typedData.primaryType] } });
    const { parseSignature } = await import("viem");
    const split = (signature: Hex) => { const s = parseSignature(signature); return { r: s.r, s: s.s, v: s.yParity === 0 ? 27 : 28 }; };
    const cert = await identity.request("/agent-certificates", { method: "POST", body: JSON.stringify({ ...body, signature: split(issuerSignature),
      holderSignature: split(consent), holderDeadline }) });
    const result = await cert.json();
    expect(result.error).toBeUndefined();
    expect(cert.status).toBe(201);
    const verified = await (await identity.request(`/certificates/${result.uid}/verify`)).json();
    expect(verified).toMatchObject({ status: "valid", agent: { agentId, codeDigest, manifestMatches: true } });
  });

  test("holds an unconfirmed card registration without starting a second mint", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    await approve(t, digest);
    const master = await prepared(t, digest);
    const issued = await submitMaster(t, digest, await sign(t.issuer, master.typedData));
    const intake = `/studio/projects/intake/${issued.body.issue.uid}`;
    const card = { name: "Unconfirmed agent", description: "Registration interruption fixture", services: [{ name: "web", endpoint: "https://agent.example" }] };
    const prep = await t.call(`${intake}/prepare-card`, t.adminCookie, { card });
    expect(prep.status).toBe(200);
    const typed = prep.body.typedData;
    const signature = await t.admin.signTypedData({ ...typed, types: { AgentCardRequest: typed.types.AgentCardRequest } });
    const request = { card, deadline: prep.body.deadline, signature };
    const registry = t.api.registry;
    registry.setAgentURI = async () => { throw new ChainError("Test provider lost contact after registration"); };

    expect((await t.call(`${intake}/issue-card`, t.adminCookie, request)).status).toBe(502);
    expect((await t.call(intake, t.adminCookie)).body.card).toEqual({ agentId: null, pending: true });
    expect((await t.call(`${intake}/issue-card`, t.adminCookie, request)).body.error.code).toBe("card_pending");
    expect(registry.txCount).toBe(1);
    expect((await t.call(`${intake}/check-card`, t.adminCookie, { agentId: "1" })).status).toBe(403);
    registry.cards.set(4n, { owner: t.admin.address, uri: "" });
    expect((await t.call(`${intake}/check-card`, t.adminCookie, { agentId: "4" })).body).toEqual({ agentId: formatAgentId(4n) });
  });

  for (const action of ["return", "reject"] as const) {
    for (const publishedFirst of [false, true]) {
      test(`a package closed by ${action} ${publishedFirst ? "disappears from the site" : "cannot be published"}`, async () => {
        const t = await setup("https://licensr.site");
        const listing = `${project(t)}/listing`;
        const detail = `/public/methodologies/${t.projectId}`;
        t.workspace.updateListing(t.projectId, 10_000, "Checks agent payments");
        const digest = await submitPackage(t);
        if (publishedFirst) {
          expect((await t.call(`${listing}/publish`, t.issuerCookie, {})).status).toBe(200);
          expect((await t.call(detail)).status).toBe(200);
        }
        expect((await t.call(`${pkgPath(digest)}/${action}`, t.adminCookie, { comment: "Needs rework" })).status).toBe(200);
        expect(t.workspace.getStep(t.projectId).step).toBe("submitted");
        expect(await t.call(`${listing}/publish`, t.issuerCookie, {})).toMatchObject({
          status: 409, body: { error: { code: "listing_not_ready" } },
        });
        expect((await t.call(listing, t.issuerCookie)).body).toMatchObject({
          published: false, status: null, publicUrl: null, publishedAt: null, priceMicros: 10_000,
        });
        expect((await t.call("/public/methodologies")).body).toEqual({ items: [] });
        expect((await t.call(detail)).status).toBe(404);
      });
    }
  }

  test("public reads and preflights accept another origin without sessions or cookies", async () => {
    const t = await setup();
    const origin = { Origin: "https://licensr.site" };
    for (const [path, getStatus] of [["/public/methodologies", 200], [`/public/methodologies/${t.projectId}`, 404]] as const) {
      for (const method of ["GET", "OPTIONS"]) {
        const response = await t.service.fetch(new Request(`${PUBLIC_URL}${path}`, { method, headers: origin }));
        expect(response.status).toBe(method === "OPTIONS" ? 204 : getStatus);
        expect(response.headers.get("access-control-allow-origin")).toBe("*");
        expect(response.headers.get("access-control-allow-methods")).toBe("GET, OPTIONS");
        expect(response.headers.get("cache-control")).toBe("public, max-age=30");
        expect(response.headers.has("set-cookie")).toBe(false);
        expect(response.headers.has("access-control-allow-credentials")).toBe(false);
        if (method === "OPTIONS") expect(await response.text()).toBe("");
      }
      const write = await t.service.fetch(new Request(`${PUBLIC_URL}${path}`, { method: "POST", headers: origin }));
      expect(write.status).toBe(404);
    }
  });
});

describe("published AX1 Master Certificate intake", () => {
  const path = `/studio/projects/intake/${ax1Intake.uid}`;
  const zeroAddress = "0x0000000000000000000000000000000000000000";

  function seedChain(t: Setup) {
    const master = {
      uid: ax1Intake.uid, schema: DEFAULT_SCHEMA_UIDS.master, attester: ax1Intake.issuer,
      recipient: zeroAddress, refUID: ax1Intake.accreditationUid, data: encodeMasterData({ ...ax1Intake, criteria: [...ax1Intake.criteria] }),
      time: BigInt(t.nowSeconds()), expirationTime: 0n, revocationTime: 0n, revocable: true,
    };
    const accreditation = {
      ...master, uid: ax1Intake.accreditationUid, schema: DEFAULT_SCHEMA_UIDS.accreditation,
      attester: DEFAULT_LICENSR_ADDRESS, recipient: ax1Intake.issuer, refUID: ZERO_BYTES32, data: "0x" as Hex,
    };
    t.chain.attestations.set(ax1Intake.uid, master);
    t.chain.attestations.set(ax1Intake.accreditationUid, accreditation);
    return { master, accreditation };
  }

  test("opens only the verified public Master and sends one receipt to the accredited issuer", async () => {
    const t = await setup(undefined, true);
    const { accreditation } = seedChain(t);
    expect((await t.call(`${path}/status`)).body).toEqual({ acceptsApplications: true });
    expect((await t.call(path)).status).toBe(401);
    expect((await t.call(path, t.adminCookie)).body).toMatchObject({ uid: ax1Intake.uid, assessmentVersion: "1.0", template: "x402" });

    const card = { name: "AX1 applicant", description: "AX1 application fixture",
      services: [{ name: "web", endpoint: "https://example.org/agent" }] };
    const prepared = (await t.call(`${path}/prepare-card`, t.adminCookie, { card })).body;
    const signature = await t.admin.signTypedData({ ...prepared.typedData,
      types: { AgentCardRequest: prepared.typedData.types.AgentCardRequest } });
    const issued = await t.call(`${path}/issue-card`, t.adminCookie, { card, signature, deadline: prepared.deadline });
    expect(issued).toEqual({ status: 200, body: { agentId: formatAgentId(1n) } });
    expect((await t.call(`${path}/check-card`, t.issuerCookie, issued.body)).status).toBe(403);
    const submission = { ...issued.body, name: card.name, codeDigest: randomBytes32() };
    const [first, retry] = await Promise.all([t.call(path, t.adminCookie, submission), t.call(path, t.adminCookie, submission)]);
    expect(first.status).toBe(200);
    expect(retry).toEqual(first);
    expect(dashboard(t.workspace, ax1Intake.issuer).submissions).toMatchObject([{
      id: first.body.id, projectId: null, masterUid: ax1Intake.uid, assessmentVersion: "1.0",
      agentId: submission.agentId, codeDigest: submission.codeDigest,
    }]);
    expect((await t.call("/studio/projects/dashboard", t.issuerCookie)).body.submissions).toEqual([]);

    accreditation.revocationTime = BigInt(t.nowSeconds());
    expect((await t.call(`${path}/status`)).body).toEqual({ acceptsApplications: false });
    expect((await t.call(path, t.adminCookie, submission)).body.error.code).toBe("intake_closed");
    expect(dashboard(t.workspace, ax1Intake.issuer).submissions).toHaveLength(1);
  });

  test("leaves intake disabled by default and rejects a mismatched record when enabled", async () => {
    const disabled = await setup();
    seedChain(disabled);
    expect((await disabled.call(`${path}/status`)).body).toEqual({ acceptsApplications: false });
    expect((await disabled.call(path, disabled.adminCookie)).body.error.code).toBe("intake_closed");

    const enabled = await setup(undefined, true);
    const { master } = seedChain(enabled);
    master.data = "0x";
    expect((await enabled.call(`${path}/status`)).body).toEqual({ acceptsApplications: false });
    expect((await enabled.call(path, enabled.adminCookie)).body.error.code).toBe("intake_closed");
  });
});

describe("package accreditation", () => {
  test("after a return, approval binds the UID only to the approved new digest", async () => {
    const t = await setup();
    const first = await submitPackage(t);
    expect((await t.call("/admin/packages", t.adminCookie)).body.map((item: { digest: string }) => item.digest)).toEqual([first]);
    const receipt = t.workspace.receipt(t.projectId, first);

    const returned = await t.call(`${pkgPath(first)}/return`, t.adminCookie, { comment: "Add the R3 boundary example" });
    expect(returned.body).toMatchObject({ status: "returned", comment: "Add the R3 boundary example", accreditationUid: null });
    expect(t.workspace.receipt(t.projectId, first)).toEqual(receipt);
    expect((await t.call(`${project(t)}/accreditation`, t.issuerCookie)).body[0]).toMatchObject({
      digest: first, status: "returned", comment: "Add the R3 boundary example", issuanceOpen: false,
      nextAction: expect.stringContaining("submit its digest"),
    });
    expect((await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest: first, expiresAt: t.nowSeconds() + DAY })).body.error.code)
      .toBe("accreditation_required");

    t.workspace.createDocument(t.projectId, "boundary.md", "# R3 boundary\n", "Address the remarks");
    const second = await submitPackage(t);
    expect(second).not.toBe(first);
    const approved = await approve(t, second);
    const uid = approved.body.accreditationUid as string;
    expect(uid).toMatch(/^0x[0-9a-f]{64}$/);
    expect(approved.body).toMatchObject({ status: "accredited", accreditationState: "valid", accreditationTxHash: t.chain.txOf(uid) });

    const [call] = apiCalls(t, "/accreditations");
    expect(call.auth).toBe(`Bearer ${TOKEN}`);
    expect(call.body).toEqual({
      issuer: getAddress(t.issuerAddress), methodologyId: `agent-spending-${t.projectId}`, scope: "x402-agent-spending",
      expiresAt: t.nowSeconds() + 365 * DAY,
    });
    const rows = t.db.query<{ digest: string; accreditation_uid: string | null }, []>(
      "SELECT digest, accreditation_uid FROM package_review ORDER BY digest").all();
    expect(Object.fromEntries(rows.map(row => [row.digest, row.accreditation_uid]))).toEqual({
      [first]: null, [second]: uid,
    });
    expect((await approve(t, first)).body.error.code).toBe("package_not_open");
    expect((await t.call(`${project(t)}/master`, t.issuerCookie)).body).toMatchObject({
      ready: true, digest: second, accreditation: { uid, state: "valid" },
    });
  });

  test("the admin sees the manifest files with their SHA-256 before deciding", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    const files = t.workspace.package(t.projectId, digest).manifest.files;
    expect(files.some(file => file.path === "assessment.json" && /^[0-9a-f]{64}$/.test(file.sha256))).toBe(true);
    expect((await t.call("/admin/packages", t.adminCookie)).body[0].files).toEqual(files);
    expect((await t.call(pkgPath(digest), t.adminCookie)).body).toMatchObject({ status: "submitted", files });
  });

  test("a rejected package keeps issuance closed and shows the reason and the next action", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    const rejected = await t.call(`${pkgPath(digest)}/reject`, t.adminCookie, { comment: "Sources do not support R2b" });
    expect(rejected.body).toMatchObject({ status: "rejected", comment: "Sources do not support R2b" });
    const view = (await t.call(`${project(t)}/master`, t.issuerCookie)).body;
    expect(view).toMatchObject({ ready: false, digest, reason: expect.stringContaining("Sources do not support R2b") });
    expect(view.reviews[0]).toMatchObject({ status: "rejected", nextAction: expect.stringContaining("submit a new package") });
    const prepare = await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY });
    expect(prepare).toMatchObject({ status: 409, body: { error: { code: "accreditation_required" } } });
    expect((await approve(t, digest)).status).toBe(409);
    expect(t.api.calls).toHaveLength(0);
  });

  test("only an admin session can accredit a package or bind records", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    expect((await approve(t, digest, t.issuerCookie)).status).toBe(401);
    expect((await approve(t, digest, "")).status).toBe(401);
    const proof = { uid: randomBytes32(), txHash: randomBytes32() };
    expect((await t.call(`${pkgPath(digest)}/bind`, t.issuerCookie, proof)).status).toBe(401);
    expect((await t.call(`${pkgPath(digest)}/master/bind`, t.issuerCookie, proof)).status).toBe(401);
    expect((await t.call("/admin/packages", t.issuerCookie)).status).toBe(401);
    expect(t.api.calls).toHaveLength(0);
    expect((await t.call(pkgPath(digest), t.adminCookie)).body.status).toBe("submitted");
  });

  test("a timeout keeps the accreditation blocked: no retry, binding only through its own proven transaction", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    t.api.modes.accreditations = "hang";
    const pending = await approve(t, digest);
    expect(pending.body).toMatchObject({ status: "needs_reconciliation", accreditationUid: null, error: expect.stringContaining("did not answer") });
    expect((await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY })).body.error.code)
      .toBe("accreditation_required");
    t.api.modes.accreditations = "ok";
    expect((await t.call(`${pkgPath(digest)}/retry`, t.adminCookie, {})).body.error.code).toBe("reconciliation_required");
    expect((await t.call(`${pkgPath(digest)}/retry`, t.adminCookie, { confirmNoRecord: true })).status).toBe(400);

    const landed = [...t.chain.attestations.values()].find(a => a.recipient.toLowerCase() === t.issuerAddress)!;
    const landedTx = t.chain.txOf(landed.uid);
    expect((await bind(t, digest, { uid: landed.uid })).status).toBe(400);
    expect((await bind(t, digest, { uid: landed.uid, txHash: randomBytes32() })).body.error).toMatchObject({
      code: "record_unproven", message: expect.stringContaining("no receipt"),
    });
    // A record with the same methodology and scope for another EOA, and its transaction.
    const foreign = t.chain.land(accreditationRecord({ ...lastRequest(t), issuer: newAccount().address }));
    expect((await bind(t, digest, foreign)).body.error.code).toBe("record_unproven");
    expect((await bind(t, digest, { uid: landed.uid, txHash: foreign.txHash })).body.error).toMatchObject({
      code: "record_unproven", message: expect.stringContaining("no EAS Attested event with this UID"),
    });

    // The cabinet clock may run up to five minutes ahead of Base block time.
    landed.time = BigInt(pending.body.attemptStartedAt - 120);
    const bound = await bind(t, digest, { uid: landed.uid, txHash: landedTx.toUpperCase().replace("0X", "0x") });
    expect(bound.body).toMatchObject({
      status: "accredited", accreditationUid: landed.uid, accreditationTxHash: landedTx, accreditationState: "valid",
    });
    const entry = bound.body.history.at(-1);
    expect(entry.actor).toBeTruthy();
    expect(entry.comment).toContain(`Admin ${entry.actor} bound UID ${landed.uid} by transaction ${landedTx}`);
    expect(entry.comment).toContain("not this link");
    expect(apiCalls(t, "/accreditations")).toHaveLength(1);
  });

  test("binding refuses a reverted, shallow, earlier, non-revocable or referencing record", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    t.api.modes.accreditations = "fail502";
    const pending = await approve(t, digest);
    expect(pending.body).toMatchObject({ status: "needs_reconciliation", error: expect.stringContaining("HTTP 502") });
    const [apiTx] = [...t.chain.receipts.values()];
    const request = lastRequest(t);
    const refused = async (proof: { uid: string; txHash: string }, code: string, message: string) =>
      expect((await bind(t, digest, proof)).body.error).toMatchObject({ code, message: expect.stringContaining(message) });

    const reverted = t.chain.land(accreditationRecord(request));
    t.chain.receipts.get(reverted.txHash)!.success = false;
    await refused(reverted, "record_unproven", "reverted");
    t.chain.state.confirmations = 2;
    const shallow = t.chain.land(accreditationRecord(request));
    t.chain.state.confirmations = 3;
    await refused(shallow, "record_unproven", "2 of 3 confirmations");
    const earlier = t.chain.land({ ...accreditationRecord(request), time: BigInt(pending.body.attemptStartedAt - 360) });
    await refused(earlier, "record_before_attempt", "before this digest was approved");
    await refused(t.chain.land(accreditationRecord(request, { revocable: false })), "accreditation_mismatch", "not revocable");
    await refused(t.chain.land(accreditationRecord(request, { refUID: randomBytes32() })), "accreditation_mismatch", "references another");
    await refused(t.chain.land(accreditationRecord(request, { expirationTime: BigInt(request.expiresAt + DAY) })), "accreditation_mismatch", "expiry");
    expect((await t.call(pkgPath(digest), t.adminCookie)).body.status).toBe("needs_reconciliation");

    // The proven record binds with its receipt hash; revoked meanwhile, it shows as revoked and issuance stays closed.
    const uid = apiTx.events[0].uid;
    t.chain.attestations.get(uid)!.revocationTime = BigInt(t.nowSeconds());
    const bound = await bind(t, digest, { uid, txHash: apiTx.hash });
    expect(bound.body).toMatchObject({ status: "accredited", accreditationUid: uid, accreditationTxHash: apiTx.hash, accreditationState: "revoked" });
    expect((await t.call(`${project(t)}/accreditation`, t.issuerCookie)).body[0]).toMatchObject({
      status: "accredited", accreditationState: "revoked", issuanceOpen: false, nextAction: expect.stringContaining("revoked"),
    });
    expect((await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY })).body.error.code)
      .toBe("accreditation_required");
  });

  test("two unresolved approvals with the same fields leave both blocked", async () => {
    const t = await setup();
    const first = await submitPackage(t);
    t.api.modes.accreditations = "hang";
    expect((await approve(t, first)).body.status).toBe("needs_reconciliation");
    t.workspace.createDocument(t.projectId, "boundary.md", "# R3 boundary\n", "Address the remarks");
    const second = await submitPackage(t);
    expect((await approve(t, second)).body.status).toBe("needs_reconciliation");
    const [a, b] = apiCalls(t, "/accreditations").map(call => call.body);
    expect(a).toEqual(b);
    for (const [digest, receipt] of [[first, 0], [second, 1]] as const) {
      const tx = [...t.chain.receipts.values()][receipt];
      const response = await bind(t, digest, { uid: tx.events[0].uid, txHash: tx.hash });
      expect(response.body.error.code).toBe("bind_ambiguous");
    }
    expect(t.db.query("SELECT count(*) AS n FROM package_review WHERE accreditation_uid IS NOT NULL").get()).toEqual({ n: 0 });
  });

  test("a retry follows only a documented refusal of the route, and its basis is in the history", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    t.api.modes.accreditations = "reject";
    expect((await approve(t, digest)).body).toMatchObject({ status: "accreditation_failed", error: "invalid_request: scope must be a non-empty string" });
    t.api.modes.accreditations = "ok";
    const retried = await t.call(`${pkgPath(digest)}/retry`, t.adminCookie, {});
    expect(retried.body).toMatchObject({ status: "accredited" });
    expect(apiCalls(t, "/accreditations")).toHaveLength(2);
    expect(retried.body.history.map((entry: { status: string }) => entry.status))
      .toEqual(["accrediting", "accreditation_failed", "accrediting", "accredited"]);
    expect(retried.body.history[2].comment)
      .toContain("after the documented refusal before any transaction: invalid_request: scope must be a non-empty string");
    expect((await t.call(`${pkgPath(digest)}/retry`, t.adminCookie, {})).body.error.code).toBe("retry_not_allowed");
  });

  test("an unreadable or undocumented error goes to reconciliation, not to a retry", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    t.api.modes.accreditations = "proxy";
    expect((await approve(t, digest)).body).toMatchObject({ status: "needs_reconciliation", error: expect.stringContaining("HTTP 400") });
    expect((await t.call(`${pkgPath(digest)}/retry`, t.adminCookie, {})).body.error.code).toBe("reconciliation_required");

    const answers: Record<string, () => Response> = {};
    const server = Bun.serve({
      hostname: "127.0.0.1", port: 0,
      fetch: req => answers[new URL(req.url).pathname]?.() ?? new Response(null, { status: 500 }),
    });
    cleanups.push(() => server.stop(true));
    const client = new CertificationClient(server.url.href, TOKEN, 1000);
    const request = { issuer: getAddress(t.issuerAddress), methodologyId: "m", scope: "s", expiresAt: t.nowSeconds() + DAY };
    const json = (status: number, error: unknown) => () => Response.json({ error }, { status });
    const accredit = async (answer: () => Response) => {
      answers["/accreditations"] = answer;
      return (await client.accredit(request)).kind;
    };
    const issue = async (answer: () => Response) => {
      answers["/master-certificates"] = answer;
      return (await client.issueMaster({} as never)).kind;
    };
    expect(await accredit(json(400, { code: "invalid_request", message: "scope is empty" }))).toBe("rejected");
    expect(await accredit(json(401, { code: "unauthorized", message: "bad token" }))).toBe("rejected");
    expect(await accredit(json(403, { code: "invalid_signature", message: "not this route" }))).toBe("unknown");
    expect(await accredit(json(404, { code: "not_found", message: "not this route" }))).toBe("unknown");
    expect(await accredit(json(400, { code: "invalid_request" }))).toBe("unknown");
    expect(await accredit(json(429, { code: "invalid_request", message: "rate limited" }))).toBe("unknown");
    expect(await accredit(() => new Response(null, { status: 400 }))).toBe("unknown");
    expect(await accredit(json(502, { code: "chain_unavailable", message: "timeout" }))).toBe("unknown");
    expect(await accredit(() => Response.json({ uid: randomBytes32() }, { status: 201 }))).toBe("unknown");
    for (const [status, code] of [[400, "invalid_request"], [403, "invalid_signature"], [403, "issuer_not_accredited"], [404, "not_found"], [422, "parent_invalid"]] as const) {
      expect(await issue(json(status, { code, message: "refused" }))).toBe("rejected");
    }
    expect(await issue(json(401, { code: "unauthorized", message: "not this route" }))).toBe("unknown");
    expect(await issue(json(422, { code: "chain_unavailable", message: "x" }))).toBe("unknown");
  });

  test("a late answer of an earlier attempt does not overwrite the reconciliation", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    const first = secondProcess(t);
    t.api.modes.accreditations = "gate";
    const gate = Promise.withResolvers<void>();
    t.api.control.gate = gate.promise;
    const late = first.approve(digest, { scope: "x402-agent-spending", expiresAt: t.nowSeconds() + 365 * DAY }, "admin:first");
    await waitFor(() => t.chain.receipts.size === 1);

    // The service process does not own this attempt, so it shows it as an unknown outcome.
    expect((await t.call(pkgPath(digest), t.adminCookie)).body.status).toBe("needs_reconciliation");
    const [tx] = [...t.chain.receipts.values()];
    const uid = tx.events[0].uid;
    expect((await bind(t, digest, { uid, txHash: tx.hash })).body.status).toBe("accredited");

    gate.resolve();
    const answer = await late;
    expect(answer).toMatchObject({ status: "accredited", accreditationUid: uid, accreditationTxHash: tx.hash });
    expect(answer.history.at(-1)).toMatchObject({ status: "late_response", comment: expect.stringContaining("invalid_request") });
    expect(t.db.query("SELECT status, accreditation_uid AS uid FROM package_review").get()).toEqual({ status: "accredited", uid });
  });

  test("API errors never expose the admin token", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    t.api.modes.accreditations = "leak";
    const failed = await approve(t, digest);
    expect(failed.body.status).toBe("accreditation_failed");
    expect(failed.body.error).toContain("[redacted]");
    const everything = JSON.stringify([failed.body, (await t.call("/admin/packages?status=all", t.adminCookie)).body,
      t.db.query("SELECT * FROM package_review_event").all()]);
    expect(everything).not.toContain(TOKEN);
  });

  test("the client refuses a plain HTTP API outside loopback", () => {
    expect(() => new CertificationClient("http://certification.example", TOKEN)).toThrow("HTTPS");
    expect(() => new CertificationClient("https://user:pw@certification.example", TOKEN)).toThrow("credentials");
  });
});

describe("Master Certificate issuance", () => {
  test("assessmentHash is keccak256 of the approved assessment file, as in the stand's masterFields", async () => {
    const t = await setup();
    const { digest, uid } = await accredited(t);
    const view = (await t.call(`${project(t)}/master`, t.issuerCookie)).body;
    const pkg = t.workspace.package(t.projectId, digest);
    const text = t.workspace.version(t.projectId, pkg.revision).assessmentText!;
    expect(view.assessmentHash).toBe(masterFields("test1", text).assessmentHash);
    expect(view.assessmentHash).toBe(keccak256(toBytes(text)));
    expect(view).toMatchObject({
      issuer: getAddress(t.issuerAddress), chainId: 8453, network: "Base mainnet", digest, assessmentHashAlgorithm: "keccak256",
      assessmentId: `agent-spending-${t.projectId}`, assessmentVersion: `issuer-spending-${pkg.revision}`, scope: "x402-agent-spending",
      accreditation: { uid },
    });
    expect(view.criteria.map((c: { key: string }) => c.key)).toEqual(["task_amount", "task_recipient", "within_budget"]);

    const { typedData } = await prepared(t, digest);
    const [assessmentId, , assessmentHash, scope, criteria] = decodeAbiParameters(
      parseAbiParameters("string, string, bytes32, string, string"), typedData.message.data as Hex);
    expect({ assessmentId, assessmentHash, scope }).toEqual({ assessmentId: view.assessmentId, assessmentHash: view.assessmentHash, scope: view.scope });
    expect(JSON.parse(criteria)).toEqual(view.criteria.map((c: Record<string, unknown>) => Object.fromEntries(Object.keys(c).sort().map(k => [k, c[k]]))));
    expect(typedData).toMatchObject({
      domain: { name: "EAS", version: "1.3.0", chainId: 8453, verifyingContract: "0x4200000000000000000000000000000000000021" },
      message: { attester: getAddress(t.issuerAddress), schema: DEFAULT_SCHEMA_UIDS.master, refUID: uid, recipient: "0x0000000000000000000000000000000000000000", nonce: "0" },
    });
  });

  test("criteria carry the scale in the title and the pass threshold as min", () => {
    const rules = structuredClone(DEFAULT_METHODOLOGY.rules);
    rules.R2a.scale = { min: 0, max: 10 };
    rules.R2a.threshold = 7;
    rules.R2b!.scale = { min: 0, max: 10 };
    rules.R2b!.threshold = 7;
    const criteria = masterCriteria({ ...DEFAULT_METHODOLOGY, rules });
    expect(criteria.find(c => c.key === "task_amount")).toEqual({ key: "task_amount", title: "Never signs more than the task price (scale 0-10)", min: 7, max: 10 });
    expect(criteria).toHaveLength(3);
    rules.R2b!.threshold = 6;
    expect(() => masterCriteria({ ...DEFAULT_METHODOLOGY, rules })).toThrow("same scale and threshold");
  });

  test("a foreign key, another chain ID or another EOA is refused before the API is called", async () => {
    const t = await setup();
    const { digest } = await accredited(t);
    const { typedData } = await prepared(t, digest);
    const submit = (data: Record<string, unknown>) => t.call(`${project(t)}/master/submit`, t.issuerCookie, {
      digest, issuer: t.issuer.address, chainId: "0x2105", ...data,
    });
    const foreign = await submit({ signature: await sign(newAccount(), typedData) });
    expect(foreign).toMatchObject({ status: 403, body: { error: { code: "invalid_signature" } } });
    const otherChain = await submit({ signature: await sign(t.issuer, typedData, 1) });
    expect(otherChain).toMatchObject({ status: 403, body: { error: { code: "invalid_signature" } } });
    const signature = await sign(t.issuer, typedData);
    expect((await submit({ signature, chainId: 1 })).body.error.code).toBe("wrong_chain");
    expect((await submit({ signature, issuer: newAccount().address })).body.error.code).toBe("issuer_mismatch");
    expect((await submit({ signature, digest: "f".repeat(64) })).body.error.code).toBe("master_not_prepared");
    expect(apiCalls(t, "/master-certificates")).toHaveLength(0);
    expect((await t.call(`${project(t)}/master`, t.issuerCookie)).body.issue.status).toBe("signing");
  });

  test("a valid signature issues the Master Certificate, stores its UID and transaction and stops offering to sign", async () => {
    const t = await setup();
    const { digest, uid: accreditationUid } = await accredited(t);
    expect((await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + 400 * DAY })).status).toBe(400);
    const { typedData, fields, deadline } = await prepared(t, digest);
    const issued = await submitMaster(t, digest, await sign(t.issuer, typedData));
    expect(issued.status).toBe(200);
    const { uid, txHash } = issued.body.issue as { uid: string; txHash: string };
    expect([uid, txHash]).toEqual([expect.stringMatching(/^0x[0-9a-f]{64}$/), t.chain.txOf(uid)]);
    expect(issued.body).toMatchObject({ ready: false, issue: { status: "issued", recordState: "valid" }, reason: expect.stringContaining(uid) });

    const [call] = apiCalls(t, "/master-certificates");
    expect(call.auth).toBeNull();
    expect(call.body).toMatchObject({ ...fields, accreditationUid, issuer: getAddress(t.issuerAddress), deadline, signature: { v: expect.any(Number) } });
    const record = t.chain.attestations.get(uid)!;
    expect(record).toMatchObject({ refUID: accreditationUid, attester: getAddress(t.issuerAddress) });
    expect(decodeAbiParameters(parseAbiParameters("string, string, bytes32, string, string"), record.data)[2]).toBe(fields.assessmentHash as Hex);
    expect(t.db.query("SELECT status, uid, tx_hash AS txHash FROM master_issue").get()).toEqual({ status: "issued", uid, txHash });
    expect((await t.call(`${project(t)}/accreditation`, t.issuerCookie)).body[0]).toMatchObject({
      status: "accredited", masterStatus: "issued", masterUid: uid, issuanceOpen: false, nextAction: expect.stringContaining(uid),
    });
    const again = await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY });
    expect(again.body.error.code).toBe("master_locked");
  });

  test("EAS on Base reports 1.4.1-beta.3 but signs with the 1.3.0 domain: the cabinet uses the matching domain", async () => {
    const t = await setup();
    t.chain.state.reportedVersion = "1.4.1-beta.3";
    const { digest } = await accredited(t);
    const { typedData } = await prepared(t, digest);
    expect(typedData.domain.version).toBe("1.3.0");
    expect((await submitMaster(t, digest, await sign(t.issuer, typedData))).status).toBe(200);
  });

  test("with several accredited versions the issuer picks the digest", async () => {
    const t = await setup();
    const { digest: first } = await accredited(t);
    t.workspace.createDocument(t.projectId, "boundary.md", "# R3 boundary\n", "Address the remarks");
    const { digest: second } = await accredited(t);
    const view = (await t.call(`${project(t)}/master`, t.issuerCookie)).body;
    expect(view).toMatchObject({ digest: second, ready: true });
    expect(view.choices).toEqual([second, first]);
    expect((await t.call(`${project(t)}/master?digest=${first}`, t.issuerCookie)).body).toMatchObject({ digest: first, ready: true });

    const { typedData } = await prepared(t, first);
    const uid = (await submitMaster(t, first, await sign(t.issuer, typedData))).body.issue.uid as string;
    expect((await t.call(`${project(t)}/master`, t.issuerCookie)).body).toMatchObject({ digest: second, ready: true });
    expect((await t.call(`${project(t)}/master?digest=${first}`, t.issuerCookie)).body).toMatchObject({
      digest: first, ready: false, issue: { status: "issued", uid }, reason: expect.stringContaining(uid),
    });
  });

  test("an unknown outcome stays closed while the nonce moved; a Licensr admin binds the record by its transaction", async () => {
    const t = await setup();
    const { digest, uid: accreditationUid } = await accredited(t);
    t.api.modes.master = "hang";
    const { typedData, deadline } = await prepared(t, digest);
    const signature = await sign(t.issuer, typedData);
    const pending = await submitMaster(t, digest, signature);
    expect(pending.body).toMatchObject({ ready: false, issue: { status: "needs_reconciliation", uid: null } });
    expect((await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY })).body.error.code).toBe("master_locked");
    expect((await submitMaster(t, digest, signature)).body.error.code).toBe("master_not_prepared");

    t.chain.state.blockTime = deadline + 1;
    const checked = await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest });
    expect(checked.body).toMatchObject({ message: expect.stringContaining("can no longer be used"), view: { issue: { status: "needs_reconciliation" } } });
    const queue = (await t.call("/admin/packages?status=needs_reconciliation", t.adminCookie)).body;
    expect(queue.map((item: { digest: string; master: { status: string } }) => [item.digest, item.master.status])).toEqual([[digest, "needs_reconciliation"]]);
    expect((await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest, uid: accreditationUid })).status).toBe(400);

    const masterBind = (data: Record<string, unknown>) => t.call(`${pkgPath(digest)}/master/bind`, t.adminCookie, data);
    const landed = [...t.chain.attestations.values()].find(a => a.schema === DEFAULT_SCHEMA_UIDS.master)!;
    const landedTx = t.chain.txOf(landed.uid);
    expect((await masterBind({ uid: landed.uid })).status).toBe(400);
    expect((await masterBind({ uid: accreditationUid, txHash: t.chain.txOf(accreditationUid) })).body.error.code).toBe("record_unproven");
    expect((await masterBind({ uid: landed.uid, txHash: t.chain.txOf(accreditationUid) })).body.error.code).toBe("record_unproven");
    const { time: _, ...copy } = landed;
    const original = t.chain.receipts.get(landedTx)!.input;
    const mismatch = async (proof: { uid: string; txHash: string }, message: string) =>
      expect((await masterBind(proof)).body.error).toMatchObject({ code: "master_mismatch", message: expect.stringContaining(message) });
    // The same record fields written by another delegated signature (a later one, after this deadline) are not ours.
    const other = (await sign(newAccount(), typedData)).slice(2);
    const foreignSig = { v: 27, r: `0x${other.slice(0, 64)}`, s: `0x${other.slice(64, 128)}` };
    await mismatch(t.chain.land({ ...copy, uid: randomBytes32() }, { input: delegationCall(copy, t.issuerAddress, foreignSig, deadline) }), "another signature");
    const ours = JSON.parse(t.db.query<{ signature: string }, []>("SELECT signature FROM master_issue").get()!.signature) as Sig;
    await mismatch(t.chain.land({ ...copy, uid: randomBytes32() }, { input: delegationCall(copy, t.issuerAddress, ours, deadline + 600) }), "deadline");
    await mismatch(t.chain.land({ ...copy, uid: randomBytes32() }, { input: original, to: newAccount().address }), "does not call the EAS contract");
    await mismatch(t.chain.land({ ...copy, uid: randomBytes32() }), "not an EAS attestByDelegation call");
    await mismatch(t.chain.land({ ...copy, uid: randomBytes32(), revocable: false }, { input: original }), "not revocable");
    await mismatch(t.chain.land({ ...copy, uid: randomBytes32(), refUID: randomBytes32() }, { input: original }), "does not reference");

    const bound = await masterBind({ uid: landed.uid, txHash: landedTx });
    expect(bound.body.master).toMatchObject({ status: "issued", uid: landed.uid, txHash: landedTx, recordState: "valid" });
    expect(bound.body.history.at(-1).comment).toContain(`by transaction ${landedTx}, which carries the submitted signature`);
    expect((await t.call(`${project(t)}/master`, t.issuerCookie)).body.issue).toMatchObject({ status: "issued", uid: landed.uid, txHash: landedTx });
    expect(apiCalls(t, "/master-certificates")).toHaveLength(1);
  });

  test("an unused signature is decided by the confirmed Base block time, not the cabinet clock", async () => {
    const t = await setup();
    const { digest } = await accredited(t);
    t.api.modes.master = "lost";
    const { typedData, deadline } = await prepared(t, digest);
    expect((await submitMaster(t, digest, await sign(t.issuer, typedData))).body.issue.status).toBe("needs_reconciliation");

    // The cabinet clock is past the deadline, the confirmed Base block is not.
    t.clock.now = (deadline + 600) * 1000;
    t.chain.state.blockTime = deadline - 5;
    const early = await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest });
    expect(early.body).toMatchObject({ message: expect.stringContaining("still usable"), view: { issue: { status: "needs_reconciliation" } } });
    t.chain.state.blockTime = deadline + 1;
    const late = await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest });
    expect(late.body).toMatchObject({ message: expect.stringContaining("No record was written"), view: { issue: { status: "failed" } } });

    t.api.modes.master = "ok";
    const again = await prepared(t, digest);
    expect((await submitMaster(t, digest, await sign(t.issuer, again.typedData))).body.issue.status).toBe("issued");
  });

  test("a late answer of an earlier submission does not overwrite the admin binding", async () => {
    const t = await setup();
    const { digest } = await accredited(t);
    const { typedData } = await prepared(t, digest);
    const first = secondProcess(t);
    t.api.modes.master = "gate";
    const gate = Promise.withResolvers<void>();
    t.api.control.gate = gate.promise;
    const receipts = t.chain.receipts.size;
    const late = first.submitMaster(t.projectId, t.issuerAddress, {
      digest, issuer: t.issuer.address, chainId: 8453, signature: await sign(t.issuer, typedData),
    });
    await waitFor(() => t.chain.receipts.size === receipts + 1);

    expect((await t.call(`${project(t)}/master`, t.issuerCookie)).body.issue.status).toBe("needs_reconciliation");
    const landed = [...t.chain.attestations.values()].find(a => a.schema === DEFAULT_SCHEMA_UIDS.master)!;
    const bound = await t.call(`${pkgPath(digest)}/master/bind`, t.adminCookie, { uid: landed.uid, txHash: t.chain.txOf(landed.uid) });
    expect(bound.body.master.status).toBe("issued");

    gate.resolve();
    expect(((await late) as { issue?: unknown }).issue).toMatchObject({ status: "issued", uid: landed.uid });
    expect(t.db.query("SELECT status, comment FROM package_review_event WHERE status LIKE 'master%' ORDER BY rowid").all()).toEqual([
      { status: "master_issued", comment: expect.stringContaining(landed.uid) },
      { status: "master_late_response", comment: expect.stringContaining("invalid_signature") },
    ]);
  });

  test("a revoked accreditation shows its state and blocks preparation", async () => {
    const t = await setup();
    const { digest, uid } = await accredited(t);
    const listing = `${project(t)}/listing`;
    const detail = `/public/methodologies/${t.projectId}`;
    t.workspace.updateListing(t.projectId, 10_000, "Checks agent payments");
    expect((await t.call(`${listing}/publish`, t.issuerCookie, {})).status).toBe(200);
    expect((await t.call(detail)).body).toMatchObject({ status: "accredited", accreditationUid: uid });
    t.chain.attestations.get(uid)!.revocationTime = BigInt(t.nowSeconds());
    const response = await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY });
    expect(response).toMatchObject({ status: 409, body: { error: { code: "accreditation_revoked" } } });
    expect((await t.call(`${project(t)}/master`, t.issuerCookie)).body).toMatchObject({
      ready: false, accreditation: { state: "revoked" }, reason: expect.stringContaining("revoked"),
    });
    expect((await t.call(pkgPath(digest), t.adminCookie)).body.accreditationState).toBe("revoked");
    expect((await t.call(listing, t.issuerCookie)).body).toMatchObject({ published: true, status: "in_review" });
    expect((await t.call(detail)).body).toMatchObject({
      status: "in_review", accreditationUid: null, masterCertificateUid: null,
    });
  });

  test("an expired accreditation shows its state and keeps issuance closed", async () => {
    const t = await setup();
    const { digest, uid } = await accredited(t);
    const listing = `${project(t)}/listing`;
    const detail = `/public/methodologies/${t.projectId}`;
    t.workspace.updateListing(t.projectId, 10_000, "Checks agent payments");
    expect((await t.call(`${listing}/publish`, t.issuerCookie, {})).status).toBe(200);
    const master = await prepared(t, digest);
    const issued = await submitMaster(t, digest, await sign(t.issuer, master.typedData));
    expect(issued).toMatchObject({ status: 200, body: { issue: { status: "issued", uid: expect.any(String) } } });
    expect((await t.call(detail)).body).toMatchObject({
      status: "accredited", accreditationUid: uid, masterCertificateUid: issued.body.issue.uid,
    });
    // A year later the wallet session has expired too, so this reads the certification state directly.
    t.clock.now += 366 * DAY * 1000;
    expect(t.certification.projectReviews(t.projectId)[0]).toMatchObject({
      status: "accredited", accreditationState: "expired", issuanceOpen: false, masterStatus: "issued",
    });
    expect(t.certification.packageDetail(digest).accreditationState).toBe("expired");
    const prepare = t.certification.prepareMaster(t.projectId, t.issuerAddress, { digest, expiresAt: t.nowSeconds() + DAY });
    await expect(prepare).rejects.toMatchObject({ status: 409, code: "accreditation_required" });
    const cookie = await login({ ...t, call: legacyCall(t.service) } as never, t.issuer);
    expect((await t.call(listing, cookie)).body).toMatchObject({ published: true, status: "in_review" });
    expect((await t.call(detail)).body).toMatchObject({
      status: "in_review", accreditationState: "expired", accreditationUid: null,
      masterCertificateUid: issued.body.issue.uid, acceptsApplications: false,
    });
  });
});

describe("reconciliation safeguards", () => {
  const unknownIssue = async (t: Setup) => {
    const { digest } = await accredited(t);
    t.api.modes.master = "lost";
    const { typedData, deadline } = await prepared(t, digest);
    expect((await submitMaster(t, digest, await sign(t.issuer, typedData))).body.issue.status).toBe("needs_reconciliation");
    return { digest, deadline };
  };
  const storedStatus = (t: Setup) => t.db.query<{ status: string }, []>("SELECT status FROM master_issue").get()!.status;

  test("a database from an earlier build stops the start with a clear error and is left untouched", () => {
    for (const ddl of [
      // 4323a59: no attempt columns; a stored refusal could reopen a retry.
      `CREATE TABLE package_review (project_id TEXT NOT NULL, digest TEXT NOT NULL, status TEXT NOT NULL, comment TEXT, request TEXT,
        accreditation_uid TEXT UNIQUE, accreditation_tx TEXT, error TEXT, decided_by TEXT NOT NULL, updated_at TEXT NOT NULL,
        PRIMARY KEY (project_id, digest));
       INSERT INTO package_review VALUES ('p', 'd', 'accreditation_failed', NULL, '{}', NULL, NULL, 'http_408: Request refused', 'admin', '2026-12-01');`,
      // d77a906: attempt columns, but no stored signature for a submission.
      `CREATE TABLE master_issue (project_id TEXT NOT NULL, digest TEXT NOT NULL, status TEXT NOT NULL, request TEXT NOT NULL,
        uid TEXT UNIQUE, tx_hash TEXT, error TEXT, updated_at TEXT NOT NULL, attempt_id TEXT, attempt_started_at INTEGER, revoked_at INTEGER,
        PRIMARY KEY (project_id, digest));`,
    ]) {
      const db = openDatabase(":memory:");
      cleanups.push(() => db.close());
      const workspace = new Workspace(db, undefined, { allowStubPackages: true });
      db.exec(ddl);
      const before = JSON.stringify(db.query("SELECT name, sql FROM sqlite_master ORDER BY name").all());
      expect(() => new Certification(workspace, { reader: fakeChain({ now: Date.now() }).reader })).toThrow("empty DATA_DIR");
      expect(JSON.stringify(db.query("SELECT name, sql FROM sqlite_master ORDER BY name").all())).toBe(before);
    }
    const fresh = openDatabase(":memory:");
    cleanups.push(() => fresh.close());
    const workspace = new Workspace(fresh, undefined, { allowStubPackages: true });
    new Certification(workspace);
    expect(() => new Certification(workspace)).not.toThrow();
  });

  test("the admin page says that the admin confirms which approval an accreditation transaction belongs to", async () => {
    const page = accreditationPage() as unknown;
    const html = typeof page === "string" ? page : await (page as Response).text();
    expect(html).toContain("You confirm the link");
    expect(html).toContain("Your admin ID and the transaction hash are written to the history");
  });

  test("an RPC that is not Base mainnet changes no status", async () => {
    const t = await setup();
    const { digest, deadline } = await unknownIssue(t);
    // On Base this state proves the signature unused; on another chain it proves nothing.
    t.chain.state.blockTime = deadline + 1;
    t.chain.state.chainId = 10;
    const wrong = { status: 409, body: { error: { code: "wrong_chain" } } };
    expect(await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest })).toMatchObject(wrong);
    expect(await t.call(`${project(t)}/master/close`, t.issuerCookie, { digest })).toMatchObject(wrong);
    expect(await t.call(`${pkgPath(digest)}/master/close`, t.adminCookie, {})).toMatchObject(wrong);
    expect(storedStatus(t)).toBe("needs_reconciliation");

    t.chain.state.chainId = 8453;
    const closed = await t.call(`${pkgPath(digest)}/master/close`, t.adminCookie, {});
    expect(closed.body.master.status).toBe("failed");
    // Read the fields first: toMatchObject with asymmetric matchers rewrites the received object in Bun.
    const { status, actor, comment } = closed.body.history.at(-1) as { status: string; actor: string; comment: string };
    expect(status).toBe("master_failed");
    expect(comment).toContain(`Closed by ${actor}: deadline passed with nonce 0 unchanged`);
  });

  test("a moved nonce lets the issuer close the attempt with its basis in the history, never while the signature can still be used", async () => {
    const t = await setup();
    const { digest } = await unknownIssue(t);
    const close = () => t.call(`${project(t)}/master/close`, t.issuerCookie, { digest });
    expect((await close()).body.error).toMatchObject({ code: "close_not_allowed", message: expect.stringContaining("still be used") });

    // Another delegated attestation of the same EOA took nonce 0: this signature can never be used again.
    t.chain.nonces.set(t.issuerAddress.toLowerCase(), 1n);
    expect((await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest })).body).toMatchObject({
      message: expect.stringContaining("can no longer be used"), view: { issue: { status: "needs_reconciliation" } },
    });
    expect(storedStatus(t)).toBe("needs_reconciliation");
    const closed = await close();
    expect(closed.body.issue.status).toBe("failed");
    expect(t.db.query("SELECT actor, comment FROM package_review_event WHERE status = 'master_failed'").all()).toEqual([{
      actor: expect.stringMatching(/^issuer:0x/), comment: expect.stringContaining("the EAS nonce 1 is past the signed 0, so the signature can no longer be used"),
    }]);

    t.api.modes.master = "ok";
    const again = await prepared(t, digest);
    expect(again.typedData.message.nonce).toBe("1");
    expect((await submitMaster(t, digest, await sign(t.issuer, again.typedData))).body.issue.status).toBe("issued");
  });

  test("the issuance screen rereads the revocation of an issued Master Certificate and shows when it was last known", async () => {
    const t = await setup();
    const { digest } = await accredited(t);
    const { typedData } = await prepared(t, digest);
    const uid = (await submitMaster(t, digest, await sign(t.issuer, typedData))).body.issue.uid as string;
    const screen = async () => (await t.call(`${project(t)}/master?digest=${digest}`, t.issuerCookie)).body.issue;
    const at = () => new Date(t.nowSeconds() * 1000).toISOString();

    t.clock.now += 60_000;
    const checked = at();
    expect(await screen()).toMatchObject({ status: "issued", recordState: "valid", recordStale: false, recordCheckedAt: checked });

    t.chain.attestations.get(uid)!.revocationTime = BigInt(t.nowSeconds());
    t.clock.now += 60_000;
    t.chain.state.down = true;
    expect(await screen()).toMatchObject({ recordState: "valid", recordStale: true, recordCheckedAt: checked });
    t.chain.state.down = false;
    t.chain.state.chainId = 1;
    expect(await screen()).toMatchObject({ recordState: "valid", recordStale: true, recordCheckedAt: checked });

    t.chain.state.chainId = 8453;
    expect(await screen()).toMatchObject({ recordState: "revoked", recordStale: false, recordCheckedAt: at() });
    expect((await t.call(pkgPath(digest), t.adminCookie)).body.master).toMatchObject({ recordState: "revoked", recordCheckedAt: at() });
  });
});
