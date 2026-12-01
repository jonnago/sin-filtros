const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const { createApp, resolveBaseUrlFromHeaders } = require("../server");

function requestRaw(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method: "GET", headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks)
        });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

test("resolveBaseUrlFromHeaders usa host y https en Render/producción", () => {
  const renderUrl = resolveBaseUrlFromHeaders(
    { host: "sin-filtros.onrender.com", "x-forwarded-proto": "https" },
    { protocol: "http", fallbackBaseUrl: "http://192.168.1.39:3000", env: {} }
  );
  assert.equal(renderUrl, "https://sin-filtros.onrender.com");

  const prodWithoutProto = resolveBaseUrlFromHeaders(
    { host: "sin-filtros.onrender.com" },
    { protocol: "http", fallbackBaseUrl: "http://192.168.1.39:3000", env: { NODE_ENV: "production" } }
  );
  assert.equal(prodWithoutProto, "https://sin-filtros.onrender.com");

  const renderEnvWithoutProto = resolveBaseUrlFromHeaders(
    { host: "sin-filtros.onrender.com" },
    { protocol: "http", fallbackBaseUrl: "http://192.168.1.39:3000", env: { RENDER: "true" } }
  );
  assert.equal(renderEnvWithoutProto, "https://sin-filtros.onrender.com");
});

test("resolveBaseUrlFromHeaders respeta PUBLIC_URL y hace fallback a LAN desde localhost en dev", () => {
  const withPublicEnv = resolveBaseUrlFromHeaders(
    { host: "sin-filtros.onrender.com", "x-forwarded-proto": "https" },
    { fallbackBaseUrl: "http://192.168.1.39:3000", env: { PUBLIC_URL: "https://custom.example.com/" } }
  );
  assert.equal(withPublicEnv, "https://custom.example.com");

  const localDev = resolveBaseUrlFromHeaders(
    { host: "localhost:3000" },
    { protocol: "http", fallbackBaseUrl: "http://192.168.1.39:3000", env: {} }
  );
  assert.equal(localDev, "http://192.168.1.39:3000");
});

test("GET /api/info y /api/qr/:code usan Host y X-Forwarded-Proto reales", async () => {
  const app = createApp();
  const port = await app.listen(0);

  try {
    const infoRes = await requestRaw(port, "/api/info", {
      host: "mi-app.onrender.com",
      "x-forwarded-proto": "https"
    });
    assert.equal(infoRes.status, 200);
    const infoJson = JSON.parse(infoRes.body.toString("utf8"));
    assert.equal(infoJson.baseUrl, "https://mi-app.onrender.com");

    const qrRes = await requestRaw(port, "/api/qr/ABCD", {
      host: "mi-app.onrender.com",
      "x-forwarded-proto": "https"
    });
    assert.equal(qrRes.status, 200);
    assert.equal(qrRes.headers["content-type"], "image/png");
    // Firma mágica PNG: 89 50 4E 47
    assert.deepEqual([...qrRes.body.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  } finally {
    await app.close();
  }
});

test("PWA: manifest.json, sw.js e iconos PNG reales con dimensiones exactas", async () => {
  const app = createApp();
  const port = await app.listen(0);

  try {
    const manifestRes = await requestRaw(port, "/manifest.json");
    assert.equal(manifestRes.status, 200);
    const manifest = JSON.parse(manifestRes.body.toString("utf8"));
    assert.equal(manifest.name, "SIN FILTROS 🔥");
    assert.equal(manifest.short_name, "SIN FILTROS");
    assert.equal(manifest.start_url, "/");
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.orientation, "portrait");
    assert.equal(manifest.background_color, "#090612");
    assert.equal(manifest.theme_color, "#090612");
    assert.equal(manifest.icons.length, 2);
    for (const ic of manifest.icons) {
      assert.equal(ic.purpose, "any maskable");
    }

    const swRes = await requestRaw(port, "/sw.js");
    assert.equal(swRes.status, 200);
    const swText = swRes.body.toString("utf8");
    assert.ok(swText.includes("/socket.io"), "sw.js debe excluir /socket.io");
    assert.ok(swText.includes("/api/"), "sw.js debe excluir /api/");

    const expectedIcons = [
      { path: "/icons/icon-192.png", width: 192, height: 192 },
      { path: "/icons/icon-512.png", width: 512, height: 512 },
      { path: "/icons/apple-touch-icon.png", width: 180, height: 180 }
    ];
    for (const ic of expectedIcons) {
      const res = await requestRaw(port, ic.path);
      assert.equal(res.status, 200, `${ic.path} debe devolver 200`);
      assert.equal(res.headers["content-type"], "image/png");
      // Firma PNG + IHDR (width en bytes 16..19, height en bytes 20..23)
      assert.deepEqual([...res.body.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      assert.equal(res.body.readUInt32BE(16), ic.width);
      assert.equal(res.body.readUInt32BE(20), ic.height);
    }
  } finally {
    await app.close();
  }
});
