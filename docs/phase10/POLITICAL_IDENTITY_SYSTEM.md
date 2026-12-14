# Political identity system (Phase 10)

## Portrait policy

| Actor | Behaviour |
| --- | --- |
| Human politicians | Upload → encode WebP → moderation (`pending` / `approved` / `rejected`). Owner may preview pending. |
| NPC / `isNpc` | Approved `portrait_variants` are served when present; otherwise initials. Pending never applies to NPCs. |

Resolver: [`apps/web/src/lib/portraits-batch.ts`](../../apps/web/src/lib/portraits-batch.ts).

## Atlas coverage (this stretch)

| Priority cohort | Status |
| --- | --- |
| President (Mara Velic / NPC001) | Approved DiceBear Lorelei portrait |
| Cabinet / party leaders / Speaker | Included in 50-entry atlas |
| Broader Assembly | Initials until expanded |

See [`PORTRAIT_ATLAS_REGISTER.md`](./PORTRAIT_ATLAS_REGISTER.md). License: CC0 illustrated (not AI photos).

## Shared components

- `PoliticianPortrait` — image or DefaultPortrait fallback  
- `PoliticianIdentity` — `chip` / `row` / `hero`; party, office, subtitle  
- Directory discovery chips + identity rows  
- Dossier header hierarchy by office prominence  

## Do not

Bypass human moderation. Assign real-world politicians’ likenesses. Generate AI portraits without stakeholder approval.
