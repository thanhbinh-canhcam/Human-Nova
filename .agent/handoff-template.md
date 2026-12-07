# HANDOVER.md — Session Handover & Dynamic Memory

> **DIRECTIVE**: All agents starting a new session MUST read this file first.
> - **Static Rules & Coding Standards**: Strictly defined in `AGENTS.md` (SSOT). Do NOT duplicate them here.
> - **Dynamic State & Progress**: Tracked here to ensure seamless cross-session continuity.

---

## 1. User Request & Scope
- **Current Mission**: <1–2 sentences summarizing the active goal>
- **Tech Stack**: `esbuild.js` + `Pug` + indented `SASS` + `Tailwind CSS v3` + `Vanilla JS/jQuery`.

---

## 2. Delivered vs. Request
| Hạng mục / Yêu cầu | Trạng thái | Ghi chú & Kết quả |
| :--- | :---: | :--- |
| `<Task 1>` | ✅ / ⏳ / ❌ | `<Concise outcome>` |

---

## 3. Surgical Locations
| File | Symbol / Dòng | Mục đích & Nội dung |
| :--- | :--- | :--- |
| `<path/to/file>` | `Lxx-Lyy` | `<Purpose of change>` |

---

## 4. Pending Tasks & TASK_PROMPT Status
- **Trạng thái TASK_PROMPT.md**: `[x] IDLE / NO CHANGE` (or `[ ] ACTIVE — read TASK_PROMPT.md`)
- [ ] `<Next concrete step>`

---

## 5. Verification Status & Key Caveats
- **Verify (`npm run verify`)**: `<Pass / Fail + exit code>`
- **Visual Diff (`npm run diff`)**: `<Mismatch % or N/A>`
- **Key Caveats**: `<Critical constraints or unverified items>`
