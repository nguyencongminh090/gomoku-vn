---
paths:
  - "docs/knowledge/**"
  - "docs/notes/**"
---
# Reasoning with knowledge (three steps, stop at first hit)
Hard / size-L decisions: use skill `deep-reasoning` (this file is its lookup step).
Ground the decision in a documented note instead of habit — in this order, stop at the first hit:
1. **Inline** — `docs/knowledge/INDEX.md` (one line per note; read the index, then ONLY the matched note).
   Holds what we use most: project-specific lessons + copied generic notes (each carries its `source:` path).
2. **Reference** — same index lists rare/related SKILLS_TREE notes as **path only** (not copied). Read in place.
3. **Unknown / external** — search the library, don't guess:
   Run `tools/find "<need, plain English>" -k knowledge` from the SKILLS_TREE root. Use the
   `SKILLS_TREE` environment variable or the default in `.claude/settings.json` to locate the root.
   (never `python3`; first run may take ~1 min). Read the 1–2 best notes in place; check their `apply_when`,
   **Do not use when** and `confidence` (`low` = verify first). 2+ queries or any copy → delegate to an Agent.
- **Promote or reference:** a note used a 2nd time, or central to this codebase → copy into `docs/knowledge/`
  (keep frontmatter, add `source:` + date) and register it. Rare/one-off → add only a reference row
  (path + one-line "use when") to the index. Never copy whole domains; never edit the SKILLS_TREE original.
- **Staleness:** a note is a claim about the code on its `last_reviewed` date. If it names a file or symbol that no longer exists, trust the code and
  fix the note in the same task. Deleting or moving a layer (as #638 did with v1 `client/`) includes `rg`-ing its paths in `docs/knowledge/`,
  `.claude/rules/`, `.claude/skills/`, `.audit/` and `DESIGN.md`.
- **Precedence:** this CLAUDE.md, `.claude/rules/*`, and user instructions > knowledge notes (generic).
  Cite the note path in the fix-log / todo `Reasoning` when it drove the conclusion.
- Skills: SKILLS_TREE skills are copied into `.claude/skills/` only on request (`find --copy <dest> --pick …`).
