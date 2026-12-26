import {
  endConnection, fetchProducts, finishTransaction, getAvailablePurchases, initConnection,
  Purchase, purchaseErrorListener, purchaseUpdatedListener, requestPurchase,
} from "expo-iap";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Alert, AppState } from "react-native";
import { ApiError, redeemPurchaseApi } from "../utils/api";
import { buildOffers, CREDIT_PACKS, CreditOffer, redeemErrorMessage, StoreProduct, storeErrorMessage } from "../utils/creditPacks";
import { useAuth } from "./AuthContext";

interface PurchasesContextData {
  buyingId: string | null;
  loadOffers: () => Promise<CreditOffer[]>;
  buy: (productId: string) => Promise<void>;
  checkPurchases: () => Promise<void>;
}

const PurchasesContext = createContext<PurchasesContextData>({
  buyingId: null,
  loadOffers: async () => [],
  buy: async () => {},
  checkPurchases: async () => {},
});

async function connect() {
  // Returns at once when the connection is already open.
  if (!(await initConnection())) throw new Error("Google Play Billing is unavailable");
}

const packIds = CREDIT_PACKS.map(({ id }) => id);

/**
 * Runs for the whole app, not only the store screen: a purchase can finish after the user
 * left that screen, and one that was paid but not delivered is completed at the next start.
 */
export function PurchasesProvider({ children }: { children: React.ReactNode }) {
  const { user, isAnonymous, isEmailVerified } = useAuth();
  // Credits survive a new phone only on a verified account, so guests cannot buy.
  const buyer = user && !isAnonymous && isEmailVerified ? user : null;
  const [buyingId, setBuyingId] = useState<string | null>(null);
  // The pack the user is waiting for: only that one may interrupt them with an error.
  const requestedId = useRef<string | null>(null);
  const tokensInProgress = useRef(new Set<string>());

  const finishRequest = useCallback((title?: string, message?: string | null) => {
    requestedId.current = null;
    setBuyingId(null);
    if (title && message) Alert.alert(title, message);
  }, []);

  const redeem = useCallback(async (purchase: Purchase) => {
    const { productId, purchaseToken } = purchase;
    if (!buyer || !purchaseToken || !packIds.includes(productId)) return;
    const isRequested = () => requestedId.current === productId;

    if (purchase.purchaseState === "pending") {
      if (isRequested()) finishRequest("Ödeme bekleniyor", redeemErrorMessage("PURCHASE_PENDING"));
      return;
    }
    if (tokensInProgress.current.has(purchaseToken)) return;
    tokensInProgress.current.add(purchaseToken);
    try {
      const { creditsAdded } = await redeemPurchaseApi(buyer, productId, purchaseToken);
      // The server has already consumed it; this lets the same pack be bought again right away.
      await finishTransaction({ purchase, isConsumable: true }).catch(() => undefined);
      if (creditsAdded > 0) finishRequest("Kredilerin hazır ✨", `${creditsAdded} analiz kredisi hesabına eklendi.`);
      else if (isRequested()) finishRequest();
    } catch (error) {
      const code = error instanceof ApiError ? error.code : undefined;
      console.warn("[Purchases] Credits could not be added", code);
      if (isRequested()) finishRequest("Krediler eklenemedi", redeemErrorMessage(code));
    } finally {
      tokensInProgress.current.delete(purchaseToken);
    }
  }, [buyer, finishRequest]);

  const redeemUnfinished = useCallback(async () => {
    await connect();
    const unfinished = (await getAvailablePurchases()).filter(({ productId }) => packIds.includes(productId));
    for (const purchase of unfinished) await redeem(purchase);
    return unfinished;
  }, [redeem]);

  useEffect(() => {
    if (!buyer) return;
    const updates = purchaseUpdatedListener((purchase) => { void redeem(purchase); });
    const errors = purchaseErrorListener(({ code }) => {
      if (requestedId.current) finishRequest("Satın alma tamamlanmadı", storeErrorMessage(code));
    });
    const recover = () => redeemUnfinished().catch((error) => {
      console.warn("[Purchases] Unfinished purchases could not be checked", error);
    });
    void recover();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") void recover();
    });
    return () => {
      updates.remove();
      errors.remove();
      appState.remove();
      endConnection().catch(() => undefined);
    };
  }, [buyer, finishRequest, redeem, redeemUnfinished]);

  const loadOffers = useCallback(async () => {
    await connect();
    return buildOffers((await fetchProducts({ skus: packIds, type: "in-app" }) ?? []) as StoreProduct[]);
  }, []);

  const buy = useCallback(async (productId: string) => {
    if (!buyer || requestedId.current) return;
    requestedId.current = productId;
    setBuyingId(productId);
    try {
      await connect();
      // The account id ties the payment to this user, so nobody else can claim it.
      const purchases = await requestPurchase({
        request: { google: { skus: [productId], obfuscatedAccountId: buyer.uid } },
        type: "in-app",
      });
      // An empty result means it was cancelled or failed; the listener normally says which.
      if (!Array.isArray(purchases) || purchases.length === 0) {
        setTimeout(() => { if (requestedId.current === productId) finishRequest(); }, 1500);
      }
    } catch (error) {
      // Google Play's own errors also reach the listener above, which clears the request.
      if (requestedId.current) {
        finishRequest("Satın alma tamamlanmadı", storeErrorMessage((error as { code?: string }).code));
      }
    }
  }, [buyer, finishRequest]);

  const checkPurchases = useCallback(async () => {
    if (!buyer) return;
    try {
      const unfinished = await redeemUnfinished();
      const remaining = unfinished.length > 0 ? await getAvailablePurchases() : [];
      const isWaiting = remaining.some(({ productId }) => packIds.includes(productId));
      if (unfinished.length === 0) Alert.alert("Bekleyen satın alma yok", "Tamamladığın tüm satın alımlar hesabına işlenmiş.");
      else if (isWaiting) Alert.alert("Henüz tamamlanmadı", "Bir satın alman hâlâ onay bekliyor veya başka bir Omen hesabına ait. Biraz sonra tekrar dene.");
    } catch {
      Alert.alert("Kontrol edilemedi", "Google Play'e ulaşılamadı. Bağlantını kontrol edip tekrar dene.");
    }
  }, [buyer, redeemUnfinished]);

  return (
    <PurchasesContext.Provider value={{ buyingId, loadOffers, buy, checkPurchases }}>
      {children}
    </PurchasesContext.Provider>
  );
}

export const usePurchases = () => useContext(PurchasesContext);
