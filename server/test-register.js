require('dotenv').config();
const { Pool } = require('pg');

const BASE_URL = (process.env.TEST_API_URL || 'http://localhost:3000').replace(/\/$/, '');

async function run() {
  const dbUrl = process.env.DATABASE_URL || '';
  if (!dbUrl) {
    throw new Error('DATABASE_URL is required.');
  }
  if ((dbUrl.includes('neon.tech') || process.env.NODE_ENV === 'production') && process.env.ALLOW_DESTRUCTIVE_TEST !== 'true') {
    throw new Error('Safety Abort: Refusing to delete test users against production/Neon DB unless ALLOW_DESTRUCTIVE_TEST=true is explicitly set on a test branch.');
  }

  const testEmail = process.env.TEST_EMAIL || `test_reg_${Date.now()}@example.com`;
  const testPassword = process.env.TEST_PASSWORD || `LocalTest_${Date.now()}!`;
  const apiUrl = process.env.TEST_API_URL || 'http://localhost:3000';
  const pool = new Pool({ connectionString: dbUrl });

  // 1. Clean up only the disposable local test account
  await pool.query('DELETE FROM users WHERE email = $1', [testEmail]);

  const pool = new Pool({ connectionString: dbUrl });
  const testEmail = process.env.TEST_USER_EMAIL || `test_reg_${Date.now()}@example.com`;
  const testPassword = process.env.TEST_USER_PASSWORD || 'LocalTestPass123!';

  await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [testEmail]);

  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: testEmail, password: testPassword }),
  });

  const data = await res.json();
  console.log('Register response status:', res.status, 'verified:', data?.user?.email_verified);

  const { rows } = await pool.query('SELECT email_verified FROM users WHERE LOWER(email) = LOWER($1)', [testEmail]);
  console.log('DB State:', rows[0]);

  await pool.query('DELETE FROM users WHERE LOWER(email) = LOWER($1)', [testEmail]);
  await pool.end();
  process.exit(0);
}

run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
