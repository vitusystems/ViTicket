import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@clerk/expo";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

type SavedEventsValue = {
  savedIds: string[];
  error: string | null;
  isSaved: (eventId: string) => boolean;
  toggle: (eventId: string) => Promise<void>;
};

const SavedEventsContext = createContext<SavedEventsValue | null>(null);
const storageKey = (userId?: string | null) => `viticket:saved:${userId ?? "visitor"}`;

export function SavedEventsProvider({ children }: React.PropsWithChildren) {
  const { userId } = useAuth();
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setSavedIds([]);
    setError(null);
    AsyncStorage.getItem(storageKey(userId))
      .then((raw) => {
        if (!active || !raw) return;
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSavedIds(parsed.filter((value): value is string => typeof value === "string"));
        }
      })
      .catch(() => {
        if (active) setError("Saved events could not be loaded from this device.");
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const toggle = useCallback(async (eventId: string) => {
    const next = savedIds.includes(eventId)
      ? savedIds.filter((id) => id !== eventId)
      : [eventId, ...savedIds];
    setSavedIds(next);
    setError(null);
    try {
      await AsyncStorage.setItem(storageKey(userId), JSON.stringify(next));
    } catch {
      setSavedIds(savedIds);
      setError("This event could not be saved. Check your device storage and try again.");
    }
  }, [savedIds, userId]);

  const value = useMemo<SavedEventsValue>(() => ({
    savedIds,
    error,
    isSaved: (eventId) => savedIds.includes(eventId),
    toggle,
  }), [error, savedIds, toggle]);

  return <SavedEventsContext.Provider value={value}>{children}</SavedEventsContext.Provider>;
}

export function useSavedEvents(): SavedEventsValue {
  const value = useContext(SavedEventsContext);
  if (!value) throw new Error("useSavedEvents must be used inside SavedEventsProvider");
  return value;
}
