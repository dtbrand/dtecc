#!/usr/bin/env python3
"""V14 dependency planner: read-only task validation and readiness report."""
from __future__ import annotations
import argparse
import csv
import json
from collections import Counter
from pathlib import Path

PRIORITIES = {"P0": 0, "P1": 1, "P2": 2}
STATES = {"TODO", "IN_PROGRESS", "BLOCKED", "VERIFIED", "DEFERRED_APPROVED", "NOT_APPLICABLE"}
DONE = {"VERIFIED", "NOT_APPLICABLE"}
REQUIRED = {"id", "priority", "dependencies", "status", "title"}

def read_tasks(path: Path) -> dict[str, dict]:
    tasks: dict[str, dict] = {}
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not REQUIRED.issubset(reader.fieldnames or []):
            raise ValueError(f"missing columns: {sorted(REQUIRED - set(reader.fieldnames or []))}")
        for index, row in enumerate(reader, 2):
            if None in row or any(row.get(f) is None for f in REQUIRED):
                raise ValueError(f"malformed row {index}")
            key = row["id"].strip()
            if not key or key in tasks:
                raise ValueError(f"duplicate or empty task id on row {index}")
            priority = row["priority"].strip()
            status = row["status"].strip()
            title = row["title"].strip()
            if priority not in PRIORITIES or status not in STATES or not title:
                raise ValueError(f"{key}: invalid priority/status/title")
            deps = [v.strip() for v in row["dependencies"].split(";") if v.strip()]
            if key in deps or len(deps) != len(set(deps)):
                raise ValueError(f"{key}: self or duplicate dependency")
            evidence = (row.get("evidence_ref") or "").strip()
            reason = (row.get("reason") or "").strip()
            if status == "VERIFIED" and not evidence:
                raise ValueError(f"{key}: VERIFIED requires evidence reference")
            if status in {"BLOCKED", "DEFERRED_APPROVED", "NOT_APPLICABLE"} and not reason:
                raise ValueError(f"{key}: {status} requires reason")
            tasks[key] = dict(id=key, priority=priority, status=status,
                              title=title, dependencies=deps, evidence_ref=evidence,
                              reason=reason)
    if not tasks:
        raise ValueError("task board has no rows")
    for key, task in tasks.items():
        unknown = set(task["dependencies"]) - tasks.keys()
        if unknown:
            raise ValueError(f"{key}: missing dependencies {sorted(unknown)}")
    visiting, visited = set(), set()
    def visit(key: str) -> None:
        if key in visiting:
            raise ValueError(f"dependency cycle at {key}")
        if key in visited:
            return
        visiting.add(key)
        for dep in tasks[key]["dependencies"]:
            visit(dep)
        visiting.remove(key)
        visited.add(key)
    for key in tasks:
        visit(key)
    for key, task in tasks.items():
        if task["status"] == "VERIFIED":
            unmet = [d for d in task["dependencies"] if tasks[d]["status"] not in DONE]
            if unmet:
                raise ValueError(f"{key}: verified before dependencies {unmet}")
    return tasks

def report(tasks: dict[str, dict]) -> dict:
    ordered = sorted(tasks.values(), key=lambda t: (PRIORITIES[t["priority"]], t["id"]))
    ready, waiting, blocked, deferred, active = [], [], [], [], []
    for task in ordered:
        pending = [d for d in task["dependencies"] if tasks[d]["status"] not in DONE]
        row = dict(id=task["id"], priority=task["priority"], title=task["title"])
        if task["status"] == "TODO":
            (waiting if pending else ready).append(dict(row, unmet_dependencies=pending))
        elif task["status"] == "BLOCKED":
            blocked.append(dict(row, reason=task["reason"]))
        elif task["status"] in {"DEFERRED_APPROVED", "NOT_APPLICABLE"}:
            deferred.append(dict(row, status=task["status"], reason=task["reason"]))
        elif task["status"] == "IN_PROGRESS":
            active.append(dict(row, unmet_dependencies=pending))
    counts = Counter(t["status"] for t in tasks.values())
    return {
        "task_count": len(tasks),
        "counts": dict(sorted(counts.items())),
        "ready": ready, "waiting": waiting, "active": active,
        "blocked": blocked, "deferred_or_not_applicable": deferred,
        "unverified_p0": [t["id"] for t in ordered
                          if t["priority"] == "P0" and t["status"] != "VERIFIED"],
        "note": "Planner validates structure and status references only. Runtime evidence and owner approvals remain independent requirements.",
    }

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan_csv", type=Path)
    args = parser.parse_args()
    try:
        tasks = read_tasks(args.plan_csv)
        print(json.dumps(report(tasks), indent=2))
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(2, f"Invalid task board: {error}\n")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
