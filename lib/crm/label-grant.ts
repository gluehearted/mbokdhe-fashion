import { createHmac, timingSafeEqual } from "node:crypto";

const TTL_SECONDS = 300;

function signature(secret: string, id: string, expiry: number) {
  return createHmac("sha256", secret).update(JSON.stringify(["thermal-label", id, expiry])).digest("base64url");
}

export function issueLabelGrant(secret: string, id: string, now = Math.floor(Date.now() / 1000)) {
  const expiry = now + TTL_SECONDS;
  return `${expiry}.${signature(secret, id, expiry)}`;
}

export function validLabelGrant(secret: string, id: string, grant: string, now = Math.floor(Date.now() / 1000)) {
  const match = /^(\d{1,12})\.([A-Za-z0-9_-]{43})$/.exec(grant);
  if (!match) return false;
  const expiry = Number(match[1]);
  return expiry > now && expiry <= now + TTL_SECONDS &&
    timingSafeEqual(Buffer.from(match[2]), Buffer.from(signature(secret, id, expiry)));
}
