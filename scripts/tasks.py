#!/usr/bin/env python3
"""Token-cheap tracker over TASKS.md, so agents never read the whole file.

  tasks.py status             done/total per milestone, active + blocked tasks, next ready
  tasks.py next [--all]       first (or every) ready task with its brief
  tasks.py set ID S [note]    S: todo | doing | done | blocked; note is appended
  tasks.py selftest
"""
import pathlib
import re
import sys

FILE = pathlib.Path(__file__).resolve().parent.parent / "TASKS.md"
TASK = re.compile(r"^- \[(.)\] (T\d+[a-z]?) (.+?)(?: \(deps: ([^)]*)\))?$")
STATES = {"todo": " ", "doing": "~", "done": "x", "blocked": "!"}  # words: `~` gets shell-expanded


def parse(lines):
    tasks, cur, ms = {}, None, ""
    for i, line in enumerate(lines):
        m = TASK.match(line)
        if line.startswith("## "):
            ms, cur = line[3:], None
        elif m:
            st, tid, title, deps = m.groups()
            deps = [d.strip() for d in (deps or "").split(",") if d.strip()]
            cur = tasks[tid] = dict(i=i, end=i, st=st, id=tid, title=title, ms=ms, deps=deps)
        elif cur and line.startswith("  "):
            cur["end"] = i
        else:
            cur = None
    return tasks


def ready(tasks):
    return [t for t in tasks.values()
            if t["st"] == " " and all(tasks.get(d, {}).get("st") == "x" for d in t["deps"])]


def block(lines, t):
    return "\n".join(lines[t["i"]:t["end"] + 1])


def status(tasks):
    out, ms = [], {}
    for t in tasks.values():
        ms.setdefault(t["ms"], []).append(t)
    for name, ts in ms.items():
        out.append(f"{sum(t['st'] == 'x' for t in ts)}/{len(ts)} {name}")
    out += [f"{'DOING' if t['st'] == '~' else 'BLOCKED'} {t['id']} {t['title']}"
            for t in tasks.values() if t["st"] in "~!"]
    r = ready(tasks)
    out.append(f"next: {r[0]['id']} {r[0]['title']}" if r else "next: none ready")
    return "\n".join(out)


def set_state(lines, tasks, tid, st, note=""):
    if st not in STATES or tid not in tasks:
        sys.exit(f"bad id/state: {tid!r} {st!r}")
    t = tasks[tid]
    lines[t["i"]] = lines[t["i"]][:3] + STATES[st] + lines[t["i"]][4:]
    if note:
        lines.insert(t["end"] + 1, f"  - note: {note}")


def selftest():
    lines = ["## M0", "- [x] T01 a", "  - area: ops", "", "- [ ] T02 b (deps: T01)",
             "- [ ] T03 c (deps: T02, T01)", "## M1", "- [!] T04 d"]
    ts = parse(lines)
    assert [t["id"] for t in ready(ts)] == ["T02"], ready(ts)
    assert ts["T01"]["end"] == 2 and ts["T03"]["deps"] == ["T02", "T01"]
    set_state(lines, ts, "T02", "done", "ok")
    assert lines[4] == "- [x] T02 b (deps: T01)" and lines[5] == "  - note: ok"
    ts = parse(lines)
    assert [t["id"] for t in ready(ts)] == ["T03"]
    assert "2/3 M0" in status(ts) and "BLOCKED T04 d" in status(ts)
    print("selftest ok")


def main(argv):
    cmd = argv[0] if argv else "status"
    if cmd == "selftest":
        return selftest()
    lines = FILE.read_text().splitlines()
    tasks = parse(lines)
    if cmd == "status":
        print(status(tasks))
    elif cmd == "next":
        r = ready(tasks)
        print("\n\n".join(block(lines, t) for t in (r if "--all" in argv else r[:1])) or "none ready")
    elif cmd == "set" and len(argv) >= 3:
        set_state(lines, tasks, argv[1], argv[2], " ".join(argv[3:]))
        FILE.write_text("\n".join(lines) + "\n")
        print(block(lines, parse(lines)[argv[1]]))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
