import { useEffect, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { Platform } from "react-native";
import { useAuth } from "../context/AuthContext";
import { claimDailyCredit } from "../utils/api";
import { db } from "../utils/firebaseConfig";

export const useCredits = () => {
  const { user, isAnonymous, isEmailVerified } = useAuth();
  const [credits, setCredits] = useState<number | null>(null);
  const [purchasedCredits, setPurchasedCredits] = useState(0);
  const [salesEnabled, setSalesEnabled] = useState(false);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [nextRefreshAt, setNextRefreshAt] = useState<string | null>(null);

  useEffect(() => {
    setCredits(null);
    setPurchasedCredits(0);
    setSalesEnabled(false);
    setIsDeveloper(false);
    setNextRefreshAt(null);
    if (!user || (!isAnonymous && !isEmailVerified)) return;

    claimDailyCredit(user)
      .then((status) => {
        setCredits(status.credits);
        setPurchasedCredits(status.purchasedCredits ?? 0);
        // Packs are sold only through Google Play; the App Store forbids other ways to pay.
        setSalesEnabled(status.salesEnabled === true && Platform.OS === "android");
        setNextRefreshAt(status.nextRefreshAt);
      })
      .catch((requestError) => {
        console.warn("[Credits] Daily sync failed", requestError);
      });

    return onSnapshot(doc(db, "users", user.uid), (snapshot) => {
      if (!snapshot.exists()) return;
      const data = snapshot.data();
      setCredits(Number(data.credits ?? 0));
      setPurchasedCredits(Number(data.purchasedCredits ?? 0));
      setIsDeveloper(data.isDeveloper === true);
    });
  }, [user, isAnonymous, isEmailVerified]);

  return { credits, purchasedCredits, salesEnabled, isDeveloper, nextRefreshAt };
};
