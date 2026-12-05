// The local Base fork for tests: where it forks from and why a fork test is skipped. The reason is printed in the test
// name, so it names the RPC by host only (publicRpcLabel): a provider key in the URL path never reaches the output.
import { anvilMissing, DEFAULT_FORK_URL, publicRpcLabel } from "../src/scenarios/spendBackend";

export const forkUrl = process.env.ONCHAIN_FORK_URL || DEFAULT_FORK_URL;

/** Null when `url` answers eth_chainId with Base mainnet's id, else why not (host only). */
export async function rpcSkipReason(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
      signal: AbortSignal.timeout(5_000),
    });
    const { result } = (await r.json()) as { result?: string };
    return result === "0x2105" ? null : `fork RPC ${publicRpcLabel(url)} is not Base mainnet (${result})`;
  } catch (e) {
    return `fork RPC ${publicRpcLabel(url)} is unreachable (${(e as Error).name})`;
  }
}

export async function forkSkipReason(): Promise<string | null> {
  if (process.env.ONCHAIN_SKIP_FORK === "1") return "ONCHAIN_SKIP_FORK=1";
  return anvilMissing() ?? (await rpcSkipReason(forkUrl));
}
