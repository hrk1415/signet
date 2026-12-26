import {
  Wallet,
  getAddress,
  isAddress,
  keccak256,
  toUtf8Bytes,
  verifyMessage,
} from "ethers";
import type { ProofEnvelope, PrimusEnv } from "./types";

/**
 * The demo attestor is a deterministic, publicly known key used ONLY to
 * simulate attested credentials locally. It has no funds, no authority and no
 * security value. Production proofs are signed by real Primus attestors.
 */
export const DEMO_ATTESTOR_PRIVATE_KEY = keccak256(
  toUtf8Bytes("signet:demo-attestor:v1:local-simulator:not-for-production"),
);

export const DEMO_ATTESTOR_ADDRESS = new Wallet(DEMO_ATTESTOR_PRIVATE_KEY).address;

export const DEMO_ISSUER_NAME = "Signet Demo Attestor";
export const PRIMUS_ISSUER_NAME = "Primus zkTLS Network";

/** Attestor addresses used by @primuslabs/zktls-js-sdk 0.3.x. */
export const PRIMUS_ATTESTORS: Record<PrimusEnv, string> = {
  production: "0x5Ed3176045F68617B0958a61ac1868875C98C14d",
  development: "0xe02bd7a6c8aa401189aebb5bad755c2610940a73",
};

/** Chrome Web Store ID of the official Primus zkTLS extension. */
export const PRIMUS_EXTENSION_ID = "oeiomhmbaapihbilkfkhmlajkeegnjhe";
export const PRIMUS_EXTENSION_URL = `https://chromewebstore.google.com/detail/primus/${PRIMUS_EXTENSION_ID}`;

/** Deterministic JSON serialization with sorted object keys. */
export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalize(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`)
    .join(",")}}`;
}

/**
 * Everything in a demo envelope except the signature and raw transport block
 * is covered by the attestor's signature.
 */
export function demoSigningPayload(envelope: ProofEnvelope): string {
  const { signature: _signature, raw: _raw, ...signed } = envelope;
  return canonicalize(signed);
}

export async function signWithDemoAttestor(payload: string): Promise<string> {
  const wallet = new Wallet(DEMO_ATTESTOR_PRIVATE_KEY);
  return wallet.signMessage(payload);
}

export function recoverDemoSigner(payload: string, signature: string): string | null {
  try {
    return verifyMessage(payload, signature);
  } catch {
    return null;
  }
}

export function hashCanonical(value: unknown): string {
  return keccak256(toUtf8Bytes(canonicalize(value)));
}

export function sameAddress(a: string, b: string): boolean {
  try {
    return getAddress(a) === getAddress(b);
  } catch {
    return false;
  }
}

export function isValidAddress(value: unknown): value is string {
  return typeof value === "string" && isAddress(value);
}

export function normalizeAddress(value: string): string | null {
  try {
    return getAddress(value.trim());
  } catch {
    return null;
  }
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

export function randomCredentialId(): string {
  const hex = randomHex(5);
  return `SGN-${hex.slice(0, 5)}-${hex.slice(5)}`;
}

export function randomEventId(): string {
  return randomHex(6).toLowerCase();
}

export function shortAddress(address: string, lead = 6, tail = 4): string {
  if (!address || address.length <= lead + tail + 2) return address;
  return `${address.slice(0, lead)}…${address.slice(-tail)}`;
}

export function shortHash(hash: string, lead = 10, tail = 6): string {
  if (!hash || hash.length <= lead + tail + 3) return hash;
  return `${hash.slice(0, lead)}…${hash.slice(-tail)}`;
}

/** UTF-8 safe, URL-safe base64 (no padding). */
export function encodeBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeBase64Url(token: string): string | null {
  try {
    const normalized = token.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}
