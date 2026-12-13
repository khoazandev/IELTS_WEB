const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const REPO_ROOT = path.resolve(__dirname, "..", "..");
const BACKEND_DIR = path.resolve(__dirname, "..");

// Stub database.config in require.cache so unit/HTTP regression tests run
// without requiring a live MySQL DB or pre-generated Prisma client binary.
const mockPrisma = {
  user: {
    findUnique: async () => null,
  },
  testAttempt: {
    findFirst: async () => null,
  },
  $connect: async () => {},
  $disconnect: async () => {},
  $queryRaw: async () => [{ 1: 1 }],
};
const dbConfigPath = require.resolve("../src/config/database.config");
require.cache[dbConfigPath] = {
  id: dbConfigPath,
  filename: dbConfigPath,
  loaded: true,
  exports: mockPrisma,
};

function runNode(args, envOverrides = {}) {
  const cleanEnv = { ...process.env };
  delete cleanEnv.ADMIN_SEED_EMAIL;
  delete cleanEnv.ADMIN_SEED_PASSWORD;
  delete cleanEnv.JWT_ACCESS_SECRET;
  delete cleanEnv.JWT_REFRESH_SECRET;
  delete cleanEnv.JWT_SECRET;
  delete cleanEnv.SESSION_SECRET;
  delete cleanEnv.METRICS_TOKEN;

  return spawnSync(process.execPath, args, {
    cwd: BACKEND_DIR,
    env: { ...cleanEnv, ...envOverrides },
    encoding: "utf8",
  });
}

function invokeHandler(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve(this);
        return this;
      },
    };
    const next = (err) => {
      if (err) reject(err);
      else resolve(res);
    };
    Promise.resolve(handler(req, res, next)).catch(reject);
  });
}

function httpRequest(port, method, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: "127.0.0.1", port, method, path: urlPath, headers },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            // non-JSON response
          }
          resolve({ status: res.statusCode, headers: res.headers, body: json, raw });
        });
      }
    );
    req.on("error", reject);
    req.end();
  });
}

// ---------------------------------------------------------------------------
// 1. No hardcoded credentials in create-admin.js & test-writing-ai.js
// ---------------------------------------------------------------------------
test("1. create-admin.js and test-writing-ai.js require ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD", () => {
  for (const scriptName of ["create-admin.js", "test-writing-ai.js"]) {
    const filePath = path.join(BACKEND_DIR, scriptName);
    const source = fs.readFileSync(filePath, "utf8");
    assert.doesNotMatch(source, /admin@123\.com/i, `${scriptName} must not contain hardcoded email`);
    assert.doesNotMatch(source, /Khoa1234/, `${scriptName} must not contain hardcoded password`);

    const missingBoth = runNode([filePath]);
    assert.notEqual(missingBoth.status, 0, `${scriptName} must exit non-zero when env vars missing`);
    const output = `${missingBoth.stdout}\n${missingBoth.stderr}`;
    assert.match(output, /ADMIN_SEED_EMAIL/, `${scriptName} error must mention ADMIN_SEED_EMAIL`);
    assert.match(output, /ADMIN_SEED_PASSWORD/, `${scriptName} error must mention ADMIN_SEED_PASSWORD`);
  }

  const { getAdminSeedCredentials } = require("../create-admin");
  assert.throws(
    () => getAdminSeedCredentials({ ADMIN_SEED_EMAIL: "a@b.com", ADMIN_SEED_PASSWORD: "short" }),
    /at least 8 characters/
  );
  const valid = getAdminSeedCredentials({
    ADMIN_SEED_EMAIL: " seed@example.com ",
    ADMIN_SEED_PASSWORD: "valid-password-123",
  });
  assert.deepEqual(valid, {
    email: "seed@example.com",
    password: "valid-password-123",
  });
});

// ---------------------------------------------------------------------------
// 2. JWT secret fail-fast in jwt.config.js and app.config.js (no fallback)
// ---------------------------------------------------------------------------
test("2. jwt.config.js and app.config.js throw on startup when JWT secrets are missing", () => {
  const jwtMissingAccess = runNode(["-e", "require('./src/config/jwt.config')"], {
    NODE_ENV: "development",
    JWT_REFRESH_SECRET: "test-refresh-secret-value",
  });
  assert.notEqual(jwtMissingAccess.status, 0);
  assert.match(jwtMissingAccess.stderr, /JWT_ACCESS_SECRET/);

  const jwtMissingRefresh = runNode(["-e", "require('./src/config/jwt.config')"], {
    NODE_ENV: "development",
    JWT_ACCESS_SECRET: "test-access-secret-value",
  });
  assert.notEqual(jwtMissingRefresh.status, 0);
  assert.match(jwtMissingRefresh.stderr, /JWT_REFRESH_SECRET/);

  const jwtValid = runNode(
    [
      "-e",
      "const { jwtConfig } = require('./src/config/jwt.config'); console.log(JSON.stringify({ hasAccess: Boolean(jwtConfig.accessTokenSecret), expiry: jwtConfig.accessTokenExpiry }));",
    ],
    {
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "test-access-secret-value",
      JWT_REFRESH_SECRET: "test-refresh-secret-value",
    }
  );
  assert.equal(jwtValid.status, 0, jwtValid.stderr);
  const parsedJwt = JSON.parse(jwtValid.stdout.trim());
  assert.equal(parsedJwt.hasAccess, true);
  assert.equal(parsedJwt.expiry, "24h");

  const appMissingJwt = runNode(["-e", "require('./src/config/app.config')"], {
    NODE_ENV: "development",
  });
  assert.notEqual(appMissingJwt.status, 0);
  assert.match(appMissingJwt.stderr, /JWT_ACCESS_SECRET|JWT_SECRET/);

  const appValid = runNode(
    [
      "-e",
      "const { appConfig } = require('./src/config/app.config'); console.log(JSON.stringify({ hasJwt: Boolean(appConfig.jwtSecret), sessionFallback: appConfig.sessionSecret === undefined }));",
    ],
    {
      NODE_ENV: "development",
      JWT_ACCESS_SECRET: "test-access-secret-value",
    }
  );
  assert.equal(appValid.status, 0, appValid.stderr);
  const parsedApp = JSON.parse(appValid.stdout.trim());
  assert.equal(parsedApp.hasJwt, true);
  assert.equal(parsedApp.sessionFallback, true);
});

// ---------------------------------------------------------------------------
// 3. /metrics requires admin JWT or dedicated METRICS_TOKEN env
// ---------------------------------------------------------------------------
test("3. GET /metrics enforces admin role or valid METRICS_TOKEN env", async () => {
  process.env.JWT_ACCESS_SECRET = "test-access-secret-for-metrics";
  process.env.JWT_REFRESH_SECRET = "test-refresh-secret-for-metrics";
  process.env.METRICS_TOKEN = "metrics-env-secret-token";

  const jwt = require("jsonwebtoken");
  const prisma = require("../src/config/database.config");
  const { DatabaseHealthService } = require("../src/services/database/health.service");

  const origFindUnique = prisma.user.findUnique;
  const origGetMetrics = DatabaseHealthService.getMetrics;

  prisma.user.findUnique = async ({ where }) => {
    if (where.id === 1n) return { id: 1n, email: "admin@test.local", role: "admin", isActive: true };
    if (where.id === 2n) return { id: 2n, email: "student@test.local", role: "student", isActive: true };
    return null;
  };
  DatabaseHealthService.getMetrics = async () => ({ uptime: 123, ok: true });

  const app = require("../src/app");
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  try {
    // Unauthenticated -> 401
    const unauth = await httpRequest(port, "GET", "/metrics");
    assert.equal(unauth.status, 401);

    // Wrong dedicated token -> 401
    const wrongToken = await httpRequest(port, "GET", "/metrics", {
      "x-metrics-token": "wrong-token",
    });
    assert.equal(wrongToken.status, 401);

    // Student JWT -> 403
    const studentJwt = jwt.sign({ userId: "2", email: "student@test.local" }, process.env.JWT_ACCESS_SECRET);
    const studentRes = await httpRequest(port, "GET", "/metrics", {
      Authorization: `Bearer ${studentJwt}`,
    });
    assert.equal(studentRes.status, 403);

    // Admin JWT -> 200
    const adminJwt = jwt.sign({ userId: "1", email: "admin@test.local" }, process.env.JWT_ACCESS_SECRET);
    const adminRes = await httpRequest(port, "GET", "/metrics", {
      Authorization: `Bearer ${adminJwt}`,
    });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.ok, true);

    // Valid x-metrics-token -> 200
    const envHeaderRes = await httpRequest(port, "GET", "/metrics", {
      "x-metrics-token": process.env.METRICS_TOKEN,
    });
    assert.equal(envHeaderRes.status, 200);
    assert.equal(envHeaderRes.body.ok, true);

    // Valid Bearer METRICS_TOKEN -> 200
    const envBearerRes = await httpRequest(port, "GET", "/metrics", {
      Authorization: `Bearer ${process.env.METRICS_TOKEN}`,
    });
    assert.equal(envBearerRes.status, 200);
    assert.equal(envBearerRes.body.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    prisma.user.findUnique = origFindUnique;
    DatabaseHealthService.getMetrics = origGetMetrics;
    delete process.env.METRICS_TOKEN;
  }
});

// ---------------------------------------------------------------------------
// 4. Rate limit config: skipSuccessfulRequests=false for general & upload
// ---------------------------------------------------------------------------
test("4. rate-limit middleware counts successful requests for general and upload, skips only for login", async () => {
  const express = require("express");
  const { rateLimit } = require("express-rate-limit");
  const { rateLimitConfigs } = require("../src/middlewares/rate-limit.middleware");

  assert.equal(rateLimitConfigs.general.skipSuccessfulRequests, false);
  assert.equal(rateLimitConfigs.upload.skipSuccessfulRequests, false);
  assert.equal(rateLimitConfigs.auth.skipSuccessfulRequests, false);
  assert.equal(rateLimitConfigs.login.skipSuccessfulRequests, true);

  // Behavioral check: upload limiter blocks on 11th successful (200) request
  const miniApp = express();
  miniApp.post("/upload", rateLimit({ ...rateLimitConfigs.upload }), (_req, res) => {
    res.status(200).json({ ok: true });
  });
  miniApp.post("/login-ok", rateLimit({ ...rateLimitConfigs.login }), (_req, res) => {
    res.status(200).json({ ok: true });
  });
  miniApp.post("/login-fail", rateLimit({ ...rateLimitConfigs.login }), (_req, res) => {
    res.status(401).json({ ok: false });
  });

  const server = miniApp.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();

  try {
    for (let i = 0; i < 10; i++) {
      const r = await httpRequest(port, "POST", "/upload");
      assert.equal(r.status, 200, `upload request ${i + 1} should succeed`);
    }
    const blocked = await httpRequest(port, "POST", "/upload");
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, "UPLOAD_RATE_LIMIT_EXCEEDED");

    // Successful logins are skipped (do not hit max=5)
    for (let i = 0; i < 6; i++) {
      const r = await httpRequest(port, "POST", "/login-ok");
      assert.equal(r.status, 200);
    }

    // Failed logins ARE counted and blocked after max=5
    for (let i = 0; i < 5; i++) {
      const r = await httpRequest(port, "POST", "/login-fail");
      assert.equal(r.status, 401);
    }
    const loginBlocked = await httpRequest(port, "POST", "/login-fail");
    assert.equal(loginBlocked.status, 429);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ---------------------------------------------------------------------------
// 5. SpeakingRecordController uses req.user.id & enforces attempt ownership
// ---------------------------------------------------------------------------
test("5. SpeakingRecordController enforces req.user.id and ownership on create/upload/read/feedback", async () => {
  const prisma = require("../src/config/database.config");
  const { SpeakingRecordController } = require("../src/controllers/speaking/speaking-record.controller");

  const controller = new SpeakingRecordController();
  const origFindFirst = prisma.testAttempt.findFirst;

  let uploadCalled = false;
  let createCalled = false;

  prisma.testAttempt.findFirst = async ({ where }) => {
    if (where.id === 10n && where.userId === 1n) return { id: 10n };
    return null;
  };

  controller.recordingService = {
    createAttempt: async () => {
      createCalled = true;
      return 99n;
    },
    getRecordingById: async (id) => {
      if (id === 50n) {
        return {
          id: 50n,
          status: "completed",
          audioUrl: "https://example.invalid/audio.mp3",
          transcript: "hello",
          bandScore: 7.0,
          feedback: JSON.stringify({ summary: "good" }),
          testAttempt: { userId: 2n },
        };
      }
      return null;
    },
    uploadAndProcess: async (_id, _file, userId) => {
      uploadCalled = userId;
    },
  };

  try {
    // createAttempt: missing req.user.id -> 401
    let res = await invokeHandler(controller.createAttempt, {
      body: { testAttemptId: "10" },
      user: {},
    });
    assert.equal(res.statusCode, 401);

    // createAttempt: attempt owned by user 1, requested by user 2 -> 404, createAttempt NOT called
    res = await invokeHandler(controller.createAttempt, {
      body: { testAttemptId: "10" },
      user: { id: "2" },
    });
    assert.equal(res.statusCode, 404);
    assert.equal(createCalled, false);

    // createAttempt: attempt owned by user 1, requested by user 1 -> 201
    res = await invokeHandler(controller.createAttempt, {
      body: { testAttemptId: "10" },
      user: { id: "1" },
    });
    assert.equal(res.statusCode, 201);
    assert.equal(createCalled, true);

    // uploadRecording: recording belongs to user 2, caller is user 1 -> 403, uploadAndProcess NOT called
    res = await invokeHandler(controller.uploadRecording, {
      params: { id: "50" },
      user: { id: "1" },
      file: { buffer: Buffer.from("x") },
    });
    assert.equal(res.statusCode, 403);
    assert.equal(uploadCalled, false);

    // uploadRecording: recording belongs to user 2, caller is user 2 -> 200
    res = await invokeHandler(controller.uploadRecording, {
      params: { id: "50" },
      user: { id: "2" },
      file: { buffer: Buffer.from("x") },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(uploadCalled, "2");

    // getRecording: missing req.user.id -> 401 (must NOT fail open)
    res = await invokeHandler(controller.getRecording, {
      params: { id: "50" },
      user: undefined,
    });
    assert.equal(res.statusCode, 401);

    // getRecording: student user 1 reading user 2's recording -> 403
    res = await invokeHandler(controller.getRecording, {
      params: { id: "50" },
      user: { id: "1", role: "student" },
    });
    assert.equal(res.statusCode, 403);

    // getRecording: owner user 2 -> 200
    res = await invokeHandler(controller.getRecording, {
      params: { id: "50" },
      user: { id: "2", role: "student" },
    });
    assert.equal(res.statusCode, 200);

    // getFeedback: missing req.user.id -> 401
    res = await invokeHandler(controller.getFeedback, {
      params: { recordingId: "50" },
      user: undefined,
    });
    assert.equal(res.statusCode, 401);

    // getFeedback: student user 1 reading user 2's feedback -> 403
    res = await invokeHandler(controller.getFeedback, {
      params: { recordingId: "50" },
      user: { id: "1", role: "student" },
    });
    assert.equal(res.statusCode, 403);

    // getFeedback: owner user 2 -> 200
    res = await invokeHandler(controller.getFeedback, {
      params: { recordingId: "50" },
      user: { id: "2", role: "student" },
    });
    assert.equal(res.statusCode, 200);
  } finally {
    prisma.testAttempt.findFirst = origFindFirst;
  }
});

// ---------------------------------------------------------------------------
// 6. GitHub links updated from khoazanay to khoazandev/IELTS_WEB
// ---------------------------------------------------------------------------
test("6. No github.com/khoazanay links remain in docs or package.json", () => {
  const filesToCheck = [
    "README.md",
    "frontend/README.md",
    "frontend/CONTRIBUTING.md",
    "frontend/package.json",
  ];
  for (const relPath of filesToCheck) {
    const content = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
    assert.doesNotMatch(content, /github\.com\/khoazanay/i, `${relPath} still has old khoazanay link`);
    assert.match(content, /github\.com\/khoazandev\/IELTS_WEB/, `${relPath} should reference khoazandev/IELTS_WEB`);
  }
});

// ---------------------------------------------------------------------------
// 7. Zod v4 compatibility in validation.middleware.js & upgraded deps
// ---------------------------------------------------------------------------
test("7. Validation middleware handles Zod v4 errors and vulnerable deps are upgraded", async () => {
  const { z } = require("zod");
  const { validateBody } = require("../src/middlewares/validation.middleware");
  const middleware = validateBody(z.object({ email: z.string().email() }));

  const res = await invokeHandler(middleware, { body: { email: "not-an-email" } });

  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error.code, "VALIDATION_ERROR");
  assert.ok(Array.isArray(res.body.error.details) && res.body.error.details.length > 0);
  assert.equal(res.body.error.details[0].field, "email");

  const fePkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "frontend/package.json"), "utf8"));
  const bePkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "backend/package.json"), "utf8"));
  assert.doesNotMatch(bePkg.dependencies.multer, /-rc\./, "multer must not be an RC pre-release");
  assert.match(fePkg.dependencies.axios, /^\^1\.(2[2-9]|[3-9]\d)/);
  assert.match(fePkg.devDependencies.vite, /^\^[6-9]\./);
});

// ---------------------------------------------------------------------------
// 8. GitHub Actions workflows: minimal permissions, npm ci, SHA-pinned actions
// ---------------------------------------------------------------------------
test("8. Workflows enforce minimal permissions, npm ci, and 40-char SHA pinning", () => {
  const workflows = [
    ".github/workflows/deploy.yml",
    "frontend/.github/workflows/ci.yml",
    "frontend/.github/workflows/deploy.yml",
  ];

  for (const relPath of workflows) {
    const content = fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
    assert.match(content, /^permissions:\s*\{\}/m, `${relPath} must set minimal default permissions: {}`);
    assert.doesNotMatch(content, /\bnpm install\b/, `${relPath} must use npm ci instead of npm install`);
    assert.match(content, /\bnpm ci\b/, `${relPath} must invoke npm ci`);

    const usesMatches = [...content.matchAll(/uses:\s*([^\s#]+)/g)];
    assert.ok(usesMatches.length > 0, `${relPath} should have uses: entries`);
    for (const [, actionRef] of usesMatches) {
      assert.match(
        actionRef,
        /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+@[0-9a-f]{40}$/,
        `${relPath} action "${actionRef}" must be pinned to a full 40-char commit SHA`
      );
    }
  }
});
