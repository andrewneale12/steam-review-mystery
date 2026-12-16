import { useEffect, useState } from "react";

const KEY = "steamguess:player";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** This device's player id: created on first visit, kept in the browser. Null until read. */
export function usePlayerId(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(KEY);
    } catch {
      // Storage blocked: play continues with an id that lasts for this visit.
    }
    if (!stored || !UUID.test(stored)) {
      stored = crypto.randomUUID();
      try {
        window.localStorage.setItem(KEY, stored);
      } catch {
        // see above
      }
    }
    setId(stored);
  }, []);
  return id;
}
