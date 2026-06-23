const express = require("express");
const router = express.Router();
const pool = require("../db");
const { encodeCursor, decodeCursor } = require("../cursor");

const PAGE_SIZE = 24; // products per page

router.get("/", async (req, res) => {
  try {
    const limit = Math.min(
      Math.max(parseInt(req.query.limit, 10) || PAGE_SIZE, 1),
      100,
    );
    const category = req.query.category?.trim() || null;
    const cursor = decodeCursor(req.query.cursor);
    const includeTotal = req.query.includeTotal === "true";

    if (req.query.cursor && !cursor) {
      return res.status(400).json({ error: "Invalid cursor token" });
    }

    const values = [];
    const conditions = [];

    // Category filter
    if (category) {
      values.push(category);
      conditions.push(`category = $${values.length}`);
    }

    // Keyset condition — only applied when not on first page
    // (created_at, id) < (cursor_ca, cursor_id) using row-value comparison
    // PostgreSQL evaluates this as:
    //   created_at < cursor_ca  OR  (created_at = cursor_ca AND id < cursor_id)
    // which the composite index handles efficiently.
    if (cursor) {
      values.push(cursor.ca, cursor.id);
      const caParam = `$${values.length - 1}`;
      const idParam = `$${values.length}`;
      conditions.push(
        `(created_at, id) < (${caParam}::timestamptz, ${idParam}::uuid)`,
      );
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Fetch one extra row to know if there's a next page
    values.push(limit + 1);
    const limitParam = `$${values.length}`;

    const dataQuery = `
      SELECT id, name, category, price, created_at, updated_at
      FROM   products
      ${whereClause}
      ORDER  BY created_at DESC, id DESC
      LIMIT  ${limitParam}
    `;

    // COUNT query for totals — uses the same category filter
    // We run this in parallel with the data query
    const countValues = category ? [category] : [];
    const countWhere = category ? `WHERE category = $1` : "";
    const countQuery = `SELECT COUNT(*) FROM products ${countWhere}`;

    const [dataResult, countResult] = await Promise.all([
      pool.query(dataQuery, values),
      includeTotal
        ? pool.query(countQuery, countValues)
        : Promise.resolve(null),
    ]);

    const rows = dataResult.rows;
    const hasMore = rows.length > limit;
    if (hasMore) rows.pop(); // remove the extra probe row

    const nextCursor = hasMore ? encodeCursor(rows[rows.length - 1]) : null;

    res.json({
      data: rows,
      nextCursor,
      total: includeTotal ? parseInt(countResult.rows[0].count, 10) : null,
      pageSize: limit,
    });
  } catch (err) {
    console.error("GET /api/products error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * GET /api/categories
 * Returns all distinct category names — used to populate the filter UI.
 */
router.get("/categories", async (_req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT DISTINCT category FROM products ORDER BY category
    `);
    res.json(rows.map((r) => r.category));
  } catch (err) {
    console.error("GET /api/categories error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
