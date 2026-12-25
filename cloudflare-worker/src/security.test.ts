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
    for (const write of body.writes) docs.delete(write.delete.split("/documents/")[1]);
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
