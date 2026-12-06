#!/usr/bin/env python3
"""Count Licensr activity on chain and publish it to README and the website.

Reads public RPC only, no API keys. Sources:
- Base mainnet: EAS events (attestations and revocations) for the three Licensr
  schemas, plus the number of transactions sent by the Licensr address (nonce).
- Ethereum mainnet: transactions sent by the Licensr address (nonce).
- scripts/onchain_activity.config.json: schemas, addresses and extra transactions
  (ENS, Bloxchain, ERC-8004) that are checked by receipt before they are counted.

Writes:
- services/landing/content/onchain-activity.json  (data for the website counter)
- README.md block between <!-- onchain:start --> and <!-- onchain:end -->

Usage:
  python3 scripts/onchain_activity.py            # fetch, write JSON and README
  python3 scripts/onchain_activity.py --dry-run  # fetch and print, write nothing
  python3 scripts/onchain_activity.py --readme-only  # rebuild README from saved JSON
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG = ROOT / "scripts" / "onchain_activity.config.json"
OUT_JSON = ROOT / "services" / "landing" / "content" / "onchain-activity.json"
README = ROOT / "README.md"
START = "<!-- onchain:start -->"
END = "<!-- onchain:end -->"

ATTESTED_TOPIC = "0x8bf46bf4cfd674fa735a3d63ec1c9ad4153f033c290341f3a588b75685141b35"


class RpcError(RuntimeError):
    pass


def rpc(url: str, method: str, params: list, retries: int = 4):
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    last = None
    for attempt in range(retries):
        req = urllib.request.Request(
            url, data=body, headers={"content-type": "application/json", "user-agent": "licensr-onchain-activity"}
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.load(resp)
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last = exc
        else:
            if "error" not in data:
                return data["result"]
            last = RpcError(f"{method}: {data['error']}")
        time.sleep(1.5 * (attempt + 1))
    raise RpcError(f"{url} {method} failed: {last}")


def first_ok(urls: list[str], method: str, params: list):
    errors = []
    for url in urls:
        try:
            return url, rpc(url, method, params)
        except RpcError as exc:
            errors.append(str(exc))
    raise RpcError("; ".join(errors))


def iso(ts: int) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def block_time(urls: list[str], number_hex: str, cache: dict) -> int:
    if number_hex not in cache:
        _, block = first_ok(urls, "eth_getBlockByNumber", [number_hex, False])
        cache[number_hex] = int(block["timestamp"], 16)
    return cache[number_hex]


def fetch_eas(chain: dict, schemas: list[dict], cache: dict) -> list[dict]:
    """All EAS events whose indexed schema UID is one of ours."""
    urls = chain["rpc"]
    url, head_hex = first_ok(urls, "eth_blockNumber", [])
    head = int(head_hex, 16)
    start = int(chain["easFromBlock"])
    step = int(chain.get("logRange", 50000))
    by_uid = {s["uid"].lower(): s for s in schemas}
    events = []
    for lo in range(start, head + 1, step):
        hi = min(lo + step - 1, head)
        _, logs = first_ok(
            urls,
            "eth_getLogs",
            [{
                "address": chain["eas"],
                "fromBlock": hex(lo),
                "toBlock": hex(hi),
                "topics": [None, None, None, list(by_uid)],
            }],
        )
        for log in logs:
            schema = by_uid[log["topics"][3].lower()]
            kind = "attested" if log["topics"][0].lower() == ATTESTED_TOPIC else "revoked"
            events.append({
                "chain": chain["id"],
                "kind": kind,
                "schema": schema["name"],
                "action": schema["actions"][kind],
                "tx": log["transactionHash"],
                "uid": "0x" + log["data"][2:66] if len(log["data"]) >= 66 else None,
                "attester": "0x" + log["topics"][2][-40:],
                "recipient": "0x" + log["topics"][1][-40:],
                "block": int(log["blockNumber"], 16),
                "time": iso(block_time(urls, log["blockNumber"], cache)),
                "explorer": chain["explorerTx"].format(tx=log["transactionHash"]),
            })
        time.sleep(0.2)
    return events


def trusted_only(events: list[dict], licensr: str) -> list[dict]:
    """Schemas are public, so anyone can attest with them. Keep accreditations
    signed by Licensr and certificates signed by an issuer Licensr accredited."""
    licensr = licensr.lower()
    accredited = {licensr} | {
        e["recipient"].lower() for e in events
        if e["schema"] == "Issuer Accreditation" and e["attester"].lower() == licensr
    }
    kept = []
    for e in events:
        signer = e["attester"].lower()
        ok = signer == licensr if e["schema"] == "Issuer Accreditation" else signer in accredited
        if ok:
            kept.append(e)
        else:
            print(f"skip {e['tx']}: {e['schema']} signed by untrusted {signer}", file=sys.stderr)
    return kept


def fetch_extra(chains: dict, extra: list[dict], cache: dict) -> list[dict]:
    """Manually listed transactions, counted only with a successful receipt."""
    events = []
    for item in extra:
        chain = chains[item["chain"]]
        _, receipt = first_ok(chain["rpc"], "eth_getTransactionReceipt", [item["tx"]])
        if not receipt or receipt.get("status") != "0x1":
            print(f"skip {item['tx']}: no successful receipt", file=sys.stderr)
            continue
        events.append({
            "chain": item["chain"],
            "kind": item.get("kind", "tx"),
            "schema": None,
            "action": item["action"],
            "tx": item["tx"],
            "uid": None,
            "attester": receipt["from"],
            "recipient": None,
            "block": int(receipt["blockNumber"], 16),
            "time": iso(block_time(chain["rpc"], receipt["blockNumber"], cache)),
            "explorer": chain["explorerTx"].format(tx=item["tx"]),
        })
    return events


def collect(cfg: dict) -> dict:
    chains = {c["id"]: c for c in cfg["chains"]}
    events: list[dict] = []
    caches = {cid: {} for cid in chains}
    for chain in cfg["chains"]:
        if chain.get("eas"):
            events += trusted_only(fetch_eas(chain, cfg["schemas"], caches[chain["id"]]), cfg["licensrAddress"])
    for item in cfg.get("extraTransactions", []):
        events += fetch_extra(chains, [item], caches[item["chain"]])

    # Schema registrations are one-time Licensr transactions on Base.
    reg = [{"chain": s["chain"], "tx": s["registrationTx"], "action": f"Schema registered: {s['name']}", "kind": "schema"}
           for s in cfg["schemas"] if s.get("registrationTx")]
    events += fetch_extra(chains, reg, caches["base"])

    seen = set()
    unique = []
    for e in sorted(events, key=lambda e: (e["time"], e["tx"])):
        key = (e["chain"], e["tx"], e["action"], e["uid"])
        if key not in seen:
            seen.add(key)
            unique.append(e)

    sent = {}
    for chain in cfg["chains"]:
        _, nonce = first_ok(chain["rpc"], "eth_getTransactionCount", [cfg["licensrAddress"], "latest"])
        sent[chain["id"]] = int(nonce, 16)

    by_action: dict[str, int] = {}
    for e in unique:
        by_action[e["action"]] = by_action.get(e["action"], 0) + 1

    def count(kind: str, schema: str | None = None) -> int:
        return sum(1 for e in unique if e["kind"] == kind and (schema is None or e["schema"] == schema))

    return {
        "generatedAt": iso(int(time.time())),
        "licensrAddress": cfg["licensrAddress"],
        "totals": {
            "events": len(unique),
            "transactions": len({(e["chain"], e["tx"]) for e in unique}),
            "certificates": count("attested", "Agent Certificate"),
            "masterCertificates": count("attested", "Master Certificate"),
            "accreditations": count("attested", "Issuer Accreditation"),
            "revocations": count("revoked"),
            "sentByLicensr": sent,
        },
        "byAction": by_action,
        "lastEventAt": unique[-1]["time"] if unique else None,
        "events": list(reversed(unique)),
        "method": "Public RPC: EAS events for Licensr schemas on Base, receipts of listed transactions, nonce of the Licensr address. Built by scripts/onchain_activity.py.",
    }


def short(h: str) -> str:
    return f"{h[:8]}…{h[-6:]}"


def render_readme_block(data: dict) -> str:
    t = data["totals"]
    lines = [
        START,
        f"Данные из сети на {data['generatedAt'].replace('T', ' ').replace('Z', ' UTC')}. "
        "Собирает `python3 scripts/onchain_activity.py`.",
        "",
        "| Показатель | Значение |",
        "|---|---|",
        f"| Событий Licensr в сети | {t['events']} |",
        f"| Сертификатов агентов | {t['certificates']} |",
        f"| Master Certificate | {t['masterCertificates']} |",
        f"| Аккредитаций эмитентов | {t['accreditations']} |",
        f"| Отзывов | {t['revocations']} |",
    ]
    for chain, n in t["sentByLicensr"].items():
        lines.append(f"| Транзакций с адреса Licensr ({chain}) | {n} |")
    lines += ["", "| Когда (UTC) | Сеть | Действие | Транзакция |", "|---|---|---|---|"]
    for e in data["events"]:
        when = e["time"].replace("T", " ").replace("Z", "")[:16]
        lines.append(f"| {when} | {e['chain']} | {e['action']} | [{short(e['tx'])}]({e['explorer']}) |")
    lines.append(END)
    return "\n".join(lines)


def replace_block(text: str, block: str, anchor: str = "## Структура") -> str:
    if START in text and END in text:
        head, rest = text.split(START, 1)
        _, tail = rest.split(END, 1)
        return head + block + tail
    section = f"## Licensr в сети\n\n{block}\n\n"
    if anchor in text:
        return text.replace(anchor, section + anchor, 1)
    return text.rstrip() + "\n\n" + section


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--readme-only", action="store_true")
    args = ap.parse_args()

    if args.readme_only:
        data = json.loads(OUT_JSON.read_text())
    else:
        data = collect(json.loads(CONFIG.read_text()))
    block = render_readme_block(data)
    if args.dry_run:
        print(json.dumps(data["totals"], indent=2, ensure_ascii=False))
        print(block)
        return 0
    if not args.readme_only:
        OUT_JSON.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    README.write_text(replace_block(README.read_text(), block))
    print(f"events={data['totals']['events']} -> {OUT_JSON.relative_to(ROOT)}, README.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
