# Phase 10 visual evidence manifest

Environment: isolated `lorsain_phase10`, web `:3010`, portraits `.data/portraits-phase10`.

| File | Route / context | Role | Theme | Viewport |
| --- | --- | --- | --- | --- |
| after/01-homepage-light.png | `/` | public | light | 1440 |
| after/02-news-light.png | `/news` | public | light | 1440 |
| after/02b-news-dark.png | `/news` | public | dark | 1440 |
| after/03-assembly-light.png | `/assembly` | public | light | 1440 |
| after/03b-assembly-dark.png | `/assembly` | public | dark | 1440 |
| after/04-directory-light.png | `/politicians` | public | light | 1440 |
| after/04b-directory-dark.png | `/politicians` | public | dark | 1440 |
| after/04c-directory-leadership-light.png | directory leadership filter | public | light | 1440 |
| after/05-president-dossier-light.png | Mara Velic | public | light | 1440 |
| after/06-party-lab-light.png | `/parties/PARTY_LAB` | public | light | 1440 |
| after/07-cabinet-light.png | `/executive/cabinet` | public | light | 1440 |
| after/08-ministry-finance-light.png | finance | public | light | 1440 |
| after/08b-ministry-finance-dark.png | finance | public | dark | 1440 |
| after/09-ministry-labour-light.png | labour | public | light | 1440 |
| after/09b-ministry-economy-light.png | economy | public | light | 1440 |
| after/10-agenda-unelected-light.png | `/agenda` | A Aria | light | 1440 |
| after/11-agenda-candidate-light.png | `/agenda` | C Cora | light | 1440 |
| after/12-campaign-auth-light.png | `/campaign/{id}` | C Cora | light | 1440 |
| after/13-ministry-finance-auth-light.png | finance | F Felix | light | 1440 |
| after/14–19-*-mobile-* | assembly/news/directory/cabinet/agenda/campaign | mixed | light/dark | 390 |
| walkthroughs/* | organize + campaign actions | A/C | light | 1440 |
| returning-player/* | agendas after 1-month sim | A–F | light | 1440 |
| portrait-contact-sheet/* | atlas | n/a | n/a | n/a |

## Known limitations

- Default directory page still mostly initials (atlas is leadership-weighted).  
- Authenticated home may still show marketing hero.  
- Campaign action buttons use short labels; full identity is in the row title + feedback string.
