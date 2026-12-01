# randcall — random 1:1 video chat (OmeTV-like), 18+

Read on demand, never upfront:
- `docs/ARCHITECTURE.md` — design, protocol table, safety rules. Read only the sections a task names.
- Tasks: `python3 scripts/tasks.py status|next|set` — never cat TASKS.md whole.

## Stack
Node 24 runs `.ts` directly (type stripping: no enums, no namespaces, no parameter properties;
imports end in `.ts`). Server dep: `ws` only. Web: vanilla ES modules in `web/`, no bundler.
Tests: `node --test`; e2e: Playwright with fake camera.

## Commands (from T01)
`npm test` · `npm run e2e` · `npm start`

## Conventions
- Smallest change that satisfies the task's `done-when`. No speculative abstraction or config.
- Protocol change → update the protocol table in ARCHITECTURE.md in the same commit.
- Never log media, chat text or raw IPs (salted hash only).
- New dependency → one-line reason in the commit message.

## Workflow
- Build loop: `/sprint [n]`. Unattended: `/loop /sprint 1`.
- One commit per task: `Txx: <title>`; one line per task in `docs/WORKLOG.md`.
