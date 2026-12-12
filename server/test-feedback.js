require('dotenv').config();
const { Pool } = require('pg');

const TOKEN = process.env.TEST_AUTH_TOKEN || '';
const BASE_URL = (process.env.TEST_API_URL || 'http://localhost:3000').replace(/\/$/, '');

async function run() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required for database verification.');
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  console.log('Submitting anonymous feedback...');
  const res1 = await fetch(`${BASE_URL}/api/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'feature',
      message: 'Great app! Please add dark mode.',
      contact_email: 'anonymous@example.com',
      platform: 'web',
      app_version: 'landing',
    }),
  });
  console.log('Anonymous Feedback Status:', res1.status, await res1.json());

  if (TOKEN) {
    console.log('\nSubmitting authenticated mobile feedback...');
    const res2 = await fetch(`${BASE_URL}/api/feedback`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${TOKEN}`,
      },
      body: JSON.stringify({
        type: 'bug',
        message: 'Sample authenticated diagnostic feedback.',
        rating: 4,
        platform: 'mobile',
        app_version: '1.0.0',
      }),
    });
    console.log('Authenticated Feedback Status:', res2.status, await res2.json());
  } else {
    console.log('\nSkipping authenticated feedback test (set TEST_AUTH_TOKEN to test).');
  }

  console.log('\nQuerying feedback table in database...');
  const { rows } = await pool.query('SELECT id, type, rating, platform, created_at FROM feedback ORDER BY created_at DESC LIMIT 2');
  console.log('Recent Feedback Entries:', JSON.stringify(rows, null, 2));

  await pool.end();
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
