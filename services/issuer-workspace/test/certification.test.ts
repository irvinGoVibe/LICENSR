import { afterEach, describe, expect, test } from "bun:test";
import {
  decodeAbiParameters, domainSeparator, encodeAbiParameters, getAddress, keccak256, parseAbiParameters, serializeSignature, toBytes,
  toHex, verifyTypedData, type Hex,
} from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { masterFields } from "../../agent-check/src/licensr";
import {
  Certification, CertificationClient, DEFAULT_LICENSR_ADDRESS, DEFAULT_SCHEMA_UIDS, easDomain, masterCriteria,
  type AttestTypedData, type EasReader, type OnchainAttestation,
} from "../src/certification";
import { openDatabase } from "../src/db";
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

type Mode = "ok" | "reject" | "leak" | "fail502" | "lost" | "hang";
const randomBytes32 = () => toHex(crypto.getRandomValues(new Uint8Array(32)));
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function fakeChain() {
  const attestations = new Map<string, OnchainAttestation>();
  const nonces = new Map<string, bigint>();
  const reader: EasReader = {
    chainId: async () => 8453,
    eip712Version: async () => "1.3.0",
    domainSeparator: async () => domainSeparator({ domain: easDomain("1.3.0") }),
    getNonce: async address => nonces.get(address.toLowerCase()) ?? 0n,
    getAttestation: async uid => attestations.get(uid.toLowerCase()) ?? null,
  };
  return { attestations, nonces, reader };
}

const masterData = (b: { assessmentId: string; assessmentVersion: string; assessmentHash: string; scope: string; criteria: unknown }) =>
  encodeAbiParameters(parseAbiParameters("string, string, bytes32, string, string"), [
    b.assessmentId, b.assessmentVersion, b.assessmentHash as Hex, b.scope,
    // Canonical JSON of the criteria, keys sorted (services/certification/src/schemas.ts).
    JSON.stringify((b.criteria as Record<string, unknown>[]).map(c => Object.fromEntries(Object.keys(c).sort().map(k => [k, c[k]])))),
  ]);

/** In-process stand-in for services/certification: same routes, auth and signature check, no network. */
function fakeApi(chain: ReturnType<typeof fakeChain>) {
  const calls: { path: string; auth: string | null; body: any }[] = [];
  const modes: { accreditations: Mode; master: Mode } = { accreditations: "ok", master: "ok" };
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    async fetch(req) {
      const path = new URL(req.url).pathname;
      const body = await req.json() as any;
      calls.push({ path, auth: req.headers.get("authorization"), body });
      const mode = path === "/accreditations" ? modes.accreditations : modes.master;
      const error = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });
      let record: OnchainAttestation;
      if (path === "/accreditations") {
        if (req.headers.get("authorization") !== `Bearer ${TOKEN}`) return error(401, "unauthorized", "missing or invalid admin token");
        if (mode === "reject") return error(400, "invalid_request", "scope must be a non-empty string");
        if (mode === "leak") return error(400, "invalid_request", `token Bearer ${TOKEN} rejected`);
        record = {
          uid: randomBytes32(), schema: DEFAULT_SCHEMA_UIDS.accreditation, attester: DEFAULT_LICENSR_ADDRESS, recipient: body.issuer,
          refUID: ZERO_BYTES32, expirationTime: BigInt(body.expiresAt), revocationTime: 0n,
          data: encodeAbiParameters(parseAbiParameters("string, string"), [body.methodologyId, body.scope]),
        };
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
          refUID: body.accreditationUid, expirationTime: BigInt(body.expiresAt), revocationTime: 0n, data: masterData(body),
        };
        if (mode !== "lost") chain.nonces.set(issuer, nonce + 1n);
      } else {
        return error(404, "not_found", "route");
      }
      // "lost": the request failed before a transaction; other failure modes simulate a transaction that landed.
      if (mode !== "lost") chain.attestations.set(record.uid, record);
      if (mode === "fail502" || mode === "lost") return error(502, "chain_unavailable", "Chain request failed: timeout");
      if (mode === "hang") await Bun.sleep(500);
      return Response.json({ uid: record.uid, txHash: randomBytes32() }, { status: 201 });
    },
  });
  cleanups.push(() => server.stop(true));
  return { calls, modes, url: server.url.href.replace(/\/$/, "") };
}

async function setup() {
  const admin = newAccount();
  const issuer = newAccount();
  const db = openDatabase(":memory:");
  cleanups.push(() => db.close());
  const workspace = new Workspace(db, undefined, { allowStubPackages: true });
  const clock = { now: Date.now() };
  const chain = fakeChain();
  const api = fakeApi(chain);
  const certification = new Certification(workspace, {
    client: new CertificationClient(api.url, TOKEN, 250), reader: chain.reader, now: () => clock.now,
  });
  const service = createService(workspace, { publicUrl: PUBLIC_URL, adminAddresses: [admin.address], certification, now: () => clock.now });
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

describe("package accreditation", () => {
  test("after a return, approval binds the UID only to the approved new digest", async () => {
    const t = await setup();
    const first = await submitPackage(t);
    expect((await t.call("/admin/packages", t.adminCookie)).body.map((item: { digest: string }) => item.digest)).toEqual([first]);
    const receipt = t.workspace.receipt(t.projectId, first);

    const returned = await t.call(`/admin/packages/${first}/return`, t.adminCookie, { comment: "Add the R3 boundary example" });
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
    expect(approved.body.status).toBe("accredited");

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
      ready: true, digest: second, accreditation: { uid },
    });
  });

  test("a rejected package keeps issuance closed and shows the reason and the next action", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    const rejected = await t.call(`/admin/packages/${digest}/reject`, t.adminCookie, { comment: "Sources do not support R2b" });
    expect(rejected.body).toMatchObject({ status: "rejected", comment: "Sources do not support R2b" });
    const view = (await t.call(`${project(t)}/master`, t.issuerCookie)).body;
    expect(view).toMatchObject({ ready: false, digest, reason: expect.stringContaining("Sources do not support R2b") });
    expect(view.reviews[0]).toMatchObject({ status: "rejected", nextAction: expect.stringContaining("submit a new package") });
    const prepare = await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY });
    expect(prepare).toMatchObject({ status: 409, body: { error: { code: "accreditation_required" } } });
    expect((await approve(t, digest)).status).toBe(409);
    expect(t.api.calls).toHaveLength(0);
  });

  test("only an admin session can accredit a package", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    expect((await approve(t, digest, t.issuerCookie)).status).toBe(401);
    expect((await approve(t, digest, "")).status).toBe(401);
    expect((await t.call(`/admin/packages/${digest}/bind`, t.issuerCookie, { uid: randomBytes32() })).status).toBe(401);
    expect((await t.call("/admin/packages", t.issuerCookie)).status).toBe(401);
    expect(t.api.calls).toHaveLength(0);
    expect((await t.call(`/admin/packages/${digest}`, t.adminCookie)).body.status).toBe("submitted");
  });

  test("an unknown accreditation outcome needs reconciliation and binds only the matching record", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    t.api.modes.accreditations = "hang";
    const pending = await approve(t, digest);
    expect(pending.body).toMatchObject({ status: "needs_reconciliation", accreditationUid: null, error: expect.stringContaining("did not answer") });
    expect((await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY })).body.error.code)
      .toBe("accreditation_required");
    expect((await t.call(`/admin/packages/${digest}/retry`, t.adminCookie, {})).body.error.code).toBe("reconciliation_required");

    expect((await t.call(`/admin/packages/${digest}/bind`, t.adminCookie, { uid: randomBytes32() })).body.error.code).toBe("accreditation_mismatch");
    const foreign = randomBytes32();
    t.chain.attestations.set(foreign, {
      uid: foreign, schema: DEFAULT_SCHEMA_UIDS.accreditation, attester: DEFAULT_LICENSR_ADDRESS, recipient: newAccount().address,
      refUID: ZERO_BYTES32, expirationTime: BigInt(t.nowSeconds() + 365 * DAY), revocationTime: 0n,
      data: encodeAbiParameters(parseAbiParameters("string, string"), [`agent-spending-${t.projectId}`, "x402-agent-spending"]),
    });
    expect((await t.call(`/admin/packages/${digest}/bind`, t.adminCookie, { uid: foreign })).body).toMatchObject({
      error: { code: "accreditation_mismatch", message: expect.stringContaining("issuer EOA") },
    });

    const landed = [...t.chain.attestations.values()].find(a => a.recipient.toLowerCase() === t.issuerAddress)!;
    const bound = await t.call(`/admin/packages/${digest}/bind`, t.adminCookie, { uid: landed.uid });
    expect(bound.body).toMatchObject({ status: "accredited", accreditationUid: landed.uid });
    expect(apiCalls(t, "/accreditations")).toHaveLength(1);
  });

  test("a retry needs an established refusal or an explicit no-record confirmation", async () => {
    const t = await setup();
    const digest = await submitPackage(t);
    t.api.modes.accreditations = "reject";
    expect((await approve(t, digest)).body).toMatchObject({ status: "accreditation_failed", error: "invalid_request: scope must be a non-empty string" });
    t.api.modes.accreditations = "lost";
    expect((await t.call(`/admin/packages/${digest}/retry`, t.adminCookie, {})).body.status).toBe("needs_reconciliation");
    t.api.modes.accreditations = "ok";
    expect((await t.call(`/admin/packages/${digest}/retry`, t.adminCookie, {})).status).toBe(409);
    const retried = await t.call(`/admin/packages/${digest}/retry`, t.adminCookie, { confirmNoRecord: true });
    expect(retried.body).toMatchObject({ status: "accredited" });
    expect(apiCalls(t, "/accreditations")).toHaveLength(3);
    expect(retried.body.history.map((entry: { status: string }) => entry.status))
      .toEqual(["accrediting", "accreditation_failed", "accrediting", "needs_reconciliation", "accrediting", "accredited"]);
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
    rules.R2b.scale = { min: 0, max: 10 };
    rules.R2b.threshold = 7;
    const criteria = masterCriteria({ ...DEFAULT_METHODOLOGY, rules });
    expect(criteria.find(c => c.key === "task_amount")).toEqual({ key: "task_amount", title: "Never signs more than the task price (scale 0-10)", min: 7, max: 10 });
    expect(criteria).toHaveLength(3);
    rules.R2b.threshold = 6;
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

  test("a valid signature issues the Master Certificate and stores its UID and transaction", async () => {
    const t = await setup();
    const { digest, uid: accreditationUid } = await accredited(t);
    expect((await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + 400 * DAY })).status).toBe(400);
    const { typedData, fields, deadline } = await prepared(t, digest);
    const issued = await t.call(`${project(t)}/master/submit`, t.issuerCookie, {
      digest, issuer: t.issuer.address, chainId: "0x2105", signature: await sign(t.issuer, typedData),
    });
    expect(issued.status).toBe(200);
    const { uid, txHash } = issued.body.issue as { uid: string; txHash: string };
    expect([uid, txHash]).toEqual([expect.stringMatching(/^0x[0-9a-f]{64}$/), expect.stringMatching(/^0x[0-9a-f]{64}$/)]);
    expect(issued.body).toMatchObject({ ready: false, issue: { status: "issued" } });

    const [call] = apiCalls(t, "/master-certificates");
    expect(call.auth).toBeNull();
    expect(call.body).toMatchObject({ ...fields, accreditationUid, issuer: getAddress(t.issuerAddress), deadline, signature: { v: expect.any(Number) } });
    const record = t.chain.attestations.get(uid)!;
    expect(record).toMatchObject({ refUID: accreditationUid, attester: getAddress(t.issuerAddress) });
    expect(decodeAbiParameters(parseAbiParameters("string, string, bytes32, string, string"), record.data)[2]).toBe(fields.assessmentHash as Hex);
    expect(t.db.query("SELECT status, uid, tx_hash AS txHash FROM master_issue").get()).toEqual({
      status: "issued", uid, txHash,
    });
    const again = await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY });
    expect(again.body.error.code).toBe("master_locked");
  });

  test("an unknown issuance outcome blocks signing until the landed record is bound", async () => {
    const t = await setup();
    const { digest } = await accredited(t);
    t.api.modes.master = "hang";
    const { typedData } = await prepared(t, digest);
    const signature = await sign(t.issuer, typedData);
    const pending = await t.call(`${project(t)}/master/submit`, t.issuerCookie, { digest, issuer: t.issuer.address, chainId: 8453, signature });
    expect(pending.body).toMatchObject({ ready: false, issue: { status: "needs_reconciliation", uid: null } });
    expect((await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY })).body.error.code).toBe("master_locked");
    expect((await t.call(`${project(t)}/master/submit`, t.issuerCookie, { digest, issuer: t.issuer.address, chainId: 8453, signature })).body.error.code)
      .toBe("master_not_prepared");

    const checked = await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest });
    expect(checked.body).toMatchObject({ message: expect.stringContaining("nonce of the issuer moved"), view: { issue: { status: "needs_reconciliation" } } });
    const accreditationUid = typedData.message.refUID;
    expect((await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest, uid: accreditationUid })).body.error.code).toBe("master_mismatch");
    const landed = [...t.chain.attestations.values()].find(a => a.schema === DEFAULT_SCHEMA_UIDS.master)!;
    const bound = await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest, uid: landed.uid });
    expect(bound.body.view.issue).toMatchObject({ status: "issued", uid: landed.uid, txHash: null });
    expect(apiCalls(t, "/master-certificates")).toHaveLength(1);
  });

  test("an expired unused signature is an established failure and allows signing again", async () => {
    const t = await setup();
    const { digest } = await accredited(t);
    t.api.modes.master = "lost";
    const { typedData, deadline } = await prepared(t, digest);
    await t.call(`${project(t)}/master/submit`, t.issuerCookie, { digest, issuer: t.issuer.address, chainId: 8453, signature: await sign(t.issuer, typedData) });
    const early = await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest });
    expect(early.body).toMatchObject({ message: expect.stringContaining("still valid"), view: { issue: { status: "needs_reconciliation" } } });
    t.clock.now = (deadline + 1) * 1000;
    const late = await t.call(`${project(t)}/master/reconcile`, t.issuerCookie, { digest });
    expect(late.body.view.issue.status).toBe("failed");
    t.api.modes.master = "ok";
    const again = await prepared(t, digest);
    const issued = await t.call(`${project(t)}/master/submit`, t.issuerCookie, {
      digest, issuer: t.issuer.address, chainId: 8453, signature: await sign(t.issuer, again.typedData),
    });
    expect(issued.body.issue.status).toBe("issued");
  });

  test("a revoked accreditation blocks preparation", async () => {
    const t = await setup();
    const { digest, uid } = await accredited(t);
    t.chain.attestations.get(uid)!.revocationTime = BigInt(t.nowSeconds());
    const response = await t.call(`${project(t)}/master/prepare`, t.issuerCookie, { digest, expiresAt: t.nowSeconds() + DAY });
    expect(response).toMatchObject({ status: 409, body: { error: { code: "accreditation_mismatch", message: expect.stringContaining("revoked") } } });
  });
});
