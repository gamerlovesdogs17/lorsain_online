# Phase 5A process bench

Captured: 2026-12-12T14:25:38.608Z

**Limitation:** Local OS cannot enforce Render 512MB/0.5CPU cgroups (Windows/dev). RSS samples are observational, not proof of envelope fit under hard caps.

Envelopes: web 512MB/0.5CPU · worker same · postgres 256MB.

Architecture: Retain always-on Starter worker ($7). Cron rejected for launch: institutional vote/election deadlines need ≤15–30m wakeups; Cron cold-start + Hobby bandwidth constraints add risk for little savings vs reliability.

```json
[
  {
    "label": "limitation",
    "note": "Local OS cannot enforce Render 512MB/0.5CPU cgroups (Windows/dev). RSS samples are observational, not proof of envelope fit under hard caps."
  },
  {
    "label": "postgres_db_size",
    "result": {
      "bytes": "22649879",
      "pretty": "22 MB"
    }
  },
  {
    "label": "postgres_backends",
    "result": {
      "backends": 73
    }
  },
  {
    "label": "population",
    "result": {
      "on_stage": 853,
      "reserve": 22,
      "human_active": 286
    }
  },
  {
    "label": "stv_import",
    "ms": 34.2,
    "note": "Use packages/db resolve-election integrity for full STV timing"
  },
  {
    "label": "http_api_health",
    "route": "/api/health",
    "status": 200,
    "ms": 859.4,
    "bytes": 54
  },
  {
    "label": "http_login",
    "route": "/login",
    "status": 200,
    "ms": 422.7,
    "bytes": 22173
  },
  {
    "label": "http_executive",
    "route": "/executive",
    "status": 200,
    "ms": 844.8,
    "bytes": 45620
  },
  {
    "label": "http_assembly",
    "route": "/assembly",
    "status": 200,
    "ms": 662.6,
    "bytes": 116950
  },
  {
    "label": "http_elections",
    "route": "/elections",
    "status": 200,
    "ms": 1025.2,
    "bytes": 222185
  },
  {
    "label": "bench_script_rss",
    "rssMb": 79,
    "heapUsedMb": 14.7
  }
]
```
