import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";

// Raise the version when the list of AI providers or the shared data changes.
const CONSENT_KEY = "ai-data-consent-v1";

export function useAiConsent() {
  const [hasConsent, setHasConsent] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(CONSENT_KEY)
      .then((value) => { if (value) setHasConsent(true); })
      .catch((error) => console.warn("[Consent] Could not be read", error));
  }, []);

  const giveConsent = () => {
    setHasConsent(true);
    AsyncStorage.setItem(CONSENT_KEY, new Date().toISOString())
      .catch((error) => console.warn("[Consent] Could not be saved", error));
  };

  return { hasConsent, giveConsent };
}
