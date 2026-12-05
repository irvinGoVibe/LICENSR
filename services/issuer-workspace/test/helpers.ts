import { afterEach } from "bun:test";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { openDatabase } from "../src/db";
import { createService } from "../src/service";
import { Workspace } from "../src/workspace";

export const PUBLIC_URL = "https://licensr.test";
export const profile = { name: "Test Issuer", contact: "issuer@example.test", expertise: "x402", experience: "Assessment", links: [] };

const databases: ReturnType<typeof openDatabase>[] = [];
afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

export function newAccount() {
  return privateKeyToAccount(generatePrivateKey());
}

export function setupService(options: { admins?: string[]; trustProxy?: boolean } = {}) {
  const db = openDatabase(":memory:");
  databases.push(db);
  const workspace = new Workspace(db, undefined, { allowStubPackages: true });
  const clock = { now: Date.now() };
  const service = createService(workspace, {
    publicUrl: PUBLIC_URL, adminAddresses: options.admins ?? [], trustProxy: options.trustProxy, now: () => clock.now,
  });
  const call = (path: string, init: { method?: string; data?: unknown; cookie?: string; headers?: Record<string, string> } = {}) => {
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set("cookie", init.cookie);
    if (init.data !== undefined) headers.set("content-type", "application/json");
    return service.fetch(new Request(`${PUBLIC_URL}${path}`, {
      method: init.method ?? (init.data === undefined ? "GET" : "POST"),
      headers, body: init.data === undefined ? undefined : JSON.stringify(init.data),
    }));
  };
  return { db, workspace, service, clock, call };
}

export type TestService = ReturnType<typeof setupService>;

export async function challenge(t: TestService, address: string) {
  const response = await t.call("/auth/nonce", { data: { address } });
  return await response.json() as { nonce: string; message: string; expiresAt: string };
}

export async function login(t: TestService, account: PrivateKeyAccount) {
  const { message } = await challenge(t, account.address);
  const signature = await account.signMessage({ message });
  const response = await t.call("/auth/verify", { data: { message, signature } });
  if (response.status !== 200) throw new Error(`login failed: ${await response.text()}`);
  return response.headers.get("set-cookie")!.split(";")[0];
}

export function approveIssuer(workspace: Workspace, address: string) {
  const issuer = address.toLowerCase();
  workspace.updateProfile(issuer, profile);
  const application = workspace.submitApplication(issuer);
  workspace.decideApplication(application.id, "approved", "Approved for test", "admin:test");
  return issuer;
}
