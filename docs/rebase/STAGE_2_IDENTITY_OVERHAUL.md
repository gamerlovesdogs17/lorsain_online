# Stage 2.2: Application reconstruction

Scope: continuation from verified remote revision `209188eb6e1c2be27a99a8b125118c739f3d0821` on branch `rebase/ahd-integration`. Isolated qualification target: `lorsain-2-dev-terena-processing-internal-alpha-20261220-s21`. No promotion, production deployment, force push or historical checkpoint change.

## Design correction

The navy, steel and gold direction is rejected and removed from the roadmap and authoritative design requirements. The active player application uses a contemporary editorial and institutional system defined in `src/app/lorsain.css` and shared primitives in `src/components/lorsain/`:

- Warm off-white canvas `#F6F5F1`, white surfaces, charcoal text `#252624`, muted gray secondary text, neutral dividers `#D7D6D0` and restrained burgundy accent `#843D45`.
- Canonical party colors for political information and semantic colors for genuine statuses.
- Light interface by default; dark mode reuses the same semantic `--lr-*` tokens.
- Geist Sans for application typography; serif only in Chronicle and editorial contexts. Blanket Fraunces headings, gradients, gold effects, glows, gratuitous shadows and oversized headings are removed from player screens.

`docs/DESIGN.md` records this direction at the top while retaining the generated inherited token reference for shared infrastructure and staff tools.

## Reconstructed application

- **Shell and homepage.** `LorsainNavbar` offers Home, My character, Politics, Economy, Atlas and a distinct Chronicle destination, with persistent notifications, settings, account and sign out controls and a live fictional clock and paused/active state. The public homepage centers on the canonical Terena map and concise register/sign-in entry, shows the canonical opening GDP `Ŧ3.24T`, six membership parties plus one independent aggregate, and separates opening facts from live world statistics.
- **Politics.** Politics groups Assembly, government, parties, elections and constitution. Assembly reads the authoritative `readTerenaAssembly` model, shows the reconciled 420-seat hemicycle with vacancies, pagination, search, filters, profiles, voting record, legislative business and leadership, and never falls back to opening seat allocations. Constitution uses `getTerenaConstitutionalReadModel` with operative and founding text, amendment history, native proposal and voting workflows and the 21 founding, 4 selectable and 54 unsupported classification. Atlas keeps the 2026 election and 2028 economy data as dated historical layers and adds live representation, elections and regional statistics with provenance. Economy, government and parties summary screens use native read models and link into retained native screens.
- **Chronicle.** Newspaper layout with the fictional Terena edition date separate from real publication timestamps; player articles and wire events remain available.
- **Currency.** `Ŧ` formatting through `src/lib/currency/lorsainCurrency.ts`: unavailable values show "No data", never `Ŧ0`. Campaign funds use the canonical campaign ledger (`currencyBalances.campaign`). The currency provider now resolves pre-forex worlds to their home currency symbol instead of the hidden anchor symbol on active screens such as Actions and profile finances.
- **Player workspace and actions.** `/player` is a server-rendered character workspace with actions, personal and campaign resources, office and party, active commitments and deadlines, recent activity, upcoming contests and direct routes into native play. Actions removed inherited Earth photographs and home-state wording, show actual costs and effects, and keep native execution.
- **Profiles, parties and NPC interaction.** Political profiles, directory, party headquarters, party tabs and NPP direct interaction use editorial tokens. Party headquarters covers leadership, membership, regions, finances, platform, caucuses and internal activity without inventing Stage 3 faction mechanics. NPP interaction keeps native paid meetings, commitments, review, accept, decline and offer controls.
- **Navigation and authentication.** Auth loading states no longer flash signed-out controls for signed-in users or delay sign-in for anonymous users. `countryScopedUrl` and legacy country redirects default to `ter`; non-Terena country layouts redirect to `/dashboard`.
- **Local startup.** Only `Start Lorsain.bat` and `Stop Lorsain.bat` remain. Start runs the current local source with dependency checks, local configuration validation, owned MongoDB selection, stale-process detection and browser opening, with no GitHub fetch/pull/commit/push and no automatic world reset. Stop shuts down owned processes and preserves data.

## Stage 3 and Stage 4 foundations

Party headquarters is organized so canonical factions, party-specific leadership, platforms and internal competition can be added without replacing the page. Assembly, government, Constitution, Atlas, Chronicle and the player workspace expose native read models and authorities that later legislative, executive, fiscal and civil-society systems can extend. No Stage 3 faction mechanics are simulated before their native rules exist.

## Verification

Pending final verification record. See `HANDOFF.md` for the current state.
