# GitHub remote setup

Local Phase 0 work is complete at `C:\Users\zydlo\OneDrive\Desktop\lorsain_online` with commits on `master`.

The GitHub remote was **not** created yet because `gh` is not authenticated on this machine. One local auth step is required.

## Create and push the remote

```powershell
cd C:\Users\zydlo\OneDrive\Desktop\lorsain_online
gh auth login -h github.com -p https -w
gh repo create lorsain-online --private --source=. --remote=origin --description "Persistent multiplayer political simulation — Phase 0 planning" --push
```

Expected remote: `https://github.com/gamerlovesdogs17/lorsain-online` (adjust owner if your login differs).

After auth succeeds, you can also ask the agent to run the `gh repo create ... --push` command.

Repo visibility is tracked as open decision **OD-B02** in `docs/OPEN_DESIGN_DECISIONS.md` (default lean: private until closed alpha).
