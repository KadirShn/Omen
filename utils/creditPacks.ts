export interface CreditPack {
  id: string;
  credits: number;
  isRecommended?: boolean;
}

// Prices are not here on purpose: Play Console sets them and Google Play sends them to
// the app. The amounts must match creditsByProduct in the Worker.
export const CREDIT_PACKS: CreditPack[] = [
  { id: "omen_credits_5", credits: 5 },
  { id: "omen_credits_15", credits: 15, isRecommended: true },
  { id: "omen_credits_40", credits: 40 },
];

export interface StoreProduct {
  id: string;
  displayPrice: string;
  price?: number | null;
  currency: string;
}

export interface CreditOffer extends CreditPack {
  displayPrice: string;
  unitPrice: string | null;
}

function formatUnitPrice({ price, currency }: StoreProduct, credits: number): string | null {
  if (!price || !currency) return null;
  try {
    return new Intl.NumberFormat("tr-TR", { style: "currency", currency }).format(price / credits);
  } catch {
    return null;
  }
}

/** Packs that Google Play currently sells, from the smallest to the largest. */
export const buildOffers = (products: StoreProduct[]): CreditOffer[] =>
  CREDIT_PACKS.flatMap((pack) => {
    const product = products.find(({ id }) => id === pack.id);
    if (!product) return [];
    return [{ ...pack, displayPrice: product.displayPrice, unitPrice: formatUnitPrice(product, pack.credits) }];
  });

/** Message for an error from Google Play, or null when there is nothing to tell. */
export function storeErrorMessage(code: string | undefined): string | null {
  switch (code) {
    case "user-cancelled":
    case "purchase-in-progress":
      return null;
    case "already-owned":
      return "Bu paketin önceki satın alımı henüz tamamlanmamış. Omen'de satın aldığın hesapla giriş yapıp Satın Alımlarımı Kontrol Et'e dokun.";
    case "network-error":
    case "service-disconnected":
    case "service-timeout":
      return "Google Play'e ulaşılamadı. Bağlantını kontrol edip tekrar dene.";
    case "item-unavailable":
    case "sku-not-found":
      return "Bu paket şu an satışta değil.";
    default:
      return "Satın alma tamamlanamadı. Biraz sonra tekrar dene.";
  }
}

/** Message for a paid purchase whose credits the server could not add yet. */
export function redeemErrorMessage(code: string | undefined): string {
  switch (code) {
    case "PURCHASE_PENDING":
      return "Ödemen henüz onaylanmadı. Google Play onayladığında kredilerin eklenir.";
    case "PURCHASE_OWNER_MISMATCH":
      return "Bu satın alma başka bir Omen hesabıyla başlatılmış. Krediler için o hesapla giriş yap.";
    case "PURCHASE_INVALID":
      return "Google Play bu satın almayı doğrulamadı. Paran çekildiyse destek e-postasına yaz.";
    default:
      return "Ödemen alındı ama kredilerin henüz eklenemedi. Uygulamayı her açtığında yeniden deneriz; istersen Satın Alımlarımı Kontrol Et'e dokun.";
  }
}
