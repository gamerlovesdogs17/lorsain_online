# Upstream license and provenance

## Upstream pin

| Field                  | Value                                                                                            |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| Repository             | https://github.com/lakesidegamedev/AHDGame                                                       |
| Branch                 | `development`                                                                                    |
| Full SHA               | `2eea854f2ba4f40046a0a5a8e8f91dc6dafa6995`                                                       |
| Commit date            | 2026-12-13 21:46:25 -0500                                                                        |
| Subject                | docs(agents): document funded producer market default and cross-border group parity test (#8932) |
| Package version at pin | `1.21.0` (`package.json`)                                                                        |
| Local reference branch | `upstream/ahd-original`                                                                          |
| Integration branch     | `rebase/ahd-integration`                                                                         |
| Selection rationale    | Current `development` tip at import time; documented working Quick Start; CI on this branch      |

Do not silently float upstream during the initial baseline. Re-pin deliberately and update this file.

## License

- **License file:** `LICENSE.md` — **PolyForm Noncommercial 1.0.0**
- **Required Notice:** `Copyright Lakeside Games (https://lakesidegames.net)`
- Lorsain remains a **private, noncommercial hobby** project.
- Do **not** claim ownership of upstream code.
- Do **not** remove required notices during rebranding.
- Do **not** represent Lorsain as an official Lakeside Games product.
- **"A House Divided"** name and logo are trademarks — replace in player-facing UI while retaining legal attribution.

## Third-party assets

Inspect fonts, maps, vendored packages and imagery under their own licenses before redistribution. When uncertain, preserve the dependency reference and substitute appropriately licensed material.

## Provenance recovery

```bash
git fetch origin upstream/ahd-original
git log -1 upstream/ahd-original
# Compare to lakesidegamedev/AHDGame development
```
