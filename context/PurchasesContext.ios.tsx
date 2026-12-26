import React from "react";

// Credit packs are sold only through Google Play for now. This file keeps the payment module
// out of the iOS app; App Store purchases also need their own verification on the Worker.
export function PurchasesProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export const usePurchases = () => ({
  buyingId: null,
  loadOffers: async () => [],
  buy: async () => {},
  checkPurchases: async () => {},
});
