# Stakeholder testing guide — Phase 10

Isolated play only. Do not use production for consequential tests.

## Startup

Same as Phase 9 isolated guide (`docs/phase9/STAKEHOLDER_TESTING_GUIDE.md`):

```bash
# isolated DATABASE_URL
pnpm install
pnpm --filter @lorsain/db migrate
pnpm --filter @lorsain/web dev
```

Branch: `phase10/political-immersion`.

## What to check first

1. **Assembly light theme** — floor desk headings/metrics readable on dark navy.
2. **`/news`** — Chronicle page loads; nav Politics/Terena → Chronicle.
3. **Directory** — constituency names (not `C044`); discovery chips; identity rows.
4. **Sign in → Agenda** — desk + urgents above organizing panels; organize feedback names the action.
5. **Party HQ** — leadership framed as personalities; caucus link.
6. **Cabinet / ministry** — statistics links; lever context.
7. **Dossier** — office-led eyebrow for President/ministers.

## Portrait atlas

NPC initials remain until stakeholder-licensed atlas assets are approved and seeded. Resolver already accepts approved NPC variants.

## Report

Contrast failures, unclear actions, empty authenticated desks, mobile friction.
