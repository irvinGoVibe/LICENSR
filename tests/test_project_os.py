import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from docs_check import catalog, frontmatter, validate
from adopt_project_os import adopt


def save(root, path, metadata, body="# Test\n"):
    target = root / path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("---\n" + "\n".join(k + ": " + json.dumps(v) for k, v in metadata.items()) + "\n---\n\n" + body)
    return target


def record(kind, ident, **extra):
    result = dict(schema_version=2, id=ident, project="sample", kind=kind,
                  title="Example", status="draft", authored_by="agent", owner=None,
                  updated_at="2026-09-27", verified_at=None, sources=[])
    result.update(extra)
    return result


class KnowledgeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        save(self.root, "PROJECT-REGISTRY.md", dict(schema_version=2, project="sample"))

    def errors(self):
        return "\n".join(validate(self.root)["errors"])

    def feature(self, ident="FEAT-0001", **extra):
        data = record("feature", ident, lifecycle="proposed", availability="unknown", release_ids=[])
        data.update(extra)
        return save(self.root, "wiki/product/features/" + ident + ".md", data)

    def story(self, ident="STORY-0001", **extra):
        data = record("story", ident, feature_ids=["FEAT-0001"], primary_feature="FEAT-0001", delivery_status="backlog")
        data.update(extra)
        return save(self.root, "wiki/stories/" + ident + ".md", data)

    def test_template_passes_and_entity_templates_are_not_facts(self):
        for source in (ROOT / "internal/wiki").rglob("_template.md"):
            target = self.root / source.relative_to(ROOT)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(source.read_text())
        result = validate(self.root, template=True)
        self.assertEqual(result["errors"], [])
        self.assertEqual(result["documents"], 0)
        self.assertEqual(catalog(self.root)["documents"], [])

    def test_internal_entities_are_validated(self):
        save(self.root, "internal/wiki/product/features/broken.md", record("feature", "FEAT-0001"))
        self.assertIn("invalid lifecycle", self.errors())

    def test_glossary_requires_frontmatter_and_appears_in_catalog(self):
        path = "internal/wiki/product/glossary.md"
        target = self.root / path
        target.parent.mkdir(parents=True)
        target.write_text("# Glossary\n")
        self.assertIn(f"{path}: missing frontmatter", self.errors())

        metadata = record("reference", "DOC-0004", version="v6")
        save(self.root, path, metadata)
        self.assertEqual(self.errors(), "")
        entry, = catalog(self.root)["documents"]
        self.assertEqual(entry["path"], path)
        self.assertEqual(entry["metadata"], metadata)

    def test_public_links_cannot_reach_internal(self):
        (self.root / "internal").mkdir()
        (self.root / "internal/secret.md").write_text("private")
        (self.root / "public").mkdir()
        (self.root / "public/README.md").write_text("[private](../internal/secret.md)")
        self.assertIn("public link leaves public/", self.errors())

    def test_public_symlinks_are_rejected(self):
        (self.root / "public").mkdir()
        (self.root / "public/leak").symlink_to(self.root / "PROJECT-REGISTRY.md")
        self.assertIn("public symlinks are forbidden", self.errors())

    def test_many_to_many_is_derived_from_stories(self):
        self.feature()
        self.feature("FEAT-0002")
        self.story(feature_ids=["FEAT-0001", "FEAT-0002"])
        self.story("STORY-0002")
        self.assertEqual(self.errors(), "")
        links = catalog(self.root)["feature_stories"]
        self.assertEqual(links["FEAT-0001"], ["STORY-0001", "STORY-0002"])
        self.assertEqual(links["FEAT-0002"], ["STORY-0001"])

    def test_orphan_wrong_kind_primary_and_duplicate_are_rejected(self):
        self.feature()
        self.story(primary_feature="FEAT-9999", feature_ids=["STORY-0001", "FEAT-9999"])
        self.assertIn("wrong-kind", self.errors())
        self.story(primary_feature="FEAT-9999")
        self.assertIn("primary_feature", self.errors())
        save(self.root, "wiki/product/features/duplicate.md", record("feature", "FEAT-0001"))
        self.assertIn("duplicate id", self.errors())

    def test_maintenance_requires_reason(self):
        self.story(feature_ids=[], primary_feature=None)
        self.assertIn("feature_exemption", self.errors())
        self.story(feature_ids=[], primary_feature=None, feature_exemption="CI maintenance")
        self.assertEqual(self.errors(), "")

    def test_approval_and_delivery_are_separate(self):
        self.feature(status="approved")
        self.assertIn("approved requires", self.errors())
        self.feature()
        self.story(delivery_status="done")
        self.assertEqual(self.errors(), "")
        self.feature(availability="released")
        self.assertIn("available feature requires", self.errors())

    def test_verified_release_must_match_feature_and_environment(self):
        self.feature(availability="released", environment="production", verified_at="2026-09-27", release_ids=["REL-0001"])
        release = record("release", "REL-0001", release_state="verified", environment="staging", commit="abc123",
                         deployed_at="2026-09-27T10:00:00+00:00", feature_ids=["FEAT-0001"], evidence=["https://example.com/check"])
        save(self.root, "wiki/releases/release.md", release)
        self.assertIn("same environment", self.errors())
        release["environment"] = "production"
        save(self.root, "wiki/releases/release.md", release)
        self.assertEqual(self.errors(), "")
        release["feature_ids"] = None
        save(self.root, "wiki/releases/release.md", release)
        self.assertIn("list", self.errors())  # malformed metadata must not crash

    def test_accepted_decision_and_cycles(self):
        a = record("adr", "ADR-0001", decision_state="accepted", supersedes="ADR-0002")
        b = record("adr", "ADR-0002", decision_state="superseded", supersedes="ADR-0001")
        save(self.root, "wiki/decisions/a.md", a)
        save(self.root, "wiki/decisions/b.md", b)
        self.assertIn("accepted decision requires", self.errors())
        self.assertIn("supersedes cycle", self.errors())

    def test_linear_snapshot_requires_timestamp_with_timezone(self):
        self.feature()
        self.story(linear_issues=["https://linear.app/example/issue/A-1"])
        self.assertIn("execution_synced_at", self.errors())
        self.story(linear_issues=["https://linear.app/example/issue/A-1"], execution_synced_at="2026-09-27T10:00:00+00:00")
        self.assertEqual(self.errors(), "")

    def test_missing_links_and_escaping_sources(self):
        self.feature(sources=["../../outside.md"])
        (self.root / "README.md").write_text("[Missing](wiki/nope.md)\n")
        self.assertIn("escapes repository", self.errors())
        self.assertIn("missing link target", self.errors())

    def test_strict_mode_detects_unfilled_project(self):
        (self.root / "README.md").write_text("{{PROJECT_NAME}}")
        self.assertIn("unresolved project placeholder", self.errors())
        self.assertTrue(validate(self.root, template=True)["ok"])

    def test_duplicate_metadata_is_rejected(self):
        with self.assertRaises(ValueError):
            frontmatter('---\nid: "A"\nid: "B"\n---\n')


class AdoptionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.source = self.base / "template"
        self.target = self.base / "target"
        self.source.mkdir()
        self.target.mkdir()
        (self.source / "AGENTS.md").write_text("New rules")
        (self.source / "STATE.md").write_text("Unknown")
        (self.source / "project-os-manifest.json").write_text(json.dumps({"files": ["AGENTS.md", "STATE.md"]}))

    def test_v3_proposals_do_not_overwrite_v2_proposals(self):
        manifest = self.source / "project-os-manifest.json"
        data = json.loads(manifest.read_text())
        data["standard_version"] = 3
        manifest.write_text(json.dumps(data))
        (self.target / "AGENTS.md").write_text("Existing policy")
        old = self.target / ".project-os/proposals/v2/AGENTS.md"
        old.parent.mkdir(parents=True)
        old.write_text("Pending v2 user edit")
        adopt(self.source, self.target, apply=True)
        self.assertEqual(old.read_text(), "Pending v2 user edit")
        self.assertEqual((self.target / "AGENTS.md").read_text(), "Existing policy")
        self.assertEqual((self.target / ".project-os/proposals/v3/AGENTS.md").read_text(), "New rules")
        result = adopt(self.source, self.target, apply=True)
        self.assertEqual([item["action"] for item in result["operations"]], ["proposal_exists", "unchanged"])

    def test_invalid_standard_version_is_rejected_before_writing(self):
        manifest = self.source / "project-os-manifest.json"
        data = json.loads(manifest.read_text())
        for version in ("../outside", True, 1, None):
            data["standard_version"] = version
            manifest.write_text(json.dumps(data))
            with self.subTest(version=version), self.assertRaises(ValueError):
                adopt(self.source, self.target, apply=True)
            self.assertEqual(list(self.target.iterdir()), [])

    def test_dry_run_does_not_write(self):
        result = adopt(self.source, self.target)
        self.assertFalse(result["applied"])
        self.assertEqual(list(self.target.iterdir()), [])

    def test_existing_rules_survive_and_repeat_is_idempotent(self):
        (self.target / "AGENTS.md").write_text("Existing policy")
        adopt(self.source, self.target, apply=True)
        self.assertEqual((self.target / "AGENTS.md").read_text(), "Existing policy")
        self.assertEqual((self.target / ".project-os/proposals/v2/AGENTS.md").read_text(), "New rules")
        result = adopt(self.source, self.target, apply=True)
        self.assertEqual([x["action"] for x in result["operations"]], ["proposal_exists", "unchanged"])

    def test_symlink_and_traversal_are_rejected_before_writes(self):
        (self.target / "AGENTS.md").symlink_to(self.source / "AGENTS.md")
        with self.assertRaises(ValueError):
            adopt(self.source, self.target, apply=True)
        self.assertFalse((self.target / "STATE.md").exists())
        (self.source / "project-os-manifest.json").write_text(json.dumps({"files": ["../outside"]}))
        with self.assertRaises(ValueError):
            adopt(self.source, self.target)

    def test_different_existing_proposal_is_preserved(self):
        (self.target / "AGENTS.md").write_text("Existing")
        p = self.target / ".project-os/proposals/v2/AGENTS.md"
        p.parent.mkdir(parents=True)
        p.write_text("Pending user edit")
        with self.assertRaises(ValueError):
            adopt(self.source, self.target, apply=True)
        self.assertEqual(p.read_text(), "Pending user edit")
        self.assertFalse((self.target / "STATE.md").exists())


if __name__ == "__main__":
    unittest.main()
