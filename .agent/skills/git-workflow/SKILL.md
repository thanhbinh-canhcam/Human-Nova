---
name: git-workflow
description: Unified Git workflow for Suocer-Pug: Conventional Commits, safe pull/rebase sync, explicit push confirmation modal, and safe rollback/restore.
---

# Git Workflow (Commit, Sync, Push Confirm & Rollback)

## 1. Commit (Conventional Commits)
1. Inspect `git status` and `git diff --stat`.
2. Classify prefix: `feat:`, `fix:`, `style:`, `refactor:`, `docs:`, `chore:`.
3. Stage relevant files (`git add <files>`) and run `git commit -m "<type>: <concise English summary>"`.

## 2. Safe Pull & Sync
1. Run `git status`; if dirty, `git stash push -m "WIP: before pull"`.
2. Run `git pull --rebase origin <branch>` and `git stash pop` (if stashed). Resolve conflicts before continuing.

## 3. Push Confirmation Gate
1. Check `git branch --show-current`, `git log origin/<branch>..<branch> --oneline`, and verify `npm run verify` / `npm run build` passes.
2. Unless the user already explicitly instructed to push in the current turn, prompt via `ask_question` before `git push origin <branch>`.

## 4. Safe Rollback & Restore
- **NEVER** run `git reset --hard` or `git clean -fd` without explicit user approval.
- Uncommitted file: `git restore <file>` · Stash WIP: `git stash push -m "Temp"` · Undo local commit: `git reset --soft HEAD~1` · Revert pushed commit: `git revert <hash>`.
