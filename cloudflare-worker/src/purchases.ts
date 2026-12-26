import {
  AuthenticatedUser,
  FirebaseEnv,
  getDocument,
  getServiceAccessToken,
  transactDocuments,
} from "./firebase";
import { hash } from "./hash";

// Prices live in Play Console. The amounts must match CREDIT_PACKS in the app.
const creditsByProduct = new Map([
  ["omen_credits_5", 5],
  ["omen_credits_15", 15],
  ["omen_credits_40", 40],
]);

const PURCHASES_URL =
  "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.kadirshn.omenn/purchases";
const VOIDED_LOOKBACK_MS = 7 * 24 * 60 * 60_000;

interface ProductPurchase {
  purchaseState?: number;
  consumptionState?: number;
  quantity?: number;
  orderId?: string;
  obfuscatedExternalAccountId?: string;
}

async function playFetch(env: FirebaseEnv, path: string, method = "GET"): Promise<Response> {
  const token = await getServiceAccessToken(env, "https://www.googleapis.com/auth/androidpublisher");
  return fetch(`${PURCHASES_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
}

async function readPurchase(env: FirebaseEnv, path: string): Promise<ProductPurchase> {
  const response = await playFetch(env, path).catch(() => null);
  if (response?.ok) return (await response.json()) as ProductPurchase;
  // Google answers these for tokens that are forged, expired or from another product.
  if (response && [400, 404, 410].includes(response.status)) throw new Error("PURCHASE_INVALID");
  console.error("[Purchases] Google Play verification failed", response?.status ?? 0);
  throw new Error("STORE_UNAVAILABLE");
}

/** Adds the credits of a Google Play purchase to the account, once per purchase token. */
export async function redeemPurchase(
  env: FirebaseEnv,
  user: AuthenticatedUser,
  newProfile: Record<string, unknown>,
  productId: unknown,
  purchaseToken: unknown,
) {
  const packCredits = typeof productId === "string" ? creditsByProduct.get(productId) : undefined;
  if (!packCredits || typeof purchaseToken !== "string" || !purchaseToken || purchaseToken.length > 1500) {
    throw new Error("PURCHASE_INVALID");
  }

  const path = `/products/${productId}/tokens/${encodeURIComponent(purchaseToken)}`;
  const purchase = await readPurchase(env, path);
  if (purchase.purchaseState === 2) throw new Error("PURCHASE_PENDING");
  if (purchase.purchaseState !== 0) throw new Error("PURCHASE_INVALID");
  // The app attaches the account when the purchase starts, so a copied token is useless.
  if (purchase.obfuscatedExternalAccountId !== user.uid) throw new Error("PURCHASE_OWNER_MISMATCH");

  const credits = packCredits * (purchase.quantity ?? 1);
  let creditsAdded = 0;
  let purchasedCredits = 0;
  await transactDocuments(
    env,
    [`purchases/${await hash(purchaseToken)}`, `users/${user.uid}`],
    ([record, profile]) => {
      purchasedCredits = Number(profile?.purchasedCredits ?? 0);
      creditsAdded = record ? 0 : credits;
      if (record) return [null, null];
      purchasedCredits += credits;
      return [
        {
          uid: user.uid, productId, credits, orderId: purchase.orderId ?? null,
          status: "granted", createdAt: new Date().toISOString(),
        },
        { ...(profile ?? newProfile), purchasedCredits },
      ];
    },
  );

  // Until it is consumed, Google refunds the purchase after three days. The app sends
  // unfinished purchases again when it opens, so a failure here is retried.
  if (purchase.consumptionState !== 1) {
    const consumed = await playFetch(env, `${path}:consume`, "POST").catch(() => null);
    if (!consumed?.ok) console.error("[Purchases] Consume failed", consumed?.status ?? 0);
  }
  return { purchasedCredits, creditsAdded };
}

/** Takes back unspent credits of purchases that Google refunded or charged back. */
export async function reclaimVoidedPurchases(env: FirebaseEnv): Promise<number> {
  let reclaimed = 0;
  let pageToken: string | undefined;
  do {
    const query = new URLSearchParams(
      pageToken ? { token: pageToken } : { startTime: String(Date.now() - VOIDED_LOOKBACK_MS) },
    );
    const response = await playFetch(env, `/voidedpurchases?${query}`);
    if (!response.ok) throw new Error(`Voided purchases request failed: ${response.status}`);
    const page = (await response.json()) as {
      voidedPurchases?: { purchaseToken: string }[];
      tokenPagination?: { nextPageToken?: string };
    };

    for (const { purchaseToken } of page.voidedPurchases ?? []) {
      const recordPath = `purchases/${await hash(purchaseToken)}`;
      const found = await getDocument(env, recordPath);
      if (found?.data.status !== "granted") continue;
      await transactDocuments(env, [recordPath, `users/${found.data.uid}`], ([record, profile]) => {
        if (record?.status !== "granted") return [null, null];
        const remaining = Number(profile?.purchasedCredits ?? 0) - Number(record.credits ?? 0);
        return [
          { ...record, status: "voided", voidedAt: new Date().toISOString() },
          profile && { ...profile, purchasedCredits: Math.max(0, remaining) },
        ];
      });
      reclaimed += 1;
    }
    pageToken = page.tokenPagination?.nextPageToken;
  } while (pageToken);
  return reclaimed;
}
