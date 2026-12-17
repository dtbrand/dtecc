#!/usr/bin/env python3
"""Read-only release manifest structural and checksum verifier.
Does not grant authorization, inspect runtime evidence quality or deploy.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path

GATES = {
    "architecture", "brand_ui", "commerce", "admin", "data_recovery",
    "security_privacy", "providers", "ai_automation", "quality", "operations",
}

def file_under(root: Path, value: object) -> Path:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("file reference missing")
    rel = Path(value)
    if rel.is_absolute():
        raise ValueError("file reference must be relative")
    path = (root / rel).resolve(strict=True)
    path.relative_to(root)
    if not path.is_file() or path.stat().st_size == 0:
        raise ValueError("file reference must name a nonempty file")
    return path

def digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def verify(manifest: dict, root: Path) -> list[str]:
    errors: list[str] = []
    if not isinstance(manifest, dict):
        return ["manifest must be a JSON object"]
    if manifest.get("environment") != "staging":
        errors.append("release preparation evidence must be identified as staging")
    commit = manifest.get("commit")
    if not isinstance(commit, str) or not commit.strip():
        errors.append("actual artifact commit is required")
    artifact = manifest.get("artifact")
    if not isinstance(artifact, dict):
        errors.append("artifact object required")
    else:
        try:
            path = file_under(root, artifact.get("path"))
            if digest(path) != artifact.get("sha256"):
                errors.append("artifact checksum mismatch")
        except (OSError, ValueError, RuntimeError) as exc:
            errors.append(f"artifact: {exc}")
    gates = manifest.get("gates")
    if not isinstance(gates, list):
        return errors + ["gates must be a list"]
    found: set[str] = set()
    for gate in gates:
        if (not isinstance(gate, dict) or not isinstance(gate.get("id"), str)
                or gate["id"] not in GATES):
            errors.append("unknown/malformed gate")
            continue
        key = gate["id"]
        if key in found:
            errors.append(f"{key}: duplicate gate")
            continue
        found.add(key)
        if gate.get("status") != "VERIFIED":
            errors.append(f"{key}: not verified; release preparation blocked")
        refs = gate.get("evidence_refs")
        if not isinstance(refs, list) or not refs:
            errors.append(f"{key}: evidence required")
        else:
            for ref in refs:
                try:
                    file_under(root, ref)
                except (OSError, ValueError, RuntimeError) as exc:
                    errors.append(f"{key}: {exc}")
    for missing in sorted(GATES - found):
        errors.append(f"{missing}: missing gate")
    if manifest.get("open_p0") != []:
        errors.append("open_p0 must be an empty reviewed list")
    for key in ("rollback_plan_ref", "owner_approval_record_ref"):
        try:
            file_under(root, manifest.get(key))
        except (OSError, ValueError, RuntimeError) as exc:
            errors.append(f"{key}: {exc}")
    return errors

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("evidence_root", type=Path)
    args = parser.parse_args()
    try:
        root = args.evidence_root.resolve(strict=True)
        if not root.is_dir():
            raise ValueError("evidence root must be a directory")
        manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
        errors = verify(manifest, root)
    except (OSError, ValueError) as exc:
        parser.exit(2, f"manifest error: {exc}\n")
    print(json.dumps({
        "structural_status": "BLOCKED" if errors else "STRUCTURE_VALID",
        "errors": errors,
        "warning": "Only manifest structure, evidence-file presence and artifact checksum checked. Runtime tests, approvals and release authorization require independent verification. No deployment executed.",
    }, indent=2))
    return 1 if errors else 0

if __name__ == "__main__":
    raise SystemExit(main())
