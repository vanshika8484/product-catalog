/**
 * Cursor-based (keyset) pagination helpers.
 *
 * WHY KEYSET INSTEAD OF OFFSET?
 * ─────────────────────────────
 * OFFSET n skips n rows on every query. At page 500 that means the DB
 * scans and discards 500 * pageSize rows — slow, and O(n) in page depth.
 *
 * Worse: if a new product is inserted while someone is browsing, every
 * row shifts by one. Page 2 now overlaps with what was page 1, or skips
 * the row that just moved. The user sees duplicates or gaps.
 *
 * Keyset pagination fixes both problems:
 *  - "Give me rows where (created_at, id) < (lastSeen_created_at, lastSeen_id)"
 *  - The index makes this O(log n) regardless of depth.
 *  - New inserts at the top don't affect your position — your cursor
 *    points to a stable spot in the ordered sequence.
 *
 * CURSOR FORMAT
 * ─────────────
 * We encode { created_at, id } as a base64 JSON string. Opaque to the
 * client — they just pass it back as ?cursor=... on the next request.
 */

/**
 * Encode a cursor from the last row of the current page.
 * @param {{ created_at: Date|string, id: string }} row
 * @returns {string} base64 cursor token
 */
function encodeCursor(row) {
  const payload = JSON.stringify({
    ca: new Date(row.created_at).toISOString(),
    id: row.id,
  });
  return Buffer.from(payload).toString('base64url');
}

/**
 * Decode a cursor token back to { ca: ISOString, id: UUID }.
 * Returns null if the token is missing or malformed.
 * @param {string|undefined} token
 * @returns {{ ca: string, id: string } | null}
 */
function decodeCursor(token) {
  if (!token) return null;
  try {
    const payload = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (!payload.ca || !payload.id) return null;
    return payload;
  } catch {
    return null;
  }
}

module.exports = { encodeCursor, decodeCursor };
