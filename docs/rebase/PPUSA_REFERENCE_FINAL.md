# PPUSA independent reference investigation (2026-12-23)

This record is the final-development reference pass for section 5 of the Lorsain 2.0 brief. It is based on live browsing of `https://powerplayusa.net/` with Microsoft Edge through Playwright at 1440x1000 desktop and 390x844 mobile widths. Rendered DOM, ARIA structure, computed CSS and layout geometry were read with `getComputedStyle` and bounding boxes. Screenshots are in `.cache/ppusa/`. A structured extract is in [evidence/ppusa-reference-final-20261223.json](evidence/ppusa-reference-final-20261223.json).

No login was available, and none was attempted. Pages that require an account redirect to `/login`. All such pages are listed as inaccessible below and no observation is claimed for their signed-in state. No PPUSA code, branding, image or stylesheet was copied into Lorsain.

## 1. Coverage

### Public pages inspected

| Route                    | Result | Notes                                                                                  |
| ------------------------ | ------ | -------------------------------------------------------------------------------------- |
| `/`                      | 200    | Full home page, hero, ticker, campaign band and feature sections                       |
| `/chambers/2`            | 200    | House overview, leadership, description, chamber info, hemicycle                       |
| `/chambers/1`            | 200    | Senate overview with the same pattern and different leadership                         |
| `/chambers/2/committees` | 200    | House committees table                                                                 |
| `/chambers/1/committees` | 200    | Senate committees table                                                                |
| `/chambers/2/elections`  | 200    | House leadership elections with candidate tables                                       |
| `/chambers/1/elections`  | 200    | Senate leadership elections                                                            |
| `/committees/17`         | 200    | House Education and Workforce committee page                                           |
| `/committees/3`          | 200    | Senate Armed Services committee page                                                   |
| `/committees/8`          | 200    | Senate HELP committee page                                                             |
| `/resolutions/601`       | 200    | House appropriations bill page with provisions, voting record and actions              |
| `/resolutions/610`       | 200    | Senate nomination resolution page                                                      |
| `/users/1054`            | 200    | Politician profile with stat bars, personal info, finances and history tabs            |
| `/users/1001`            | 200    | Second politician profile                                                              |
| `/parties/1`             | 200    | Democratic Party page with officials, caucuses, members and state parties              |
| `/parties/2`             | 200    | Republican Party page                                                                  |
| `/national/parties`      | 200    | All parties table and handicap sections                                                |
| `/national/politicians`  | 200    | Dense politician directory with search and paging                                      |
| `/national/states`       | 200    | State control map and state table                                                      |
| `/maps/representatives`  | 200    | House seat map and member directory table                                              |
| `/maps/senators`         | 200    | Senate seat map and member table                                                       |
| `/executive`             | 200    | White House overview                                                                   |
| `/executive/laws`        | 200    | United States Code directory with title chips, chapter tables, passed and failed bills |
| `/supreme-court`         | 200    | Court roster, description, appeal form and executive order review                      |
| `/circuits`              | 200    | Circuit court cards                                                                    |
| `/elections/overview`    | 200    | TwoSeventy forecast page                                                               |
| `/presidential/overview` | 200    | Presidential election hub                                                              |
| `/election-night`        | 200    | Redirected to `/election-night/senate/504`, live results board                         |
| `/history`               | 200    | National Archives timeline with filters and year buttons                               |
| `/amendments`            | 200    | Constitutional amendment sections                                                      |
| `/media`                 | 200    | Front Page news layout                                                                 |
| `/transparency`          | 200    | Campaign finance public ledger                                                         |
| `/economy/stock-market`  | 200    | Embedded PowerFinance markets page                                                     |
| `/conflicts`             | 200    | Wars table                                                                             |
| `/wiki`                  | 200    | PPUSA wiki home                                                                        |
| `/pandemics`             | 200    | Pandemic status page                                                                   |
| `/login`                 | 200    | Login page reached on redirect from some routes                                        |

### Routes that redirected to login or were not public

| Route                                                                                     | Result                         |
| ----------------------------------------------------------------------------------------- | ------------------------------ |
| `/house`, `/senate`                                                                       | Login redirect                 |
| `/elections`, `/parties`, `/economy`                                                      | Login redirect                 |
| `/chambers/2/calendar`, `/chambers/2/requests`                                            | Login redirect                 |
| `/executive/cabinet`                                                                      | Login redirect                 |
| `/executive/office`, `/executive/metrics`, `/executive/nasa`                              | Login redirect                 |
| `/executive/federal-reserve`, `/executive/foreign-policy`                                 | Login redirect                 |
| Committee hearings, member request forms, bill drafting forms and caucus management tools | Not reached without an account |

Screens for the signed-in PPUSA workflows (bill drafting, committee hearings, cabinet management) remain a documented gap for a future credentialed review.

## 2. Measured design system

### Global frame

- Body background: `rgb(18, 26, 51)` (`#121a33`). Body text: `rgb(222, 226, 230)` (`#dee2e6`), `Nunito Sans` at 16px with 24px line height. This matches the tokens already recorded in `src/app/lorsain.css` and `docs/DESIGN.md`.
- Desktop top bar: 70px high on the home page, `#121a33`, with a 1140px centred inner container. Brand mark at left, three dropdown groups (Politics, Economy, World), then theme icon, Login pill and Register pill at right.
- Page column: a centred panel of `rgb(52, 58, 72)` (`#343a48`). At 1440px the panel spans x=60 to x=1380 (1320px) with 24px inner padding. The usable content width is 1272px, starting at x=84.
- The body sides show the dark navy background, so the slate panel reads as a centred sheet. Content pages do not fill the full viewport width with white or slate.
- Mobile top bar: 80px high, brand at x=12 (143px wide), three round 32px quick actions at x=270 (108px total). No inline menu links; navigation is behind a compact menu.

### Institutional banner and tab strip

Every major institutional page repeats one banner pattern:

- Screen hero image: 1272x180px on desktop and 342x180px on mobile, top corners rounded 16px. A dark overlay sits above the image so white text stays readable. When an alert appears below, it is a separate block, not part of the image.
- Emblem: circular seal 120x120px on desktop and 80x80px on mobile, or a flag tile 140x90px (96x64px on mobile) with 16px radius. It sits at the left of the banner, 16px from the banner edge.
- Title: 32px, line height 41.6px, weight 600, white, with a `1px 1px 3px rgba(0, 0, 0, 0.8)` text shadow. A short subtitle sits under it (for example "124th Congress" or "46th President").
- One tab strip sits directly against the banner: full content width, 64px high on desktop, background `rgb(33, 37, 41)` (`#212529`), bottom corners rounded 8px, padding 6.4px 12px, bottom margin 24px.
- Tab buttons are 44px tall, radius 16px, padding 8.8px 12px, 16px text, weight 600 and white. Inactive buttons are `rgb(20, 60, 110)` (`#143c6e`). The active tab is `rgb(71, 85, 105)` (`#475569`).
- On mobile the same strip wraps into 2 or 3 centred rows and grows to 120 to 176px. Buttons keep their 44px touch height and 16px radius.
- Each institutional page uses one tab strip only. The House page has 5 tabs and no second row of header buttons. The Senate page has the same 5 tabs.

The key organisational lesson is that the banner and the tabs form one unit. There is no separate page header with a second set of navigation buttons.

### Cards, headings and spacing

- Cards use `#212529`. Large cards use 8px radius and 24px padding. A 2-column layout on the House page splits about 732px left and 484px right with a 24px gap.
- Section headings inside cards are centred, 24px, weight 600, with a full-width bottom border. Examples: "Congressional Leadership", "Chamber Description", "Committee Leadership".
- Key-value rows use full-width hairline rules with the label bold on the left and the value right aligned or inline. Examples: Chamber Info, Committee Info, bill status rows, user personal info.
- Information blocks stack tightly with 16 to 24px gaps. There are few nested cards.

### Tables and directories

- Tables sit directly on card surfaces with no inner card borders. Header rows use 16px bold text (14.72px on the states table), centred or left per column, with a 1px bottom rule.
- Dense directory rows are about 57px tall (politicians); committee and party tables are 97 to 117px tall because they carry portraits and stacked stances. Cell padding is commonly 12px 8px and 4px for code tables.
- Directory names are links and often carry a 32 to 40px circular portrait. Party names take the party colour. Money values are green. Numeric columns are centred or right aligned.
- Square portraits are used for offices and courts: about 96 to 128px, radius 8px, with a 2 to 3px white border, gold for the Chief Justice. Missing people show a neutral grey silhouette instead of a broken image.
- Wrapped tables sit in a horizontal scroller on mobile. Measured examples: the politicians table is 940px wide inside a 294px scroll area; the media article table is 1536px wide inside 310px.
- Search and paging sit above the table: a rounded search field at left, "Page 1 of 20" and two 44px blue arrow buttons at right. Paging repeats under the table.

### Alerts and actions

- Danger alerts use `rgb(169, 30, 44)` (`#a91e2c`), white text, radius 7.2px, padding 16px 24px, a warning icon, a bold title, a short body and an inline action pill ("Draft a funding bill").
- Inline info callouts use a pale blue background with dark text, a left icon and one sentence.
- Buttons use pill shapes with 16px radius. Primary actions use `#143c6e`, active or steel use `#475569`, success uses `#18634b`, danger uses `#a91e2c`. Small buttons are 14px weight 600 with 4px 8px padding; medium buttons are 16px weight 600 with 8.8px 12px padding.
- Coloured status pills (Enacted, Amended, party, category) are small rounded badges that sit inline with text.

### Typography

- Body and most headings: `Nunito Sans`.
- The home campaign band uses `Libre Franklin` at weight 900, uppercase, 51.84px in the measured band, with tight tracking and a red underline rule.
- The TwoSeventy forecast page is a separate light surface: `#f6f6f4` card, `#f0f0ee` page, `#222222` text, `Inter Tight` at 28px/700 for headlines, 3px border highlight and 680px centred cards.
- The PowerFinance market page is a separate embedded dark application with its own navigation row and ticker strip. It shows the value of giving a large sub-system its own compact local navigation instead of forcing every tool into the site-wide menu.

## 3. Page patterns

### Home

- Full-width hero with a photographic background, title 56px bold, year in blue, a one-line subtitle and two pill buttons (Register, Login).
- A 34px ticker bar immediately below the hero: red `LATEST` block at left, 12.48px scrolling items with coloured dots and separators.
- A deep blue editorial band with a very large uppercase statement, a red rule and a short supporting line.
- Alternating full-width sections that explain roles ("Run for office", "Lead the party", "Write the law", "Sign or veto") over live world data and links to `/register`.

### Chamber overview (House and Senate)

- Banner with seal, title, congress subtitle and five tabs: Overview, Floor Calendar, Committees, Elections, Member Requests.
- A contextual red alert appears between the tab strip and the content (government shutdown, with "Draft a funding bill").
- Left card: centred "Congressional Leadership" heading, Speaker portrait centred at top, then a 2-column grid of Majority Leader, Minority Leader, Whips and conference leaders. Portrait, name and party link repeat in a tight grid. No long prose.
- Right column: Chamber Description paragraph, Chamber Info table (Session, Members with View link, Committees), Territory Delegates table, and a hemicycle card with coloured dots and party legend counts.
- Committees tab: one table with committee seal, name, chair (portrait and name), ranking member, member count. No extra card per row.
- Elections tab: each office block has heading, closing time and week, one paragraph of rules, then a dense candidate table with Player Votes and Votes. A small rule sentence sits under the title.

### Committee detail

- Banner with committee seal and "Senate Committee on Armed Services".
- Left card: centred "Committee Leadership" heading, then three square portraits in a row (Chair and ranking members) with name and party colour. The left card is shorter than the right column, leaving clean space.
- Right column: "Committee Description" prose card then "Committee Info" table (Chamber with seal, Members count and View).
- Lower full-width cards: committee bills and hearings tables. Column sets include Resolution, Title, Sponsor, Step, Votes, Introduced, Hours Remaining; and Hearing, Opened, Result.

### Bill page

- Banner title is the bill title, with bill number and chamber/topic pills as a subtitle row instead of tab content.
- Two-column body. Left column holds "About This Bill": a key-value list with status dot and label, time left, committee with seal, type, passage threshold, sponsor portrait and colour-coded name, stacked cosponsor portraits and names, introduced week. Below are "Provisions" tables (Department, Current, Proposed, Change) and long sections.
- Right column holds "Bill Text", a voting record panel with circular vote gauges (Yea, Nay, Present) and counts, and an "Actions" timeline.
- The vote panel uses a white card variant for contrast. Vote totals are large and centred.

### Politician profile

- Full-width photographic banner with a framed avatar overlapping the lower edge, name in light blue, role line in white.
- One stat strip under the banner with five metrics, each with a label, value and coloured progress bar (Election Stamina, Political Power, Campaign Org, Name Recognition, Approval Rating).
- Two columns below: "Personal Info" card with ruled key-value rows (Status, Gender, Race, Religion, Class, Age, Health, Account Age, social handles); right column cards for Description, Affiliations, Finances with green money amounts and sub-rows for tier, party tax and caucus tax.
- Lower cards: history tabs and tables (Player History, Electoral History).

### Party page

- Photo banner with party logo circle and title. Tabs: Overview, Elections, Leadership PACs, Realignment, DNC.
- Two columns: left "Party Officials" with square portraits for Chair, Deputy Chair, Treasurer and committee members; right "Party Description" and "Party Info" (members with View link, official stances, treasury rows).
- Full-width "Caucuses" card with logo, coloured caucus name, chair portrait and name, members count, stances stacked with coloured arrows and icons, and influence percentage.
- "Members" card with search, paging and a dense politician table.
- "State Parties" card with state flags, chair and deputy chair avatar links, strength percentage and green treasury totals.

### Party directory

- One table on a card, no per-party cards: party link, chair portrait and link, members, three stance rows with coloured text, strength percentage, Discord link.
- Below: "Open Petitions and Mergers" explanation and empty-state line, then "Hourly Handicap" blocks with numeric breakdown rows.

### Politicians directory and seat maps

- Banner with a flag tile and "American Politicians". Tabs: States, Population, Parties, Users.
- Card with search field, page counter and paging arrows above a table: Name with portrait, Party logo, Caucus logo, State flag and name, CF, LC, ES, PP, Discord.
- Map pages use the same banner and a seat tab strip (Governors, Senators, Representatives, State Senators, State Representatives), one map card with floating zoom buttons and a member table below with state, party, caucus, seats, presidential alignment and committees.

### United States Code and Terena Code reference

- Banner "United States Code" with book photograph and emblem; tab strip shares executive navigation.
- Search field with a magnifier icon in a rounded input.
- Title chips in a 4-column grid on desktop and 2 columns on mobile, each with a truncated title and a rounded count pill.
- For each chapter, a dark card with chapter heading and a table: section number, Policy, Current Law (value plus Enacted or Amended pill), Effects (stacked green or red metric chips with direction and value), History (round clock icon button with a count).
- Below the code: "Passed Bills" and "Failed Bills" cards, each with a table (Resolution, Title, Sponsor with portrait and coloured link, Votes with chamber prefixes, Introduced, Passed or Failed week) plus search and paging.
- This is the strongest model for a Terena Code page: table rows show current law, concrete effects and a history control instead of long prose.

### Executive

- Banner "The White House" with 8 tabs: Oval Office, Office of the President, Cabinet, 25th Amendment, Department, U.S. Code, Metrics, Federal Reserve.
- Left card: President and Vice President rows with seal medallion, square portrait, name and party link. Right card: "The Presidency", a short paragraph and a "Powers of the Office" pill.
- Four compact stat cards below: Record, Approval Now, Environment, Time in Office. Each has a label, large value and a short trend note.

### Supreme Court

- Banner "The Supreme Court" with seal.
- One large card with centred heading and rule, Chief Justice centred in a 128px gold-bordered square portrait with name, "Pending confirmation" and timer. Then a 4-column grid of 8 Associate Justices with 96px white-bordered portraits, name, party colour or "Vacant".
- Below: two cards side by side, description at left and a ruling or appeal form at right with a text input and full-width submit button. An "Executive Order Review" card follows.

### Elections

- Presidential hub: centred card "The 2036 Presidential Election", status pill "Registration Open", timer "Voting in 22 wks", list rows for each party primary with party icon and chevron, a locked General Election row, and a collapsed "How Polling Works" block.
- TwoSeventy forecast: separate light site with top wordmark and tabs (Overview, Senate, House, Governors, Primaries), centred headline card ("Democrats are expected to hold 25 governorships"), state grid, ballots table and "Past cycles" list.
- Election night: custom results board with white on black, large serif state labels, party totals in blue and red, majority bar with midpoint marker, map legend checkboxes, zoom buttons, state callouts and a state results table. This is dense result display rather than a generic dashboard.

### History and media

- Archives: banner, tabs (Transparency, Timeline, Chamber Composition, Pandemics), category filter pills, year buttons, then a chronological timeline with coloured round icons, event cards, titles, one-line summaries, week dates and right-aligned category pills. Long pages (22,080px measured) remain scannable because of filters and repeated row rhythm.
- Front Page: banner "The Front Page", tabs (Featured News, Media Outlets, Create), category chips with icons. Three columns: left outlet/featured stories, centre Top Stories with large photos, right Election Coverage list. A full-width article table sits below with outlet, category, views and date.

### Markets

- Embedded PowerFinance bar, ticker tape, four KPI cards (index, market value, sectors, advancing/declining), three ranked cards (Most active, Top gainers, Top losers) with symbols, names and percentage pills, a treemap "Market map" with sector tiles, then a market listings table and pagination.

## 4. What Lorsain should adopt

Lorsain keeps its own branding, parties, map assets and institutions. The transferable ideas are structural.

1. **One institutional banner with one tab strip.** Build a shared `InstitutionHeader` on the `--lr-*` tokens: deterministic navy geometric or map background, emblem tile with original SVG, title plus short subtitle, then a single tab row inside the same rounded container. Use the same 44px pill buttons with active steel and inactive blue. Remove extra header rows of buttons.
2. **Banner height and proportions.** Use a fixed 160 to 180px banner above a single tab strip. Keep 1272px content width inside the 1140 to 1280px shell. On mobile, stack emblem left and title right and let tabs wrap to two or three rows.
3. **Dense tables first.** Assembly membership, committees, leadership elections, accountability targets, governors, parties, politicians and the Terena Code should lead with searchable tables rather than stacked cards. Use 48 to 60px rows for directories, 12px 8px cell padding, circular 32px member portraits, party colours for names, green for money, and a right-side pager.
4. **Two-column institutional overviews.** Use a wide left column for people and seats (leadership grid or hemicycle) and a narrow right column for facts and context (description, chamber info, key dates). Section titles centred with a rule match the reference; a compact left-aligned variant is acceptable where it reads better.
5. **Bill pages as a working file.** Lead with bill title, number and topic pills. Split About This Bill (status rows, sponsor and cosponsors with portraits, committees) from Bill Text, vote tallies, provisions table and action timeline. Put vote totals in large readable numbers.
6. **Stat strip for profiles.** Politician and player profiles should show five compact metrics with coloured bars above the personal information and finance cards. Use square portraits for offices and courts, circular for directories.
7. **Terena Code directory.** Use title chips with counts, then chapter tables with section number, policy, current law, effect chips and a history control. Pair it with passed and failed bill tables below. This directly matches the requested enacted-law directory and drafting discovery.
8. **Contextual alerts below the tab strip.** Place crisis and shutdown notices as a full-width red block between the tab strip and page content with one action button. Keep public crisis explanation here and link to the full Situation Room.
9. **Elections and forecast split.** Keep election hubs compact and list based. Use a distinct lighter forecast surface for forecasts and a dark results board for certified or live results, with clear labels that separate polling, projection and count.
10. **Media and Chronicle.** Use a three-column front page on desktop (outlets, lead stories, side lists), category chips, and a dense article table with pagination. Keep the masthead identity and avoid repeating a separate news homepage.
11. **Governors and provincial assemblies.** Use the seat-map pattern: banner, segment tabs for map views, one map card with zoom controls, then a dense table of governors or delegates with province, party, seats and alignments.
12. **Mobile.** Keep the top bar to 80px with three round quick actions. Keep content margins at 24px. Let tables scroll horizontally instead of crushing columns. Keep tab buttons at 44px height and wrap them inside the banner block.
13. **One primary local navigation per sub-system.** Large economic tools can keep a compact local bar (as PowerFinance does) instead of expanding the global menu. The global menu stays to Politics, Elections, Economy, World and the Chronicle.

## 5. Limits

- Signed-in PPUSA areas could not be reviewed: member requests, floor calendar, cabinet tools, metrics, Federal Reserve, foreign policy, drafting forms, committee hearing workflows and caucus tools. Only their existence in menus and redirect behaviour is recorded.
- The PPUSA site uses photographs for banners and portraits. Lorsain must not copy those assets. Lorsain's AGENTS.md requires original deterministic graphics or properly licensed portraits only. Lorsain banner backgrounds should be deterministic vector patterns or original map crops, not photographs of real institutions.
- TwoSeventy and PowerFinance are separate visual surfaces within PPUSA. Their typography and colour should not leak into the main dark slate player shell except where a clearly separate tool needs its own compact navigation.
- Measurements come from one viewport pair (1440x1000 and 390x844) on 2026-12-23. Dynamic content and banners can change heights.

## 6. Local screenshot index

Screenshots are kept outside version control under `.cache/ppusa/`. Representative files:

| File                                                                                                       | Content                                          |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `discover-home.png`                                                                                        | Home hero, ticker and campaign band at 1440px    |
| `discover-chambers_2.png`, `discover-chambers_1.png`                                                       | House and Senate overview banners and tab strips |
| `b2-chambers_2_committees.png`, `b2b-chambers_1_committees.png`                                            | Chamber committee tables                         |
| `b2-chambers_2_elections.png`, `b2b-chambers_1_elections.png`                                              | Leadership election tables                       |
| `b2-committees_17.png`, `b2b-committees_3.png`                                                             | Committee detail pages                           |
| `b2-resolutions_601.png`, `b2b-resolutions_610.png`                                                        | Bill and nomination pages                        |
| `b2-users_1054.png`, `b2b-users_1001.png`                                                                  | Politician profiles                              |
| `b2-parties_1.png`, `b2b-parties_2.png`                                                                    | Party pages                                      |
| `discover-national_politicians.png`, `discover-national_parties.png`, `discover-national_states.png`       | Directories                                      |
| `b2-maps_representatives.png`, `b2b-maps_senators.png`                                                     | Seat maps                                        |
| `discover-executive.png`, `discover-supreme-court.png`                                                     | Executive and Court                              |
| `discover-executive_laws.png`                                                                              | United States Code                               |
| `discover-media.png`, `discover-history.png`, `b3-transparency.png`                                        | Media, archives and ledger                       |
| `discover-elections_overview.png`, `discover-presidential_overview.png`, `b3-election-night.png`           | Elections surfaces                               |
| `discover-economy_stock-market.png`                                                                        | Embedded market surface                          |
| `mobile-chambers_2.png`, `mobile-home.png`, `mobile-executive_laws.png`, `mobile-national_politicians.png` | Mobile layouts at 390x844                        |
| `tall-*.png`, `preview-tall-*-*.png`                                                                       | Full-page captures and resized slices            |
| `*-report.json`, `inspect-*.json`, `probe*.json`, `texts.json`                                             | Captured DOM, text, style and geometry data      |
