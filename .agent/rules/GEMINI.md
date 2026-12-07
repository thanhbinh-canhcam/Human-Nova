---
trigger: always_on
---

# GEMINI.md — Workspace Entry

> **SSOT**: Read `AGENTS.md` and `HANDOVER.md` first. Skip `TASK_PROMPT.md` if `HANDOVER.md` marks it idle.
> **Progressive Disclosure**: Read the matching section in `.agent/CONTEXT.md` (and `.cache/context/*.md`) instead of raw `tailwind.config.js` or `src/assets/`.

## Core Gates
1. **Plan & Clarify**: Stop and ask if ambiguous. Write `plan.md` and wait for approval before `>= 3` file or architectural edits.
2. **Code Standards**: Tabs (`\t`) in Pug/SASS/JS/JSON; zero code dumping in chat; report concisely in Vietnamese with a filename-only Modifications Table.
3. **Verify & Handover**: Run `npm run verify` (+ `npm run diff:auto` / `qa:responsive` for Figma UI) and update `HANDOVER.md` (`< 60` lines).
4. **Mode Suggestion**: Keep current **Medium** tier as default; for complex `>= 3` file / full-page Figma / hard debug tasks, suggest **High/Pro** or `/plan` / `/boost` / `/teamwork` / `/goal` in 1 line alongside `plan.md`.
