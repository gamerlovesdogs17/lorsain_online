# Security and Moderation

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) · [DATABASE_DESIGN.md](DATABASE_DESIGN.md) · [PORTRAIT_SYSTEM_DESIGN.md](PORTRAIT_SYSTEM_DESIGN.md)

---

## 1. Authentication

### 1.1 Credential Storage

- Passwords hashed with **Argon2id** (preferred over bcrypt for resistance to GPU attacks).
- Parameters: `memoryCost: 65536`, `timeCost: 3`, `parallelism: 4`. Tune to keep hash time 100–300 ms on the production server.
- Never store plaintext, MD5, SHA-1, or unsalted hashes.
- Email addresses stored lowercase and normalized; unique index enforces one account per email.

### 1.2 Sessions

- Sessions use signed, **HttpOnly, Secure, SameSite=Lax cookies** (not localStorage — prevents XSS token theft).
- Session token: 128-bit random, generated with `crypto.randomBytes`.
- Session record stored in Postgres `sessions` table (or Redis if provisioned):
  ```sql
  CREATE TABLE sessions (
    id          TEXT PRIMARY KEY,              -- the token (hashed with SHA-256 before storage)
    account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at  TIMESTAMPTZ NOT NULL,
    ip_address  INET,
    user_agent  TEXT,
    last_seen_at TIMESTAMPTZ
  );
  CREATE INDEX sessions_account_idx ON sessions (account_id);
  CREATE INDEX sessions_expires_idx ON sessions (expires_at);
  ```
- Session TTL: 30 days sliding (extends on activity). Max TTL: 90 days absolute.
- Active session list visible in account settings; players can revoke individual sessions.

### 1.3 Email Verification

- Required before a player can submit commands or upload portraits.
- Verification token: 256-bit random, stored hashed, expires in 24 hours.
- Resend rate limit: 3 per hour per account.

### 1.4 Password Reset

- Reset token: 256-bit random, stored hashed, single-use, expires in 1 hour.
- After reset, all existing sessions are invalidated.
- Rate limit: 5 reset requests per email per hour (counted whether or not the email exists — prevents email enumeration).

### 1.5 Future: OAuth / SSO

Not in Phase 0. Add via `oauth_identities` table later. Document as open decision in `OPEN_DESIGN_DECISIONS.md`.

---

## 2. Authorization and Permissions

### 2.1 Roles

Defined in `accounts.role`:

| Role | Capabilities |
|---|---|
| `player` | Manage own politicians; submit game commands; send messages; upload portraits; report content |
| `moderator` | All player actions + review portrait queue + review reported content + issue warnings |
| `admin` | All moderator actions + ban/unban accounts + hard-delete content + modify game state + view audit log |

### 2.2 Ownership Checks

Every command that mutates a politician's state must verify:
1. The session's `account_id` owns that politician via `account_ownership`.
2. The ownership row has `released_at IS NULL` (still active).
3. The politician is not `retired_at IS NOT NULL`.

This check runs server-side on every command, enforced in a shared middleware, not duplicated per route.

### 2.3 Resource-Level Permissions Matrix

| Action | Player (own) | Player (other) | Moderator | Admin |
|---|---|---|---|---|
| View politician profile | ✅ | ✅ | ✅ | ✅ |
| Submit game command | ✅ | ❌ | ❌ | ✅ |
| Upload portrait | ✅ | ❌ | ❌ | ✅ |
| Send message | ✅ | — (recipient) | ✅ | ✅ |
| Report portrait/message | ✅ | ✅ | ✅ | ✅ |
| Approve/reject portrait | ❌ | ❌ | ✅ | ✅ |
| Ban account | ❌ | ❌ | ❌ | ✅ |
| View audit log | ❌ | ❌ | partial | ✅ |

---

## 3. Rate Limiting

Rate limits are enforced at the application layer, keyed by account ID (authenticated) or IP address (unauthenticated).

| Endpoint | Authenticated Limit | Unauthenticated Limit |
|---|---|---|
| `POST /api/commands` | 60/min per account | N/A (requires auth) |
| `POST /api/portraits/upload` | 3/hour per politician | N/A |
| `POST /api/messages` | 30/hour per sender politician | N/A |
| `POST /api/auth/login` | 20/hour per IP | 10/hour per IP |
| `POST /api/auth/register` | 5/hour per IP | 5/hour per IP |
| `POST /api/auth/reset-password` | 5/hour per email | 5/hour per IP |
| `GET /api/*` (general) | 600/min per account | 60/min per IP |

Implementation: sliding window counter stored in Postgres or Redis. Return `429 Too Many Requests` with `Retry-After` header on limit exceeded. Log all rate limit hits in `audit_log`.

---

## 4. Anti-Cheat

### 4.1 Server-Authoritative State

The fundamental anti-cheat protection is the command model: **all game state lives on the server.** There is nothing to manipulate client-side that affects outcomes. See [TECHNICAL_ARCHITECTURE.md §2](TECHNICAL_ARCHITECTURE.md).

### 4.2 Command Validation

Every command is validated by `sim-core` against current server state before being accepted. Checks include:
- Politician is in the correct state to perform this action (e.g., must be in office to vote on a bill).
- Cooldowns have elapsed (server checks timestamp, not trusting client claims).
- Resource costs are available (campaign funds, action points).
- Elections/bills are still in a state where the action is valid.

### 4.3 Idempotency Keys

Duplicate command submissions (network retry, double-click) are detected via idempotency keys and return the original result without re-processing. See [DATABASE_DESIGN.md §5.4](DATABASE_DESIGN.md).

### 4.4 Anomaly Detection

The `audit_log` enables post-hoc anomaly detection:
- Commands submitted at inhuman speed (< 100 ms between independent actions).
- Multiple accounts with identical IP patterns making coordinated moves.
- Unusual resource accumulation velocity.

Automated flags written to audit log; admin reviews manually in Phase 0. Automated banning deferred to later phase.

### 4.5 Multi-Account Policy

One account per person is the rule. Enforcement is soft in Phase 0 (IP/fingerprint heuristics + reporting). The game design should not make multi-accounting trivially rewarding — game mechanics, not just technical controls, are the first line of defense.

---

## 5. Content Moderation

### 5.1 Portraits

Full portrait moderation pipeline documented in [PORTRAIT_SYSTEM_DESIGN.md §5.4](PORTRAIT_SYSTEM_DESIGN.md). Summary:
- All uploads are `pending` before going live.
- pHash check against known-bad hash list.
- Manual moderator review queue.
- Players can report any active portrait.

### 5.2 Messages

In-game messages between politicians are subject to moderation:
- Any recipient can report a message.
- Reported messages are reviewed by moderators.
- Moderators see the message content; sender identity; prior reports by the same sender.
- Actions: dismiss report (message OK), warn sender, delete message, escalate to admin for ban consideration.
- Messages are stored with `is_reported` flag; a separate `message_reports` table (not shown in schema draft) captures report details.

### 5.3 Politician Bios and Party Descriptions

Free-text fields are moderated reactively (reports) in Phase 0. Proactive scanning deferred. Length limits: bio ≤ 2000 chars, party description ≤ 1000 chars.

### 5.4 Admin Removal Powers

Admins can:
- **Soft-delete** any content (politician bio, portrait, message): sets a `deleted_by_admin_at` flag; content replaced with a notice.
- **Hard-delete** only on GDPR request or extreme TOS violation; always creates an audit log entry.
- **Ban account**: sets `accounts.is_banned = true`; active sessions invalidated; politician ownership not transferred (politician becomes temporarily uncontrolled NPC until admin resolves).
- **Unban**: reverses ban; sessions must be re-established by player.

All admin actions write to `audit_log` with `actor_account_id` = admin's account. No silent admin actions.

---

## 6. Portrait Upload Security

Covered in detail in [PORTRAIT_SYSTEM_DESIGN.md §5](PORTRAIT_SYSTEM_DESIGN.md). Key points from a security lens:
- File type validated by magic bytes, not MIME header.
- Max size enforced at reverse proxy level (Nginx `client_max_body_size 10m`).
- No SVG accepted (XSS vector).
- EXIF stripped server-side before storage.
- Object storage write access is server-only IAM.
- CDN serves images; direct storage URLs never exposed.
- No facial recognition.

---

## 7. Privacy

### 7.1 Data Minimization

- Email is required for account recovery but not displayed publicly.
- IP addresses stored in `audit_log` and `sessions` are considered PII. Access restricted to admins.
- Real names are not required. `full_name` on politicians is a game character name, not necessarily the player's real name.

### 7.2 GDPR / Right to Erasure

On account deletion request:
1. Account row: anonymize (set email to `deleted+{hash}@example.com`, wipe `password_hash`).
2. Portrait variants: immediately delete from object storage and DB.
3. Messages: delete message bodies; keep shell rows with `body = '[deleted]'` for thread coherence.
4. `audit_log`: retain (legitimate interest for anti-fraud); strip `ip_address` from rows older than 90 days on a schedule.
5. Politician ownership released; the human character is **retired via the population service** (`onHumanCharacterRetired`). Humans **never** become NPCs (`is_npc` stays false). Office vacancies and reserve-NPC restore follow population rules — a restored NPC does not inherit the human identity or office.
6. Session rows: hard-delete.

Document erasure procedure as a runbook in `docs/runbooks/`.

### 7.3 Data Retention

| Data | Retention |
|---|---|
| Active account data | Until deletion request |
| Audit log (full) | 2 years |
| Audit log (IPs stripped) | Indefinite |
| Inactive portraits (is_active=false) | 7 days after deactivation, then deleted |
| Session tokens | Until expiry (max 90 days) |
| Password reset tokens | Until expiry (1 hour) or use |

---

## 8. Transport Security

- All traffic over HTTPS/TLS 1.2+. TLS 1.0 and 1.1 disabled.
- HSTS header: `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
- CSP header: restrictive Content Security Policy; `script-src 'self'` only; no inline scripts.
- `X-Frame-Options: DENY` to prevent clickjacking.
- `Referrer-Policy: strict-origin-when-cross-origin`.
- CORS: only allow game's own origin.

---

## 9. Dependency and Infrastructure Security

- Dependabot enabled; security updates merged within 48 hours.
- `npm audit` run in CI; fail build on critical vulnerabilities.
- Secrets in environment variables only; never in source code or logs.
- Database credentials rotated quarterly; rotation procedure documented in runbooks.
- Principle of least privilege on all IAM roles (DB user, object storage user).

---

## 10. Backups

| Data | Frequency | Retention | Method |
|---|---|---|---|
| PostgreSQL | Continuous WAL + daily snapshot | 7 daily, 4 weekly, 12 monthly | Managed service automated backup (Railway/Supabase/RDS) |
| Object storage (portraits) | Replication to second region or provider | 30 days delete protection | Provider-level versioning or replication |
| Application configuration | In git | Indefinite | Source control |

**Recovery Time Objective (RTO)**: < 4 hours for full database restore from daily snapshot.  
**Recovery Point Objective (RPO)**: < 1 hour (continuous WAL archiving).

Backup restore is tested quarterly. Procedure documented in `docs/runbooks/restore-database.md`.
