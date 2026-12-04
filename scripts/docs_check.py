#!/usr/bin/env python3
"""Validate Project OS documents (metadata schema v2); no network or third-party dependencies."""
import argparse
from datetime import date, datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit

STATUSES = {"draft", "review", "approved", "deprecated", "archived"}
KINDS = {"feature", "story", "decision", "adr", "release", "note", "journey", "reference"}
PREFIXES = {"feature": "FEAT", "story": "STORY", "decision": "DEC", "adr": "ADR",
            "release": "REL", "note": "NOTE", "journey": "JOURNEY", "reference": "DOC"}
REQUIRED = {"schema_version", "id", "project", "kind", "title", "status", "authored_by",
            "owner", "updated_at", "verified_at", "sources"}
SERVICE = {"wiki/index.md", "wiki/product/glossary.md", "wiki/architecture/development.md"}


def markdown_files(root):
    paths = list(root.glob("*.md"))
    for directory in ("wiki", "notes", ".claude", "internal", "public"):
        paths.extend((root / directory).rglob("*.md"))
    return sorted(p for p in paths if p.is_file() and not p.is_symlink())


def frontmatter(text):
    if not text.startswith("---\n"):
        raise ValueError("missing frontmatter")
    head, separator, _ = text[4:].partition("\n---\n")
    if not separator:
        raise ValueError("unterminated frontmatter")
    result = {}
    for line in head.splitlines():
        if not line.strip():
            continue
        key, colon, value = line.partition(":")
        if not colon or not re.fullmatch(r"[a-z][a-z0-9_]*", key):
            raise ValueError("expected one key: JSON-value per line")
        if key in result:
            raise ValueError("duplicate metadata field: " + key)
        try:
            result[key] = json.loads(value)
        except ValueError as exc:
            raise ValueError("invalid JSON-compatible value for " + key) from exc
    return result


def is_entity(path, root):
    rel = path.relative_to(root).as_posix()
    if rel.startswith("public/"):
        return path.name not in ("README.md", "_template.md")
    rel = rel.removeprefix("internal/")
    return (rel.startswith(("wiki/", "notes/")) and path.name != "README.md"
            and path.name != "_template.md" and rel not in SERVICE
            and not rel.startswith("wiki/processes/"))


def local_link_error(root, base, target):
    target = unquote(target.strip("<>"))
    if not target or "{{" in target or target.startswith("#"):
        return None
    parts = urlsplit(target)
    if parts.scheme or parts.netloc:
        return None  # external availability is deliberately not tested
    path = (base / parts.path).resolve()
    if not path.is_relative_to(root):
        return "link escapes repository: " + target
    if not path.exists():
        return "missing link target: " + target
    return None


def collect(root):
    docs, errors = [], []
    for p in markdown_files(root):
        if not is_entity(p, root):
            continue
        rel = p.relative_to(root).as_posix()
        try:
            metadata = frontmatter(p.read_text(encoding="utf-8"))
            docs.append({"path": rel, "metadata": metadata,
                         "content_hash": hashlib.sha256(p.read_bytes()).hexdigest()})
        except ValueError as exc:
            errors.append(f"{rel}: {exc}")
    return docs, errors


def validate(root, template=False):
    root = root.resolve()
    docs, errors = collect(root)
    warnings = []
    try:
        registry = frontmatter((root / "PROJECT-REGISTRY.md").read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        registry = {}
        errors.append("PROJECT-REGISTRY.md: " + str(exc))
    project = registry.get("project")
    if not isinstance(project, str) or not project:
        errors.append("registry: project is required")
    if registry.get("schema_version") != 2:
        errors.append("registry: schema_version must be 2")
    by_id = {}
    for doc in docs:
        m, path = doc["metadata"], doc["path"]
        def fail(message):
            errors.append(path + ": " + message)
        missing = REQUIRED - m.keys()
        if missing:
            fail("missing fields: " + ", ".join(sorted(missing)))
        for key in ("id", "project", "kind", "title", "status", "authored_by"):
            if not isinstance(m.get(key), str) or not m.get(key):
                fail(key + " must be a nonempty string")
        kind, ident = m.get("kind"), m.get("id")
        if isinstance(ident, str):
            if ident in by_id:
                fail("duplicate id: " + ident)
            by_id[ident] = doc
        if not isinstance(kind, str) or kind not in KINDS:
            fail("invalid kind")
            continue
        if not isinstance(ident, str) or not re.fullmatch(PREFIXES[kind] + r"-[0-9]+", ident):
            fail("id must use prefix " + PREFIXES[kind])
        if m.get("schema_version") != 2:
            fail("schema_version must be 2")
        if m.get("project") != project:
            fail("project must match registry")
        if not isinstance(m.get("status"), str) or m.get("status") not in STATUSES:
            fail("invalid document status")
        if m.get("authored_by") not in ("human", "agent", "import", "mixed"):
            fail("invalid authored_by")
        for key in ("updated_at", "verified_at"):
            value = m.get(key)
            if value is None and key == "verified_at":
                continue
            try:
                date.fromisoformat(value)
            except (TypeError, ValueError):
                fail(key + " must be YYYY-MM-DD")
        for key in ("sources", "related_ids", "feature_ids", "release_ids", "story_ids", "evidence", "linear_issues", "aliases"):
            if key in m and (not isinstance(m[key], list) or any(not isinstance(v, str) or not v for v in m[key])):
                fail(key + " must be a list of nonempty strings")
        if m.get("status") == "approved":
            for key in ("owner", "approved_by", "approval_ref"):
                if not isinstance(m.get(key), str) or not m[key].strip():
                    fail("approved requires " + key)
            if not m.get("sources"):
                fail("approved requires sources")
        elif not m.get("owner"):
            warnings.append(path + ": owner is not assigned")
        if kind == "story":
            features = m.get("feature_ids")
            if not isinstance(features, list):
                fail("story requires feature_ids")
            elif features:
                if m.get("primary_feature") not in features:
                    fail("primary_feature must belong to feature_ids")
            elif not isinstance(m.get("feature_exemption"), str) or not m["feature_exemption"].strip():
                fail("story without features requires feature_exemption")
            if not features and m.get("primary_feature") is not None:
                fail("story without features cannot have primary_feature")
            if m.get("delivery_status") not in ("backlog", "in_progress", "in_review", "done", "cancelled"):
                fail("invalid delivery_status")
            if m.get("linear_issues"):
                try:
                    stamp = datetime.fromisoformat(m.get("execution_synced_at"))
                    if stamp.tzinfo is None:
                        raise ValueError("timezone missing")
                except (TypeError, ValueError):
                    fail("Linear snapshot requires execution_synced_at with timezone")
        if kind == "feature":
            if m.get("lifecycle") not in ("proposed", "active", "deprecated", "retired"):
                fail("invalid lifecycle")
            if m.get("availability") not in ("unknown", "unreleased", "beta", "released", "disabled"):
                fail("invalid availability")
            if m.get("availability") in ("beta", "released") and not (m.get("verified_at") and m.get("environment") and m.get("release_ids")):
                fail("available feature requires verified_at, environment and release_ids")
        if kind in ("decision", "adr"):
            if m.get("decision_state") not in ("proposed", "accepted", "rejected", "superseded"):
                fail("invalid decision_state")
            if m.get("decision_state") == "accepted" and m.get("status") != "approved":
                fail("accepted decision requires approved document")
        if kind == "release":
            if m.get("release_state") not in ("planned", "deployed", "verified", "rolled_back"):
                fail("invalid release_state")
            if m.get("release_state") in ("deployed", "verified", "rolled_back"):
                for key in ("commit", "environment", "deployed_at"):
                    if not isinstance(m.get(key), str) or not m[key].strip():
                        fail("deployment requires " + key)
                try:
                    if datetime.fromisoformat(m.get("deployed_at")).tzinfo is None:
                        raise ValueError("timezone missing")
                except (TypeError, ValueError):
                    fail("deployed_at requires ISO timestamp with timezone")
            if m.get("release_state") == "verified" and not m.get("evidence"):
                fail("verified release requires evidence")
        for key in ("sources", "evidence"):
            if isinstance(m.get(key), list):
                for target in m[key]:
                    if isinstance(target, str):
                        error = local_link_error(root, root, target)
                        if error:
                            fail(error)
        if isinstance(m.get("approval_ref"), str):
            error = local_link_error(root, root, m["approval_ref"])
            if error:
                fail(error)

    for doc in docs:
        m, path = doc["metadata"], doc["path"]
        for field, expected in (("feature_ids", "feature"), ("release_ids", "release"), ("story_ids", "story"), ("related_ids", None)):
            values = m.get(field, [])
            if not isinstance(values, list):
                continue
            for ident in values:
                target = by_id.get(ident) if isinstance(ident, str) else None
                if not target or (expected and target["metadata"].get("kind") != expected):
                    errors.append(f"{path}: unresolved or wrong-kind {field}: {ident}")
        if m.get("kind") == "feature" and m.get("availability") in ("beta", "released"):
            refs = m.get("release_ids", [])
            releases = [by_id[x]["metadata"] for x in refs if isinstance(x, str) and x in by_id] if isinstance(refs, list) else []
            if not any(r.get("kind") == "release" and r.get("release_state") == "verified" and r.get("environment") == m.get("environment") and isinstance(r.get("feature_ids"), list) and m.get("id") in r["feature_ids"] for r in releases):
                errors.append(path + ": no verified release linking this feature in the same environment")
        supersedes = m.get("supersedes")
        if supersedes is not None:
            target = by_id.get(supersedes) if isinstance(supersedes, str) else None
            if m.get("kind") not in ("adr", "decision") or not target or target["metadata"].get("kind") not in ("adr", "decision"):
                errors.append(path + ": supersedes must reference a decision/ADR")
            elif m.get("decision_state") == "accepted" and target["metadata"].get("decision_state") != "superseded":
                errors.append(path + ": accepted replacement requires old decision_state superseded")
        seen = set()
        cursor = m.get("id")
        while isinstance(cursor, str) and cursor in by_id:
            if cursor in seen:
                errors.append(path + ": supersedes cycle")
                break
            seen.add(cursor)
            cursor = by_id[cursor]["metadata"].get("supersedes")

    for p in markdown_files(root):
        text = p.read_text(encoding="utf-8")
        rel = p.relative_to(root).as_posix()
        if not template and re.search(r"\{\{[A-Z_]+\}\}", text):
            errors.append(rel + ": unresolved project placeholder")
        body = re.sub(r"```.*?```", "", text, flags=re.S)
        body = re.sub(r"`[^`]*`", "", body)
        for target in re.findall(r"\[[^\]]*\]\(([^)]+)\)", body):
            error = local_link_error(root, p.parent, target)
            if error:
                errors.append(rel + ": " + error)
    public = root / "public"
    if public.exists():
        for p in public.rglob("*"):
            if p.is_symlink():
                errors.append(str(p.relative_to(root)) + ": public symlinks are forbidden")
        for p in public.rglob("*.md"):
            if p.is_symlink():
                continue
            text = p.read_text(encoding="utf-8")
            for target in re.findall(r"\[[^\]]*\]\(([^)]+)\)", text):
                parts = urlsplit(unquote(target.strip("<>")))
                if not parts.scheme and not parts.netloc and parts.path:
                    if not (p.parent / parts.path).resolve().is_relative_to(public.resolve()):
                        errors.append(str(p.relative_to(root)) + ": public link leaves public/: " + target)
        for doc in docs:
            if doc["path"].startswith("public/"):
                for field in ("sources", "evidence"):
                    for target in doc["metadata"].get(field, []):
                        if isinstance(target, str) and not urlsplit(target).scheme:
                            if not (root / unquote(target)).resolve().is_relative_to(public.resolve()):
                                errors.append(doc["path"] + ": public metadata references internal content")
    return {"ok": not errors, "documents": len(docs), "errors": errors, "warnings": warnings}


def catalog(root):
    docs, errors = collect(root)
    def git(*args):
        result = subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)
        return result.stdout.strip() if result.returncode == 0 else None
    backlinks = {}
    for doc in docs:
        m = doc["metadata"]
        if m.get("kind") == "story" and isinstance(m.get("feature_ids"), list):
            for feature in m["feature_ids"]:
                if isinstance(feature, str):
                    backlinks.setdefault(feature, []).append(m.get("id"))
    return {"schema_version": 2, "revision": git("rev-parse", "HEAD"),
            "branch": git("branch", "--show-current"),
            "dirty": bool(git("status", "--porcelain")),
            "documents": docs, "feature_stories": backlinks, "errors": errors}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["check", "catalog"])
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--template", action="store_true")
    args = parser.parse_args()
    result = validate(args.root, args.template) if args.command == "check" else catalog(args.root.resolve())
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 1 if result.get("errors") else 0


if __name__ == "__main__":
    sys.exit(main())
