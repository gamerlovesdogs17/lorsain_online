# Chronicle editorial system

## Goal

Present public simulation records as a political newspaper, not a flat event feed.

## Composition

- Masthead: The Terena Chronicle + fictional edition date
- Lead story: highest non-routine ranked development, with contextual dek where supported
- Secondary rail: categorized developments (Government, Assembly, Parties, Elections, Briefing)
- Endorsement roundup: when ≥3 endorsement events would otherwise dominate, group into one briefing with sample notices
- Empty state: honest quiet-world copy + links to history/assembly/statistics

## Constraints

- Uses audit-log / public records only
- Fictional Terena calendar via `formatGameDate` / `labelGameCalendar`
- No invented quotations, motives, or future outcomes
- Does not rewrite authoritative history — grouping is presentation-only

## Files

- `apps/web/src/app/news/page.tsx`
- `apps/web/src/components/news/PoliticalNewsFeed.tsx`
- Chronicle CSS in `apps/web/src/styles/shell.css`
