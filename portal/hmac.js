/**
 * Implementacao Pura de HMAC-SHA256 em JavaScript (FIPS PUB 180-4 e RFC 2104)
 * Desenvolvida para o TCC 2 — UFCIRJ - Campus Nova Friburgo (Kevin Perrout & Vinicius Maçulo)
 * Permite calculo de pseudonimos mesmo em contextos nao seguros (HTTP / IP do servidor)
 * onde window.crypto.subtle e bloqueado pelos navegadores.
 */
(function (global) {
  'use strict';

  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function sha256Bytes(bytes) {
    let H0 = 0x6a09e667, H1 = 0xbb67ae85, H2 = 0x3c6ef372, H3 = 0xa54ff53a;
    let H4 = 0x510e527f, H5 = 0x9b05688c, H6 = 0x1f83d9ab, H7 = 0x5be0cd19;

    const len = bytes.length;
    const bitLen = len * 8;
    const withOne = len + 1;
    const padLen = (withOne % 64 <= 56) ? (56 - (withOne % 64)) : (64 - ((withOne % 64) - 56));
    const totalLen = withOne + padLen + 8;
    const buf = new Uint8Array(totalLen);
    buf.set(bytes);
    buf[len] = 0x80;

    const view = new DataView(buf.buffer);
    view.setBigUint64(totalLen - 8, BigInt(bitLen), false);

    const W = new Uint32Array(64);

    for (let i = 0; i < totalLen; i += 64) {
      for (let t = 0; t < 16; t++) {
        W[t] = view.getUint32(i + t * 4, false);
      }
      for (let t = 16; t < 64; t++) {
        const s0 = ((W[t-15] >>> 7) | (W[t-15] << 25)) ^ ((W[t-15] >>> 18) | (W[t-15] << 14)) ^ (W[t-15] >>> 3);
        const s1 = ((W[t-2] >>> 17) | (W[t-2] << 15)) ^ ((W[t-2] >>> 19) | (W[t-2] << 13)) ^ (W[t-2] >>> 10);
        W[t] = (W[t-16] + s0 + W[t-7] + s1) >>> 0;
      }

      let a = H0, b = H1, c = H2, d = H3, e = H4, f = H5, g = H6, h = H7;

      for (let t = 0; t < 64; t++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const ch = (e & f) ^ ((~e) & g);
        const temp1 = (h + S1 + ch + K[t] + W[t]) >>> 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      H0 = (H0 + a) >>> 0;
      H1 = (H1 + b) >>> 0;
      H2 = (H2 + c) >>> 0;
      H3 = (H3 + d) >>> 0;
      H4 = (H4 + e) >>> 0;
      H5 = (H5 + f) >>> 0;
      H6 = (H6 + g) >>> 0;
      H7 = (H7 + h) >>> 0;
    }

    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    outView.setUint32(0, H0, false);
    outView.setUint32(4, H1, false);
    outView.setUint32(8, H2, false);
    outView.setUint32(12, H3, false);
    outView.setUint32(16, H4, false);
    outView.setUint32(20, H5, false);
    outView.setUint32(24, H6, false);
    outView.setUint32(28, H7, false);
    return out;
  }

  function calcularHmacSha256(segredoStr, identificadorStr) {
    const enc = new TextEncoder();
    let key = enc.encode(segredoStr);
    const msg = enc.encode(identificadorStr);

    if (key.length > 64) {
      key = sha256Bytes(key);
    }
    const paddedKey = new Uint8Array(64);
    paddedKey.set(key);

    const oKeyPad = new Uint8Array(64);
    const iKeyPad = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      oKeyPad[i] = paddedKey[i] ^ 0x5c;
      iKeyPad[i] = paddedKey[i] ^ 0x36;
    }

    const innerBuf = new Uint8Array(64 + msg.length);
    innerBuf.set(iKeyPad, 0);
    innerBuf.set(msg, 64);
    const innerHash = sha256Bytes(innerBuf);

    const outerBuf = new Uint8Array(64 + 32);
    outerBuf.set(oKeyPad, 0);
    outerBuf.set(innerHash, 64);
    const outerHash = sha256Bytes(outerBuf);

    return Array.from(outerHash).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Exporta globalmente para o navegador
  global.calcularHmacSha256Puro = calcularHmacSha256;
})(window);
