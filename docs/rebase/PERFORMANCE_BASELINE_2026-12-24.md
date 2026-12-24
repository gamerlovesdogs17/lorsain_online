# Application performance and hosting baseline (2026-12-24)

Branch: `rebase/ahd-integration`, measured at `f35fe8953` with later uncommitted follow-up work present in the working tree.
Environment: local Windows machine, loopback only, no network, no TLS and no CDN. Measurements are a reproducible engineering baseline, not a production latency guarantee.

## Method

- Reusable read-only script: `scripts/rebase/measure-baseline.mjs`. Run with `node scripts/rebase/measure-baseline.mjs --write`. It performs no database writes, no sign-in and no server restarts. Raw output from this run is in the ignored local file `.cache/baseline-measure.json`.
- Primary target: `http://127.0.0.1:3019`, the isolated production build serving disposable database `lorsain-2-dev-terena-owner-test-20261224-v2`.
- Preview target: `http://127.0.0.1:3017`, older isolated build serving `lorsain-2-dev-terena-processing-internal-alpha-20261223-p1`.
- For each page the script sends one first request, then four warm requests. "First" means the first request in this run against a server that was already warm from earlier work; it is not a true cold process start. Warm figures are the median of four requests.
- HTML bytes are decoded response bytes received by Node `fetch`. Wire bytes were separately checked with `curl -H "Accept-Encoding: gzip"` for selected pages.
- Referenced JS and CSS sizes are the uncompressed files served in `/_next/static/` tags found in the page HTML, mapped to `.cache/lorsain-build/static/`. They are not compressed transfer sizes.
- Database sizes come from read-only `db.stats()` on the local `rs0` MongoDB.
- Server memory comes from Windows `Get-Process` and `tasklist` for the listening PIDs 18556 (3019) and 15468 (3017). Other local test activity was running during part of the measurement.

## HTTP timings and payloads, primary target (port 3019)

Measured at `2026-12-24T03:36:39.610Z`.

| Page                    | First total | Warm median total | Warm median TTFB | Warm min-max | Decoded HTML | JS chunks | Referenced JS | Referenced CSS |
| ----------------------- | ----------: | ----------------: | ---------------: | ------------ | -----------: | --------: | ------------: | -------------: |
| `/`                     |    107.4 ms |           45.1 ms |          35.5 ms | 43.1-79.9 ms |    162,255 B |        20 |     852.9 KiB |      451.0 KiB |
| `/country/ter`          |     38.6 ms |           35.7 ms |          25.8 ms | 34.1-36.7 ms |    400,483 B |        23 |   1,128.6 KiB |      451.0 KiB |
| `/assembly`             |     43.7 ms |           45.4 ms |          27.2 ms | 44.5-47.0 ms |    638,055 B |        21 |     914.5 KiB |      451.0 KiB |
| `/assembly/code`        |     52.9 ms |           52.9 ms |          39.2 ms | 48.7-58.9 ms |    854,038 B |        19 |     827.0 KiB |      451.0 KiB |
| `/assembly/legislation` |     36.0 ms |           30.7 ms |          20.5 ms | 30.1-39.6 ms |    408,118 B |        33 |   1,556.5 KiB |      451.0 KiB |
| `/court`                |     32.2 ms |           33.8 ms |          22.9 ms | 30.8-35.0 ms |    407,694 B |        19 |     835.3 KiB |      451.0 KiB |
| `/situation-room`       |     35.9 ms |           36.5 ms |          26.0 ms | 32.1-44.5 ms |    414,959 B |        20 |     873.3 KiB |      451.0 KiB |
| `/elections`            |     28.1 ms |           16.9 ms |          13.6 ms | 16.3-26.4 ms |    130,003 B |        20 |     819.5 KiB |      451.0 KiB |
| `/parties`              |     32.7 ms |           41.8 ms |          31.2 ms | 30.7-45.6 ms |    404,024 B |        21 |     835.1 KiB |      451.0 KiB |
| `/economy`              |     31.4 ms |           33.7 ms |          22.2 ms | 27.9-36.0 ms |    402,075 B |        19 |     831.3 KiB |      451.0 KiB |
| `/chronicle`            |     41.0 ms |           28.5 ms |          18.9 ms | 28.4-28.7 ms |    408,459 B |        19 |     816.4 KiB |      451.0 KiB |

Wire size with gzip from `curl` on the same build:

| Page                    | Wire bytes |
| ----------------------- | ---------: |
| `/`                     |   43,947 B |
| `/country/ter`          |  119,506 B |
| `/assembly`             |  143,425 B |
| `/assembly/code`        |  155,898 B |
| `/assembly/legislation` |  121,221 B |

Every measured page returned HTTP 200. Loopback warm response times are fast (17-53 ms), so the immediate client concern is payload and JavaScript volume, not local server latency. Most pages ship about 400 KiB of decoded HTML/RSC data and `/assembly` and `/assembly/code` are 638-854 KiB. The `/assembly/legislation` page loads 33 script chunks and about 1.56 MiB of uncompressed JavaScript.

## Preview target comparison (port 3017)

Measured at the same time against the older build and preview database. Warm median total was 4 to 7 times higher than on port 3019 (warm median, first total in brackets): `/` 359.5 ms (649.3 ms), `/country/ter` 222.1 ms (271.4 ms), `/assembly/code` 337.8 ms (372.1 ms), `/court` 177.8 ms (337.5 ms). Process 15468 was older and possibly busier; this is a build and activity comparison, not a controlled release benchmark.

Preview decoded HTML bytes matched the current build within about 2 percent.

## Static build assets (`.cache/lorsain-build/static`)

| Extension | Files | Total size |
| --------- | ----: | ---------: |
| `.js`     |   864 |  22.18 MiB |
| `.css`    |     7 |   0.45 MiB |
| `.ttf`    |     6 |   1.26 MiB |
| `.png`    |     2 |   0.01 MiB |

The build contains 864 JavaScript chunks. A single page references 19-33 of them, so per-route JavaScript and shared chunk duplication are worth reviewing before hosting decisions.

## Database size (read-only `db.stats()`)

| Database                                                     | Collections | Indexes | Documents | Data size | Storage size | Index size | Total allocated |
| ------------------------------------------------------------ | ----------: | ------: | --------: | --------: | -----------: | ---------: | --------------: |
| `lorsain-2-dev-terena-owner-test-20261224-v2`                |         425 |     521 |     8,132 |  17.6 MiB |     14.8 MiB |    5.3 MiB |        20.1 MiB |
| `lorsain-2-dev-terena-processing-internal-alpha-20261223-p1` |         424 |     520 |     8,059 |  17.6 MiB |     14.5 MiB |    5.2 MiB |        19.7 MiB |

Both are young, lightly played worlds (about 8,000 documents). They do not represent a mature multiplayer world. The earlier five-year baseline in `docs/rebase/STAGE_8_RESOURCE_OPTIMIZATION.md` recorded about **376.4 MiB allocated** (198.8 MiB collection storage plus 177.6 MiB index storage) and 688.1 MiB uncompressed BSON at 952,408 documents. Hosting storage must be sized for that growth, not for the 20 MiB opening world.

## Server process memory (observed snapshot)

| Server                |   PID |                            Working set at first check | Working set later | Private bytes later |
| --------------------- | ----: | ----------------------------------------------------: | ----------------: | ------------------: |
| 3019 production build | 18556 |       694 MiB (728,080,384 bytes; tasklist 711,016 K) |           840 MiB |             925 MiB |
| 3017 preview build    | 15468 | 1,118 MiB (1,172,119,552 bytes; tasklist 1,144,648 K) |         2,618 MiB |           3,299 MiB |

Memory is RSS on Windows and was not capped. The 3017 sample was taken while it and the other build had served benchmark traffic and other local test activity. It shows that the server can hold well above 512 MiB of memory; it is not a stable steady-state figure and no heap limit was imposed.

## Render hosting estimate near $25 per month

This is an estimate based on measured size and publicly listed prices checked on 2026-12-24. It is not a purchase recommendation and no infrastructure was purchased or configured. List prices:

- Render web service: $7/month for 0.5 CPU and 512 MB RAM; $25/month for 1 CPU and 2 GB RAM. Hobby workspace is $0; Pro workspace is $25 plus compute. Persistent disks are $0.25 per GB per month. Hobby includes 5 GB bandwidth; Pro includes 25 GB, then $0.15 per GB. Sources: <https://render.com/pricing>, <https://render.com/hosting/nodejs>, <https://render.com/docs/disks>.
- MongoDB Atlas: Free tier 512 MB; Flex from $8/month (5 GB storage, 100 operations per second base, capped at $30/month by operations per second); Dedicated M10 lists from $0.08/hour, about $56.94/month in the listed region (2 GB RAM, 10 GB minimum storage). Sources: <https://www.mongodb.com/pricing>, <https://www.mongodb.com/docs/atlas/billing/atlas-flex-costs>.

| Option                                       | Components                                              | Estimated monthly | Assessment                                                                                                                                                                    |
| -------------------------------------------- | ------------------------------------------------------- | ----------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A: cheapest always-on app plus free database | Render 0.5 CPU / 512 MB ($7) + Atlas Free 512 MB ($0)   |                $7 | Not recommended. Measured web memory 694-840 MiB exceeds 512 MB; Atlas Free 512 MB is too small for the 376 MiB five-year world plus growth and has no production guarantees. |
| B: measured-fit app plus free database       | Render 1 CPU / 2 GB ($25) + Atlas Free 512 MB ($0)      |               $25 | Fits the web memory snapshot but the database remains the weak point. Also leaves no budget for a separate turn worker or backup disk.                                        |
| C: larger app plus paid shared database      | Render 1 CPU / 2 GB ($25) + Atlas Flex $8-21            |            $33-46 | Closest fit for closed alpha if memory cannot be reduced below 512 MB. Flex capacity depends on turn-loop operations per second, which were not measured here.                |
| D: optimized app on small instance plus Flex | Render 0.5 CPU / 512 MB ($7) + Atlas Flex $8-21         |            $15-28 | Within the $25 target only if the web process is optimized below 512 MB and the database stays in the low Flex band. Current memory evidence does not yet support this.       |
| E: dedicated database                        | Render 1 CPU / 2 GB ($25) + Atlas M10 (~$57)            |              ~$82 | Exceeds the target by a wide margin.                                                                                                                                          |
| Extra services                               | Render persistent disk for local backups, 10 GB ($2.50) |             $2.50 | Needed only if backups stay on a Render disk. A separate always-on background worker adds at least $7/month.                                                                  |

### Findings for the next optimization pass

1. Reduce shared server memory before choosing the 512 MB tier. The measured process held 694-840 MiB on the current production build even before a heavy multiplayer load test.
2. Reduce page payload. Several pages send 400 KiB or more of HTML/RSC, and `/assembly/code` sends 854 KiB. Shared layout and page data serialization should be reviewed.
3. Split or trim client JavaScript. A typical page references 19-23 chunks and 0.8-1.1 MiB of uncompressed JS; `/assembly/legislation` reaches 33 chunks and 1.56 MiB.
4. Measure a capped-memory production server and authenticated pages next. This run did not set `--max-old-space-size`, did not use Lighthouse or browser timing metrics (TTFB, LCP, TTI, hydration), and did not measure API latency, turn processing or worker memory.
5. Size database storage for the five-year world, not the opening world. Confirm Atlas Flex operation budgets against a real turn before committing to the low band.

## Optimization pass: translation and shell bootstrap

The first optimization pass targets the shared layout and translation payload rather than individual pages.

Observed before the change on the running build for `d4ace12b6` (raw decoded HTML bytes, isolated port 3019, script `.cache/rebase/measure-baseline.mjs`):

| Route            | Signed out bytes | Signed in bytes | Warm median (signed in) |
| ---------------- | ---------------: | --------------: | ----------------------: |
| `/`              |          162,255 |         398,194 |                 34.6 ms |
| `/assembly`      |          638,874 |         638,045 |                 64.8 ms |
| `/assembly/code` |          855,602 |         855,056 |                 66.3 ms |
| `/court`         |          407,694 |         406,899 |                 37.4 ms |
| `/politics`      |          489,090 |         488,265 |                 53.7 ms |
| `/profile`       |          414,831 |         521,889 |                 82.8 ms |

The extra size came from sending the whole English catalog (17 namespaces, about 388 KiB of JSON) on routes without client-catalog rules and on every signed-in route through `app/template.tsx`.

Changes:

- Added client-catalog rules for the shared Terena institutional pages: `/assembly`, `/court`, `/government`, `/politics`, `/factions`, `/provinces`, `/history`, `/parties`, `/economy`, `/chronicle`, `/situation-room`, `/budget` and `/constitution`. Each rule contains only the namespaces that reachable client components translate.
- Changed `app/template.tsx` to load only the route namespaces for ordinary players on mapped and public content routes, while staff and unmapped routes keep the full catalog. The route's namespaces are now loaded directly instead of loading the full catalog and picking from it.
- Added `src/i18n/catalogLoader.ts`, which caches each resolved locale namespace and merges German copy over the English fallback once per process instead of rebuilding the full catalog for each request. The root layout now loads only the shell namespaces plus `layout`, and reads the locale from the cookie without invoking the full request catalog.
- Added `src/lib/layout/shellBootstrap.ts`, a 30 second process cache for registered countries, enabled countries, the active preset and country-name overrides. The root layout previously repeated those country and game-state reads on every page render.
- Extended `scripts/rebase/measure-baseline.mjs` with optional signed-in measurements when `BASELINE_EMAIL` and `BASELINE_PASSWORD` are set.

Checks: focused i18n and layout tests passed (31 tests across `clientCatalog`, `catalogLoader`, `RouteIntlProvider` and `layout.telemetry`), ESLint passed for the touched files, and Prettier passed. `npm run typecheck` reported only errors in sibling workstream files (`portraits/service.ts` and `npcCoalitionHost.ts`) with no errors in these files.

After-build measurements are pending the integrated production build. The saved before snapshot is `.cache/perf-agent-before-auth.json` in the ignored cache folder.

## Not measured

- True cold page loads after a fresh process start.
- Network latency, TLS, CDN, or remote MongoDB round trips.
- Time to meaningful content, time to interaction, hydration errors, browser memory, or mobile CPU throttling.
- Authenticated player or staff page timings and API latency.
- Turn-processing time, phase round trips, worker memory, election and legislation processing.
- Long-horizon database growth under production retention, and Render runtime behaviour under its 512 MB or 2 GB limits.

## After-build measurements (2026-12-24T05:02Z, isolated production build `f9350dda0`)

Measured with `scripts/rebase/measure-baseline.mjs` against the isolated build on port 3019 and `lorsain-2-dev-terena-owner-test-20261224-v2` (4 runs per page, warm medians, loopback only). The signed-in row used `owner.player@lorsain.test`. Raw results: ignored `.cache/perf-after.json`.

Signed-in response size and warm median before -> after:

| Route            | Before bytes | After bytes | Before warm | After warm |
| ---------------- | -----------: | ----------: | ----------: | ---------: |
| `/`              |      398,194 |     121,092 |     34.6 ms |    16.8 ms |
| `/assembly`      |      638,045 |     341,713 |     64.8 ms |    28.6 ms |
| `/assembly/code` |      855,056 |     558,810 |     66.3 ms |    36.6 ms |
| `/court`         |      406,899 |     103,578 |     37.4 ms |    16.9 ms |
| `/politics`      |      488,265 |     181,022 |     53.7 ms |    51.7 ms |
| `/profile`       |      521,889 |     234,415 |     82.8 ms |    59.0 ms |

Public page response size and warm median after the changes:

| Route                   | Warm median | HTML/RSC bytes | Referenced JS |
| ----------------------- | ----------: | -------------: | ------------: |
| `/`                     |       44 ms |        162,262 |     852.9 KiB |
| `/country/ter`          |     33.1 ms |        333,325 |   1,128.6 KiB |
| `/assembly`             |     33.3 ms |        342,542 |     915.0 KiB |
| `/assembly/code`        |     38.4 ms |        559,639 |     824.4 KiB |
| `/assembly/legislation` |     13.6 ms |        111,786 |   1,556.0 KiB |
| `/court`                |     14.1 ms |        104,430 |     839.8 KiB |
| `/parties`              |     13.3 ms |         98,255 |     837.0 KiB |

`/assembly/legislation` still references 33 JS chunks totaling about 1.56 MiB, and `/country/ter` references about 1.13 MiB; client bundle composition remains the main follow-up. Native turn processing on the disposable Windows clone took 4.0-9.9 s reported duration for turns 4-11 (turn 11 wall time 7.7 s), with one process and local MongoDB. This is a single-user measurement, not a production worker benchmark.

Not measured on this build: true cold page load after process restart, browser time-to-interactive and hydration metrics, API latency under load, worker heap over a full horizon, and Linux/Render 512 MB or 2 GB container behavior. The final rebuilt bundle must be rechecked for cold starts after the last code commit.

## Status against closed-alpha targets (2026-12-24)

No further optimization pass was completed after the translation and shell-bootstrap work above. On the latest port 3019 rebuild (`68302897a`) the process booted at 350 MB RSS, sampled 494 MB heap and 655 MiB RSS after verification, and read 552 MiB working set afterwards; samples across the final builds span about 552 to 744 MiB. Measured values still miss the targets:

| Target                                                   | Observed                                                                                                                                                                                                                                 | Status      |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| Web process 350 to 400 MiB sustained, peak below 450 MiB | 694 to 840 MiB working set earlier; 725 MB working set on the `eeb54bbec` port 3019 build; 604 MB RSS with a 469 MB heap sample on the final port 3019 build                                                                             | Not met     |
| Cold page response below 2 seconds                       | 5.54 seconds cold first `/` on the `eeb54bbec` build                                                                                                                                                                                     | Not met     |
| Legislation JavaScript below about 800 KiB               | About 1.56 MiB referenced on `/assembly/legislation`                                                                                                                                                                                     | Not met     |
| Five-year database below 250 MiB                         | 376.4 MiB allocated on the earlier migrated five-year world; the final qualified five-year world ended at 419.3 MiB allocated (212.2 MiB collection storage plus 207.0 MiB indexes, 442 collections, 1,036,604 documents) on `873fd0d49` | Not met     |
| Total recurring cost at or below $25 monthly             | Render-only estimate: $7 (512 MB web) plus a database; the 694 to 840 MiB web footprint does not fit 512 MB, and Atlas Free is too small for the five-year world                                                                         | Unqualified |

The horizon qualification workers on the final code were also observed at about 2.0 to 2.1 GB working set per worker while processing turns (2,070 MB and 2,146 MB on 2026-12-24). That exceeds a 512 MB instance for the worker alone, and the co-located web, worker and database memory has not been qualified on Render or Linux. These resource targets remain release blockers.

## Implementation-batch measurements (2026-12-24, after `679bab2b0`)

Measured on the rebuilt isolated production build served on port 3019 against the disposable owner-testing database. These figures supersede the earlier status table where they differ; they do not qualify the earlier long horizons.

| Metric                                |                               Before this batch |                                                                         After this batch | Target                                                     |
| ------------------------------------- | ----------------------------------------------: | ---------------------------------------------------------------------------------------: | ---------------------------------------------------------- |
| `/assembly/legislation` referenced JS |                          1,556.5 KiB, 33 chunks |                                                                     881.5 KiB, 21 chunks | Below about 800 KiB, still missed                          |
| `/assembly/legislation` warm response |                                         30.7 ms |                                                                                    14 ms | Below 2 s cold, not measured cold                          |
| `/assembly/legislation` HTML          |                                       408,118 B |                                                                                  106 KiB | Information only                                           |
| `/` warm response                     |                                         45.1 ms |                                                                                    56 ms | Below 2 s cold, not measured cold                          |
| Port 3019 process memory              | 552 to 744 MiB working set; 604 MB RSS observed |                           heap used 478,707,104 B; RSS 695,259,136 B; working set 772 MB | 350 to 400 MiB sustained, peak below 450 MiB, still missed |
| Worker, compiled versus tsx, one turn |                tsx: RSS 1,279 MB, heap 1,038 MB |                               compiled: RSS 486 MB, heap 228 MB; 4 turns peak 579 MB RSS | About 2 GB reduction sought; compiled bundle is 30.7 MiB   |
| Five-year database                    |                 419.3 MiB allocated at Turn 319 | Clone cleanup: documents 1,036,604 to 918,404, BSON 735.9 to 583.5 MiB (minus 152.4 MiB) | Below 250 MiB, not yet shown on a fresh horizon            |
| Ten-year database                     |                 624.9 MiB allocated at Turn 559 |                                                                     Unchanged, preserved | Information only                                           |

Compiled worker measurements come from `docs/rebase/WORKER_RESOURCE_OPTIMIZATION_2026-12-24.md`; the storage clone measurements come from `docs/rebase/RESOURCE_OPTIMIZATION_2026-12-24.md`. The horizon worker was compiled with `node scripts/rebase/build-living-world-worker.mjs`, but no full horizon was rerun on the compiled bundle. The web process improvement was not sufficient to fit a 512 MB Render web instance; a Linux or container-limited measurement and a Render-only cost plan under $25 per month remain unproven. True cold process start, browser time-to-interactive, API latency under load and worker heap over a full horizon at production retention remain unmeasured.
