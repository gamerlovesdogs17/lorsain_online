# Portrait System Design

> **Phase 0 Planning Document**  
> Status: Draft | Last updated: December 2026  
> Related: [DATABASE_DESIGN.md](DATABASE_DESIGN.md) · [PERFORMANCE_AND_BANDWIDTH_SPEC.md](PERFORMANCE_AND_BANDWIDTH_SPEC.md) · [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md)

---

## 1. Design Principles

1. **Same architecture for human and NPC politicians.** The UI renders a "portrait slot" identically regardless of whether the occupant has a photo. The slot shows either an `<img>` (human with photo) or a CSS/SVG placeholder (NPC, or human who hasn't uploaded).
2. **No image binaries in the database.** The `politicians` table stores only a `portrait_key` string. Binaries live in object storage. See [DATABASE_DESIGN.md §3.2](DATABASE_DESIGN.md).
3. **Zero NPC image requests.** NPC placeholders are rendered entirely in CSS/SVG — no server round-trip, no CDN cost, no bandwidth.
4. **Server controls final encoding.** Client-side compression is a courtesy to reduce upload size; the server always re-encodes to spec.
5. **No facial recognition.** The system never analyzes face content — not for auto-crop, not for identity matching, not for moderation.

---

## 2. Human Player Portrait Upload Pipeline

### 2.1 End-to-End Flow

```
Client                          Server                         Object Storage
  │                               │                                │
  ├─ Select file ──────────────── │ ──────────────────────────── │
  ├─ Client prelim compress ──── │ ──────────────────────────── │
  ├─ Render crop/zoom UI ──────── │ ──────────────────────────── │
  ├─ POST /api/portraits/upload ─>│                                │
  │  (multipart: file + crop)    ├─ Validate (§2.3) ─────────── │
  │                               ├─ Re-encode to WebP variants ─ │
  │                               ├─ Upload all variants ─────────>│
  │                               ├─ Write portrait_variants rows  │
  │                               ├─ Set moderation_status=pending │
  │  <── 202 Accepted ──────────── │                                │
  │  (portrait pending moderation)│                                │
```

The 202 response means "uploaded successfully, pending moderation review." The portrait is not shown publicly until `moderation_status = 'approved'`. The player sees a pending state indicator.

### 2.2 Client-Side Preliminary Compression

The client performs a **best-effort** preliminary compress before upload. This is not a security measure — it only reduces upload time for the player. The server will re-encode regardless.

```typescript
// Client: resize to max 1200px on longest side, JPEG quality 85
// Using browser Canvas API or a lightweight wasm encoder
async function preliminaryCompress(file: File): Promise<Blob> {
  const img = await loadImage(file);
  const canvas = resizeCanvas(img, 1200);
  return canvas.toBlob('image/jpeg', 0.85);
}
```

If the browser fails to compress (canvas security error, WASM unavailable), the original file is uploaded. The server handles whatever arrives.

### 2.3 Crop and Zoom UI

The upload modal presents a **1:1 (square) crop tool** after file selection:
- Pan and zoom within the image.
- Crop region is transmitted as `{ x, y, width, height }` in the POST body alongside the image file.
- The crop coordinates are in the original (pre-compress) image space.
- Minimum crop size: 200 × 200 px of the original image.
- The server applies the crop before encoding variants — the crop parameters are validated (bounds checked against actual image dimensions).

Recommended client library: `react-image-crop` (small, no canvas fingerprint risk). Alternative: custom canvas implementation. Document final choice in `OPEN_DESIGN_DECISIONS.md`.

### 2.4 Server Re-Encode Pipeline

The server re-encodes all uploaded images regardless of input format:

```
Input (any format: JPEG, PNG, HEIC, WebP, GIF first frame)
  │
  ├─ [Validate] File magic bytes check (not just MIME)
  ├─ [Validate] Dimensions ≥ 200 × 200 px after crop
  ├─ [Validate] File size ≤ 10 MB before decode
  │
  ├─ Decode with Sharp (Node.js)
  ├─ Apply crop region
  ├─ Strip EXIF metadata (privacy: GPS, device info)
  │
  ├─ Encode 400w: resize to 400×400, WebP quality 78 → ≤ 40 KB
  ├─ Encode 200w: resize to 200×200, WebP quality 80 → ≤ 15 KB
  ├─ Encode 80w:  resize to 80×80,   WebP quality 82 → ≤ 5 KB
  │
  └─ Upload all three to object storage
```

**Sharp** is the recommended Node.js image processing library (libvips-based, fast, correct WebP output). No runtime dependency on ImageMagick.

### 2.5 Variant Storage

Each variant gets its own object storage key with a content hash:

```
portraits/{politician_id}/{content_hash}/{variant}.webp
```

Example: `portraits/abc-123/d4f8e9/400w.webp`

The content hash ensures cache-busting: when a politician uploads a new portrait, new keys are created, old keys remain cached forever.

The `portrait_variants` table rows are written atomically before the 202 response is sent. If any variant upload fails, all uploaded variants are deleted and the request returns 500 — no partial portrait sets.

---

## 3. Portrait Replacement and Deletion

- Uploading a new portrait does **not** immediately delete old variants. Old rows are marked `is_active = false`.
- A background cleanup job (runs nightly) deletes object storage objects for portraits that are:
  - `is_active = false` AND
  - `uploaded_at < now() - 7 days` AND
  - `moderation_status != 'pending'`
- This 7-day grace period allows rollback by moderators.
- On account deletion (GDPR), all portrait variants are immediately deleted from storage and rows are hard-deleted.

---

## 4. NPC Portrait Placeholders

NPC politicians never have portrait images. They render identically to a human politician who hasn't uploaded — but the placeholder design ensures they look intentional, not broken.

### 4.1 Placeholder Design

```
┌─────────────────┐
│                 │
│       NPC       │   Party-colored background
│    initials     │   Initials in white
│                 │   Same square aspect ratio as portraits
│                 │
└─────────────────┘
```

The placeholder is a **CSS `<div>` with inline SVG initials**, styled by the party's `color_hex`:

```tsx
function PoliticianAvatar({ politician, party, size = 200 }) {
  if (politician.portrait_key && !politician.is_npc) {
    return (
      <img
        src={`/portraits/${politician.id}/${size}w.webp`}
        width={size} height={size}
        alt={politician.full_name}
      />
    );
  }
  const initials = getInitials(politician.full_name);  // "John Smith" → "JS"
  const bg = party?.color_hex ?? '#6b7280';
  return (
    <div
      style={{ width: size, height: size, background: bg }}
      aria-label={`${politician.full_name} (no portrait)`}
      role="img"
      className="politician-avatar-placeholder"
    >
      <span aria-hidden="true">{initials}</span>
    </div>
  );
}
```

**Important**: Party color is a visual aid, not the sole identifier. The politician's name and party name are always visible in context — the placeholder is not the only way to distinguish party membership. This satisfies accessibility requirements for color-blind users.

### 4.2 Accessibility Requirements

- `role="img"` with descriptive `aria-label` on the placeholder div.
- Initials text has contrast ratio ≥ 4.5:1 against the party background color. The server validates this at party creation time (compute luminance from `color_hex`, enforce contrast against white). If contrast fails, choose black initials.
- Placeholder and portrait image are always the same dimensions — no layout shift when switching between NPC and human politicians in a list.

### 4.3 Why Not Procedurally Generated Images?

Procedural avatar generation (like Dicebear) requires either:
- Client-side JS (adds to bundle budget), or
- Server-side image generation (CPU cost, bandwidth).

CSS/SVG placeholders cost nothing at runtime and are infinitely scalable. This aligns with the zero-image-requests budget for NPCs per [PERFORMANCE_AND_BANDWIDTH_SPEC.md §4.4](PERFORMANCE_AND_BANDWIDTH_SPEC.md).

---

## 5. Portrait Security

### 5.1 Upload Validation

| Check | Implementation |
|---|---|
| File type | Inspect magic bytes with `file-type` npm package; reject if not JPEG/PNG/WebP/HEIC/GIF |
| File size | Reject > 10 MB before reading body (enforced at reverse proxy level too) |
| Image dimensions | Decode with Sharp; reject if < 200 × 200 px or > 20 000 × 20 000 px |
| EXIF stripping | Sharp strips all metadata before encode — GPS, device serial, timestamps removed |
| Animated content | Only first frame of GIF/WebP animations is used; output is static WebP |
| SVG / XML input | Explicitly rejected (SVG can contain JS) |
| Rate limit | Max 3 portrait uploads per politician per hour; enforced server-side |

### 5.2 Object Storage Access

- Portrait objects have **public read** access (they're served via CDN).
- Write access is **server-only** via IAM role with least-privilege policy — no client-signed upload URLs for portraits (too complex to validate before upload).
- The CDN serves portraits; direct object storage URLs are not exposed to clients.
- Storage bucket has versioning disabled (no need; content-hash URLs serve as version history).

### 5.3 No Facial Recognition

The portrait system does not:
- Detect faces.
- Attempt to identify or match the person in the photo to any real individual.
- Use ML models on upload.

This is a deliberate privacy and legal decision. Portrait moderation (§5.4) is manual or hash-based.

### 5.4 Moderation Pipeline

```
Upload → moderation_status = 'pending'
         Portrait not visible publicly.
         │
         ├─ Automated: perceptual hash (pHash) check against known-bad hash list
         │  → If match: auto-reject + flag for admin review
         │
         ├─ Manual: moderator reviews queue at /admin/portraits
         │  → Approve: status = 'approved', portrait goes live
         │  → Reject: status = 'rejected', player notified with reason
         │
         └─ Auto-approve path (Phase 0.5+): if player has 10+ prior approved portraits,
            auto-approve with async spot-check
```

Moderators never see the original upload URL — they see the encoded 400w variant only.

The moderation queue is paginated, shows oldest-pending-first, and is accessible only to accounts with `role = 'moderator'` or `'admin'`. See [SECURITY_AND_MODERATION.md](SECURITY_AND_MODERATION.md).

### 5.5 Player Reporting

Any player can report any politician's portrait:
- `POST /api/portraits/{portrait_id}/report` with a reason code.
- Sets `is_reported = true` on the portrait variant row.
- Triggers a notification in the moderator queue.
- Reporter identity is stored in `audit_log` but not shown to the reporting player or the portrait owner.

---

## 6. Portrait Variants Database Schema

Defined in full at [DATABASE_DESIGN.md §3.12](DATABASE_DESIGN.md). Key points:
- `portrait_variants` stores metadata only.
- `is_active` flags the current live set.
- `moderation_status` gates public visibility.
- Multiple inactive rows may exist per politician (history, pending replacements).

---

## 7. Serving Portraits

Portraits are served via CDN, not through the Next.js application server.

```
Client → CDN edge → Object storage origin
                 ↑
         Cache-Control: public, max-age=31536000, immutable
```

The Next.js app generates portrait URLs from the `storage_key`:

```typescript
function portraitUrl(storageKey: string, variant: '80w' | '200w' | '400w'): string {
  return `${process.env.CDN_BASE_URL}/portraits/${storageKey}/${variant}.webp`;
}
```

The CDN base URL is an environment variable — swapping CDN providers requires only a config change.

---

## 8. Open Decisions

Tracked in `OPEN_DESIGN_DECISIONS.md`:
- Crop UI library selection (`react-image-crop` vs custom canvas).
- Auto-approve policy threshold (10 portraits? trust score?).
- CDN provider selection (Cloudflare R2 + CDN, AWS S3 + CloudFront, Bunny.net).
- Whether to add perceptual similarity check for near-duplicate portraits.
