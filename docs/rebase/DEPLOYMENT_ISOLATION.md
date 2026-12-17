# Deployment isolation status

## Repository-side

| Control                              | Status                                                  |
| ------------------------------------ | ------------------------------------------------------- |
| V1 `render.yaml` `autoDeployTrigger` | **off** (archived V1 tree)                              |
| Active branch for 2.0 work           | `rebase/ahd-integration` (not `master`)                 |
| Master promotion                     | **Blocked** until stakeholder confirms Render isolation |
| MongoDB target                       | Local / isolated only — never V1 Postgres production    |

## Upstream AHD workflows

AHD ships GitHub Actions under `.github/workflows/` (CI, CodeQL, release, PostHog annotation, etc.). Treat these as **upstream tooling**. Do not configure secrets that deploy to production, annotate production PostHog, or contact official AHD infrastructure.

## External uncertainty

Agent cannot independently confirm live Render service auto-deploy settings without dashboard access. Therefore:

> Default-branch promotion to replace `master` with the MongoDB AHD app remains **blocked** until the stakeholder confirms the production service will not auto-build or connect to a new stack.

## Safe local development

Use fresh secrets in `.env.local`, local MongoDB database name `lorsain-2-dev` (or similar), and never set V1 `DATABASE_URL` / production Mongo URIs.
