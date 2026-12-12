# Writing standards

Authoritative rules for all developer-authored, player-facing text in Lorsain Online.
User-generated content is not rewritten for style.

## Required

- Simple, natural, direct English.
- Concise wording without dropping necessary information.
- Specific political facts and consequences.
- Preserve uncertainty in polls and political assessments.
- Use ordinary political vocabulary (bill, constituency, cabinet) instead of technical jargon.
- Keep legitimate constitutional and legislative language where it belongs.

## Forbidden

- Em dashes (U+2014). Use commas, periods, colons, or parentheses.
- Generic corporate or bureaucratic filler.
- Stereotypical AI phrasing and formulaic three-part rhetoric.
- "Not only X, but also Y" constructions.
- Unnecessary rhetorical questions.
- Exaggerated historical significance or generic inspirational endings.
- Repetitive explanations and implementation-summary prose.
- Development phases, milestones, or completion announcements in the product UI.
- Placeholder copy or raw internal identifiers (UUIDs, scenario ids, provision codes) in ordinary UI.
- Exposure of hidden simulation weights or private NPC traits.
- Fabricated or overly dramatic political quotations.

## Release gate

Run `pnpm check:writing` before every release. Automated checks catch em dashes and banned development terms. Manual review still required for tone and clarity.
