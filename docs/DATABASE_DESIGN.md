# Database Design

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md) · [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md)

---

## 1. Database Choice

PostgreSQL 16 with Drizzle ORM. See [TECHNICAL_ARCHITECTURE.md §4](TECHNICAL_ARCHITECTURE.md) for the full rationale vs MongoDB.

---

## 2. Entity Model Overview

```
accounts ──< politicians ──< candidacies ──< elections
               │                              │
               │                        election_results
               │
               ├──< party_memberships >── parties
               │
               ├──< office_holders >── offices
               │
               ├──< bill_votes >── bills
               │
               ├──< messages (sender/recipient)
               │
               └──< notifications
               │
               └──< portrait_variants (metadata only)

politicians ──< npc_traits (JSONB blob)
accounts ──< account_ownership (which politicians a player controls)
audit_log (append-only, references any entity)
```

---

## 3. Schema Definitions

### 3.1 `accounts`

Represents a human player's login identity. Decoupled from their in-game politicians so a player can own multiple politicians.

```sql
CREATE TABLE accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username        TEXT NOT NULL UNIQUE,
  email           TEXT NOT NULL UNIQUE,
  email_verified  BOOLEAN NOT NULL DEFAULT FALSE,
  password_hash   TEXT NOT NULL,            -- bcrypt/argon2id hash
  role            TEXT NOT NULL DEFAULT 'player'
                  CHECK (role IN ('player', 'moderator', 'admin')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at   TIMESTAMPTZ,
  is_banned       BOOLEAN NOT NULL DEFAULT FALSE,
  ban_reason      TEXT,
  settings        JSONB NOT NULL DEFAULT '{}'   -- UI prefs, notification toggles
);

CREATE INDEX accounts_username_idx ON accounts (lower(username));
```

### 3.2 `politicians`

A politician is either human-controlled or an NPC. This table holds identity; the separate `account_ownership` table handles which account controls which politician.

**Do not store image binaries here.** See `portrait_variants` (§3.12) and [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md).

```sql
CREATE TABLE politicians (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name       TEXT NOT NULL,
  slug            TEXT NOT NULL UNIQUE,       -- URL-safe identifier
  is_npc          BOOLEAN NOT NULL DEFAULT FALSE,
  birth_date      DATE,
  gender          TEXT,                       -- open-ended text, not enum
  bio             TEXT,
  portrait_key    TEXT,                       -- FK to portrait_variants.storage_key (nullable)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  retired_at      TIMESTAMPTZ,               -- soft-delete / career end

  -- NPC-only fields; NULL for human politicians
  npc_traits      JSONB,                     -- ideology scores, personality, AI weights
  npc_archetype   TEXT                       -- 'populist', 'establishment', etc.
);

CREATE INDEX politicians_slug_idx ON politicians (slug);
CREATE INDEX politicians_is_npc_idx ON politicians (is_npc) WHERE is_npc = TRUE;
```

### 3.3 `account_ownership`

Maps human accounts to the politicians they control. One account can own multiple politicians (dynasty play); one politician is owned by at most one account at a time.

```sql
CREATE TABLE account_ownership (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  politician_id   UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  acquired_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  released_at     TIMESTAMPTZ,                   -- NULL = currently active
  transfer_reason TEXT,
  UNIQUE (politician_id, released_at NULLS NOT DISTINCT)   -- only one active owner
);

CREATE INDEX ownership_account_idx ON account_ownership (account_id);
CREATE INDEX ownership_politician_idx ON account_ownership (politician_id);
```

### 3.4 `parties`

Political parties. Can be player-founded or NPC-managed.

```sql
CREATE TABLE parties (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL UNIQUE,
  short_name      TEXT NOT NULL,              -- abbreviation, e.g. "DEM"
  color_hex       TEXT NOT NULL,              -- e.g. "#1a73e8" — used in NPC portrait placeholders
  ideology_left   SMALLINT CHECK (ideology_left BETWEEN 0 AND 100),
  ideology_auth   SMALLINT CHECK (ideology_auth BETWEEN 0 AND 100),
  founded_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  dissolved_at    TIMESTAMPTZ,
  founder_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  description     TEXT,
  logo_key        TEXT                        -- object storage key for party logo
);
```

### 3.5 `party_memberships`

```sql
CREATE TABLE party_memberships (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  politician_id   UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  party_id        UUID NOT NULL REFERENCES parties(id) ON DELETE CASCADE,
  role            TEXT NOT NULL DEFAULT 'member'
                  CHECK (role IN ('member', 'chair', 'deputy_chair', 'whip')),
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at         TIMESTAMPTZ
);

CREATE INDEX memberships_politician_idx ON party_memberships (politician_id);
CREATE INDEX memberships_party_idx ON party_memberships (party_id);
```

### 3.6 `offices`

Static reference data: legislative seats, executive offices, etc.

```sql
CREATE TABLE offices (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  office_type     TEXT NOT NULL
                  CHECK (office_type IN ('legislative', 'executive', 'judicial', 'local')),
  district_code   TEXT,                       -- references geographic district; nullable for national offices
  jurisdiction    TEXT NOT NULL,              -- e.g. 'federal', 'state:CA', 'county:LA'
  term_length_months INT,
  is_elected      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### 3.7 `office_holders`

Who holds which office, and when.

```sql
CREATE TABLE office_holders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  politician_id   UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  office_id       UUID NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
  assumed_at      TIMESTAMPTZ NOT NULL,
  vacated_at      TIMESTAMPTZ,
  assumption_reason TEXT NOT NULL DEFAULT 'election'
                  CHECK (assumption_reason IN ('election', 'appointment', 'succession', 'admin')),
  UNIQUE (office_id, vacated_at NULLS NOT DISTINCT)   -- one holder at a time
);

CREATE INDEX holders_politician_idx ON office_holders (politician_id);
CREATE INDEX holders_office_idx ON office_holders (office_id);
```

### 3.8 `elections`

```sql
CREATE TABLE elections (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id       UUID NOT NULL REFERENCES offices(id),
  election_type   TEXT NOT NULL
                  CHECK (election_type IN ('general', 'primary', 'special', 'runoff')),
  scheduled_at    TIMESTAMPTZ NOT NULL,
  resolved_at     TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'upcoming'
                  CHECK (status IN ('upcoming', 'active', 'resolved', 'cancelled')),
  sim_seed        BIGINT,                     -- deterministic random seed for reproducibility
  result_summary  JSONB                       -- denormalized summary for fast display
);

CREATE INDEX elections_office_idx ON elections (office_id);
CREATE INDEX elections_status_idx ON elections (status);
CREATE INDEX elections_scheduled_idx ON elections (scheduled_at);
```

### 3.9 `candidacies`

```sql
CREATE TABLE candidacies (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  election_id     UUID NOT NULL REFERENCES elections(id) ON DELETE CASCADE,
  politician_id   UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  party_id        UUID REFERENCES parties(id) ON DELETE SET NULL,
  declared_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  withdrew_at     TIMESTAMPTZ,
  vote_share      NUMERIC(5,2),              -- populated after resolution
  votes_received  INTEGER,
  finished_place  SMALLINT,
  UNIQUE (election_id, politician_id)
);

CREATE INDEX candidacies_election_idx ON candidacies (election_id);
CREATE INDEX candidacies_politician_idx ON candidacies (politician_id);
```

### 3.10 `bills`

```sql
CREATE TABLE bills (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title           TEXT NOT NULL,
  short_code      TEXT NOT NULL UNIQUE,
  body            TEXT,
  introduced_by   UUID NOT NULL REFERENCES politicians(id),
  jurisdiction    TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'introduced'
                  CHECK (status IN (
                    'introduced', 'committee', 'floor', 'passed_chamber',
                    'bicameral', 'enacted', 'vetoed', 'failed', 'withdrawn'
                  )),
  introduced_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at     TIMESTAMPTZ,
  metadata        JSONB NOT NULL DEFAULT '{}'
);

CREATE INDEX bills_introducer_idx ON bills (introduced_by);
CREATE INDEX bills_status_idx ON bills (status);
```

### 3.11 `bill_votes`

```sql
CREATE TABLE bill_votes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id         UUID NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  politician_id   UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  vote            TEXT NOT NULL CHECK (vote IN ('yea', 'nay', 'abstain', 'absent')),
  voted_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  round           SMALLINT NOT NULL DEFAULT 1,
  UNIQUE (bill_id, politician_id, round)
);

CREATE INDEX bill_votes_bill_idx ON bill_votes (bill_id);
CREATE INDEX bill_votes_politician_idx ON bill_votes (politician_id);
```

### 3.12 `portrait_variants`

Stores **metadata only**. Binary image data lives in object storage (S3-compatible). See [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md) for the full pipeline.

```sql
CREATE TABLE portrait_variants (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  politician_id   UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  variant         TEXT NOT NULL
                  CHECK (variant IN ('original', '400w', '200w', '80w')),
  storage_key     TEXT NOT NULL UNIQUE,       -- object storage path, e.g. "portraits/abc123/400w.webp"
  content_type    TEXT NOT NULL DEFAULT 'image/webp',
  width_px        INT NOT NULL,
  height_px       INT NOT NULL,
  file_size_bytes INT NOT NULL,
  uploaded_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  uploaded_by     UUID REFERENCES accounts(id) ON DELETE SET NULL,
  moderation_status TEXT NOT NULL DEFAULT 'pending'
                  CHECK (moderation_status IN ('pending', 'approved', 'rejected')),
  moderation_note TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT FALSE  -- only one active set per politician
);

CREATE INDEX portrait_politician_idx ON portrait_variants (politician_id);
CREATE INDEX portrait_active_idx ON portrait_variants (politician_id, is_active)
  WHERE is_active = TRUE;
```

### 3.13 `messages`

Player-to-player in-game messaging. Not an email system — messages are game-world communiqués.

```sql
CREATE TABLE messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id       UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  recipient_id    UUID NOT NULL REFERENCES politicians(id) ON DELETE CASCADE,
  subject         TEXT,
  body            TEXT NOT NULL,
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at         TIMESTAMPTZ,
  deleted_by_sender  BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_by_recipient BOOLEAN NOT NULL DEFAULT FALSE,
  is_reported     BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX messages_recipient_idx ON messages (recipient_id, sent_at DESC);
CREATE INDEX messages_sender_idx ON messages (sender_id, sent_at DESC);
```

### 3.14 `notifications`

```sql
CREATE TABLE notifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  type            TEXT NOT NULL,              -- 'election_result', 'bill_voted', 'message_received', etc.
  payload         JSONB NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at         TIMESTAMPTZ,
  dismissed_at    TIMESTAMPTZ
);

CREATE INDEX notifications_account_idx ON notifications (account_id, created_at DESC)
  WHERE dismissed_at IS NULL;
```

### 3.15 `audit_log`

Append-only. Never update or delete rows. Used for anti-cheat investigation, moderation, and debugging.

```sql
CREATE TABLE audit_log (
  id              BIGSERIAL PRIMARY KEY,
  event_type      TEXT NOT NULL,
  actor_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  target_entity   TEXT,                       -- e.g. 'politician', 'bill'
  target_id       UUID,
  payload         JSONB NOT NULL DEFAULT '{}',
  ip_address      INET,
  user_agent      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_log_actor_idx ON audit_log (actor_account_id, created_at DESC);
CREATE INDEX audit_log_target_idx ON audit_log (target_entity, target_id);
CREATE INDEX audit_log_event_idx ON audit_log (event_type, created_at DESC);
-- Partition by month in production to keep table manageable:
-- PARTITION BY RANGE (created_at)
```

---

## 4. Schema Versioning

- **Tool**: Drizzle Kit with `drizzle-kit generate` → SQL migration files.
- Migration files are numbered (`0001_initial.sql`, `0002_add_parties.sql`, …) and committed to source control.
- **Never** run `drizzle-kit push` against production. CI runs `drizzle-kit migrate` after each deploy.
- Backward-compatible changes (add nullable column, add index) can be deployed without downtime.
- Breaking changes (rename column, change constraint) require a multi-step migration plan documented in the PR.

---

## 5. Concurrency and Transactions

The game is multi-player with concurrent actions. These patterns prevent race conditions:

### 5.1 Optimistic Locking for Politician State

Politicians have a `version` integer column (omitted above for brevity). Commands that update politician state include the client's known version. The update uses `WHERE version = $known AND version = version + 1`; zero rows updated means conflict — retry.

### 5.2 Advisory Locks for Sim Tick

The simulation worker acquires a PostgreSQL advisory lock before running a tick:

```sql
SELECT pg_try_advisory_lock(42)  -- constant for "sim tick job"
```

If another worker instance holds it, the second skips. This prevents duplicate tick processing when running multiple worker instances. See [TECHNICAL_ARCHITECTURE.md §1.6](TECHNICAL_ARCHITECTURE.md).

### 5.3 Transaction Scope for Commands

Each sim command processes inside a single transaction:
1. Read current state (SELECT … FOR UPDATE on affected rows).
2. Validate rules.
3. Write events.
4. Commit.

If validation fails, the transaction rolls back atomically. The audit log write is part of the same transaction — either both commit or neither does.

### 5.4 Idempotency Keys

HTTP command submissions include a client-generated `idempotency_key` (UUID). The server stores it in a short-lived `idempotency_keys` table (TTL 24h). Duplicate submissions return the original result without double-processing.

---

## 6. Data Integrity Rules

- All FKs are enforced at the database level, not just the ORM.
- `CHECK` constraints on enums (not Postgres ENUM type — those are hard to migrate).
- Soft-deletes preferred over hard deletes for game entities (politicians, parties). Hard deletes allowed for account data on GDPR request (cascade-sets related politician owner to NULL).
- `updated_at` maintained via trigger on all mutable tables.
- `audit_log` rows are never modified; application code has only INSERT permission on that table.

---

## 7. What Does NOT Live in the Database

| Data | Storage | Reason |
|---|---|---|
| Portrait image binaries | Object storage (S3-compatible) | Blobs in PG degrade performance, can't be CDN-served efficiently |
| Geographic polygon geometry | GeoJSON flat files on CDN | Static, large, never changes per game |
| Session tokens | Redis (or Postgres `sessions` table if Redis not provisioned) | High-frequency read/write, short TTL |
| Compiled JS/CSS assets | CDN | Build output |

---

## 8. Indexes Summary

Beyond the indexes defined per-table above, regularly run `EXPLAIN ANALYZE` on:
- Election leaderboard queries (vote share DESC by election).
- Party seat count queries (join through office_holders + party_memberships).
- Notification unread count per account.

Create partial indexes and materialized views for any query exceeding 10 ms on the expected production row count.
