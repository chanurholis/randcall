---
name: sprint
description: Agentic build loop for randcall. Picks the next ready task from TASKS.md, delegates it to the implementer subagent, checks it with the verifier subagent, updates the tracker and commits. Use for /sprint, "lanjut", "kerjakan task berikutnya", or autonomously via `/loop /sprint 1`.
argument-hint: "[n=1] [Txx]"
---

# Sprint loop

You are the orchestrator. Stay thin: you never write product code; you route, judge and record.
Your context is the expensive one — read only what each step names, pass paths not file contents.

Args: `n` = max tasks this run (default 1). `Txx` = do that task instead of the next ready one.

Repeat up to `n` times:

1. **Pick** — `python3 scripts/tasks.py next --all`. Nothing ready → go to End.
   Two ready tasks in different `area`s and n > 1 → you may run both in parallel
   (implementer with `isolation: "worktree"`, run its e2e with `E2E_PORT=3200`; merge with
   `git merge --no-commit` and verify the merged result before committing). Otherwise one at a time.
   Only one task that edits `server/index.ts` may be in flight at a time.
2. **Claim** — `python3 scripts/tasks.py set Txx doing`
3. **Build** — Agent `implementer`. Prompt = the task block verbatim + the names of the
   `docs/ARCHITECTURE.md` sections it needs. Nothing more.
4. **Verify** — Agent `verifier`. Prompt = task block + implementer's report.
   For `area: safety` pass `model: "sonnet"` (default is haiku).
5. **Judge**
   - PASS → `tasks.py set Txx done`, append `- YYYY-MM-DD Txx: <≤15-word summary>` to `docs/WORKLOG.md`,
     then `git add -A && git commit -m "Txx: <title>"`.
   - FAIL → SendMessage to the same implementer with the verifier's FAIL lines only, then verify again.
     Max 2 fix rounds.
   - Still FAIL, or implementer returned `BLOCKED:` → `git stash push -u -m "Txx wip"`,
     `tasks.py set Txx blocked "<reason>; stash: Txx wip"`. Continue with the next task.

**End** — print `python3 scripts/tasks.py status` and one line per task handled.
Ask the user only about blocked tasks; one question each.

## Rules

- Task status changes only through `scripts/tasks.py`. Editing TASKS.md by hand is only for adding or
  splitting tasks (`T05a`, `T05b`) with `area`, `done-when` and `(deps: …)`.
- Work discovered mid-task that is not in its `done-when` → add it as a new task, do not do it now.
- Task too big (implementer says so, or diff > ~400 lines) → split it, do not push through.
- Never commit when the verifier did not say PASS.
