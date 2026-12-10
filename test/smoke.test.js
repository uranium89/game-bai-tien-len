import test from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/main.js";

test("smoke: HTTP /healthz, static index.html, and WebSocket welcome/create_room work", async () => {
  const app = createAppServer({ botDelayMs: 10 });
  const addr = await app.start(0, "127.0.0.1");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const health = await fetch(`${baseUrl}/healthz`);
    assert.equal(health.status, 200);
    const healthJson = await health.json();
    assert.equal(healthJson.status, "ok");

    const apiHealth = await fetch(`${baseUrl}/api/ws`);
    assert.equal(apiHealth.status, 200);

    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('lang="vi"'));
    assert.ok(html.includes("Tiến Lên Miền Nam"));

    await new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${addr.port}`);
      ws.addEventListener("open", () => {
        ws.send(JSON.stringify({ type: "hello", name: "SmokeTester" }));
      });
      ws.addEventListener("message", (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.type === "welcome") {
          ws.send(JSON.stringify({ type: "create_room", maxPlayers: 2 }));
        } else if (msg.type === "room_state") {
          assert.equal(msg.state.seats.length, 1);
          ws.close();
          resolve();
        }
      });
      ws.addEventListener("error", reject);
    });
  } finally {
    await app.stop();
  }
});
