require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function migrate() {
  const client = await pool.connect();
  try {
    console.log('Running migration...');

    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
        name        TEXT        NOT NULL,
        category    TEXT        NOT NULL,
        price       NUMERIC(10,2) NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // Composite index for keyset pagination: (created_at DESC, id DESC)
    // This is what makes "next page" O(log n) regardless of how deep you are
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_products_created_at_id
        ON products (created_at DESC, id DESC);
    `);

    // Index for category filtering — combined so filtered pagination is also fast
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_products_category_created_at_id
        ON products (category, created_at DESC, id DESC);
    `);

    console.log('✓ Migration complete');
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch(err => { console.error(err); process.exit(1); });
