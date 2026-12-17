#!/usr/bin/env python3
"""Synthetic SQLite reference for all-or-none stock holds and idempotency.
Not DT Brand production code, schema, or actual runtime verification.
"""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import sqlite3
import threading

class Conflict(Exception):
    pass

def connect(path):
    cx = sqlite3.connect(path, timeout=10, isolation_level=None)
    cx.execute("PRAGMA foreign_keys = ON")
    return cx

def initialize(path):
    with closing(connect(path)) as cx:
        cx.executescript("""
        CREATE TABLE stock (
          sku TEXT PRIMARY KEY, available INTEGER NOT NULL CHECK (available >= 0)
        );
        CREATE TABLE holds (
          hold_id INTEGER PRIMARY KEY, actor TEXT NOT NULL, request_key TEXT NOT NULL,
          payload TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('held', 'released')),
          UNIQUE(actor, request_key)
        );
        CREATE TABLE hold_lines (
          hold_id INTEGER NOT NULL REFERENCES holds(hold_id),
          sku TEXT NOT NULL REFERENCES stock(sku), qty INTEGER NOT NULL CHECK(qty > 0),
          PRIMARY KEY(hold_id, sku)
        );
        """)
        cx.executemany("INSERT INTO stock VALUES (?, ?)", [
            ("DEMO-R-X", 4), ("DEMO-R-XXL", 3), ("DEMO-G-S", 6),
            ("DEMO-G-X", 1), ("DEMO-G-XXL", 8),
        ])

def reserve(path, actor, key, components):
    # Caller supplies synthetic *already validated* components.
    # Real app must derive mode/role/assortment and price server-side.
    if not actor or not key or not components or any(
        not isinstance(s, str) or not s or type(n) is not int or n <= 0
        for s, n in components.items()
    ):
        raise ValueError("invalid synthetic request")
    payload = json.dumps(sorted(components.items()), separators=(",", ":"))
    cx = connect(path)
    try:
        cx.execute("BEGIN IMMEDIATE")
        existing = cx.execute(
            "SELECT hold_id, payload, state FROM holds WHERE actor=? AND request_key=?",
            (actor, key),
        ).fetchone()
        if existing:
            if existing[1] != payload:
                raise Conflict("same key with changed payload")
            cx.commit()
            return existing[0], existing[2]
        # Every successful compare-and-write is rolled back if any component fails.
        for sku, qty in sorted(components.items()):
            changed = cx.execute(
                "UPDATE stock SET available=available-? WHERE sku=? AND available>=?",
                (qty, sku, qty),
            ).rowcount
            if changed != 1:
                raise Conflict("insufficient or missing component")
        hold_id = cx.execute(
            "INSERT INTO holds(actor, request_key, payload, state) VALUES (?, ?, ?, 'held')",
            (actor, key, payload),
        ).lastrowid
        cx.executemany(
            "INSERT INTO hold_lines(hold_id, sku, qty) VALUES (?, ?, ?)",
            [(hold_id, sku, qty) for sku, qty in sorted(components.items())],
        )
        cx.commit()
        return hold_id, "held"
    except BaseException:
        if cx.in_transaction:
            cx.rollback()
        raise
    finally:
        cx.close()

def release(path, actor, hold_id):
    cx = connect(path)
    try:
        cx.execute("BEGIN IMMEDIATE")
        row = cx.execute(
            "SELECT state FROM holds WHERE hold_id=? AND actor=?", (hold_id, actor)
        ).fetchone()
        if row is None:
            raise Conflict("hold not owned by actor")
        if row[0] == "released":
            cx.commit()
            return False
        updated = cx.execute(
            "UPDATE holds SET state='released' WHERE hold_id=? AND state='held'",
            (hold_id,),
        ).rowcount
        if updated != 1:
            raise Conflict("hold state changed")
        for sku, qty in cx.execute(
            "SELECT sku, qty FROM hold_lines WHERE hold_id=?", (hold_id,)
        ):
            cx.execute("UPDATE stock SET available=available+? WHERE sku=?", (qty, sku))
        cx.commit()
        return True
    except BaseException:
        if cx.in_transaction:
            cx.rollback()
        raise
    finally:
        cx.close()

def snapshot(path):
    with closing(connect(path)) as cx:
        return dict(cx.execute("SELECT sku, available FROM stock ORDER BY sku"))

def require_conflict(call):
    try:
        call()
    except Conflict:
        return
    raise AssertionError("expected conflict")

def main():
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "synthetic.sqlite"
        initialize(path)
        original = snapshot(path)
        mcq = {sku: 1 for sku in original}
        # All-or-none rollback even when another component was updated first.
        require_conflict(lambda: reserve(path, "fixture-A", "impossible",
                                         {sku: 2 for sku in original}))
        assert snapshot(path) == original
        barrier = threading.Barrier(2)
        def contender(actor, key, items):
            barrier.wait(timeout=5)
            try:
                return actor, key, items, reserve(path, actor, key, items)
            except Conflict:
                return actor, key, items, None
        with ThreadPoolExecutor(max_workers=2) as pool:
            a = pool.submit(contender, "fixture-A", "set-order", mcq)
            b = pool.submit(contender, "fixture-B", "single-order", {"DEMO-G-X": 1})
            results = [a.result(timeout=15), b.result(timeout=15)]
        successes = [r for r in results if r[3] is not None]
        assert len(successes) == 1
        actor, key, items, first = successes[0]
        hold_id, state = first
        assert state == "held"
        expected = {sku: n - items.get(sku, 0) for sku, n in original.items()}
        assert snapshot(path) == expected and min(expected.values()) >= 0
        assert reserve(path, actor, key, items) == first
        assert snapshot(path) == expected
        # Reuse same key for changed payload must not create a second hold.
        require_conflict(lambda: reserve(path, actor, key, {"DEMO-G-X": 2}))
        require_conflict(lambda: release(path, "fixture-unrelated", hold_id))
        assert snapshot(path) == expected
        assert release(path, actor, hold_id) is True
        assert release(path, actor, hold_id) is False
        assert reserve(path, actor, key, items) == (hold_id, "released")
        assert snapshot(path) == original
        print("Synthetic all-or-none stock, race, idempotency, ownership and exact-once release checks passed.")

if __name__ == "__main__":
    main()
