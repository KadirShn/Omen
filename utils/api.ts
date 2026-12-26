import { User } from "firebase/auth";

const API_URL = (process.env.EXPO_PUBLIC_API_URL || "https://omen-proxy.shnkadir.workers.dev")
  .replace(/\/$/, "");

export interface DreamAnalysis {
  interpretation: string;
  primaryEmotion: string;
  moodScore: number;
  archetypes: string[];
  symbols: { name: string; meaning: string }[];
  reflectionQuestion: string;
  actionStep: string;
  recurringPattern: string;
  gorsel_betimleme: string;
  gorsel_url?: string;
  requestId: string;
  historySaved: boolean;
}

export type AnalysisFocus = "general" | "emotions" | "symbols";

export interface CreditStatus {
  credits: number;
  nextRefreshAt: string;
  dailyRefill: number;
  maxCredits: number;
  // Missing on Workers that do not sell credits yet.
  purchasedCredits?: number;
  salesEnabled?: boolean;
}

export class ApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
  ) {
    super(code);
  }
}

async function apiRequest<T>(
  user: User,
  path: string,
  options: { method?: "POST" | "DELETE"; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const token = await user.getIdToken();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 25_000);

  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    const payload = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) throw new ApiError(payload.error ?? "INTERNAL_ERROR", response.status);
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw new ApiError("TIMEOUT", 408);
    throw new ApiError("NETWORK_ERROR", 0);
  } finally {
    clearTimeout(timeout);
  }
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

// The deployed Worker can lag behind the app, so fields added in newer versions
// may be missing. Firestore also rejects undefined values, so fill every field.
function normalizeAnalysis(payload: Partial<DreamAnalysis>): DreamAnalysis {
  const interpretation = text(payload.interpretation);
  if (!interpretation) throw new ApiError("INVALID_AI_RESPONSE", 502);
  const moodScore = Number(payload.moodScore);

  return {
    interpretation,
    primaryEmotion: text(payload.primaryEmotion),
    moodScore: Number.isFinite(moodScore) ? moodScore : 0,
    archetypes: Array.isArray(payload.archetypes)
      ? payload.archetypes.filter((item) => typeof item === "string")
      : [],
    symbols: Array.isArray(payload.symbols)
      ? payload.symbols
        .map((symbol) => ({ name: text(symbol?.name), meaning: text(symbol?.meaning) }))
        .filter((symbol) => symbol.name)
      : [],
    reflectionQuestion: text(payload.reflectionQuestion),
    actionStep: text(payload.actionStep),
    recurringPattern: text(payload.recurringPattern),
    gorsel_betimleme: text(payload.gorsel_betimleme),
    gorsel_url: text(payload.gorsel_url) || undefined,
    requestId: text(payload.requestId),
    historySaved: payload.historySaved === true,
  };
}

export const analyzeDreamApi = async (
  user: User,
  dream: string,
  previousDream: string,
  focus: AnalysisFocus,
) => normalizeAnalysis(await apiRequest<Partial<DreamAnalysis>>(user, "/analyze", {
  body: { dream, previousDream, focus },
  timeoutMs: 45_000,
}));

export const claimDailyCredit = (user: User) =>
  apiRequest<CreditStatus>(user, "/credits/daily");

export const redeemPurchaseApi = (user: User, productId: string, purchaseToken: string) =>
  apiRequest<{ purchasedCredits: number; creditsAdded: number }>(user, "/credits/purchase", {
    body: { productId, purchaseToken },
    timeoutMs: 40_000,
  });

export const reportAiContent = (user: User, requestId: string, reason: string) =>
  apiRequest(user, "/report", { body: { requestId, reason } });

export const deleteAccountAndData = (user: User) =>
  apiRequest(user, "/account", { method: "DELETE", timeoutMs: 40_000 });

export const legalUrls = {
  privacy: `${API_URL}/privacy`,
  deletion: `${API_URL}/delete-account`,
};
