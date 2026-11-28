#!/usr/bin/env python3
"""Interactive SQLite practice shell for the German Law Vault database.

Usage:
    python scripts/sql_practice.py                # read-only (default)
    python scripts/sql_practice.py --write         # allow writes
    python scripts/sql_practice.py --db path.db
    python scripts/sql_practice.py --file query.sql

Meta commands (prefix with '.'):
    .tables [pattern]     list tables
    .schema [table]       show CREATE statement
    .indexes [table]      list indexes
    .columns table        show columns
    .mode table|csv|json   output format (default: table)
    .timer on|off         show execution time
    .read file.sql        execute a SQL file
    .history              show recent statements
    .help                 show this help
    .quit / .exit         exit

SQL statements: type them; end with ';' to execute. Multi-line supported.
Statements without ';' (single line) also execute on Enter if complete.
"""
import argparse
import os
import re
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DB = ROOT / "data" / "german-law.db"


def connect(db_path, write=False):
    if write:
        conn = sqlite3.connect(str(db_path), timeout=30)
    else:
        uri = f"file:{db_path}?mode=ro"
        conn = sqlite3.connect(uri, uri=True, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


def fmt_table(rows, headers):
    if not rows:
        return "(no rows)"
    # convert to strings
    data = [[("" if v is None else str(v)) for v in row] for row in rows]
    widths = [len(h) for h in headers]
    for r in data:
        for i, v in enumerate(r):
            widths[i] = max(widths[i], len(v))
    # cap column width
    cap = 60
    widths = [min(w, cap) for w in widths]
    def trunc(s, w):
        return s if len(s) <= w else s[: w - 1] + "…"
    sep = "+-" + "-+-".join("-" * w for w in widths) + "-+"
    out = [sep]
    out.append("| " + " | ".join(h.ljust(w) for h, w in zip(headers, widths)) + " |")
    out.append(sep)
    for r in data:
        out.append("| " + " | ".join(trunc(v, w).ljust(w) for v, w in zip(r, widths)) + " |")
    out.append(sep)
    return "\n".join(out)


def fmt_csv(rows, headers):
    import csv, io
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(headers)
    for r in rows:
        w.writerow(r)
    return buf.getvalue().rstrip("\n")


def fmt_json(rows, headers):
    import json
    objs = [dict(zip(headers, r)) for r in rows]
    return json.dumps(objs, ensure_ascii=False, indent=2, default=str)


class Repl:
    def __init__(self, conn, mode="table", timer=False):
        self.conn = conn
        self.mode = mode
        self.timer = timer
        self.history = []

    def run_sql(self, sql):
        sql = sql.strip()
        if not sql:
            return
        self.history.append(sql)
        t0 = time.time()
        try:
            cur = self.conn.execute(sql)
        except Exception as e:
            print(f"ERROR: {e}")
            return
        elapsed = time.time() - t0
        # determine if result set
        if cur.description is None:
            # write statement
            try:
                self.conn.commit()
            except Exception:
                pass
            print(f"OK — {cur.rowcount} row(s) affected")
        else:
            headers = [d[0] for d in cur.description]
            rows = cur.fetchall()
            if self.mode == "table":
                print(fmt_table(rows, headers))
            elif self.mode == "csv":
                print(fmt_csv(rows, headers))
            elif self.mode == "json":
                print(fmt_json(rows, headers))
            print(f"({len(rows)} row(s))")
        if self.timer:
            print(f"time: {elapsed*1000:.2f} ms")

    def meta(self, line):
        parts = line.split()
        cmd = parts[0].lower()
        arg = " ".join(parts[1:]) if len(parts) > 1 else ""
        if cmd in (".quit", ".exit", ".q"):
            return "quit"
        if cmd == ".help":
            print(__doc__)
            return
        if cmd == ".tables":
            pat = arg or "%"
            q = ("SELECT name FROM sqlite_master WHERE type='table' "
                 "AND name LIKE ? ORDER BY name")
            rows = self.conn.execute(q, (pat,)).fetchall()
            print(" ".join(r[0] for r in rows))
            return
        if cmd == ".schema":
            if arg:
                r = self.conn.execute(
                    "SELECT sql FROM sqlite_master WHERE name=?", (arg,)).fetchone()
                print(r[0] if r else f"not found: {arg}")
            else:
                for r in self.conn.execute(
                        "SELECT sql FROM sqlite_master WHERE type IN ('table','view','trigger') "
                        "AND sql IS NOT NULL ORDER BY type,name"):
                    print(r[0] + ";\n")
            return
        if cmd == ".indexes":
            if arg:
                for r in self.conn.execute(f"PRAGMA index_list({arg})"):
                    print(dict(r))
            else:
                for r in self.conn.execute(
                        "SELECT name,tbl_name FROM sqlite_master WHERE type='index' ORDER BY name"):
                    print(r[0], r[1])
            return
        if cmd == ".columns":
            if not arg:
                print("usage: .columns TABLE")
                return
            for r in self.conn.execute(f"PRAGMA table_info({arg})"):
                print(f"{r['cid']:>2} {r['name']:<30} {r['type']:<12} notnull={r['notnull']} pk={r['pk']}")
            return
        if cmd == ".mode":
            if arg in ("table", "csv", "json"):
                self.mode = arg
                print(f"mode = {self.mode}")
            else:
                print("usage: .mode table|csv|json")
            return
        if cmd == ".timer":
            self.timer = (arg == "on")
            print(f"timer = {self.timer}")
            return
        if cmd == ".read":
            if not arg:
                print("usage: .read file.sql")
                return
            p = Path(arg)
            if not p.is_absolute():
                p = ROOT / p
            text = p.read_text(encoding="utf-8")
            # split by semicolon naively
            for stmt in text.split(";"):
                if stmt.strip():
                    self.run_sql(stmt + ";")
            return
        if cmd == ".history":
            for i, s in enumerate(self.history[-20:], 1):
                print(f"{i}: {s}")
            return
        print(f"unknown command: {cmd}  (try .help)")

    def loop(self):
        print("Germa SQL practice shell. Type .help for commands, .quit to exit.")
        print(f"DB: {self.conn.execute('PRAGMA database_list').fetchone()[2]}")
        buf = ""
        while True:
            try:
                prompt = "sql> " if not buf else "   > "
                line = input(prompt)
            except (EOFError, KeyboardInterrupt):
                print()
                break
            stripped = line.strip()
            if not buf and stripped.startswith("."):
                res = self.meta(stripped)
                if res == "quit":
                    break
                continue
            buf += line + "\n"
            # execute when statement ends with semicolon
            if ";" in line:
                self.run_sql(buf)
                buf = ""
            # also execute single-line statements without trailing semicolon if not multi
            # (handled: if no semicolon, keep buffering; user can enter blank line to force)
            if stripped == "" and buf.strip() and ";" not in buf:
                self.run_sql(buf)
                buf = ""
        if buf.strip():
            self.run_sql(buf)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", default=str(DEFAULT_DB))
    ap.add_argument("--write", action="store_true", help="allow write statements")
    ap.add_argument("--file", help="execute a SQL file then exit")
    ap.add_argument("--mode", default="table", choices=["table", "csv", "json"])
    args = ap.parse_args()

    db_path = Path(args.db)
    if not db_path.exists():
        print(f"DB not found: {db_path}")
        sys.exit(1)

    conn = connect(db_path, write=args.write)
    repl = Repl(conn, mode=args.mode, timer=False)

    if args.file:
        p = Path(args.file)
        text = p.read_text(encoding="utf-8")
        for stmt in text.split(";"):
            if stmt.strip():
                repl.run_sql(stmt + ";")
        conn.close()
        return

    try:
        repl.loop()
    finally:
        conn.close()


if __name__ == "__main__":
    main()
