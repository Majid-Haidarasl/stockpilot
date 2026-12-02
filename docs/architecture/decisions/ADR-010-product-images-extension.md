# ADR-010 — Product images (intentional extension beyond v1 scope)

- **Status:** Accepted
- **Date:** 2026-12-03

## Context

The specification lists file attachments as a post-v1 item. The product owner
(the student building this project) decided to add product images anyway,
because a catalog without pictures made the demo hard to follow.

## Decision

- Keep the existing product-image feature **as implemented** (upload, Pillow
  re-encode/strip metadata, local media volume, tenant-scoped repository,
  bulk ZIP import tool). Its behaviour is frozen for this delivery; only its UI
  styling may change.
- Storage details stay in [media-storage.md](../media-storage.md).
- Images live in the `stockpilot_media` volume. They are **not** part of the
  restic database backup; this is a documented known limit.

## Consequences

- Extra attack surface (file upload). Mitigations already in place: size and
  type limits, server-side re-encoding, tenant checks on every read/write, and
  Idempotency-Key on uploads.
- The spec deviation is deliberate and recorded here and in
  `docs/reports/final-evidence.md`.
