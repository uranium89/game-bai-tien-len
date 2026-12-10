import test from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/main.js";

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = [];
    const waiters = [];

    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      const idx = waiters.findIndex((w) => w.predicate(msg));
      if (idx >= 0) {
        const [waiter] = waiters.splice(idx, 1);
        waiter.resolve(msg);
      } else {
        queue.push(msg);
      }
    });

    ws.addEventListener("open", () => {
      resolve({
        ws,
        send: (obj) => ws.send(JSON.stringify(obj)),
        nextMessage: (predicate = () => true, timeoutMs = 2000) => {
          const qIdx = queue.findIndex(predicate);
          if (qIdx >= 0) {
            return Promise.resolve(queue.splice(qIdx, 1)[0]);
          }
          return new Promise((res, rej) => {
            const timer = setTimeout(() => rej(new Error("Timed out waiting for WS message")), timeoutMs);
            waiters.push({
              predicate,
              resolve: (m) => {
                clearTimeout(timer);
                res(m);
              },
            });
          });
        },
        close: () => ws.close(),
      });
    });

    ws.addEventListener("error", reject);
  });
}

test("functional: two real WebSocket players create, join, chat, play, and pass on live server", async () => {
  const app = createAppServer({ botDelayMs: 20 });
  const addr = await app.start(0, "127.0.0.1");
  const wsUrl = `ws://127.0.0.1:${addr.port}`;

  let c1 = null;
  let c2 = null;

  try {
    c1 = await connectWs(wsUrl);
    c2 = await connectWs(wsUrl);

    c1.send({ type: "hello", name: "Minh" });
    const w1 = await c1.nextMessage((m) => m.type === "welcome");
    c2.send({ type: "hello", name: "Lan" });
    await c2.nextMessage((m) => m.type === "welcome");

    c1.send({ type: "create_room", roomName: "Live Table", maxPlayers: 2 });
    const r1 = await c1.nextMessage((m) => m.type === "room_state");
    const code = r1.state.code;

    c2.send({ type: "join_room", code });
    await c1.nextMessage((m) => m.type === "room_state" && m.state.seats.length === 2);
    await c2.nextMessage((m) => m.type === "room_state" && m.state.seats.length === 2);

    c1.send({ type: "chat", text: "Chúc chơi vui!" });
    const chat2 = await c2.nextMessage((m) => m.type === "chat_message");
    assert.equal(chat2.text, "Chúc chơi vui!");

    c1.send({ type: "start_game" });
    const s1 = await c1.nextMessage((m) => m.type === "room_state" && m.state.phase === "PLAYING");
    const s2 = await c2.nextMessage((m) => m.type === "room_state" && m.state.phase === "PLAYING");

    const leaderClient = s1.state.currentTurnPlayerId === w1.playerId ? c1 : c2;
    const followerClient = leaderClient === c1 ? c2 : c1;
    const leaderState = leaderClient === c1 ? s1.state : s2.state;

    leaderClient.send({ type: "play_cards", cardIds: [leaderState.mustIncludeCardId] });
    const afterPlay = await followerClient.nextMessage(
      (m) => m.type === "room_state" && m.state.tableCombo !== null,
    );
    assert.equal(afterPlay.state.tableCombo.cards[0].id, leaderState.mustIncludeCardId);

    followerClient.send({ type: "pass_turn" });
    const afterPass = await leaderClient.nextMessage(
      (m) =>
        m.type === "room_state" &&
        m.state.phase === "PLAYING" &&
        m.state.tableCombo === null &&
        m.state.eventLog.some((e) => e.key === "log.trickWon"),
    );
    assert.equal(afterPass.state.currentTurnPlayerId, leaderState.myPlayerId);
  } finally {
    c1?.close();
    c2?.close();
    await app.stop();
  }
});
