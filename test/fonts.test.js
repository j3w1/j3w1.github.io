/* scripts/lib/fonts.mjs downloads pinned upstream font binaries into
   .cache/fonts when not already cached. These tests cover transient HTTP and
   network retries, Retry-After handling, fail-closed integrity and status
   checks, atomic cache writes, and the CI cache wiring. */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { ensureSource, SOURCES } from "../scripts/lib/fonts.mjs";

const repoRoot = path.resolve(import.meta.dirname, "..");
const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

const makeSource = (payload, fileName = "NotoSansCJKsc-Regular.otf") => {
  const bytes = Buffer.from(payload);
  return {
    bytes,
    sources: {
      cjk: {
        url: `https://example.invalid/fonts/${fileName}`,
        sha256: sha256(bytes),
      },
    },
  };
};

test("ensureSource retries transient 503 responses with backoff and caches the verified font", async (context) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "j3w1-fonts-"));
  context.after(() => fs.rm(tempRoot, { recursive: true, force: true }));

  const { bytes, sources } = makeSource("noto-cjk-font-bytes");
  const sleeps = [];
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) return new Response("service unavailable", { status: 503 });
    if (calls === 2) return new Response("bad gateway", { status: 502 });
    return new Response(bytes, { status: 200 });
  };

  const first = await ensureSource(tempRoot, "cjk", {
    sources,
    fetchImpl,
    sleep: async (ms) => { sleeps.push(ms); },
    baseDelayMs: 500,
    maxDelayMs: 5000,
  });
  assert.ok(first.equals(bytes));
  assert.equal(calls, 3);
  assert.deepEqual(sleeps, [500, 1000]);

  const cachedPath = path.join(tempRoot, ".cache", "fonts", "NotoSansCJKsc-Regular.otf");
  assert.ok((await fs.readFile(cachedPath)).equals(bytes));
  assert.deepEqual(await fs.readdir(path.join(tempRoot, ".cache", "fonts")), ["NotoSansCJKsc-Regular.otf"]);

  /* A second call reads the verified cache without touching fetchImpl. */
  const second = await ensureSource(tempRoot, "cjk", {
    sources,
    fetchImpl: async () => { throw new Error("unexpected network call"); },
    sleep: async () => { throw new Error("unexpected sleep"); },
  });
  assert.ok(second.equals(bytes));
});

test("ensureSource honors Retry-After headers within maxDelayMs and ignores invalid hints", async (context) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "j3w1-fonts-"));
  context.after(() => fs.rm(tempRoot, { recursive: true, force: true }));

  const { bytes, sources } = makeSource("retry-after-bytes");
  const fixedNow = Date.UTC(2026, 11, 25, 13, 0, 0);
  const sleeps = [];
  const responses = [
    new Response("slow down", { status: 429, headers: { "retry-after": "3" } }),
    new Response("unavailable", {
      status: 503,
      headers: { "retry-after": new Date(fixedNow + 60_000).toUTCString() },
    }),
    new Response("timeout", { status: 408, headers: { "retry-after": "not-a-date" } }),
    new Response(bytes, { status: 200 }),
  ];

  const result = await ensureSource(tempRoot, "cjk", {
    sources,
    fetchImpl: async () => responses.shift(),
    sleep: async (ms) => { sleeps.push(ms); },
    now: () => fixedNow,
    maxAttempts: 4,
    baseDelayMs: 500,
    maxDelayMs: 5000,
  });
  assert.ok(result.equals(bytes));
  assert.deepEqual(sleeps, [3000, 5000, 2000]);
});

test("ensureSource retries network rejections and mid-stream body failures", async (context) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "j3w1-fonts-"));
  context.after(() => fs.rm(tempRoot, { recursive: true, force: true }));

  const { bytes, sources } = makeSource("stream-recovery-bytes");
  const sleeps = [];
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    if (calls === 1) {
      const error = new TypeError("fetch failed");
      error.cause = { code: "ECONNRESET" };
      throw error;
    }
    if (calls === 2) {
      return {
        ok: true,
        status: 200,
        async arrayBuffer() { throw new Error("socket closed early"); },
      };
    }
    return new Response(bytes, { status: 200 });
  };

  const result = await ensureSource(tempRoot, "cjk", {
    sources,
    fetchImpl,
    sleep: async (ms) => { sleeps.push(ms); },
    baseDelayMs: 250,
    maxDelayMs: 2000,
  });
  assert.ok(result.equals(bytes));
  assert.equal(calls, 3);
  assert.deepEqual(sleeps, [250, 500]);
});

test("ensureSource fails closed immediately on 404, checksum mismatch, unknown keys, and bad options", async (context) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "j3w1-fonts-"));
  context.after(() => fs.rm(tempRoot, { recursive: true, force: true }));

  const { sources } = makeSource("expected-font-bytes");
  let calls = 0;
  const sleeps = [];

  await assert.rejects(
    ensureSource(tempRoot, "cjk", {
      sources,
      fetchImpl: async () => {
        calls += 1;
        return new Response("not found", { status: 404 });
      },
      sleep: async (ms) => { sleeps.push(ms); },
    }),
    /could not download https:\/\/example\.invalid\/fonts\/NotoSansCJKsc-Regular\.otf: 404$/,
  );
  assert.equal(calls, 1, "404 must not be retried");
  assert.deepEqual(sleeps, []);

  calls = 0;
  await assert.rejects(
    ensureSource(tempRoot, "cjk", {
      sources,
      fetchImpl: async () => {
        calls += 1;
        return new Response("tampered-bytes", { status: 200 });
      },
      sleep: async (ms) => { sleeps.push(ms); },
    }),
    /checksum [0-9a-f]{64} does not match the pinned [0-9a-f]{64}/,
  );
  assert.equal(calls, 1, "checksum mismatch must not be retried");
  assert.deepEqual(sleeps, []);

  await assert.rejects(
    fs.access(path.join(tempRoot, ".cache", "fonts", "NotoSansCJKsc-Regular.otf")),
    { code: "ENOENT" },
  );

  await assert.rejects(
    ensureSource(tempRoot, "missing", { sources }),
    /unknown font source: missing/,
  );
  await assert.rejects(
    ensureSource(tempRoot, "toString", { sources }),
    /unknown font source: toString/,
  );
  await assert.rejects(
    ensureSource(tempRoot, "cjk", { sources, maxAttempts: 0 }),
    /maxAttempts must be a positive integer/,
  );
  await assert.rejects(
    ensureSource(tempRoot, "cjk", { sources, timeoutMs: -1 }),
    /timeoutMs must be a non-negative finite number/,
  );
});

test("ensureSource reports exhausted retries and replaces a corrupted cache file", async (context) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "j3w1-fonts-"));
  context.after(() => fs.rm(tempRoot, { recursive: true, force: true }));

  const { bytes, sources } = makeSource("good-font-bytes");
  const cacheDir = path.join(tempRoot, ".cache", "fonts");
  const cachedPath = path.join(cacheDir, "NotoSansCJKsc-Regular.otf");
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(cachedPath, "corrupted-cache");

  let calls = 0;
  await assert.rejects(
    ensureSource(tempRoot, "cjk", {
      sources,
      fetchImpl: async () => {
        calls += 1;
        return new Response("unavailable", { status: 503 });
      },
      sleep: async () => {},
      maxAttempts: 3,
    }),
    /could not download https:\/\/example\.invalid\/fonts\/NotoSansCJKsc-Regular\.otf: 503 \(after 3 attempts\)/,
  );
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(
    ensureSource(tempRoot, "cjk", {
      sources,
      fetchImpl: async () => {
        calls += 1;
        const error = new TypeError("fetch failed");
        error.cause = { code: "ETIMEDOUT" };
        throw error;
      },
      sleep: async () => {},
      maxAttempts: 2,
    }),
    /fetch failed \(ETIMEDOUT\) \(after 2 attempts\)/,
  );
  assert.equal(calls, 2);

  const repaired = await ensureSource(tempRoot, "cjk", {
    sources,
    fetchImpl: async () => new Response(bytes, { status: 200 }),
    sleep: async () => {},
  });
  assert.ok(repaired.equals(bytes));
  assert.ok((await fs.readFile(cachedPath)).equals(bytes));
});

test("ensureSource attaches an AbortSignal only when timeoutMs is positive", async (context) => {
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "j3w1-fonts-"));
  context.after(() => fs.rm(tempRoot, { recursive: true, force: true }));

  const { bytes, sources } = makeSource("signal-bytes");
  const seenSignals = [];

  await ensureSource(tempRoot, "cjk", {
    sources,
    fetchImpl: async (_url, init) => {
      seenSignals.push(init?.signal ?? null);
      return new Response(bytes, { status: 200 });
    },
    timeoutMs: 5000,
  });
  assert.ok(seenSignals[0] instanceof AbortSignal);

  await fs.rm(path.join(tempRoot, ".cache"), { recursive: true, force: true });
  await ensureSource(tempRoot, "cjk", {
    sources,
    fetchImpl: async (_url, init) => {
      seenSignals.push(init?.signal ?? null);
      return new Response(bytes, { status: 200 });
    },
    timeoutMs: 0,
  });
  assert.equal(seenSignals[1], null);
});

test("pinned font sources use HTTPS with SHA-256 checksums and CI caches .cache/fonts", async () => {
  for (const key of ["regular", "bold", "cjk", "adminText"]) {
    assert.ok(Object.hasOwn(SOURCES, key), `missing font source ${key}`);
    assert.match(SOURCES[key].url, /^https:\/\//);
    assert.match(SOURCES[key].sha256, /^[0-9a-f]{64}$/);
  }
  const ci = await fs.readFile(path.join(repoRoot, ".github", "workflows", "ci.yml"), "utf8");
  const cacheIndex = ci.search(/uses:\s*actions\/cache@/);
  const checkIndex = ci.indexOf("run: npm run check");
  assert.ok(cacheIndex >= 0, "CI must cache pinned font sources");
  assert.ok(cacheIndex < checkIndex, "font cache must run before npm run check");
  assert.match(ci, /path:\s*\.cache\/fonts/);
});
