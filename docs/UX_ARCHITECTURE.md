# UX Architecture — Lorsain Online

**Status:** Phase 0 · Draft · Not final
**Cross-links:** [VISUAL_REFERENCE_STUDY.md](./VISUAL_REFERENCE_STUDY.md) · [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md) · [PORTRAIT_SYSTEM_DESIGN.md](./PORTRAIT_SYSTEM_DESIGN.md) · [SCREEN_INVENTORY.md](./SCREEN_INVENTORY.md) · [DESIGN_SYSTEM_SPEC.md](./DESIGN_SYSTEM_SPEC.md)

---

## 1. Design Philosophy

Lorsain Online is a **multiplayer-first** political simulation. The UX must accommodate many players simultaneously viewing the same institutions — the same parliament, the same election results, the same news feeds. No screen is ever "just for me." Even the most personal views (inbox, profile) are anchored in a shared civic world.

Core UX principles:

- **Civic legibility first.** Every screen should feel like it belongs to a functioning democratic institution, not a game lobby.
- **Multiplayer-aware.** Presence, activity indicators, and real-time updates are ambient features, not edge-case modals.
- **Role-contextual, not single-player shell assumptions.** The same screen renders differently for a Backbencher vs. a Prime Minister vs. a first-time observer. The global shell adapts without replacing itself.
- **Progressive disclosure.** The game is deep. Complexity is revealed as players earn access, not dumped at character creation.
- **Accessibility by default.** Minimum WCAG 2.1 AA throughout, AA+ aspirational on critical paths (login, voting, inboxes).

---

## 2. Global Shell

The global shell is the persistent chrome that wraps every authenticated screen. It is composed of four zones:

```
┌─────────────────────────────────────────────────────────────┐
│  TOP BAR      [Logo] [Session/Turn indicator] [Notif] [Me]  │
├────────┬────────────────────────────────────────────────────┤
│        │                                                     │
│  RAIL  │               CONTENT AREA                         │
│  NAV   │                                                     │
│        │                                                     │
│        ├────────────────────────────────────────────────────┤
│        │  ENTITY INSPECTOR / DRAWER (optional, right side)  │
└────────┴────────────────────────────────────────────────────┘
```

### 2.1 Top Bar

| Slot | Content | Notes |
|---|---|---|
| Left | Logo + game name | Links to Home |
| Center | Session / Turn indicator | "Turn 14 · Legislature in session" or "Election countdown: 3 days" |
| Right | Notification bell (badge) | Opens notification drawer |
| Right | "Me" avatar chip | Opens profile dropdown: My Profile, Settings, Switch Character (if applicable), Sign Out |

The top bar is **always visible** at all viewport sizes. It collapses gracefully: at ≤ 480 px the center turn indicator becomes an icon-only chip; at ≤ 360 px only logo + icons remain.

### 2.2 Navigation Rail (Desktop)

The primary nav is a **grouped vertical rail** (left side, ~64 px collapsed / ~220 px expanded). Groups are separated by thin dividers:

**Group 1 — Personal**
- Home (personalized feed)
- My Character
- Inbox / Messages
- Notifications

**Group 2 — Institutions**
- Parliament / Assembly
- Government
- Parties
- Elections

**Group 3 — World**
- News
- Maps (Phase 3+)
- Courts (Phase 4+)

**Group 4 — Meta**
- Settings
- Help / Rules

Each item: icon + label (expanded), icon only (collapsed). Active state: filled icon + accent left-border. Hover: subtle bg tint. Unread badges on Inbox, Notifications.

**Role visibility:** Items the current character cannot access are shown as disabled/locked with a tooltip ("Available when you join a party" / "Requires Minister role"). They are never hidden — discovery is part of the game.

### 2.3 Mobile Navigation (≤ 768 px)

The rail collapses off-screen. Navigation becomes a **bottom tab bar** with 5 priority slots:

1. Home
2. Parliament
3. Elections
4. Inbox
5. More → (opens full nav sheet)

The "More" sheet is a full-height modal drawer listing the complete nav hierarchy. It follows the same group structure as the desktop rail.

The top bar remains but loses the center turn indicator (moved into the Home feed header).

---

## 3. Personalized Home

The Home screen is the primary landing after login. It is **not** a neutral lobby — it is a curated political dashboard scoped to the current character's context.

### 3.1 Layout

```
HOME
├── Hero Banner — current turn state ("Legislature convenes in 2 hours")
├── My Priority Feed
│   ├── Pending votes / actions (role-contextual)
│   ├── Breaking news items (most recent 3)
│   ├── Party activity since last visit
│   └── Personal inbox preview (2–3 unread)
├── Institution Pulse — mini-cards for Assembly, Government, active Elections
└── Global Activity Stream — recent events across all players (optional, can minimize)
```

### 3.2 Role Contextuality

| Role | Hero content | Priority feed emphasis |
|---|---|---|
| Unaffiliated | "Join a party to unlock political tools" | Party listings, news |
| Party Member | Party activity, upcoming elections | Whip messages, canvassing tasks |
| MP / Assembly Member | "Session opens in X" / vote queue | Division calls, amendment notices |
| Minister / PM | Cabinet agenda, ministerial boxes | Urgent decisions, coalition health |
| Observer (spectator) | High-level turn summary | News, election results |

### 3.3 Real-time Indicators

The Home feed updates in real-time (WebSocket push). New items are indicated by a subtle pulse animation on the feed header, not a full page refresh. Players can pause the live feed.

---

## 4. Entity Inspector / Drawer

The Entity Inspector is a **slide-in right-side drawer** (or bottom sheet on mobile) that provides detail on any selectable entity — a politician, a party, a bill, a constituency — without navigating away from the current screen.

### 4.1 Trigger Points

Anywhere in the UI where a politician name, party name, bill title, or constituency name appears as a hyperlink-style element, clicking opens the inspector rather than navigating. Full-page navigation is available as a secondary action ("Open full profile →").

### 4.2 Drawer Contents (Politician)

```
┌─────────────────────────────────┐
│ [Portrait]  Name                │
│             Party · Constituency│
│             Role badge          │
├─────────────────────────────────┤
│ Tab: Overview | Activity | Bio  │
├─────────────────────────────────┤
│ Overview:                       │
│  - Ideology bar                 │
│  - Recent votes (3)             │
│  - Current role                 │
│  - Approval rating              │
├─────────────────────────────────┤
│ Actions (role-contextual):      │
│  [Message] [Coalition proposal] │
│  [View full profile →]          │
└─────────────────────────────────┘
```

### 4.3 Drawer Contents (Bill / Motion)

```
┌─────────────────────────────────┐
│ Bill title + status badge       │
│ Sponsor · Chamber · Stage       │
├─────────────────────────────────┤
│ Tab: Summary | Full Text | Votes│
├─────────────────────────────────┤
│ Summary:                        │
│  - Plain-language description   │
│  - Current vote tally           │
│  - Next scheduled action        │
├─────────────────────────────────┤
│ Actions (role-contextual):      │
│  [Vote] [Amend] [Debate]        │
│  [View full bill →]             │
└─────────────────────────────────┘
```

### 4.4 Stacking Behavior

Drawers can be opened from within drawers (e.g., clicking a politician from a bill drawer). Breadcrumb trail appears at the top. Max depth: 3. At depth 3, further clicks navigate full-page.

---

## 5. Political Inbox & Attention Model

Political communication is core to Lorsain Online. The inbox is not a generic messaging app — it is a **political correspondence system** with structural context.

### 5.1 Message Types

| Type | Sender model | Priority |
|---|---|---|
| Whip notices | Party apparatus → members | High |
| Coalition proposals | Player → player | High |
| Ministerial boxes | Government system → ministers | High |
| Personal messages | Player → player | Normal |
| Constituent mail (simulated) | System → MPs | Normal |
| Press requests (simulated) | System → public figures | Low |
| Notifications (non-message) | System | Varies |

### 5.2 Inbox Layout

The inbox uses a **three-pane layout** on desktop (folder list / message list / message preview), collapsing to two panes on tablet (folder list hidden behind a toggle), and single-pane on mobile.

Folder structure:
- **Priority** — whip notices, coalition proposals, ministerial boxes
- **Personal** — player-to-player messages
- **Official** — constituent mail, press requests, system notices
- **Sent**
- **Archived**

### 5.3 Attention Budgeting

To prevent inbox overwhelm, the system enforces **attention budgeting**:

- Whip notices auto-escalate if not read within N minutes of a division call.
- Unread count in nav only shows Priority + Personal unread; Official is counted separately.
- Messages older than 2 turns can be auto-archived (player preference).
- No push notifications to the browser by default; opt-in per message type.

### 5.4 Compose Flow

Compose is a compact modal (not a separate screen). Recipient is selected via the shared entity search (see §7). Messages support:
- Plain text, up to 2000 characters
- Attachment: a bill reference, election proposal, or coalition term sheet (structured attachments, not file uploads)
- Send to: individual player, party group, cabinet group

---

## 6. Command Palette & Search

A **command palette** is available on all screens via `Ctrl+K` / `Cmd+K` (desktop) or a persistent search icon (mobile).

### 6.1 Search Scope

The palette searches across all entity types in one input:

- Politicians (by name, party, role)
- Parties (by name, ideology, leader)
- Bills & Motions (by title, number, status)
- Constituencies (by name, region)
- Elections (by cycle, region)
- Help / Rules articles
- Navigation shortcuts ("Go to Assembly", "Open inbox")

### 6.2 Result Rendering

Results appear in grouped sections with entity-type icons. Keyboard navigation: arrow keys to move, Enter to select. Selecting an entity opens the Entity Inspector (§4). Selecting a nav shortcut navigates directly.

### 6.3 Recent & Pinned

The palette remembers the last 10 entities the player inspected. Players can pin up to 5 "tracked" entities (a rival, a key bill, etc.) that always appear at the top of the palette.

---

## 7. Role-Contextual Actions

A foundational principle: the same entity screen shows **different action affordances** depending on the viewer's role. We explicitly do not build a "single-player shell" where actions are always available and gated by modals.

### 7.1 Action Availability Matrix (Politician Profile Example)

| Viewer role | Actions shown |
|---|---|
| Public / Observer | "View voting record", "Follow" |
| Same-party member | Above + "Message", "Party vote alignment" |
| Coalition partner | Above + "Coalition proposal", "Joint motion" |
| Opponent | "Message", "Challenge (debate)", "Opposition motion" |
| PM / Cabinet | "Appoint to cabinet", "Remove from post" (if applicable) |

### 7.2 Implementation Pattern

Actions are **always** rendered in a consistent bottom zone of entity screens and drawers. Unavailable actions for the current role are **not shown** — the action zone is contextually populated, not a list of disabled buttons. This keeps the interface uncluttered without hiding the game's possibility space (the inspector overview explains what roles can do).

### 7.3 Multiplayer Consideration

Because many players view the same institution screens simultaneously, the assembly/parliament screen shows the **live composition** of the chamber. Each seat can display the occupying character's portrait thumbnail. Real-time vote tallies update live during divisions.

---

## 8. Messaging Information Architecture

Distinct from the inbox (§5), this section defines how messages and political communication are structured across the broader IA.

```
Messages
├── Inbox (personal correspondence)
│   ├── Priority (whip, official)
│   ├── Personal
│   └── Official / System
├── Compose (modal)
├── Sent
└── Notifications (separate system, see §9)

Political Communication Channels (not in Inbox)
├── Chamber Debate Feed (assembly screen)
├── Party Caucus Board (party screen, members only)
├── Press Room (news screen, public)
└── Coalition Room (private, by agreement)
```

---

## 9. Notifications System

Notifications are distinct from messages. They are **event-driven system alerts** about game state changes.

| Category | Examples |
|---|---|
| Legislative | "A bill you sponsored passed second reading" |
| Electoral | "Your constituency nomination is confirmed" |
| Party | "New party leader elected in your party" |
| Government | "Cabinet reshuffle — your post is affected" |
| Personal | "Player X sent you a coalition proposal" |
| World | "Major economic event affects your region" |

### 9.1 Notification Center

Accessible from the bell icon in the top bar. Opens a **right-side notification drawer** (not a separate screen). Notifications are grouped by category and time. Each notification has a "Mark read" and a "Go to" action.

### 9.2 Real-time Delivery

Notifications are delivered via WebSocket and appear as a brief **toast** at the bottom-right (desktop) or bottom (mobile), auto-dismissing after 5 seconds. Toast has two lines: event summary + action button.

---

## 10. Responsive Breakpoints

| Breakpoint | Min width | Layout changes |
|---|---|---|
| Mobile S | 320 px | Single column, bottom tab bar only |
| Mobile L | 480 px | Single column, bottom tab bar |
| Tablet | 768 px | Two columns possible, rail hidden, bottom bar |
| Desktop S | 1024 px | Rail nav (collapsed), two-column content |
| Desktop M | 1280 px | Rail nav (expanded), standard content |
| Desktop L | 1440 px | Rail + inspector side-by-side possible |
| Wide | 1920 px+ | Max content width cap (1400 px), centered |

The design is **mobile-capable but desktop-primary**. The assembly chamber and legislative document views benefit greatly from wide screens and are designed for ≥ 1024 px first, then adapted downward.

---

## 11. Accessibility

### 11.1 Color Contrast

- All body text: minimum 4.5:1 against background (WCAG AA)
- Large text / headings: minimum 3:1 (WCAG AA)
- UI components and focus indicators: minimum 3:1 (WCAG AA)
- Aspirational: 7:1 for critical political action buttons (vote, confirm, submit)
- Color is never the sole differentiator of meaning (e.g., vote tallies use color + icon + label)

### 11.2 Keyboard Navigation

- Full tab order through all interactive elements
- Skip-to-content link on all screens
- Rail nav: arrow keys cycle through items; `Enter` / `Space` activates
- Entity inspector drawer: `Escape` closes; focus returns to trigger element
- Command palette: fully keyboard-operable
- Modals: focus trap while open; focus restored on close
- Tables (assembly compositions, vote tallies): row/cell navigation per ARIA grid pattern

### 11.3 Screen Reader Support

- All icons have `aria-label` or visually-hidden text equivalents
- Entity inspector uses ARIA `dialog` role with appropriate labelling
- Live regions (`aria-live`) for real-time update areas (vote tallies, turn timer)
- Notification toasts use `role="status"` (non-disruptive) or `role="alert"` (urgent)
- Portrait images: meaningful alt text referencing character name and role (not decorative)
- Party color swatches: color name + ideological tag in accessible label

### 11.4 Motion & Animation

- All animations respect `prefers-reduced-motion`
- Real-time transitions (vote count changes, presence indicators) have reduced-motion fallbacks (instant state change, no fade/slide)

### 11.5 Text & Language

- All UI strings are externalized for future i18n (English only in Phase 1)
- No jargon in error messages; plain-language fallbacks for game-specific terms
- Tooltips available on all jargon terms (Whip, Division, Constituency, etc.)

---

## 12. Multiplayer-Specific UX Considerations

### 12.1 Shared Institution Views

Assembly, Government, Elections, and Parties are **shared spaces** — any player can view them at the same time. The UX must:

- Show presence indicators (number of players currently viewing, optional avatars for high-presence screens like assembly)
- Not imply ownership ("my parliament" → "the parliament")
- Handle concurrent edits / submissions gracefully (optimistic UI with server reconciliation)

### 12.2 Conflict & Concurrency

If two players attempt the same action (e.g., both nominating for the same post), the system resolves server-side. The UI shows a brief "submitting…" state, then either confirms success or shows a friendly conflict message ("Another player nominated first — view the candidates").

### 12.3 Observer Mode

Players who have not yet created a character (or who are spectating a game they've been invited to watch) get a **read-only shell** with the same nav structure but all action zones replaced by informational context. Observer mode is clearly labeled in the top bar.

---

## 13. Open Questions

See [OPEN_DESIGN_DECISIONS.md](./OPEN_DESIGN_DECISIONS.md) for the full tracker. Key UX-layer open items:

- Final mobile nav icon choices for the bottom tab bar
- Whether the notification drawer and the entity inspector can open simultaneously (or one suppresses the other)
- Real-time presence: show avatar thumbnails in assembly or just a count?
- Compose flow: modal vs. dedicated compose screen (leaning modal; revisit at Phase 2)
- Coalition Room UX: chat-like vs. structured proposal board?
