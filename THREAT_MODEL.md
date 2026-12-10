# Threat Model — Tiến Lên Miền Nam Web Game

## Architecture & Trust Boundaries

```mermaid
flowchart LR
  Browser["Untrusted Browser Client"] -->|"HTTP static / WS JSON (Trust Boundary)"| Server["Authoritative Node.js Server"]
  Server -->|"In-memory state"| Rooms["RoomManager & Domain Engine"]
  Server -->|"Read-only static files"| PublicDir["public/ Directory"]
```

- **Assets:** Opponent card hands (secrecy), authoritative turn/rule state (integrity), server availability (no crash on malformed input), user browser DOM (XSS prevention).

## STRIDE Threats & Mitigations

| ID | Category | Threat | Mitigation | Covering Test |
| --- | --- | --- | --- | --- |
| T1 | Information Disclosure | Player inspects WebSocket frames to read opponent hands | Server projects `PublicRoomView` per recipient: only `myHand` includes card IDs; other seats expose `cardCount` only | `test/security.test.js`, `test/room-manager.test.js` |
| T2 | Tampering | Client sends cards not in hand, plays out of turn, or plays illegal combo | Authoritative `Room` validates turn ownership, card ownership, and `canBeat` on every `play_cards` | `test/rules.test.js`, `test/room-manager.test.js` |
| T3 | Tampering / Path Traversal | Crafted HTTP URL (`GET /../../etc/passwd`) reads host files | Static handler resolves paths under `public/` root with `path.resolve` prefix check and rejects `..` / non-regular files | `test/security.test.js` |
| T4 | Cross-Site Scripting (XSS) | Malicious player name, room name, or chat message injects HTML/JS into other players' browsers | Client uses `textContent` / DOM builders rather than unsanitized `innerHTML`; server truncates & strips control chars; lint enforces no `innerHTML` with dynamic data | `scripts/lint.mjs`, `test/security.test.js` |
| T5 | Denial of Service (DoS) | Oversized WebSocket frame or malformed JSON crashes server | WebSocket decoder enforces max payload (64 KiB) and catches malformed frames/UTF-8; `parseClientMessage` never throws | `test/fuzz-protocol.test.js`, `test/ws-frame.test.js` |
| T6 | Spoofing | Client hijacks another player's seat | Each connection receives a random `sessionToken` (`crypto.randomUUID()`) required for seat reconnect | `test/security.test.js`, `test/room-manager.test.js` |

## Residual Risks
- In-memory sessions are not persisted across server restarts.
- No TLS termination inside the Node server itself (intended behind reverse proxy if deployed publicly).
