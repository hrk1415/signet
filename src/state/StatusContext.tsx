import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import { apiGetStatus, describeError } from "../lib/api";
import type { PrimusStatus } from "../lib/types";

interface StatusContextValue {
  status: PrimusStatus | null;
  error: string | null;
  loading: boolean;
  refresh: () => void;
}

const StatusContext = createContext<StatusContextValue | null>(null);

const MAX_ATTEMPTS = 6;

export function StatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<PrimusStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const run = async (tryNumber: number) => {
      try {
        const next = await apiGetStatus();
        if (cancelled) return;
        setStatus(next);
        setError(null);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        if (tryNumber < MAX_ATTEMPTS) {
          timer = window.setTimeout(() => {
            void run(tryNumber + 1);
          }, 500 + tryNumber * 300);
        } else {
          setError(describeError(err));
          setLoading(false);
        }
      }
    };

    setLoading(true);
    void run(1);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [attempt]);

  const refresh = useCallback(() => {
    setError(null);
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo<StatusContextValue>(
    () => ({ status, error, loading, refresh }),
    [status, error, loading, refresh],
  );

  return <StatusContext.Provider value={value}>{children}</StatusContext.Provider>;
}

export function useStatus(): StatusContextValue {
  const ctx = useContext(StatusContext);
  if (!ctx) throw new Error("useStatus must be used within StatusProvider");
  return ctx;
}
