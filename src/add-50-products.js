require("dotenv").config();
const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const COUNT = 100;
const CATEGORIES = [
  "Electronics",
  "Clothing",
  "Books",
  "Home & Garden",
  "Sports",
  "Toys",
  "Automotive",
  "Health",
  "Food & Grocery",
  "Jewelry",
];
const ADJECTIVES = [
  "Premium",
  "Ultra",
  "Classic",
  "Pro",
  "Lite",
  "Smart",
  "Turbo",
  "Mini",
  "Mega",
  "Super",
];
const NOUNS = [
  "Widget",
  "Gadget",
  "Device",
  "Tool",
  "Kit",
  "Pack",
  "Set",
  "Bundle",
  "Unit",
  "Model",
];

function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

function randomItem(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

(async function addProducts() {
  const client = await pool.connect();
  try {
    const names = [];
    const categories = [];
    const prices = [];
    const createdAts = [];
    const updatedAts = [];

    const now = Date.now();
    for (let i = 0; i < COUNT; i += 1) {
      names.push(
        `${randomItem(ADJECTIVES)} ${randomItem(NOUNS)} ${Math.floor(randomBetween(1000, 9999))}`,
      );
      categories.push(randomItem(CATEGORIES));
      prices.push(parseFloat(randomBetween(1, 9999).toFixed(2)));
      const createdAt = new Date(now - i * 1000);
      createdAts.push(createdAt);
      updatedAts.push(
        new Date(
          createdAt.getTime() + Math.floor(randomBetween(0, 3600 * 1000)),
        ),
      );
    }

    await client.query(
      `
      INSERT INTO products (name, category, price, created_at, updated_at)
      SELECT * FROM unnest(
        $1::text[],
        $2::text[],
        $3::numeric[],
        $4::timestamptz[],
        $5::timestamptz[]
      )
    `,
      [names, categories, prices, createdAts, updatedAts],
    );

    console.log(`Added ${COUNT} new products.`);
  } catch (err) {
    console.error("Failed to add products:", err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
})();
