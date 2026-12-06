import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))

import onchain_activity as oa  # noqa: E402

LICENSR = "0x05c15ea07def6a37c327a5a0c66cae62fc376cc0"
ISSUER = "0x766f3029d62c6d63c95814a425a533ff0bf48047"
STRANGER = "0x0000000000000000000000000000000000000bad"


def ev(schema, attester, recipient="0x1", kind="attested"):
    return {"schema": schema, "attester": attester, "recipient": recipient, "kind": kind, "tx": "0xabc"}


class TrustedOnlyTest(unittest.TestCase):
    def test_keeps_licensr_accreditation_and_accredited_issuer(self):
        events = [
            ev("Issuer Accreditation", LICENSR, recipient=ISSUER),
            ev("Agent Certificate", ISSUER),
            ev("Master Certificate", ISSUER),
        ]
        self.assertEqual(len(oa.trusted_only(events, LICENSR)), 3)

    def test_drops_foreign_signers(self):
        events = [
            ev("Issuer Accreditation", STRANGER, recipient=STRANGER),
            ev("Agent Certificate", STRANGER),
        ]
        self.assertEqual(oa.trusted_only(events, LICENSR), [])


class ReadmeBlockTest(unittest.TestCase):
    data = {
        "generatedAt": "2026-12-05T20:00:00Z",
        "totals": {"events": 1, "certificates": 1, "masterCertificates": 0, "accreditations": 0,
                   "revocations": 0, "sentByLicensr": {"base": 3}},
        "events": [{"time": "2026-12-05T19:00:00Z", "chain": "base", "action": "Agent certificate issued",
                    "tx": "0x" + "a" * 64, "explorer": "https://basescan.org/tx/0x" + "a" * 64}],
    }

    def test_inserts_section_before_anchor_then_replaces_in_place(self):
        text = "# T\n\n## Структура\n"
        once = oa.replace_block(text, oa.render_readme_block(self.data))
        self.assertIn("## Licensr в сети", once)
        self.assertLess(once.index(oa.START), once.index("## Структура"))
        self.data["totals"]["events"] = 2
        twice = oa.replace_block(once, oa.render_readme_block(self.data))
        self.assertEqual(twice.count(oa.START), 1)
        self.assertIn("| Событий Licensr в сети | 2 |", twice)


if __name__ == "__main__":
    unittest.main()
