# Product Catalog

Fast, stable pagination over 200,000 products using **keyset (cursor) pagination** on PostgreSQL (Neon).

## Quick start

```bash
npm install

# 1. Add your Neon connection string to .env
echo "DATABASE_URL=postgresql://..." > .env

# 2. Create the table and indexes
npm run migrate

# 3. Seed 200,000 products (~30-60s)
npm run seed

# 4. Start the server
npm start
# → http://localhost:3000
```

## Architecture

### Why keyset pagination?

The naive approach — `OFFSET n LIMIT 24` — has two fatal problems:

1. **Slow at depth.** Page 1000 means the DB scans and discards 24,000 rows before returning 24. O(n) in page depth.
2. **Unstable under writes.** If 50 products are inserted while you're browsing, every `OFFSET` shifts. Page 2 now overlaps with page 1, or skips the newly-inserted rows entirely. You see duplicates or gaps.

**Keyset pagination** fixes both:

```sql
-- First page
SELECT ... ORDER BY created_at DESC, id DESC LIMIT 24

-- Next page (cursor = last row of previous page)
SELECT ...
WHERE (created_at, id) < ($cursor_ca, $cursor_id)
ORDER BY created_at DESC, id DESC
LIMIT 24
```

The composite index `(created_at DESC, id DESC)` turns this into an O(log n) index range scan — the DB jumps straight to the cursor position and reads 24 rows forward. Doesn't matter if you're on page 1 or page 8,000.

New inserts at the top of the list don't move your cursor. You stay anchored to the `(created_at, id)` pair of the last product you saw, so no skips or duplicates.

### Tie-breaking

Two products can share the same `created_at`. The `id` (UUID) tie-break ensures the cursor always points to a unique position in the ordered sequence.

### Cursor format

The cursor is `base64url(JSON({ ca: ISO8601, id: UUID }))`. Opaque to the client — they just pass it back as `?cursor=...`.

### Indexes

```sql
-- Fast pagination (no filter)
CREATE INDEX idx_products_created_at_id
  ON products (created_at DESC, id DESC);

-- Fast pagination with category filter
CREATE INDEX idx_products_category_created_at_id
  ON products (category, created_at DESC, id DESC);
```

### Seed script

`src/seed.js` inserts 200,000 rows using PostgreSQL's `unnest()` — passes arrays of values in batches of 10,000 per query (~20 round-trips total instead of 200,000).

```sql
INSERT INTO products (name, category, price, created_at, updated_at)
SELECT * FROM unnest($1::text[], $2::text[], $3::numeric[], $4::timestamptz[], $5::timestamptz[])
```

## API

```
GET /api/products
  ?cursor=<token>     next page token (omit for first page)
  ?category=<name>    filter by category
  ?limit=<n>          page size (default 24, max 100)

→ { data: Product[], nextCursor: string|null, total: number, pageSize: number }

GET /api/products/categories
→ string[]

GET /api/health
→ { status: "ok" }
```

## Project structure

```
src/
  server.js        Express entry point
  db.js            pg connection pool
  cursor.js        encode/decode cursor tokens
  migrate.js       create table + indexes
  seed.js          bulk-insert 200k products
  routes/
    products.js    GET /api/products
public/
  index.html       single-file UI
```
