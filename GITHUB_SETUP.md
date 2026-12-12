# GitHub remote setup

Local Phase 0 work is complete at `C:\Users\zydlo\OneDrive\Desktop\lorsain_online` with commits on `master`.

Creating the GitHub remote requires authentication. From this folder, run:

```powershell
gh auth login -h github.com -p https -w
```

Complete the device flow in the browser, then:

```powershell
gh repo create lorsain-online --private --source=. --remote=origin --description "Persistent multiplayer political simulation — Phase 0 planning" --push
```

Expected remote: `https://github.com/gamerlovesdogs17/lorsain-online` (adjust owner if your login differs).

Repo visibility is tracked as open decision **OD-B02** in `docs/OPEN_DESIGN_DECISIONS.md` (default lean: private until closed alpha).
