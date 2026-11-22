import { useAuth } from '@clerk/react';
import { useRecordPresenceHeartbeat } from '@workspace/api-client-react';
import { useEffect, useRef } from 'react';

const SESSION_KEY = 'viticket-presence-session';
const HEARTBEAT_INTERVAL_MS = 30_000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getPresenceSessionId() {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing && UUID_PATTERN.test(existing)) return existing;
    const sessionId = window.crypto.randomUUID();
    window.sessionStorage.setItem(SESSION_KEY, sessionId);
    return sessionId;
  } catch {
    return null;
  }
}

export function PresenceHeartbeat() {
  const { isLoaded } = useAuth();
  const heartbeat = useRecordPresenceHeartbeat({ mutation: { retry: false } });
  const mutateRef = useRef(heartbeat.mutate);
  mutateRef.current = heartbeat.mutate;

  useEffect(() => {
    if (!isLoaded) return;
    const sessionId = getPresenceSessionId();
    if (!sessionId) return;

    const sendHeartbeat = () => {
      if (document.visibilityState === 'visible') {
        mutateRef.current({ data: { sessionId } });
      }
    };
    sendHeartbeat();
    const interval = window.setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS);
    document.addEventListener('visibilitychange', sendHeartbeat);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', sendHeartbeat);
    };
  }, [isLoaded]);

  return null;
}
