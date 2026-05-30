/**
 * 管理后台轻量鉴权：HMAC-SHA256 签名 cookie + 单管理员密码。
 *
 * 设计取舍：
 * - 单密码模式：通过 ADMIN_PASSWORD env 共享密码（timing-safe 比对）。
 *   引入 User 表/RBAC 是更大的改动，先用最小可用版挡住公网匿名调用。
 * - HMAC 签名 cookie：无状态、可在 proxy（Node/Edge）和路由处理器之间复用。
 * - 7 天 TTL；HttpOnly + SameSite=Lax + 生产环境 Secure。
 *   SameSite=Lax 即可挡掉跨站 POST CSRF（写接口都是 POST/PUT/DELETE）。
 *
 * 本文件只用 Web Crypto，不引 next/headers，proxy.ts 也能直接 import。
 */
export const ADMIN_COOKIE_NAME = "agentforge_admin_session";
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface AdminSession {
  sub: "admin";
  exp: number; // unix seconds
}

export class InvalidSession extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "InvalidSession";
  }
}

// 已知占位/弱默认值黑名单：以前 .env.example 里写过这些值，确保
// 即便有人把示例直接 cp 成 .env 也无法用占位登录或伪造 session。
const REJECTED_PLACEHOLDERS = new Set([
  "<<REPLACE-WITH-STRONG-PASSWORD>>",
  "<<RUN-openssl-rand-hex-32-AND-PASTE>>",
  "change-me-please",
  "please-generate-with-openssl-rand-hex-32",
]);

function getSecret(): string {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (!s || s.length < 32 || REJECTED_PLACEHOLDERS.has(s)) {
    throw new Error(
      "ADMIN_SESSION_SECRET 未设置 / 长度 < 32 / 仍是占位值；" +
        "运行 `openssl rand -hex 32` 生成后写入 web/.env，或执行 scripts/setup-env.sh 自动生成"
    );
  }
  return s;
}

function getPassword(): string {
  const p = process.env.ADMIN_PASSWORD;
  if (!p || REJECTED_PLACEHOLDERS.has(p)) {
    throw new Error(
      "ADMIN_PASSWORD 未设置或仍是 .env.example 里的占位值；请在 web/.env 配置真实强密码"
    );
  }
  return p;
}

function b64urlEncode(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(s: string): Uint8Array<ArrayBuffer> {
  const pad = (4 - (s.length % 4)) % 4;
  const padded = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat(pad);
  const bin = atob(padded);
  // 显式 new ArrayBuffer 确保类型是 Uint8Array<ArrayBuffer>，
  // 避免 crypto.subtle.sign 因 ArrayBufferLike（含 SharedArrayBuffer）报错
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(getSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}

/** 签发新 session cookie 值；调用方负责写入响应 cookie。 */
export async function signSession(): Promise<{ value: string; maxAge: number }> {
  const payload: AdminSession = {
    sub: "admin",
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const sigBytes = new Uint8Array(
    await crypto.subtle.sign("HMAC", await hmacKey(), payloadBytes)
  );
  return {
    value: `${b64urlEncode(payloadBytes)}.${b64urlEncode(sigBytes)}`,
    maxAge: SESSION_TTL_SECONDS,
  };
}

/** 校验 cookie，返回 payload；任何失败都抛 InvalidSession。 */
export async function verifySession(
  token: string | undefined
): Promise<AdminSession> {
  if (!token) throw new InvalidSession("missing");
  const dot = token.indexOf(".");
  if (dot < 0) throw new InvalidSession("malformed");

  let payloadBytes: Uint8Array<ArrayBuffer>;
  let sigBytes: Uint8Array<ArrayBuffer>;
  try {
    payloadBytes = b64urlDecode(token.slice(0, dot));
    sigBytes = b64urlDecode(token.slice(dot + 1));
  } catch {
    throw new InvalidSession("bad b64");
  }

  const expected = new Uint8Array(
    await crypto.subtle.sign("HMAC", await hmacKey(), payloadBytes)
  );
  if (!timingSafeEqual(sigBytes, expected)) {
    throw new InvalidSession("bad signature");
  }

  let payload: AdminSession;
  try {
    payload = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    throw new InvalidSession("bad payload");
  }
  if (payload?.sub !== "admin" || typeof payload.exp !== "number") {
    throw new InvalidSession("bad payload");
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    throw new InvalidSession("expired");
  }
  return payload;
}

/** 密码 timing-safe 比对：两端先 SHA-256 哈希成 32 字节再比对。 */
export async function verifyPassword(provided: string): Promise<boolean> {
  const enc = new TextEncoder();
  const a = new Uint8Array(
    await crypto.subtle.digest("SHA-256", enc.encode(provided))
  );
  const b = new Uint8Array(
    await crypto.subtle.digest("SHA-256", enc.encode(getPassword()))
  );
  return timingSafeEqual(a, b);
}
