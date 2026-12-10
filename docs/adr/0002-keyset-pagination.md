# ADR 0002 – Keyset pagination instead of OFFSET

**Status:** Accepted

## Context
Admins and analysts browse long request lists (tens of thousands of rows). `LIMIT/OFFSET`
gets slower with depth because Postgres must read and discard every skipped row, and it
shows duplicates or skips rows when new requests are inserted while someone is paging.

## Decision
- Sort every list by `(created_at DESC, id DESC)`. `id` breaks ties, so the order is total.
- Page with a **row-value comparison**, `(created_at, id) < ($1, $2)`, using an opaque
  base64 cursor from the last row of the previous page.
- Create composite indexes that match each access pattern: all, by client, by assignee,
  by status, a **partial index** for the triage queue (`WHERE status = 'SUBMITTED'`), and a
  **trigram GIN** index for title search.

## Consequences
- Constant-time pages: 0.03 ms at depth 40,000 vs 8.5 ms with OFFSET (see README).
- Stable results while data changes.
- Trade-off: no "jump to page 57". For this product, "load more" plus filters and search is
  the right UX.
