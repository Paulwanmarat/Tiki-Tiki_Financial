/**
 * Authenticated, One-Time Application Ownership Transfer CLI
 * ──────────────────────────────────────────────────────────
 * Safely transfers Root Owner (`role = 'owner'`) privilege in PostgreSQL from an explicit
 * outgoing owner (`--from`) to a registered successor (`--to`) inside an atomic transaction
 * WITHOUT invoking startup `initDb()` or deleting any user accounts, transactions, or financial records.
 *
 * SECURITY:
 * - Never exposed as an HTTP route.
 * - Requires explicit `--from=<current-owner-email>` and `--to=<successor-email>`.
 * - Dry-run is the default unless `--confirm` is explicitly passed.
 * - Verifies both `--to` and `--from` accounts exist in `users` before mutating.
 * - Wraps changes in `BEGIN ... COMMIT` with automatic `ROLLBACK` on error.
 * - Records an immutable security audit entry in `admin_audit_logs`.
 *
 * Usage (from repository root after `npm --prefix server run build`):
 *   # Step 1: Preview dry-run
 *   npm --prefix server run transfer-ownership -- --from=<legacy-owner> --to=ferreranthonyjose@gmail.com
 *
 *   # Step 2: Execute confirmed atomic migration
 *   npm --prefix server run transfer-ownership -- --from=<legacy-owner> --to=ferreranthonyjose@gmail.com --retire-role=user --confirm
 */
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';

const envPath = [
  path.resolve(__dirname, '..', '.env'),
  path.resolve(__dirname, '..', '..', '.env'),
].find((p) => fs.existsSync(p));
dotenv.config(envPath ? { path: envPath } : undefined);

export interface TransferCliArgs {
  toEmail: string;
  fromEmail: string;
  retireRole: 'user' | 'admin';
  confirm: boolean;
}

export interface DbClientLike {
  query: (sql: string, params?: any[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
  release: () => void;
}

export interface DbPoolLike {
  connect: () => Promise<DbClientLike>;
  end?: () => Promise<void>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeCliEmail(email: string | undefined): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function parseTransferArgs(argv: string[]): TransferCliArgs {
  const getFlag = (prefix: string): string | undefined => {
    const match = argv.find((a) => a.startsWith(prefix));
    return match ? match.slice(prefix.length).trim() : undefined;
  };

  const toEmail = normalizeCliEmail(getFlag('--to='));
  const fromEmail = normalizeCliEmail(getFlag('--from='));
  const retireRaw = normalizeCliEmail(getFlag('--retire-role=')) || 'user';
  const retireRole: 'user' | 'admin' = retireRaw === 'admin' ? 'admin' : 'user';
  const confirm = argv.includes('--confirm');

  return { toEmail, fromEmail, retireRole, confirm };
}

export function validateTransferArgs(args: TransferCliArgs): { valid: boolean; error?: string } {
  if (!args.fromEmail || !EMAIL_REGEX.test(args.fromEmail)) {
    return {
      valid: false,
      error: 'Missing or invalid `--from=<current-owner-email>` argument. Explicit outgoing owner email is required.',
    };
  }
  if (!args.toEmail || !EMAIL_REGEX.test(args.toEmail)) {
    return {
      valid: false,
      error: 'Missing or invalid `--to=<successor-email>` argument.',
    };
  }
  if (args.toEmail === args.fromEmail) {
    return {
      valid: false,
      error: '`--to` email matches `--from` email. Self-transfer is not allowed.',
    };
  }
  return { valid: true };
}

export function describePlannedOperations(args: TransferCliArgs): string[] {
  return [
    `1. BEGIN atomic PostgreSQL transaction.`,
    `2. Lock and verify registered successor user matching LOWER(email) = '${args.toEmail}'.`,
    `3. Lock and verify outgoing owner user matching LOWER(email) = '${args.fromEmail}'.`,
    `4. Update successor user: SET role = 'owner', email_verified = true (preserving all existing financial data).`,
    `5. Downgrade outgoing owner user: SET role = '${args.retireRole}' (account, transactions, goals, and donations remain intact).`,
    `6. Normalize any remaining extra 'owner' rows: SET role = '${args.retireRole}' WHERE role = 'owner' AND id != successor.id.`,
    `7. Insert immutable audit entry 'OWNERSHIP_TRANSFERRED' into admin_audit_logs.`,
    `8. COMMIT transaction (or ROLLBACK completely on any validation/database error).`,
  ];
}

export interface TransferExecutionResult {
  executed: boolean;
  dryRun: boolean;
  details: string;
  successorId?: string;
  successorEmail?: string;
  legacyId?: string;
  legacyEmail?: string;
  retireRole: 'user' | 'admin';
  plannedOperations: string[];
}

export async function executeOwnershipTransfer(
  pool: DbPoolLike,
  rawArgs: TransferCliArgs
): Promise<TransferExecutionResult> {
  const args: TransferCliArgs = {
    toEmail: normalizeCliEmail(rawArgs.toEmail),
    fromEmail: normalizeCliEmail(rawArgs.fromEmail),
    retireRole: rawArgs.retireRole === 'admin' ? 'admin' : 'user',
    confirm: Boolean(rawArgs.confirm),
  };

  const validation = validateTransferArgs(args);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const plannedOperations = describePlannedOperations(args);

  if (!args.confirm) {
    return {
      executed: false,
      dryRun: true,
      retireRole: args.retireRole,
      plannedOperations,
      details: `DRY RUN ONLY: Transfer ${args.fromEmail} -> ${args.toEmail} (legacy role -> '${args.retireRole}') was not executed because --confirm was omitted.`,
    };
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const targetRes = await client.query(
      'SELECT id, email, username, role, email_verified FROM users WHERE LOWER(email) = $1 FOR UPDATE',
      [args.toEmail]
    );
    if (targetRes.rows.length === 0) {
      throw new Error(
        `Successor user "${args.toEmail}" has not registered in the database yet. Ask them to register first.`
      );
    }

    const legacyRes = await client.query(
      'SELECT id, email, role FROM users WHERE LOWER(email) = $1 FOR UPDATE',
      [args.fromEmail]
    );
    if (legacyRes.rows.length === 0) {
      throw new Error(
        `Outgoing owner user "${args.fromEmail}" was not found in the database. Verify --from matches the exact outgoing owner account.`
      );
    }

    const successor = targetRes.rows[0];
    const legacyUser = legacyRes.rows[0];

    // 1. Promote successor to Root Owner
    await client.query(
      `UPDATE users SET role = 'owner', email_verified = true, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $1`,
      [successor.id]
    );

    // 2. Downgrade legacy owner safely without deleting their account, transactions, or historical records
    await client.query(
      `UPDATE users SET role = $1, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $2`,
      [args.retireRole, legacyUser.id]
    );

    // 3. Also ensure any extra legacy `owner` rows are set cleanly to `args.retireRole`
    await client.query(
      `UPDATE users SET role = $1, "updatedAt" = CURRENT_TIMESTAMP WHERE role = 'owner' AND id != $2`,
      [args.retireRole, successor.id]
    );

    // 4. Write immutable audit log
    const logId = 'log_' + Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
    const details = `Ownership transferred from ${legacyUser.email} to ${successor.email}. Legacy role set to '${args.retireRole}'.`;
    await client.query(
      `INSERT INTO admin_audit_logs (id, actor_id, actor_email, action, target_email, details)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [logId, legacyUser.id, legacyUser.email, 'OWNERSHIP_TRANSFERRED', successor.email, details]
    );

    await client.query('COMMIT');

    return {
      executed: true,
      dryRun: false,
      details,
      successorId: successor.id,
      successorEmail: successor.email,
      legacyId: legacyUser.id,
      legacyEmail: legacyUser.email,
      retireRole: args.retireRole,
      plannedOperations,
    };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback failure if BEGIN failed
    }
    throw err;
  } finally {
    client.release();
  }
}

async function runTransferCli() {
  const args = parseTransferArgs(process.argv.slice(2));
  const validation = validateTransferArgs(args);

  if (!validation.valid) {
    console.error('ERROR:', validation.error);
    console.error('Example (dry run): node dist/scripts/transfer-ownership.js --from=<legacy-owner> --to=ferreranthonyjose@gmail.com');
    console.error('Example (execute): node dist/scripts/transfer-ownership.js --from=<legacy-owner> --to=ferreranthonyjose@gmail.com --confirm');
    process.exit(1);
  }

  console.log('=== SPR Application Ownership Transfer Plan ===');
  for (const step of describePlannedOperations(args)) {
    console.log(' ', step);
  }

  if (!args.confirm) {
    console.error('\nDRY RUN COMPLETE (NO DATABASE CHANGES MADE): Re-run with `--confirm` to execute this atomic migration.');
    process.exit(1);
  }

  if (!process.env.DATABASE_URL) {
    console.error('ERROR: DATABASE_URL environment variable is required.');
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
  });

  try {
    const result = await executeOwnershipTransfer(pool, args);
    console.log('\nSUCCESS:', result.details);
    console.log('NEXT STEP: Set OWNER_EMAIL=' + result.successorEmail + ' in backend environment variables (Render & server/.env) and redeploy/restart.');
  } catch (err: any) {
    console.error('\nOWNERSHIP TRANSFER FAILED (rolled back safely):', err?.message || err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runTransferCli().catch((err) => {
    console.error('Fatal error:', err);
    process.exit(1);
  });
}
