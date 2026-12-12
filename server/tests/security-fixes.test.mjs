import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import dbPkg from '../dist/services/db.js';
import authPkg from '../dist/routes/auth.js';
import trylandPkg from '../dist/routes/tryland.js';
import profilePkg from '../dist/routes/profile.js';
import transferPkg from '../dist/scripts/transfer-ownership.js';

const { setDbForTest } = dbPkg;
const {
  normalizeEmail,
  getConfiguredOwnerEmail,
  resolveEffectiveRole,
  isUserOwner,
  isUserAdmin,
  isDemoLoginEnabled,
  requireAdmin,
} = authPkg;
const authRouter = authPkg.default;
const { verifyTrylandRequestHandler } = trylandPkg;
const { formatProfileUser } = profilePkg;
const profileRouter = profilePkg.default;
const { parseTransferArgs, validateTransferArgs, executeOwnershipTransfer } = transferPkg;

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    redirectUrl: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    redirect(url) {
      this.statusCode = 302;
      this.redirectUrl = url;
      return this;
    },
  };
  return res;
}

function getRouteStackHandlers(router, routePath, method) {
  const layer = router.stack.find(
    (l) => l.route && l.route.path === routePath && l.route.methods[method]
  );
  assert.ok(layer, `Route ${method.toUpperCase()} ${routePath} should exist`);
  return layer.route.stack.map((s) => s.handle);
}

async function runChain(handlers, req) {
  const res = createMockRes();
  let idx = 0;
  let completedNext = false;
  const next = async () => {
    const fn = handlers[idx++];
    if (!fn) {
      completedNext = true;
      return;
    }
    let nextCalled = false;
    await fn(req, res, async () => {
      nextCalled = true;
    });
    if (nextCalled && idx < handlers.length) {
      await next();
    } else if (nextCalled) {
      completedNext = true;
    }
  };
  await next();
  return { res, completedNext };
}

// ─── TASK 1: TRYLAND ADMIN AUTHORIZATION ─────────────────────────────────────
test('Security Fix 1: POST /api/tryland/:id/verify enforces requireAuth + requireAdmin + anti-self-approval + safe invalid IDs', async () => {
  const handlers = getRouteStackHandlers(trylandPkg.default, '/:id/verify', 'post');
  assert.ok(handlers.length >= 3, 'Route must include requireAuth, requireAdmin, and handler');

  const mockUsers = [
    { id: 'student_1', email: 'student1@spr.ac.th', role: 'user' },
    { id: 'student_2', email: 'student2@spr.ac.th', role: 'user' },
    { id: 'admin_1', email: 'admin1@spr.ac.th', role: 'admin' },
  ];
  const mockRequests = [
    { id: 'req_s1', user_id: 'student_1', status: 'pending_verification', rejection_reason: '' },
    { id: 'req_admin_own', user_id: 'admin_1', status: 'pending_verification', rejection_reason: '' },
  ];

  const prevSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'test-tryland-secret-key';

  setDbForTest({
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.startsWith('SELECT role, email FROM users WHERE id = $1')) {
        const u = mockUsers.find((x) => x.id === params[0]);
        return { rows: u ? [u] : [] };
      }
      if (normalized.startsWith('SELECT * FROM tryland_requests WHERE id = $1')) {
        const r = mockRequests.find((x) => x.id === params[0]);
        return { rows: r ? [r] : [] };
      }
      if (normalized.startsWith("UPDATE tryland_requests SET status = 'open'")) {
        const r = mockRequests.find((x) => x.id === params[0]);
        if (r) r.status = 'open';
        return { rows: [], rowCount: r ? 1 : 0 };
      }
      if (normalized.startsWith("UPDATE tryland_requests SET status = 'rejected'")) {
        const r = mockRequests.find((x) => x.id === params[1]);
        if (r) {
          r.status = 'rejected';
          r.rejection_reason = params[0];
        }
        return { rows: [], rowCount: r ? 1 : 0 };
      }
      throw new Error(`Unexpected SQL in tryland test: ${normalized}`);
    },
  });

  try {
    // 1. Unauthenticated user -> 401
    const unauth = await runChain(handlers, {
      headers: {},
      params: { id: 'req_s1' },
      body: { action: 'approve' },
    });
    assert.equal(unauth.res.statusCode, 401);
    assert.equal(mockRequests[0].status, 'pending_verification');

    // 2. Authenticated regular student attempting to approve peer's request -> 403 Forbidden
    const studentToken = jwt.sign({ id: 'student_2', email: 'student2@spr.ac.th', role: 'user' }, process.env.JWT_SECRET);
    const regStudent = await runChain(handlers, {
      headers: { authorization: `Bearer ${studentToken}` },
      params: { id: 'req_s1' },
      body: { action: 'approve' },
    });
    assert.equal(regStudent.res.statusCode, 403);
    assert.equal(mockRequests[0].status, 'pending_verification');

    // 3. Authenticated admin attempting self-approval on own request -> 403 Security violation
    const adminToken = jwt.sign({ id: 'admin_1', email: 'admin1@spr.ac.th', role: 'admin' }, process.env.JWT_SECRET);
    const selfApprove = await runChain(handlers, {
      headers: { authorization: `Bearer ${adminToken}` },
      params: { id: 'req_admin_own' },
      body: { action: 'approve' },
    });
    assert.equal(selfApprove.res.statusCode, 403);
    assert.match(selfApprove.res.body.error, /cannot verify or approve your own/i);
    assert.equal(mockRequests[1].status, 'pending_verification');

    // 4. Invalid request ID -> 404 safely
    const missingId = await runChain(handlers, {
      headers: { authorization: `Bearer ${adminToken}` },
      params: { id: 'nonexistent_id_999' },
      body: { action: 'approve' },
    });
    assert.equal(missingId.res.statusCode, 404);

    // 5. Invalid action -> 400 safely
    const badAction = await runChain(handlers, {
      headers: { authorization: `Bearer ${adminToken}` },
      params: { id: 'req_s1' },
      body: { action: 'escalate' },
    });
    assert.equal(badAction.res.statusCode, 400);

    // 6. Authorized admin approving student's request -> 200 OK
    const approved = await runChain(handlers, {
      headers: { authorization: `Bearer ${adminToken}` },
      params: { id: 'req_s1' },
      body: { action: 'approve' },
    });
    assert.equal(approved.res.statusCode, 200);
    assert.equal(mockRequests[0].status, 'open');

    // 7. Authorized admin rejecting with reason -> 200 OK
    const rejected = await runChain(handlers, {
      headers: { authorization: `Bearer ${adminToken}` },
      params: { id: 'req_s1' },
      body: { action: 'reject', rejection_reason: 'Receipt unreadable' },
    });
    assert.equal(rejected.res.statusCode, 200);
    assert.equal(mockRequests[0].status, 'rejected');
    assert.equal(mockRequests[0].rejection_reason, 'Receipt unreadable');
  } finally {
    setDbForTest(null);
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

// ─── TASK 2: PROFILE ROLE PRESERVATION ───────────────────────────────────────
test('Security Fix 2: /api/profile preserves role on GET/PUT/avatar and prevents self-escalation', async () => {
  const getHandlers = getRouteStackHandlers(profileRouter, '/', 'get');
  const putHandlers = getRouteStackHandlers(profileRouter, '/', 'put');
  const deleteAvatarHandlers = getRouteStackHandlers(profileRouter, '/avatar', 'delete');

  const users = [
    { id: 'u_student', email: 'kid@spr.ac.th', username: 'kid1', email_verified: true, avatar_url: null, role: 'user' },
    { id: 'u_admin', email: 'advisor@spr.ac.th', username: 'Advisor', email_verified: true, avatar_url: 'https://img/a.png', role: 'admin' },
    { id: 'u_owner', email: 'ferreranthonyjose@gmail.com', username: 'Anthony', email_verified: true, avatar_url: null, role: 'owner' },
  ];

  setDbForTest({
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      if (normalized.startsWith('SELECT id, email, username, email_verified, avatar_url')) {
        const u = users.find((x) => x.id === params[0]);
        return { rows: u ? [u] : [] };
      }
      if (normalized.startsWith('SELECT id FROM users WHERE LOWER(username)')) {
        const conflict = users.find((x) => (x.username || '').toLowerCase() === params[0].toLowerCase() && x.id !== params[1]);
        return { rows: conflict ? [{ id: conflict.id }] : [] };
      }
      if (normalized.startsWith('UPDATE users SET username = $1')) {
        const u = users.find((x) => x.id === params[1]);
        if (u) u.username = params[0];
        return { rows: u ? [u] : [] };
      }
      if (normalized.startsWith('UPDATE users SET avatar_url = NULL')) {
        const u = users.find((x) => x.id === params[0]);
        if (u) u.avatar_url = null;
        return { rows: u ? [u] : [] };
      }
      throw new Error(`Unexpected SQL in profile test: ${normalized}`);
    },
  });

  try {
    // 1. Ordinary user GET returns 'user' and PUT ignores injected role='owner'
    const getStudent = await runChain(getHandlers, { user: { id: 'u_student', email: 'kid@spr.ac.th' } });
    assert.equal(getStudent.res.statusCode, 200);
    assert.equal(getStudent.res.body.user.role, 'user');

    const putStudentEscalate = await runChain(putHandlers, {
      user: { id: 'u_student', email: 'kid@spr.ac.th' },
      body: { username: 'kid_updated', role: 'owner', email_verified: true },
    });
    assert.equal(putStudentEscalate.res.statusCode, 200);
    assert.equal(putStudentEscalate.res.body.user.username, 'kid_updated');
    assert.equal(putStudentEscalate.res.body.user.role, 'user', 'User must NEVER escalate role via PUT /api/profile');

    // 2. Administrator GET/PUT/DELETE avatar preserves 'admin'
    const getAdmin = await runChain(getHandlers, { user: { id: 'u_admin', email: 'advisor@spr.ac.th' } });
    assert.equal(getAdmin.res.body.user.role, 'admin');

    const putAdmin = await runChain(putHandlers, {
      user: { id: 'u_admin', email: 'advisor@spr.ac.th' },
      body: { username: 'AdvisorNew' },
    });
    assert.equal(putAdmin.res.body.user.role, 'admin', 'Admin role must survive username update');

    const delAdminAvatar = await runChain(deleteAvatarHandlers, {
      user: { id: 'u_admin', email: 'advisor@spr.ac.th' },
    });
    assert.equal(delAdminAvatar.res.body.user.role, 'admin', 'Admin role must survive avatar deletion');
    assert.equal(delAdminAvatar.res.body.user.avatar_url, null);

    // 3. Owner preserves 'owner'
    const getOwner = await runChain(getHandlers, { user: { id: 'u_owner', email: 'ferreranthonyjose@gmail.com' } });
    assert.equal(getOwner.res.body.user.role, 'owner');

    // 4. Direct helper test for omitting undefined role preservation
    assert.equal(formatProfileUser({ id: '1', email: 'a@b.com', role: 'admin' }).role, 'admin');
  } finally {
    setDbForTest(null);
  }
});

// ─── TASK 3: EMAIL NORMALIZATION & OWNER CONFIG SECURITY ─────────────────────
test('Security Fix 3: Email normalization prevents case-mismatch bypasses or duplicates and removes legacy hardcoded owner', () => {
  assert.equal(normalizeEmail('  Anthony.Ferrer@GMAIL.COM \n'), 'anthony.ferrer@gmail.com');

  const prevOwner = process.env.OWNER_EMAIL;
  try {
    // Unset OWNER_EMAIL must NOT grant owner to paulwanmarat@gmail.com
    delete process.env.OWNER_EMAIL;
    assert.equal(getConfiguredOwnerEmail(), '');
    assert.equal(resolveEffectiveRole({ email: 'paulwanmarat@gmail.com', role: 'user' }), 'user');
    assert.equal(isUserOwner({ email: 'paulwanmarat@gmail.com', role: 'user' }), false);

    // Configured OWNER_EMAIL with mixed case & whitespace still matches normalized email
    process.env.OWNER_EMAIL = '  FerrerAnthonyJose@Gmail.com ';
    assert.equal(getConfiguredOwnerEmail(), 'ferreranthonyjose@gmail.com');
    assert.equal(resolveEffectiveRole({ email: 'FERRERANTHONYJOSE@GMAIL.COM', role: 'user' }), 'owner');
    assert.equal(isUserAdmin({ email: 'FERRERANTHONYJOSE@GMAIL.COM', role: 'user' }), true);
    assert.equal(isUserAdmin({ email: 'admin@spr.app', role: 'user' }), false, 'Legacy hardcoded admin@spr.app must NOT grant admin');
  } finally {
    if (prevOwner === undefined) delete process.env.OWNER_EMAIL;
    else process.env.OWNER_EMAIL = prevOwner;
  }
});

// ─── TASK 4: EMAIL VERIFICATION FRONTEND CORRECTNESS ─────────────────────────
test('Security Fix 4: verify-email.tsx never calls markEmailVerified() on error or 401/500 responses', () => {
  const verifyPath = path.resolve(process.cwd(), 'src/app/verify-email.tsx');
  const source = fs.readFileSync(verifyPath, 'utf8');

  // Verify response.ok AND email_verified === true checks exist before markEmailVerified
  assert.match(source, /if\s*\(\s*!response\.ok\s*\|\|\s*data\?\.email_verified\s*!==\s*true\s*\)/);
  assert.match(source, /if\s*\(\s*response\.status\s*===\s*401\s*\)/);

  // Ensure catch blocks in verify-email.tsx NEVER call markEmailVerified()
  const catchBlocks = source.match(/catch\s*(?:\([^)]*\))?\s*\{[^}]*\}/g) || [];
  for (const block of catchBlocks) {
    assert.equal(block.includes('markEmailVerified'), false, `Catch block must not call markEmailVerified(): ${block}`);
  }
});

// ─── TASK 5: PRODUCTION DEMO LOGIN FAIL-CLOSED RESTRICTIONS ──────────────────
test('Security Fix 5: Demo login fails closed by default and in production; Google endpoint rejects unauthorized demo attempts', async () => {
  assert.equal(isDemoLoginEnabled({}), false, 'Disabled when ALLOW_DEMO_LOGIN is unset');
  assert.equal(isDemoLoginEnabled({ NODE_ENV: 'production' }), false, 'Disabled in production');
  assert.equal(
    isDemoLoginEnabled({ NODE_ENV: 'production', ALLOW_DEMO_LOGIN: 'true' }),
    false,
    'Disabled in production even if ALLOW_DEMO_LOGIN=true'
  );
  assert.equal(
    isDemoLoginEnabled({ NODE_ENV: 'development', ALLOW_DEMO_LOGIN: 'false' }),
    false,
    'Disabled when explicitly false in dev'
  );
  assert.equal(
    isDemoLoginEnabled({ NODE_ENV: 'development', ALLOW_DEMO_LOGIN: 'true' }),
    true,
    'Allowed only when explicitly enabled in non-production development'
  );
  assert.equal(
    isDemoLoginEnabled({ NODE_ENV: 'production', APP_ENV: 'staging', ALLOW_DEMO_LOGIN: 'true' }),
    true,
    'Allowed when explicitly enabled in staging'
  );

  // Verify real POST /api/auth/google handler blocks isDevDemo when disabled & blocks arbitrary emails when enabled
  const googleHandlers = getRouteStackHandlers(authRouter, '/google', 'post');
  const prevNodeEnv = process.env.NODE_ENV;
  const prevAllowDemo = process.env.ALLOW_DEMO_LOGIN;
  const prevAppEnv = process.env.APP_ENV;
  const prevOwner = process.env.OWNER_EMAIL;

  try {
    delete process.env.ALLOW_DEMO_LOGIN;
    delete process.env.APP_ENV;
    process.env.NODE_ENV = 'production';
    const prodRes = await runChain(googleHandlers, {
      body: { isDevDemo: true, demoEmail: 'student.google@gmail.com' },
    });
    assert.equal(prodRes.res.statusCode, 403);

    process.env.NODE_ENV = 'development';
    process.env.ALLOW_DEMO_LOGIN = 'true';
    process.env.OWNER_EMAIL = 'ferreranthonyjose@gmail.com';
    const impersonateRes = await runChain(googleHandlers, {
      body: { isDevDemo: true, demoEmail: 'ferreranthonyjose@gmail.com' },
    });
    assert.equal(impersonateRes.res.statusCode, 403, 'Owner/arbitrary email impersonation must return 403 even in dev mode');

    // Frontend login.tsx and GoogleSignInButton.tsx must gate demo UI/fallback cleanly
    const loginSource = fs.readFileSync(path.resolve(process.cwd(), 'src/app/(auth)/login.tsx'), 'utf8');
    assert.match(loginSource, /isDemoUiEnabled\(\)/, 'login.tsx must gate demo button behind isDemoUiEnabled()');
    const googleBtnSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/GoogleSignInButton.tsx'), 'utf8');
    assert.match(googleBtnSource, /config\.demoLoginEnabled\s*===\s*true\s*&&\s*isDemoUiEnabled\(\)/);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = prevNodeEnv;
    if (prevAllowDemo === undefined) delete process.env.ALLOW_DEMO_LOGIN; else process.env.ALLOW_DEMO_LOGIN = prevAllowDemo;
    if (prevAppEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = prevAppEnv;
    if (prevOwner === undefined) delete process.env.OWNER_EMAIL; else process.env.OWNER_EMAIL = prevOwner;
  }
});

// ─── TASK 6: OWNERSHIP MIGRATION SCRIPT SAFETY (MOCKED DB) ───────────────────
test('Security Fix 6: transfer-ownership validates CLI args, defaults to dry-run, preserves all records, and rolls back on failure', async () => {
  // 1. CLI arg validation checks
  const missingFrom = parseTransferArgs(['--to=ferreranthonyjose@gmail.com', '--confirm']);
  assert.equal(validateTransferArgs(missingFrom).valid, false, 'Missing --from must be rejected');

  const badTo = parseTransferArgs(['--from=old@spr.app', '--to=not-an-email', '--confirm']);
  assert.equal(validateTransferArgs(badTo).valid, false, 'Invalid --to email must be rejected');

  const selfTx = parseTransferArgs(['--from=Anthony@SPR.app', '--to=anthony@spr.app', '--confirm']);
  assert.equal(validateTransferArgs(selfTx).valid, false, 'Self-transfer (case-insensitive) must be rejected');

  // 2. Dry-run defaults cleanly without touching DB
  let poolConnected = false;
  const untouchedPool = {
    async connect() {
      poolConnected = true;
      throw new Error('Should not connect during dry-run');
    },
  };
  const dryRes = await executeOwnershipTransfer(untouchedPool, {
    fromEmail: 'paulwanmarat@gmail.com',
    toEmail: 'ferreranthonyjose@gmail.com',
    retireRole: 'user',
    confirm: false,
  });
  assert.equal(dryRes.executed, false);
  assert.equal(dryRes.dryRun, true);
  assert.equal(poolConnected, false);
  assert.ok(dryRes.plannedOperations.length >= 6);

  // 3. Mocked transactional DB harness
  function makeMockPool(options = { failOnAudit: false }) {
    const state = {
      users: [
        { id: 'u_legacy', email: 'paulwanmarat@gmail.com', username: 'PhanyawatWt', role: 'owner', email_verified: true },
        { id: 'u_anthony', email: 'ferreranthonyjose@gmail.com', username: 'AnthonyJoseFerrer', role: 'admin', email_verified: true },
        { id: 'u_student', email: 'student@spr.ac.th', username: 'Somchai', role: 'user', email_verified: true },
      ],
      transactions: [
        { id: 'tx_1', user_id: 'u_student', amount: 150 },
        { id: 'tx_2', user_id: 'u_legacy', amount: 500 },
      ],
      donations: [
        { id: 'don_1', donor_id: 'u_student', amount: 300 },
      ],
      auditLogs: [],
      begun: false,
      committed: false,
      rolledBack: false,
    };

    let snapshot = null;

    const pool = {
      state,
      async connect() {
        return {
          release() {},
          async query(sql, params = []) {
            const norm = sql.replace(/\s+/g, ' ').trim();
            if (norm === 'BEGIN') {
              snapshot = JSON.parse(JSON.stringify(state));
              state.begun = true;
              return { rows: [] };
            }
            if (norm === 'COMMIT') {
              state.committed = true;
              return { rows: [] };
            }
            if (norm === 'ROLLBACK') {
              if (snapshot) {
                state.users = snapshot.users;
                state.transactions = snapshot.transactions;
                state.donations = snapshot.donations;
                state.auditLogs = snapshot.auditLogs;
              }
              state.rolledBack = true;
              return { rows: [] };
            }
            if (norm.startsWith('SELECT id, email, username, role, email_verified FROM users WHERE LOWER(email) = $1')) {
              return { rows: state.users.filter((u) => u.email.toLowerCase() === params[0].toLowerCase()) };
            }
            if (norm.startsWith('SELECT id, email, role FROM users WHERE LOWER(email) = $1')) {
              return { rows: state.users.filter((u) => u.email.toLowerCase() === params[0].toLowerCase()) };
            }
            if (norm.startsWith("UPDATE users SET role = 'owner'")) {
              const u = state.users.find((x) => x.id === params[0]);
              if (u) {
                u.role = 'owner';
                u.email_verified = true;
              }
              return { rows: [] };
            }
            if (norm.startsWith('UPDATE users SET role = $1, "updatedAt" = CURRENT_TIMESTAMP WHERE id = $2')) {
              const u = state.users.find((x) => x.id === params[1]);
              if (u) u.role = params[0];
              return { rows: [] };
            }
            if (norm.startsWith("UPDATE users SET role = $1, \"updatedAt\" = CURRENT_TIMESTAMP WHERE role = 'owner' AND id != $2")) {
              state.users.forEach((u) => {
                if (u.role === 'owner' && u.id !== params[1]) u.role = params[0];
              });
              return { rows: [] };
            }
            if (norm.startsWith('INSERT INTO admin_audit_logs')) {
              if (options.failOnAudit) {
                throw new Error('Simulated DB error on audit insert');
              }
              state.auditLogs.push({
                id: params[0],
                actor_id: params[1],
                actor_email: params[2],
                action: params[3],
                target_email: params[4],
                details: params[5],
              });
              return { rows: [] };
            }
            throw new Error(`Unexpected SQL in transfer test: ${norm}`);
          },
        };
      },
    };
    return pool;
  }

  // 4. Unregistered recipient aborts and rolls back
  const unregPool = makeMockPool();
  await assert.rejects(
    executeOwnershipTransfer(unregPool, {
      fromEmail: 'paulwanmarat@gmail.com',
      toEmail: 'unknown@spr.ac.th',
      retireRole: 'user',
      confirm: true,
    }),
    /has not registered/
  );
  assert.equal(unregPool.state.rolledBack, true);
  assert.equal(unregPool.state.committed, false);

  // 5. Rollback on mid-transaction failure leaves all roles & records intact
  const failPool = makeMockPool({ failOnAudit: true });
  await assert.rejects(
    executeOwnershipTransfer(failPool, {
      fromEmail: 'paulwanmarat@gmail.com',
      toEmail: 'ferreranthonyjose@gmail.com',
      retireRole: 'user',
      confirm: true,
    }),
    /Simulated DB error/
  );
  assert.equal(failPool.state.rolledBack, true);
  assert.equal(failPool.state.users.find((u) => u.id === 'u_legacy').role, 'owner');
  assert.equal(failPool.state.users.find((u) => u.id === 'u_anthony').role, 'admin');
  assert.equal(failPool.state.transactions.length, 2);

  // 6. Successful atomic transfer preserves all users, transactions, and donations
  const okPool = makeMockPool();
  const success = await executeOwnershipTransfer(okPool, {
    fromEmail: 'PAULWANMARAT@gmail.com',
    toEmail: 'FerrerAnthonyJose@Gmail.com',
    retireRole: 'user',
    confirm: true,
  });
  assert.equal(success.executed, true);
  assert.equal(okPool.state.committed, true);
  assert.equal(okPool.state.rolledBack, false);
  assert.equal(okPool.state.users.length, 3, 'All existing user accounts preserved');
  assert.equal(okPool.state.transactions.length, 2, 'All transactions preserved');
  assert.equal(okPool.state.donations.length, 1, 'All donations preserved');
  assert.equal(okPool.state.users.find((u) => u.id === 'u_anthony').role, 'owner');
  assert.equal(okPool.state.users.find((u) => u.id === 'u_legacy').role, 'user');
  assert.equal(okPool.state.users.find((u) => u.id === 'u_student').role, 'user');
  assert.equal(okPool.state.auditLogs.length, 1);
  assert.equal(okPool.state.auditLogs[0].action, 'OWNERSHIP_TRANSFERRED');
});
