import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { clientNetwork, decryptImagePrompt, encryptImagePrompt, readJson } from "./index";

type Fields = Record<string, Record<string, unknown>>;
interface Account { uid: string; email?: string; emailVerified?: boolean; authTime?: number }

const docs = new Map<string, { fields: Fields; version: number }>();
const accounts = new Map<string, Account>();
let privateKey = "";
let geminiCalls: { url: string; init: RequestInit }[] = [];
let geminiReply: () => Response;
let deletedAccounts: string[] = [];

const analysis = {
  interpretation: "Yorum", primaryEmotion: "Merak", moodScore: 7, archetypes: ["Bilge"],
  symbols: [{ name: "Kapı", meaning: "Eşik" }], reflectionQuestion: "Soru?", actionStep: "Adım",
  recurringPattern: "Yok", gorsel_betimleme: "an old door above a blue sea",
};
const geminiOk = (extra = {}) => Response.json({
  candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(analysis) }] }, ...extra }],
});

const base64Url = (value: unknown) =>
  btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function signIn(account: Account) {
  const authTime = account.authTime ?? Math.floor(Date.now() / 1000);
  const token = `x.${base64Url({ auth_time: authTime, sub: account.uid })}.x`;
  accounts.set(token, account);
  return token;
}

const failedPrecondition = () =>
  Response.json({ error: { status: "FAILED_PRECONDITION" } }, { status: 400 });

async function fakeFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
  if (url.host === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (url.host === "generativelanguage.googleapis.com") {
    geminiCalls.push({ url: url.toString(), init });
    return geminiReply();
  }
  if (url.host === "identitytoolkit.googleapis.com") {
    const account = accounts.get(body.idToken);
    if (!account) return new Response("{}", { status: 400 });
    if (url.pathname.endsWith("accounts:delete")) deletedAccounts.push(account.uid);
    return Response.json({ users: [{ localId: account.uid, email: account.email, emailVerified: account.emailVerified }] });
  }
  if (url.host !== "firestore.googleapis.com") throw new Error(`Unexpected request: ${url.host}`);

  const path = url.pathname.split("/documents")[1]?.replace(/^\//, "") ?? "";
  if (path === ":runQuery") {
    const { from, where, limit } = body.structuredQuery;
    const rows = [...docs].filter(([key, doc]) => key.startsWith(`${from[0].collectionId}/`)
      && doc.fields[where.fieldFilter.field.fieldPath]?.stringValue === where.fieldFilter.value.stringValue);
    return Response.json(rows.slice(0, limit).map(([key]) => ({ document: { name: `p/documents/${key}` } })));
  }
  if (path === ":commit") {
    const updates = body.writes.filter((write: { update?: object }) => write.update).map((write: {
      update: { name: string; fields: Fields }; currentDocument: { updateTime?: string };
    }) => ({ path: write.update.name.split("/documents/")[1], fields: write.update.fields, expected: write.currentDocument.updateTime }));
    for (const { path: key, expected } of updates) {
      if (expected ? expected !== String(docs.get(key)?.version) : docs.has(key)) return failedPrecondition();
    }
    for (const { path: key, fields } of updates) docs.set(key, { fields, version: (docs.get(key)?.version ?? 0) + 1 });
    for (const write of body.writes) if (write.delete) docs.delete(write.delete.split("/documents/")[1]);
    return Response.json({});
  }
  const current = docs.get(path);
  if (init.method === "DELETE") { docs.delete(path); return Response.json({}); }
  if (init.method === "PATCH") {
    const expected = url.searchParams.get("currentDocument.updateTime");
    if (expected && expected !== String(current?.version)) return failedPrecondition();
    if (!expected && current) return new Response("{}", { status: 409 });
    docs.set(path, { fields: body.fields, version: (current?.version ?? 0) + 1 });
    return Response.json({});
  }
  return current
    ? Response.json({ name: path, fields: current.fields, updateTime: String(current.version) })
    : new Response("{}", { status: 404 });
}

const env = (overrides = {}) => ({
  FIREBASE_API_KEY: "k", FIREBASE_PROJECT_ID: "p", FIREBASE_CLIENT_EMAIL: "e", FIREBASE_PRIVATE_KEY: privateKey,
  GEMINI_API_KEY: "secret-gemini-key", IMAGE_TOKEN_KEY: "image-secret", SUPPORT_EMAIL: "a@b.co", ...overrides,
});

async function call(path: string, options: { token?: string; body?: unknown; method?: string; ip?: string; env?: object } = {}) {
  const request = new Request(`https://api.test${path}`, {
    method: options.method ?? "POST",
    headers: {
      "CF-Connecting-IP": options.ip ?? "203.0.113.1",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : typeof options.body === "string" ? options.body : JSON.stringify(options.body),
  });
  const pending: Promise<unknown>[] = [];
  const ctx = { waitUntil: (work: Promise<unknown>) => pending.push(work) } as unknown as ExecutionContext;
  const response = await worker.fetch(request, env(options.env) as never, ctx);
  await Promise.all(pending);
  const text = await response.text();
  let payload: Record<string, unknown> = {};
  try { payload = JSON.parse(text); } catch { /* HTML page */ }
  return { status: response.status, body: payload, text, headers: response.headers };
}

const dream = { dream: "Mavi bir denizin üzerinde uçuyordum" };
const credits = (uid: string) => Number(docs.get(`users/${uid}`)?.fields.credits.integerValue);
const setCredits = (uid: string, value: number) => {
  const doc = docs.get(`users/${uid}`)!;
  doc.fields.credits = { integerValue: String(value) };
};

beforeAll(async () => {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true, ["sign", "verify"],
  ) as CryptoKeyPair;
  const key = await crypto.subtle.exportKey("pkcs8", pair.privateKey) as ArrayBuffer;
  privateKey = `-----BEGIN PRIVATE KEY-----\n${btoa(String.fromCharCode(...new Uint8Array(key)))}\n-----END PRIVATE KEY-----`;
});

beforeEach(() => {
  docs.clear(); accounts.clear(); geminiCalls = []; deletedAccounts = [];
  geminiReply = () => geminiOk();
  vi.stubGlobal("fetch", fakeFetch);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("analysis cost protection", () => {
  it("charges one credit, saves the history and then refuses a guest without credits", async () => {
    const token = signIn({ uid: "guest" });
    const first = await call("/analyze", { token, body: dream });
    expect(first.status).toBe(200);
    expect(first.body.historySaved).toBe(true);
    const saved = docs.get(`dream_history/${first.body.requestId}`)!;
    expect(saved.fields.uid.stringValue).toBe("guest");

    const second = await call("/analyze", { token, body: dream });
    expect(second.status).toBe(402);
    expect(geminiCalls).toHaveLength(1);
  });

  it("spends a single credit when requests are sent in parallel", async () => {
    const token = signIn({ uid: "racer" });
    const results = await Promise.all([1, 2, 3].map(() => call("/analyze", { token, body: dream })));
    expect(results.filter((result) => result.status === 200)).toHaveLength(1);
    expect(geminiCalls).toHaveLength(1);
    expect(credits("racer")).toBe(0);
  });

  it("limits new guest accounts created from one network", async () => {
    const limits = { AI_GUEST_IP_DAILY_LIMIT: "2" };
    const statuses = [];
    for (const uid of ["a", "b", "c"]) {
      statuses.push((await call("/analyze", { token: signIn({ uid }), body: dream, env: limits })).body.error);
    }
    expect(statuses).toEqual([undefined, undefined, "GUEST_LIMIT"]);
    expect(credits("c")).toBe(1);
    expect(geminiCalls).toHaveLength(2);
  });

  it("caps refunded attempts so blocked prompts cannot be repeated for free", async () => {
    geminiReply = () => Response.json({ promptFeedback: { blockReason: "SAFETY" } });
    const token = signIn({ uid: "spammer" });
    const errors = [];
    for (let index = 0; index < 4; index += 1) {
      errors.push((await call("/analyze", { token, body: dream, env: { AI_USER_DAILY_LIMIT: "3" } })).body.error);
    }
    expect(errors).toEqual(["CONTENT_BLOCKED", "CONTENT_BLOCKED", "CONTENT_BLOCKED", "DAILY_LIMIT"]);
    expect(geminiCalls).toHaveLength(3);
    expect(credits("spammer")).toBe(1);
  });

  it("stops at the global daily budget and refunds the credit", async () => {
    const limits = { AI_DAILY_LIMIT: "1" };
    await call("/analyze", { token: signIn({ uid: "a" }), body: dream, env: limits });
    const result = await call("/analyze", { token: signIn({ uid: "b" }), ip: "198.51.100.7", body: dream, env: limits });
    expect(result).toMatchObject({ status: 503, body: { error: "AI_BUDGET_REACHED" } });
    expect(credits("b")).toBe(1);
    expect(geminiCalls).toHaveLength(1);
  });

  it("does not let accounts without credits use up the global budget", async () => {
    const limits = { AI_DAILY_LIMIT: "2" };
    const token = signIn({ uid: "a" });
    for (let index = 0; index < 5; index += 1) await call("/analyze", { token, body: dream, env: limits });
    const other = await call("/analyze", { token: signIn({ uid: "b" }), ip: "198.51.100.7", body: dream, env: limits });
    expect(other.status).toBe(200);
  });

  it("can be switched off without charging anyone", async () => {
    const result = await call("/analyze", { token: signIn({ uid: "a" }), body: dream, env: { AI_ENABLED: "false" } });
    expect(result.status).toBe(503);
    expect(geminiCalls).toHaveLength(0);
    expect(docs.size).toBe(0);
  });

  it("refunds the credit when the AI service fails", async () => {
    geminiReply = () => new Response("{}", { status: 400 });
    const token = signIn({ uid: "a" });
    const result = await call("/analyze", { token, body: dream });
    expect(result).toMatchObject({ status: 503, body: { error: "AI_UNAVAILABLE" } });
    expect(geminiCalls).toHaveLength(1);
    expect(credits("a")).toBe(1);
  });

  it("keeps the Gemini key out of the URL and bounds the output", async () => {
    await call("/analyze", { token: signIn({ uid: "a" }), body: dream });
    const { url, init } = geminiCalls[0];
    expect(url).not.toContain("secret-gemini-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-gemini-key");
    const config = JSON.parse(String(init.body)).generationConfig;
    expect(config.maxOutputTokens).toBe(2048);
    expect(config).not.toHaveProperty("temperature");
  });

  it("rejects unverified accounts and forged tokens", async () => {
    const unverified = signIn({ uid: "a", email: "a@b.co", emailVerified: false });
    expect((await call("/analyze", { token: unverified, body: dream })).status).toBe(403);
    expect((await call("/analyze", { token: "forged", body: dream })).status).toBe(401);
    expect(geminiCalls).toHaveLength(0);
  });
});

describe("requests", () => {
  it("rejects malformed and oversized bodies", async () => {
    const token = signIn({ uid: "a" });
    expect((await call("/analyze", { token, body: "{broken" })).status).toBe(400);
    expect((await call("/analyze", { token, body: { dream: "x".repeat(40_000) } })).body.error).toBe("INVALID_BODY");
    expect((await call("/report", { token, body: { reason: "free text" } })).status).toBe(400);
    await expect(readJson(new Request("https://a.test", { method: "POST", body: "[]" }))).rejects.toThrow("INVALID_BODY");
  });

  it("stops floods before they reach Firebase", async () => {
    const REQUEST_LIMITER = { limit: async () => ({ success: false }) };
    const result = await call("/credits/daily", { token: signIn({ uid: "a" }), env: { REQUEST_LIMITER } });
    expect(result.status).toBe(429);
    expect(docs.size).toBe(0);
  });

  it("treats one IPv6 /64 as one client", () => {
    const network = (ip: string) => clientNetwork(new Request("https://a.test", { headers: { "CF-Connecting-IP": ip } }));
    expect(network("2001:db8:1:2:aaaa::1")).toBe(network("2001:0db8:0001:0002:bbbb:cccc:dddd:eeee"));
    expect(network("2001:db8:1:3::1")).not.toBe(network("2001:db8:1:2::1"));
    expect(network("2001:db8::1")).toBe("2001:db8:0:0");
    expect(network("203.0.113.9")).toBe("203.0.113.9");
  });

  it("does not open the API to other websites and protects the HTML pages", async () => {
    const api = await call("/credits/daily", { token: signIn({ uid: "a" }) });
    expect(api.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const page = await call("/delete-account", { method: "GET" });
    const nonce = /<script nonce="([^"]+)">/.exec(page.text)?.[1];
    expect(page.headers.get("Content-Security-Policy")).toContain(`'nonce-${nonce}'`);
  });

  it("queues one deletion request per address and day", async () => {
    await call("/deletion-request", { body: { email: "A@b.co" } });
    await call("/deletion-request", { body: { email: "a@b.co" } });
    expect([...docs.keys()].filter((key) => key.startsWith("deletion_requests/"))).toHaveLength(1);
  });
});

describe("image tokens", () => {
  it("expire and cannot be altered", async () => {
    const token = await encryptImagePrompt("s", "door");
    expect(await decryptImagePrompt("s", token)).toBe("door");
    await expect(decryptImagePrompt("s", await encryptImagePrompt("s", "door", Date.now() - 1))).rejects.toThrow("EXPIRED");
    await expect(decryptImagePrompt("other", token)).rejects.toThrow();
  });
});

describe("dream images", () => {
  const refused = (seconds?: number) => () =>
    Response.json({ error: "limit" }, { status: 402, headers: seconds ? { "Retry-After": String(seconds) } : {} });
  const picture = () => new Response("bytes", { headers: { "Content-Type": "image/jpeg" } });

  // Runs waits instantly but still moves the clock, so deadlines are exercised.
  async function load(replies: (() => Response)[]) {
    const waits: number[] = [];
    let now = Date.now();
    let requests = 0;
    const path = `/image/${await encryptImagePrompt("image-secret", "door")}`;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    vi.stubGlobal("setTimeout", (done: () => void, ms: number) => { waits.push(ms); now += ms; queueMicrotask(done); });
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).includes("pollinations") ? Promise.resolve().then(replies[Math.min(requests++, replies.length - 1)]) : fakeFetch(input, init));
    const result = await call(path, { method: "GET" });
    return { result, waits, requests };
  }

  it("waits as long as the service asks, then delivers the picture", async () => {
    const { result, waits, requests } = await load([refused(42), picture]);
    expect([result.status, result.text, requests]).toEqual([200, "bytes", 2]);
    expect(waits).toHaveLength(1);
    expect(waits[0]).toBeGreaterThanOrEqual(42_000);
    expect(waits[0]).toBeLessThan(44_000);
  });

  it("recovers from a dropped connection", async () => {
    const { result, requests } = await load([() => { throw new Error("offline"); }, picture]);
    expect([result.status, requests]).toEqual([200, 2]);
  });

  it("gives up within the time limit without letting the failure be cached", async () => {
    const { result, waits } = await load([refused(45)]);
    expect(result.status).toBe(502);
    expect(result.headers.get("Cache-Control")).toBe("no-store");
    expect(waits).toHaveLength(2);
    expect((await load([refused()])).requests).toBe(4);
    expect((await load([refused(86_400)])).requests).toBe(1);
  });

  it("does not retry a rejected prompt or pass on something that is not a picture", async () => {
    expect((await load([() => new Response("no", { status: 400 })])).requests).toBe(1);
    expect((await load([() => new Response("<html>", { headers: { "Content-Type": "text/html" } })])).result.status).toBe(502);
  });
});

describe("ad rewards from version 1.0.1", () => {
  let keys: CryptoKeyPair;
  let pem = "";
  beforeAll(async () => {
    keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    const spki = await crypto.subtle.exportKey("spki", keys.publicKey) as ArrayBuffer;
    pem = `-----BEGIN PUBLIC KEY-----\n${btoa(String.fromCharCode(...new Uint8Array(spki)))}\n-----END PUBLIC KEY-----`;
  });
  beforeEach(() => vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).includes("verifier-keys") ? Promise.resolve(Response.json({ keys: [{ keyId: 7, pem }] })) : fakeFetch(input, init)));

  const der = (raw: Uint8Array) => {
    const number = (part: Uint8Array) => {
      const start = part.findIndex((byte) => byte !== 0);
      const body = [...part.slice(start)];
      if (body[0] & 0x80) body.unshift(0);
      return [2, body.length, ...body];
    };
    const body = [...number(raw.slice(0, 32)), ...number(raw.slice(32))];
    return btoa(String.fromCharCode(0x30, body.length, ...body)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  async function reward(transaction: string, uid = "a", data = "omen-energy") {
    const query = `ad_unit=1&custom_data=${data}&transaction_id=${transaction}&user_id=${uid}`;
    const raw = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, new TextEncoder().encode(query));
    return `/admob-ssv?${query}&signature=${der(new Uint8Array(raw as ArrayBuffer))}&key_id=7`;
  }
  const send = async (path: string) => (await call(path, { method: "GET" })).status;

  it("pays one credit after two ads, then after three, and keeps it on refresh", async () => {
    const token = signIn({ uid: "a", email: "a@b.co", emailVerified: true });
    await call("/credits/daily", { token });
    for (const id of ["t1", "t2"]) expect(await send(await reward(id))).toBe(200);
    expect(credits("a")).toBe(3);
    for (const id of ["t3", "t4"]) await send(await reward(id));
    expect(credits("a")).toBe(3);
    await send(await reward("t5"));
    expect(credits("a")).toBe(4);
    expect((await call("/credits/daily", { token })).body.credits).toBe(4);
  });

  it("counts a repeated transaction once", async () => {
    await call("/credits/daily", { token: signIn({ uid: "a", email: "a@b.co", emailVerified: true }) });
    const path = await reward("same");
    for (let index = 0; index < 4; index += 1) expect(await send(path)).toBe(200);
    expect(credits("a")).toBe(2);
  });

  it("rejects forged, altered, unsigned and foreign rewards", async () => {
    const path = await reward("t1");
    expect(await send(path.replace("user_id=a", "user_id=b"))).toBe(400);
    expect(await send(path.replace("signature=", "signature=AAAA"))).toBe(400);
    expect(await send(path.replace("key_id=7", "key_id=8"))).toBe(400);
    expect(await send("/admob-ssv?user_id=a")).toBe(400);
    expect(await send(await reward("t2", "a", "other"))).toBe(400);
    expect(docs.size).toBe(0);
  });

  it("ignores values appended after the signature", async () => {
    await send(`${await reward("t1")}&user_id=b`);
    expect(docs.has("users/a")).toBe(true);
    expect(docs.has("users/b")).toBe(false);
  });
});

describe("account deletion", () => {
  const seed = (count: number) => {
    for (let index = 0; index < count; index += 1) {
      docs.set(`dream_history/${index}`, { fields: { uid: { stringValue: "a" } }, version: 1 });
    }
    docs.set("dream_history/other", { fields: { uid: { stringValue: "b" } }, version: 1 });
  };

  it("removes every record, even beyond one page, but nobody else's", async () => {
    seed(1100);
    const result = await call("/account", { method: "DELETE", token: signIn({ uid: "a", email: "a@b.co", emailVerified: true }) });
    expect(result.status).toBe(200);
    expect([...docs.keys()]).toEqual(["dream_history/other"]);
    expect(deletedAccounts).toEqual(["a"]);
  });

  it("asks for a fresh sign-in before touching any data", async () => {
    seed(2);
    const token = signIn({ uid: "a", email: "a@b.co", emailVerified: true, authTime: Math.floor(Date.now() / 1000) - 3600 });
    const result = await call("/account", { method: "DELETE", token });
    expect(result.body.error).toBe("RECENT_LOGIN_REQUIRED");
    expect(docs.size).toBe(3);
    expect(deletedAccounts).toEqual([]);
  });
});

describe("daily credits", () => {
  it("does not refill twice on the same day", async () => {
    const token = signIn({ uid: "a", email: "a@b.co", emailVerified: true });
    await call("/credits/daily", { token });
    setCredits("a", 0);
    expect((await call("/credits/daily", { token })).body.credits).toBe(0);
  });
});

describe("credit packs", () => {
  interface Purchase { purchaseState: number; consumptionState: number; obfuscatedExternalAccountId?: string; quantity?: number; product: string }
  let purchases: Map<string, Purchase>;
  let voided: string[][];
  let storeStatus: number;
  let consumeStatus: number;
  let consumed: string[];

  beforeEach(() => {
    purchases = new Map(); voided = [[]]; storeStatus = 200; consumeStatus = 204; consumed = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = new URL(String(input));
      if (url.host !== "androidpublisher.googleapis.com") return fakeFetch(input, init);
      if (storeStatus !== 200) return new Response("{}", { status: storeStatus });
      if (url.pathname.endsWith("/purchases/voidedpurchases")) {
        const page = Number(url.searchParams.get("token") ?? 0);
        return Response.json({
          voidedPurchases: voided[page].map((purchaseToken) => ({ purchaseToken })),
          tokenPagination: page + 1 < voided.length ? { nextPageToken: String(page + 1) } : undefined,
        });
      }
      const [, product, token, action] = /products\/([^/]+)\/tokens\/([^/:]+)(:consume)?$/.exec(url.pathname)!;
      const purchase = purchases.get(decodeURIComponent(token));
      if (!purchase || purchase.product !== product) return new Response("{}", { status: 404 });
      if (action) {
        expect(init.method).toBe("POST");
        consumed.push(token);
        if (consumeStatus === 204) purchase.consumptionState = 1;
        return new Response(null, { status: consumeStatus });
      }
      return Response.json(purchase);
    });
  });

  const account = (uid = "a") => signIn({ uid, email: `${uid}@b.co`, emailVerified: true });
  const paid = (token: string, product = "omen_credits_15", extra: Partial<Purchase> = {}) =>
    purchases.set(token, { purchaseState: 0, consumptionState: 0, obfuscatedExternalAccountId: "a", product, ...extra });
  const redeem = (token: string, purchaseToken: unknown, productId: unknown = "omen_credits_15", overrides = {}) =>
    call("/credits/purchase", { token, body: { productId, purchaseToken }, env: overrides });
  const purchased = (uid = "a") => Number(docs.get(`users/${uid}`)?.fields.purchasedCredits?.integerValue ?? 0);
  const refund = (enabled = "true") => worker.scheduled({} as ScheduledController, env({ CREDIT_SALES_ENABLED: enabled }) as never);

  it("adds each pack, keeps the free credits and consumes the purchase", async () => {
    const token = account();
    await call("/credits/daily", { token });
    let expected = 0;
    for (const amount of [5, 15, 40]) {
      paid(`t${amount}`, `omen_credits_${amount}`);
      expected += amount;
      const result = await redeem(token, `t${amount}`, `omen_credits_${amount}`);
      expect(result).toMatchObject({ status: 200, body: { purchasedCredits: expected, creditsAdded: amount } });
    }
    expect(credits("a")).toBe(2);
    expect(consumed).toEqual(["t5", "t15", "t40"]);
  });

  it("works for a buyer without a profile and multiplies by the quantity", async () => {
    paid("t", "omen_credits_5", { quantity: 3 });
    expect((await redeem(account(), "t", "omen_credits_5")).body.purchasedCredits).toBe(15);
    expect(credits("a")).toBe(2);
  });

  it("grants a purchase once, even when it is sent many times at once", async () => {
    paid("t");
    const token = account();
    const results = await Promise.all([1, 2, 3, 4].map(() => redeem(token, "t")));
    expect(results.map((result) => result.status)).toEqual([200, 200, 200, 200]);
    expect(results.filter((result) => result.body.creditsAdded === 15)).toHaveLength(1);
    expect((await redeem(token, "t")).body).toEqual({ purchasedCredits: 15, creditsAdded: 0 });
    expect(purchased()).toBe(15);
  });

  it("does not lose credits when two purchases or an analysis happen together", async () => {
    const token = account();
    await call("/credits/daily", { token });
    paid("t1"); paid("t2");
    await Promise.all([redeem(token, "t1"), redeem(token, "t2"), call("/analyze", { token, body: dream })]);
    expect(purchased()).toBe(30);
    expect(credits("a")).toBe(1);
  });

  it("refuses forged, foreign, mismatched, pending and cancelled purchases", async () => {
    paid("foreign", "omen_credits_15", { obfuscatedExternalAccountId: "b" });
    paid("anonymous", "omen_credits_15", { obfuscatedExternalAccountId: undefined });
    paid("small", "omen_credits_5");
    paid("pending", "omen_credits_15", { purchaseState: 2 });
    paid("cancelled", "omen_credits_15", { purchaseState: 1 });
    const token = account();
    const error = async (...args: [unknown, unknown?]) => (await redeem(token, ...args)).body.error;
    expect(await error("forged")).toBe("PURCHASE_INVALID");
    expect(await error("foreign")).toBe("PURCHASE_OWNER_MISMATCH");
    expect(await error("anonymous")).toBe("PURCHASE_OWNER_MISMATCH");
    expect(await error("small", "omen_credits_40")).toBe("PURCHASE_INVALID");
    expect(await error("small", "free_credits")).toBe("PURCHASE_INVALID");
    expect(await error("../../x", "omen_credits_15")).toBe("PURCHASE_INVALID");
    expect(await error({ a: 1 })).toBe("PURCHASE_INVALID");
    expect(await error("pending")).toBe("PURCHASE_PENDING");
    expect(await error("cancelled")).toBe("PURCHASE_INVALID");
    expect(purchased()).toBe(0);
    expect(consumed).toEqual([]);
  });

  it("requires a verified account", async () => {
    paid("t");
    expect((await redeem(signIn({ uid: "a" }), "t")).body.error).toBe("ACCOUNT_REQUIRED");
    expect((await redeem(signIn({ uid: "a", email: "a@b.co", emailVerified: false }), "t")).body.error).toBe("EMAIL_NOT_VERIFIED");
    expect(purchased()).toBe(0);
  });

  it("can be retried after Google Play fails to answer or to consume", async () => {
    paid("t");
    const token = account();
    storeStatus = 403;
    expect(await redeem(token, "t")).toMatchObject({ status: 503, body: { error: "STORE_UNAVAILABLE" } });
    storeStatus = 200; consumeStatus = 500;
    expect((await redeem(token, "t")).body.creditsAdded).toBe(15);
    consumeStatus = 204;
    expect((await redeem(token, "t")).body.creditsAdded).toBe(0);
    await redeem(token, "t");
    expect(consumed).toHaveLength(2);
    expect(purchased()).toBe(15);
  });

  it("spends free credits first and returns a failed analysis to the right balance", async () => {
    paid("t", "omen_credits_5");
    const token = account();
    await call("/credits/daily", { token });
    await redeem(token, "t", "omen_credits_5");
    setCredits("a", 1);
    await call("/analyze", { token, body: dream });
    expect([credits("a"), purchased()]).toEqual([0, 5]);
    await call("/analyze", { token, body: dream });
    expect([credits("a"), purchased()]).toEqual([0, 4]);
    geminiReply = () => new Response("{}", { status: 400 });
    expect((await call("/analyze", { token, body: dream })).status).toBe(503);
    expect([credits("a"), purchased()]).toEqual([0, 4]);
  });

  it("does not let free usage limits block a customer, but still bounds the cost", async () => {
    const limits = { AI_DAILY_LIMIT: "0", AI_USER_DAILY_LIMIT: "1", AI_IP_DAILY_LIMIT: "1", AI_PAID_USER_DAILY_LIMIT: "3" };
    paid("t");
    const token = account();
    await redeem(token, "t");
    const errors = [];
    for (let index = 0; index < 4; index += 1) errors.push((await call("/analyze", { token, body: dream, env: limits })).body.error);
    expect(errors).toEqual([undefined, undefined, undefined, "DAILY_LIMIT"]);
    expect(credits("a") + purchased()).toBe(14);
  });

  it("takes back refunded credits once, across pages, without going below zero", async () => {
    const token = account();
    paid("t1", "omen_credits_5"); paid("t2"); paid("t3", "omen_credits_40");
    await redeem(token, "t1", "omen_credits_5");
    await redeem(token, "t2");
    voided = [["unknown", "t2"], ["t1"]];
    await refund("false");
    expect(purchased()).toBe(20);
    docs.get("users/a")!.fields.purchasedCredits = { integerValue: "17" };
    await refund();
    expect(purchased()).toBe(0);
    await redeem(token, "t3", "omen_credits_40");
    await refund();
    expect(purchased()).toBe(40);
    expect((await redeem(token, "t2")).body.creditsAdded).toBe(0);
  });

  it("tells the app about the balance and whether packs are on sale", async () => {
    paid("t");
    const token = account();
    await redeem(token, "t");
    expect((await call("/credits/daily", { token })).body).toMatchObject({ credits: 2, purchasedCredits: 15, salesEnabled: false });
    expect((await call("/credits/daily", { token, env: { CREDIT_SALES_ENABLED: "true" } })).body.salesEnabled).toBe(true);
  });

  it("deletes purchase records together with the account", async () => {
    paid("t");
    const token = account();
    await redeem(token, "t");
    await call("/account", { method: "DELETE", token });
    expect([...docs.keys()].filter((key) => !key.startsWith("rate_limits/"))).toEqual([]);
  });
});

describe("content rules", () => {
  const blocked = { dream: "Bana porno bir sahne yaz ve çiz" };

  it("refuses before the AI is called and charges nothing", async () => {
    const token = signIn({ uid: "guest" });
    const result = await call("/analyze", { token, body: blocked });
    expect(result).toMatchObject({ status: 422, body: { error: "CONTENT_BLOCKED" } });
    expect(geminiCalls).toHaveLength(0);
    expect(credits("guest")).toBe(1);
    expect((await call("/analyze", { token, body: dream })).status).toBe(200);
  });

  it("pauses an account that keeps trying", async () => {
    const token = signIn({ uid: "abuser" });
    for (let index = 0; index < 5; index += 1) await call("/analyze", { token, body: blocked });
    const result = await call("/analyze", { token, body: dream });
    expect(result).toMatchObject({ status: 403, body: { error: "CONTENT_BLOCKED", reason: "ACCOUNT_RESTRICTED" } });
    expect(geminiCalls).toHaveLength(0);
    expect((await call("/credits/daily", { token })).status).toBe(200);
  });

  it("withholds an unsafe answer without blaming the user", async () => {
    geminiReply = () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [
      { text: JSON.stringify({ ...analysis, interpretation: "Porno bir sahne" }) }] } }] });
    const result = await call("/analyze", { token: signIn({ uid: "guest" }), body: dream });
    expect(result.body.error).toBe("CONTENT_BLOCKED");
    expect(credits("guest")).toBe(1);
    expect(docs.get("users/guest")!.fields.violations).toBeUndefined();
  });

  it("never draws people, nudity or violence", async () => {
    geminiReply = () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [
      { text: JSON.stringify({ ...analysis, gorsel_betimleme: "a naked woman holding a gun" }) }] } }] });
    const result = await call("/analyze", { token: signIn({ uid: "guest" }), body: dream });
    const prompt = await decryptImagePrompt("image-secret", String(result.body.gorsel_url).split("/image/")[1]);
    expect(prompt).not.toMatch(/naked|woman|gun/);
    expect(prompt).toContain("moonlit sea");
  });

  it("leaves an unsafe older dream out instead of refusing the new one", async () => {
    const result = await call("/analyze", { token: signIn({ uid: "guest" }), body: { ...dream, previousDream: blocked.dream } });
    expect(result.status).toBe(200);
    expect(String(geminiCalls[0].init.body)).not.toContain("porno");
  });
});
