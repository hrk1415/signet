import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import { Wallet } from "ethers";
import type {
  ActivityEvent,
  PassportState,
  ProofEnvelope,
  StoredCredential,
} from "../lib/types";
import {
  isValidAddress,
  normalizeAddress,
  randomEventId,
  shortAddress,
} from "../lib/crypto";
import {
  createSampleProofs,
  isProofEnvelopeLike,
} from "../lib/proofs";
import { TEMPLATES, getPrimaryClaimKey } from "../lib/templates";

const STORAGE_KEY = "signet.passport.v1";
const MAX_ACTIVITY = 60;
const MAX_CREDENTIALS = 200;

const ACTIVITY_TYPES: ReadonlyArray<ActivityEvent["type"]> = [
  "issued",
  "verified",
  "shared",
  "removed",
  "identity",
  "imported",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function makeEvent(
  type: ActivityEvent["type"],
  title: string,
  detail: string,
  credentialId?: string,
  timestamp = Date.now(),
): ActivityEvent {
  return {
    id: randomEventId(),
    type,
    title,
    detail,
    timestamp,
    ...(credentialId ? { credentialId } : {}),
  };
}

function trimActivity(activity: ActivityEvent[]): ActivityEvent[] {
  return activity.slice(0, MAX_ACTIVITY);
}

function createFreshState(): PassportState {
  // A fresh holder address for this browser. No private key is stored: Signet
  // only needs a public address to bind credentials to, and never moves funds.
  const wallet = Wallet.createRandom();
  const now = Date.now();
  return {
    version: 1,
    identity: { address: wallet.address, createdAt: now },
    credentials: [],
    activity: [
      makeEvent(
        "identity",
        "Passport created",
        `Holder address ${shortAddress(wallet.address)} was generated locally in this browser.`,
        undefined,
        now,
      ),
    ],
    stats: { verifications: 0 },
  };
}

function sanitizeActivity(raw: unknown): ActivityEvent[] {
  if (!Array.isArray(raw)) return [];
  const events: ActivityEvent[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    if (
      typeof item.id !== "string" ||
      typeof item.type !== "string" ||
      !(ACTIVITY_TYPES as readonly string[]).includes(item.type) ||
      typeof item.title !== "string" ||
      typeof item.detail !== "string" ||
      typeof item.timestamp !== "number" ||
      !Number.isFinite(item.timestamp)
    ) {
      continue;
    }
    events.push({
      id: item.id,
      type: item.type as ActivityEvent["type"],
      title: item.title,
      detail: item.detail,
      timestamp: item.timestamp,
      ...(typeof item.credentialId === "string" ? { credentialId: item.credentialId } : {}),
    });
  }
  return events.slice(0, MAX_ACTIVITY);
}

function sanitizeState(raw: unknown): PassportState | null {
  if (!isRecord(raw) || raw.version !== 1) return null;
  if (!isRecord(raw.identity)) return null;
  if (typeof raw.identity.address !== "string" || !isValidAddress(raw.identity.address)) {
    return null;
  }
  const address = normalizeAddress(raw.identity.address);
  if (!address) return null;
  const createdAt =
    typeof raw.identity.createdAt === "number" && Number.isFinite(raw.identity.createdAt)
      ? raw.identity.createdAt
      : Date.now();

  const credentials: StoredCredential[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.credentials)) {
    for (const entry of raw.credentials) {
      if (!isRecord(entry)) continue;
      const envelope = entry.envelope;
      if (!isProofEnvelopeLike(envelope)) continue;
      if (seen.has(envelope.id)) continue;
      seen.add(envelope.id);
      const origin =
        entry.origin === "issued" || entry.origin === "sample" || entry.origin === "imported"
          ? entry.origin
          : "imported";
      credentials.push({
        envelope,
        addedAt:
          typeof entry.addedAt === "number" && Number.isFinite(entry.addedAt)
            ? entry.addedAt
            : Date.now(),
        origin,
      });
      if (credentials.length >= MAX_CREDENTIALS) break;
    }
  }

  const verifications =
    isRecord(raw.stats) &&
    typeof raw.stats.verifications === "number" &&
    Number.isFinite(raw.stats.verifications)
      ? Math.max(0, Math.trunc(raw.stats.verifications))
      : 0;

  return {
    version: 1,
    identity: { address, createdAt },
    credentials,
    activity: sanitizeActivity(raw.activity),
    samplesLoaded: raw.samplesLoaded === true,
    stats: { verifications },
  };
}

function loadState(): PassportState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      const clean = sanitizeState(parsed);
      if (clean) return clean;
    }
  } catch {
    // Fall through to a fresh passport when storage is unavailable or corrupt.
  }
  return createFreshState();
}

function credentialLabel(envelope: ProofEnvelope): string {
  const primaryKey = getPrimaryClaimKey(envelope.template);
  const handle = String(envelope.claims[primaryKey] ?? "");
  return `${TEMPLATES[envelope.template].name} · ${handle}`;
}

export interface ImportResult {
  imported: number;
  duplicates: number;
  invalid: number;
  error?: string;
}

interface PassportContextValue {
  state: PassportState;
  issueCredential: (envelope: ProofEnvelope) => boolean;
  addSampleCredentials: () => Promise<number>;
  removeCredential: (id: string) => void;
  recordVerification: (envelope: ProofEnvelope, valid: boolean) => void;
  recordShare: (envelope: ProofEnvelope) => void;
  importCredentials: (raw: unknown) => ImportResult;
  resetPassport: () => void;
  exportPassport: () => string;
}

const PassportContext = createContext<PassportContextValue | null>(null);

export function PassportProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PassportState>(() => loadState());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage can be full or blocked; the in-memory passport still works.
    }
  }, [state]);

  const issueCredential = useCallback((envelope: ProofEnvelope): boolean => {
    let added = false;
    setState((prev) => {
      if (prev.credentials.some((entry) => entry.envelope.id === envelope.id)) {
        added = false;
        return prev;
      }
      const now = Date.now();
      const entry: StoredCredential = { envelope, addedAt: now, origin: "issued" };
      const event = makeEvent(
        "issued",
        "Credential sealed",
        `${credentialLabel(envelope)} · ${envelope.id} was added to your passport.`,
        envelope.id,
        now,
      );
      added = true;
      return {
        ...prev,
        credentials: [entry, ...prev.credentials].slice(0, MAX_CREDENTIALS),
        activity: trimActivity([event, ...prev.activity]),
      };
    });
    return added;
  }, []);

  const addSampleCredentials = useCallback(async (): Promise<number> => {
    const proofs = await createSampleProofs(state.identity.address);
    setState((prev) => {
      const have = new Set(prev.credentials.map((entry) => entry.envelope.id));
      const sampleTemplates = new Set(
        prev.credentials
          .filter((entry) => entry.origin === "sample")
          .map((entry) => entry.envelope.template),
      );
      const fresh: StoredCredential[] = proofs
        .filter((proof) => !have.has(proof.id) && !sampleTemplates.has(proof.template))
        .map((proof) => ({ envelope: proof, addedAt: Date.now(), origin: "sample" as const }));
      if (fresh.length === 0) {
        return { ...prev, samplesLoaded: true };
      }
      const now = Date.now();
      const event = makeEvent(
        "issued",
        "Sample credentials added",
        `${fresh.length} demo credential${fresh.length === 1 ? "" : "s"} sealed by the demo attestor.`,
        undefined,
        now,
      );
      return {
        ...prev,
        samplesLoaded: true,
        credentials: [...fresh, ...prev.credentials].slice(0, MAX_CREDENTIALS),
        activity: trimActivity([event, ...prev.activity]),
      };
    });
    return proofs.length;
  }, [state.identity.address]);

  const removeCredential = useCallback((id: string) => {
    setState((prev) => {
      const target = prev.credentials.find((entry) => entry.envelope.id === id);
      if (!target) return prev;
      const event = makeEvent(
        "removed",
        "Credential removed",
        `${credentialLabel(target.envelope)} (${id}) was removed from this passport. Share links already sent are unaffected.`,
        undefined,
      );
      return {
        ...prev,
        credentials: prev.credentials.filter((entry) => entry.envelope.id !== id),
        activity: trimActivity([event, ...prev.activity]),
      };
    });
  }, []);

  const recordVerification = useCallback((envelope: ProofEnvelope, valid: boolean) => {
    setState((prev) => {
      const event = makeEvent(
        "verified",
        valid ? "Proof verified" : "Verification failed",
        `${credentialLabel(envelope)} (${envelope.id}) · ${
          envelope.mode === "primus" ? "Live Primus attestation" : "Demo attestation"
        }.`,
        envelope.id,
      );
      return {
        ...prev,
        stats: { verifications: prev.stats.verifications + 1 },
        activity: trimActivity([event, ...prev.activity]),
      };
    });
  }, []);

  const recordShare = useCallback((envelope: ProofEnvelope) => {
    setState((prev) => {
      const event = makeEvent(
        "shared",
        "Share link copied",
        `${credentialLabel(envelope)} · only the revealed claims travel inside the link.`,
        envelope.id,
      );
      return { ...prev, activity: trimActivity([event, ...prev.activity]) };
    });
  }, []);

  const importCredentials = useCallback((raw: unknown): ImportResult => {
    let candidates: unknown[] = [];
    if (Array.isArray(raw)) {
      candidates = raw;
    } else if (isRecord(raw) && Array.isArray(raw.credentials)) {
      candidates = raw.credentials.map((entry) =>
        isRecord(entry) && "envelope" in entry ? entry.envelope : entry,
      );
    } else if (isProofEnvelopeLike(raw)) {
      candidates = [raw];
    } else {
      return {
        imported: 0,
        duplicates: 0,
        invalid: 0,
        error: "That JSON isn't a Signet passport export or a credential envelope.",
      };
    }

    const existing = new Set(state.credentials.map((entry) => entry.envelope.id));
    const freshEnvelopes: ProofEnvelope[] = [];
    let duplicates = 0;
    let invalid = 0;

    for (const candidate of candidates) {
      if (!isProofEnvelopeLike(candidate)) {
        invalid += 1;
        continue;
      }
      if (existing.has(candidate.id)) {
        duplicates += 1;
        continue;
      }
      existing.add(candidate.id);
      freshEnvelopes.push(candidate);
    }

    if (freshEnvelopes.length === 0) {
      return { imported: 0, duplicates, invalid };
    }

    setState((prev) => {
      const have = new Set(prev.credentials.map((entry) => entry.envelope.id));
      const now = Date.now();
      const fresh: StoredCredential[] = freshEnvelopes
        .filter((envelope) => !have.has(envelope.id))
        .map((envelope) => ({ envelope, addedAt: now, origin: "imported" as const }));
      if (fresh.length === 0) return prev;
      const event = makeEvent(
        "imported",
        "Credentials imported",
        `${fresh.length} credential${fresh.length === 1 ? "" : "s"} merged into your passport.`,
        undefined,
        now,
      );
      return {
        ...prev,
        credentials: [...fresh, ...prev.credentials].slice(0, MAX_CREDENTIALS),
        activity: trimActivity([event, ...prev.activity]),
      };
    });

    return { imported: freshEnvelopes.length, duplicates, invalid };
  }, [state.credentials]);

  const resetPassport = useCallback(() => {
    setState(createFreshState());
  }, []);

  const exportPassport = useCallback((): string => {
    return JSON.stringify(
      {
        app: "signet",
        version: 1,
        exportedAt: Date.now(),
        identity: state.identity,
        credentials: state.credentials,
        activity: state.activity,
        samplesLoaded: state.samplesLoaded === true,
        stats: state.stats,
      },
      null,
      2,
    );
  }, [state]);

  const value = useMemo<PassportContextValue>(
    () => ({
      state,
      issueCredential,
      addSampleCredentials,
      removeCredential,
      recordVerification,
      recordShare,
      importCredentials,
      resetPassport,
      exportPassport,
    }),
    [
      state,
      issueCredential,
      addSampleCredentials,
      removeCredential,
      recordVerification,
      recordShare,
      importCredentials,
      resetPassport,
      exportPassport,
    ],
  );

  return <PassportContext.Provider value={value}>{children}</PassportContext.Provider>;
}

export function usePassport(): PassportContextValue {
  const ctx = useContext(PassportContext);
  if (!ctx) throw new Error("usePassport must be used within PassportProvider");
  return ctx;
}
