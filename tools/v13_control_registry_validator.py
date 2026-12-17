#!/usr/bin/env python3
"""Validate a V13 evidence CSV. Structural check only; not runtime QA."""
import argparse
import csv
import json
from collections import Counter
from pathlib import Path

FIELDS = {
    "control_id", "screen_id", "route", "role", "expected_effect",
    "status", "test_ids", "evidence_ref", "reason",
}
STATUSES = {
    "DISCOVERED", "REPRODUCED", "FIXED_UNVERIFIED", "VERIFIED",
    "NOT_APPLICABLE_WITH_REASON", "BLOCKED", "DEFERRED_APPROVED",
}
REASON_REQUIRED = {
    "NOT_APPLICABLE_WITH_REASON", "BLOCKED", "DEFERRED_APPROVED",
}

def validate(csv_path: Path, evidence_root: Path) -> tuple[dict, list[str]]:
    errors: list[str] = []
    seen: set[str] = set()
    counts: Counter[str] = Counter()
    root = evidence_root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError("evidence root must be a directory")
    with csv_path.open("r", newline="", encoding="utf-8-sig") as handle:
        rows = csv.DictReader(handle)
        if not rows.fieldnames or not FIELDS.issubset(rows.fieldnames):
            missing = sorted(FIELDS - set(rows.fieldnames or []))
            return {}, [f"Missing CSV columns: {', '.join(missing)}"]
        for line, row in enumerate(rows, 2):
            if None in row or any(row.get(field) is None for field in FIELDS):
                errors.append(f"line {line}: malformed CSV row")
                continue
            values = {field: row[field].strip() for field in FIELDS}
            cid = values["control_id"]
            status = values["status"]
            if not cid or cid in seen:
                errors.append(f"line {line}: empty or duplicate control_id")
                continue
            seen.add(cid)
            if status not in STATUSES:
                errors.append(f"{cid}: invalid status {status!r}")
                continue
            errors_before_row = len(errors)
            for field in ("screen_id", "route", "role", "expected_effect"):
                if not values[field]:
                    errors.append(f"{cid}: missing {field}")
            if status in REASON_REQUIRED and not values["reason"]:
                errors.append(f"{cid}: reason required for {status}")
            if status == "VERIFIED":
                if not values["test_ids"]:
                    errors.append(f"{cid}: verified row lacks test IDs")
                reference = Path(values["evidence_ref"])
                if not values["evidence_ref"] or reference.is_absolute():
                    errors.append(f"{cid}: evidence_ref must be relative")
                else:
                    try:
                        actual = (root / reference).resolve(strict=True)
                        actual.relative_to(root)
                        if not actual.is_file() or actual.stat().st_size == 0:
                            errors.append(f"{cid}: evidence reference is not a nonempty file")
                    except (OSError, ValueError, RuntimeError):
                        errors.append(f"{cid}: missing or out-of-scope evidence")
            if len(errors) == errors_before_row:
                counts[status] += 1
    total = sum(counts.values())
    excluded = counts["NOT_APPLICABLE_WITH_REASON"]
    applicable = total - excluded
    verified = counts["VERIFIED"]
    if not total:
        errors.append("no valid discovered control rows; coverage cannot be established")
    result = {
        "valid_rows": total,
        "not_applicable": excluded,
        "applicable": applicable,
        "verified_structural": verified,
        "coverage_percent": round(100 * verified / applicable, 2) if applicable else None,
        "status_counts": dict(sorted(counts.items())),
        "validation_errors": len(errors),
        "warning": "Structural evidence check only; not runtime or release proof.",
    }
    return result, errors

def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("registry", type=Path)
    parser.add_argument("evidence_root", type=Path)
    args = parser.parse_args()
    try:
        result, errors = validate(args.registry, args.evidence_root)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(2, f"Registry validation failed: {error}\n")
    print(json.dumps({"summary": result, "errors": errors}, indent=2))
    return 1 if errors else 0

if __name__ == "__main__":
    raise SystemExit(main())
