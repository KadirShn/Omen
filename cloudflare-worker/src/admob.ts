// Only app version 1.0.1 and older shows rewarded ads. Google calls this backend
// directly with a signed URL after an ad; remove once those versions are gone.

interface VerifierKey { keyId: number; pem: string }

let verifierKeys: { keys: VerifierKey[]; expiresAt: number } | null = null;

const decodeBase64 = (value: string) =>
  Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (character) => character.charCodeAt(0));

async function loadVerifierKey(keyId: number) {
  if (!verifierKeys || verifierKeys.expiresAt < Date.now()) {
    const response = await fetch("https://www.gstatic.com/admob/reward/verifier-keys.json", { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error("SSV_KEYS_UNAVAILABLE");
    const payload = await response.json() as { keys?: VerifierKey[] };
    verifierKeys = { keys: payload.keys ?? [], expiresAt: Date.now() + 6 * 60 * 60_000 };
  }
  const pem = verifierKeys.keys.find((key) => key.keyId === keyId)?.pem;
  return pem && decodeBase64(pem.replace(/-----[A-Z ]+-----|\s/g, ""));
}

// Google sends a DER signature, WebCrypto expects the two raw 32-byte numbers.
export function derToRawSignature(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
  const raw = new Uint8Array(64);
  let offset = der[1] & 0x80 ? 2 + (der[1] & 0x7f) : 2;
  if (der[0] !== 0x30) return null;
  for (const end of [32, 64]) {
    if (der[offset] !== 0x02) return null;
    const length = der[offset + 1];
    const number = der.slice(offset + 2, offset + 2 + length);
    if (number.length !== length || length === 0) return null;
    const significant = number.slice(Math.max(0, length - 32));
    raw.set(significant, end - significant.length);
    offset += 2 + length;
  }
  return raw;
}

/** Returns the rewarded user and transaction, or null when the call is not a genuine reward. */
export async function verifyAdReward(url: URL): Promise<{ uid: string; transactionId: string } | null> {
  const query = url.search.slice(1);
  const signatureStart = query.indexOf("&signature=");
  const signature = url.searchParams.get("signature");
  const keyId = Number(url.searchParams.get("key_id"));
  if (signatureStart < 0 || !signature || !keyId) return null;

  let raw: Uint8Array<ArrayBuffer> | null;
  try { raw = derToRawSignature(decodeBase64(signature)); } catch { return null; }
  const spki = raw && await loadVerifierKey(keyId);
  if (!raw || !spki) return null;
  const key = await crypto.subtle.importKey("spki", spki, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const isGenuine = await crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" }, key, raw, new TextEncoder().encode(query.slice(0, signatureStart)),
  );
  // Only the signed part counts; anything appended after the signature is ignored.
  const signed = new URLSearchParams(query.slice(0, signatureStart));
  const uid = signed.get("user_id") ?? "";
  const transactionId = signed.get("transaction_id") ?? "";
  if (!isGenuine || signed.get("custom_data") !== "omen-energy") return null;
  if (!/^[\w-]{1,128}$/.test(uid) || !transactionId || transactionId.length > 200) return null;
  return { uid, transactionId };
}
