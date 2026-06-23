/**
 * Seed script — inserts 200,000 products in fast bulk batches.
 *
 * Strategy: instead of 200k individual INSERTs (slow) or building one
 * giant query string (memory-hungry), we use PostgreSQL's unnest() to
 * pass arrays of values in batches of 10,000 rows per query.
 * Each batch is a single round-trip: ~20 round-trips total.
 */
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

const TOTAL     = 200_000;
const BATCH     = 10_000;

const CATEGORIES = [
  'Electronics', 'Clothing', 'Books', 'Home & Garden', 'Sports',
  'Toys', 'Automotive', 'Health', 'Food & Grocery', 'Jewelry'
];

const ADJECTIVES = ['Premium', 'Ultra', 'Classic', 'Pro', 'Lite', 'Smart', 'Turbo', 'Mini', 'Mega', 'Super'];
const NOUNS      = ['Widget', 'Gadget', 'Device', 'Tool', 'Kit', 'Pack', 'Set', 'Bundle', 'Unit', 'Model'];

function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

function randomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// Spread created_at over the last 2 years so ordering is meaningful
function randomDate() {
  const now  = Date.now();
  const twoYearsAgo = now - 2 * 365 * 24 * 60 * 60 * 1000;
  return new Date(randomBetween(twoYearsAgo, now));
}

async function seed() {
  const client = await pool.connect();
  try {
    // Check existing count
    const { rows } = await client.query('SELECT COUNT(*) FROM products');
    const existing = parseInt(rows[0].count, 10);
    if (existing >= TOTAL) {
      console.log(`Already have ${existing} products — skipping seed.`);
      return;
    }

    const toInsert = TOTAL - existing;
    const batches  = Math.ceil(toInsert / BATCH);
    console.log(`Inserting ${toInsert.toLocaleString()} products in ${batches} batches of ${BATCH.toLocaleString()}...`);

    let inserted = 0;
    const start  = Date.now();

    for (let b = 0; b < batches; b++) {
      const batchSize = Math.min(BATCH, toInsert - inserted);

      // Build parallel arrays — PostgreSQL unnest() turns them into rows
      const names      = [];
      const categories = [];
      const prices     = [];
      const createdAts = [];
      const updatedAts = [];

      for (let i = 0; i < batchSize; i++) {
        const adj  = randomItem(ADJECTIVES);
        const noun = randomItem(NOUNS);
        const num  = Math.floor(randomBetween(1, 9999));
        names.push(`${adj} ${noun} ${num}`);
        categories.push(randomItem(CATEGORIES));
        prices.push(parseFloat(randomBetween(1, 9999).toFixed(2)));
        const createdAt = randomDate();
        createdAts.push(createdAt);
        // updated_at is same as or slightly after created_at
        updatedAts.push(new Date(createdAt.getTime() + randomBetween(0, 7 * 24 * 60 * 60 * 1000)));
      }

      // Single query per batch via unnest — no per-row round trips
      await client.query(`
        INSERT INTO products (name, category, price, created_at, updated_at)
        SELECT * FROM unnest(
          $1::text[],
          $2::text[],
          $3::numeric[],
          $4::timestamptz[],
          $5::timestamptz[]
        )
      `, [names, categories, prices, createdAts, updatedAts]);

      inserted += batchSize;
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      const pct     = ((inserted / toInsert) * 100).toFixed(1);
      process.stdout.write(`\r  ${inserted.toLocaleString()} / ${toInsert.toLocaleString()} (${pct}%) — ${elapsed}s`);
    }

    const total = ((Date.now() - start) / 1000).toFixed(1);
    console.log(`\n✓ Seeded ${toInsert.toLocaleString()} products in ${total}s`);
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch(err => { console.error(err); process.exit(1); });
