import "server-only";
import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "rk_admin";
const MAX_AGE = 60 * 60 * 24 * 180; // 180 hari

function sign(value: string) {
  const pw = process.env.ADMIN_PASSWORD ?? "";
  return createHmac("sha256", pw).update(value).digest("hex");
}

function sessionToken() {
  return process.env.ADMIN_PASSWORD ? sign("rak-komik-admin-v1") : null;
}

function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function checkPassword(input: string) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return false;
  // Bandingkan HMAC supaya panjangnya selalu sama.
  return safeEqual(sign("pw:" + input), sign("pw:" + pw));
}

export async function isAdmin() {
  const token = sessionToken();
  if (!token) return false;
  const c = (await cookies()).get(COOKIE)?.value;
  return !!c && safeEqual(c, token);
}

export async function startSession() {
  const token = sessionToken();
  if (!token) return;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}
