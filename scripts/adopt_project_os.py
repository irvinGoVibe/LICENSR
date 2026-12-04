#!/usr/bin/env python3
"""Stage Project OS files without replacing existing files. Dry-run by default."""
import argparse
import hashlib
import json
from pathlib import Path
import sys


def safe_path(root, relative):
    rel = Path(relative)
    if rel.is_absolute() or ".." in rel.parts or not rel.parts:
        raise ValueError("unsafe manifest path: " + relative)
    candidate = root / rel
    for part in (candidate, *candidate.parents):
        if part == root:
            break
        if part.is_symlink():
            raise ValueError("refusing symlink: " + str(part))
        if part != candidate and part.exists() and not part.is_dir():
            raise ValueError("parent is not a directory: " + str(part))
    return candidate


def plan(template, target):
    template, target = template.resolve(), target.resolve()
    if not target.is_dir():
        raise ValueError("target must be an existing directory")
    if template == target or target.is_relative_to(template) or template.is_relative_to(target):
        raise ValueError("template and target must be separate directories")
    manifest = json.loads((template / "project-os-manifest.json").read_text())
    if not isinstance(manifest.get("files"), list) or any(not isinstance(x, str) for x in manifest["files"]):
        raise ValueError("manifest files must be a list of paths")
    if len(set(manifest["files"])) != len(manifest["files"]):
        raise ValueError("manifest contains duplicate paths")
    version = manifest.get("standard_version", 2)
    if type(version) is not int or version < 2:
        raise ValueError("standard_version must be an integer >= 2")
    operations = []
    for relative in manifest["files"]:
        source = safe_path(template, relative)
        if not source.is_file():
            raise ValueError("missing template file: " + relative)
        content = source.read_bytes()
        destination = safe_path(target, relative)
        if destination.exists() and not destination.is_file():
            raise ValueError("file/directory conflict: " + relative)
        action = "copy_missing"
        if destination.exists():
            if destination.read_bytes() == content:
                action = "unchanged"
            else:
                action = "propose"
                destination = safe_path(target, f".project-os/proposals/v{version}/" + relative)
                if destination.exists():
                    if not destination.is_file() or destination.read_bytes() != content:
                        raise ValueError("different proposal already exists: " + str(destination))
                    action = "proposal_exists"
        operations.append({"source": relative, "destination": destination.relative_to(target).as_posix(),
                           "action": action, "sha256": hashlib.sha256(content).hexdigest()})
    return operations


def adopt(template, target, apply=False):
    template, target = template.resolve(), target.resolve()
    operations = plan(template, target)  # validate everything before writing anything
    if apply:
        for item in operations:
            if item["action"] not in ("copy_missing", "propose"):
                continue
            content = safe_path(template, item["source"]).read_bytes()
            if hashlib.sha256(content).hexdigest() != item["sha256"]:
                raise ValueError("template changed since plan; inspect partial report before retry")
            destination = safe_path(target, item["destination"])
            destination.parent.mkdir(parents=True, exist_ok=True)
            with destination.open("xb") as output:  # refuses race-time overwrite
                output.write(content)
    return {"applied": apply, "target": str(target), "operations": operations,
            "note": "Staged files only. Resolve proposals, fill project values and validate before adoption."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--template", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--target", type=Path, required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(adopt(args.template, args.target, args.apply), ensure_ascii=False, indent=2))
    except (OSError, ValueError, KeyError) as exc:
        print(json.dumps({"error": str(exc), "note": "No rollback attempted; inspect target before retry."}))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
