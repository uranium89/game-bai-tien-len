import test from "node:test";
import assert from "node:assert/strict";
import { computeAcceptKey, encodeFrame, decodeFrames } from "../src/infra/ws-server.js";

function maskPayload(payloadBuf, maskKey) {
  const masked = Buffer.alloc(payloadBuf.length);
  for (let i = 0; i < payloadBuf.length; i += 1) {
    masked[i] = payloadBuf[i] ^ maskKey[i % 4];
  }
  return masked;
}

function buildClientFrame(opcode, payloadBuf, { fin = true, masked = true, maskKey = Buffer.from([1, 2, 3, 4]) } = {}) {
  const firstByte = (fin ? 0x80 : 0x00) | (opcode & 0x0f);
  const len = payloadBuf.length;
  const maskBit = masked ? 0x80 : 0x00;

  let header;
  if (len < 126) {
    header = Buffer.from([firstByte, maskBit | len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = firstByte;
    header[1] = maskBit | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = firstByte;
    header[1] = maskBit | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  if (!masked) {
    return Buffer.concat([header, payloadBuf]);
  }
  return Buffer.concat([header, maskKey, maskPayload(payloadBuf, maskKey)]);
}

test("computeAcceptKey matches RFC 6455 test vector", () => {
  assert.equal(
    computeAcceptKey("dGhlIHNhbXBsZSBub25jZQ=="),
    "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=",
  );
});

test("encodeFrame and decodeFrames roundtrip short, 126-extended, and fragmented frames", () => {
  const small = encodeFrame(0x1, Buffer.from("hello"));
  const decodedSmall = decodeFrames(small);
  assert.equal(decodedSmall.error, null);
  assert.equal(decodedSmall.frames.length, 1);
  assert.equal(decodedSmall.frames[0].payload.toString("utf8"), "hello");

  const mediumText = "a".repeat(300);
  const maskedMedium = buildClientFrame(0x1, Buffer.from(mediumText));
  const decodedMedium = decodeFrames(maskedMedium);
  assert.equal(decodedMedium.error, null);
  assert.equal(decodedMedium.frames[0].payload.toString("utf8"), mediumText);

  const part1 = buildClientFrame(0x1, Buffer.from("foo "), { fin: false });
  const part2 = buildClientFrame(0x0, Buffer.from("bar"), { fin: true });
  const combined = Buffer.concat([part1, part2]);
  const res = decodeFrames(combined);
  assert.equal(res.error, null);
  assert.equal(res.frames.length, 2);
  assert.equal(res.frames[0].fin, false);
  assert.equal(res.frames[1].fin, true);
});

test("decodeFrames rejects oversized payloads cleanly", () => {
  const big = buildClientFrame(0x1, Buffer.alloc(2048));
  const res = decodeFrames(big, 1024);
  assert.equal(res.error, "PAYLOAD_TOO_LARGE");
});
