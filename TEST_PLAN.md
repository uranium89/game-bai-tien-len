# Test Plan — Tiến Lên Miền Nam Multiplayer Web Game

Threshold overrides:
- Branch coverage minimum: 75% overall, 85% on `src/domain/` (line & function coverage >= 80% overall, >= 90% on `src/domain/`).
- Unit suite max: 10s; Smoke suite max: 60s.

| # | Type | Status | Command or artifact | Reason |
| --- | --- | --- | --- | --- |
| 1 | Unit tests | run | `npm run test:unit` | Pure card/combo/rules/bot logic, RFC 6455 framing, and architecture boundary rules in `src/domain/` and `src/infra/` |
| 2 | Component tests | run | `npm run test:component` | `RoomManager` lifecycle, turns, bot backfill, reconnects, and hand privacy with in-memory message sinks |
| 3 | Functional tests | run | `npm run test:functional` | End-to-end multiplayer match over real HTTP + WebSocket server using real `WebSocket` clients |
| 4 | Contract tests | run | `npm run test:contract` | Client/server WebSocket JSON message schema validation & deliberate breaking-payload rejection in `src/app/protocol.js` |
| 5 | Acceptance tests | run | `node --test test/acceptance.test.js` | Given/When/Then scenarios for room lobby, 3♠ opening lead, bombs chopping 2s, Tới trắng, and scoring |
| 6 | Regression tests | run | `node --test regression/*.test.js` | Regression folder initialized with initial invariants and bug-guard tests (`regression/README.md`) |
| 7 | Smoke tests | run | `npm run test:smoke` | Server boots, `GET /healthz` returns 200, `GET /` serves HTML, WebSocket handshake & room creation succeed |
| 8 | Fuzz tests | run | `npm run test:fuzz` | Time-boxed fuzzing of `parseClientMessage` and WebSocket frame decoder with malformed/untrusted inputs + seed corpus |
| 9 | Property-based tests | run | `npm run test:property` | Randomized invariants: deck partition (no duplicate/lost cards), combo classification determinism, irreflexive/transitive combo beating |
| 10 | Mutation tests | skip | none | No Stryker/mutation runner installed in offline zero-dependency environment; paired with branch coverage + two-edit checks |
| 11 | Formal verification | run | `node --test test/state-machine.test.js` | Exhaustive state-space check of `LOBBY -> PLAYING -> ROUND_OVER` transitions & turn/pass deadlock prevention (closest alternative to TLA+/Alloy for Node) |
| 12 | Static analysis | run | `npm run check` | `node --check` syntax verification and static architecture boundary checks (`test/architecture.test.js`) |
| 13 | Lint tests | run | `npm run lint` | Custom static linter checking formatting, no `eval`/`innerHTML` XSS sinks, and module import hygiene across `src/` and `public/` |
| 14 | Coverage tests | run | `npm run coverage` | Node V8 experimental coverage (`lcov` in `coverage/lcov.info`), enforcing >= 80% lines/functions |
| 15 | Performance tests | skip | none | Local single-node casual card game with no production latency SLA; hot-path combo evaluation covered by Benchmark (#16) |
| 16 | Benchmark tests | run | `npm run test:bench` | Micro-benchmark for `classifyCombo` and `chooseBotMove` throughput (>10k ops/sec) |
| 17 | Usability tests | skip | none | No human participant moderation or axe-core/Lighthouse CLI installed in offline sandbox; keyboard/accessibility semantics verified in UI review |
| 18 | UI/UX tests | skip | none | Chrome DevTools MCP unavailable (`DevToolsActivePort` ENOENT); static HTML/DOM, XSS lint, and i18n parity verified automatically |
| 19 | Penetration tests | run | `node --test test/security.test.js` | Security checks: hand privacy (no opponent cards leaked), path traversal blocked on static HTTP server, XSS escaping, payload size limits |
| 20 | Threat modeling | run | `THREAT_MODEL.md` | STRIDE threat model for authoritative server, WebSocket framing, hand secrecy, and static file serving, linked to `test/security.test.js` |
