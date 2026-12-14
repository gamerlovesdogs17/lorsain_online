# Political identity system (Phase 10)

## Portrait policy

| Actor | Behaviour |
| --- | --- |
| Human politicians | Upload → encode WebP → moderation (`pending` / `approved` / `rejected`). Owner may preview pending. |
| NPC / `isNpc` | **Phase 9:** hard short-circuit → initials only. **Phase 10:** approved `portrait_variants` are served when present; otherwise initials (`status: "npc"`). Pending never applies to NPCs. |

Resolver: [`apps/web/src/lib/portraits-batch.ts`](../../apps/web/src/lib/portraits-batch.ts).

## Coverage status

| Priority cohort | Atlas assets | Notes |
| --- | --- | --- |
| President | Awaiting stakeholder-licensed atlas | Initials + richer DefaultPortrait gradient until assets land |
| Cabinet | Same | No AI imagery without authorization |
| Party leaders | Same | HQ uses PoliticianIdentity `variant="row"` |
| Speaker / caucus leaders | Same | |
| Broader Assembly | Deferred | Bandwidth: leadership first |

Canon seed still does not set `portrait_key`. When atlas WebPs are approved, seed `portrait_variants` (`moderation_status=approved`) + `portrait_key` by `canonSeedId`.

## Shared components

- `PoliticianPortrait` — image or DefaultPortrait fallback
- `PoliticianIdentity` — `chip` / `row` / `hero` variants; party, office, subtitle
- Directory discovery chips + identity rows ([`PoliticianDirectory.tsx`](../../apps/web/src/components/politicians/PoliticianDirectory.tsx))
- Dossier header hierarchy by office prominence

## Do not

Bypass human moderation. Assign real-world politicians’ likenesses. Generate AI portraits without stakeholder approval.
