import type {
  DemoFetchResult,
  PrimusStatus,
  TemplateSlug,
  VerificationReport,
} from "./types";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch {
    throw new ApiError("Could not reach the Signet server. Is it running?");
  }

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const message =
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : `The Signet server returned an unexpected error (HTTP ${res.status}).`;
    throw new ApiError(message, res.status);
  }
  return payload as T;
}

export function apiGetStatus(): Promise<PrimusStatus> {
  return request<PrimusStatus>("/api/status", { cache: "no-store" });
}

export function apiFetchDemoProfile(
  slug: TemplateSlug,
  handle: string,
): Promise<DemoFetchResult> {
  const query = new URLSearchParams({ handle });
  return request<DemoFetchResult>(`/api/demo/fetch/${slug}?${query.toString()}`, {
    cache: "no-store",
  });
}

export function apiVerifyProof(proof: unknown): Promise<VerificationReport> {
  return request<VerificationReport>("/api/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ proof }),
  });
}

export async function apiSignPrimusRequest(signParams: string): Promise<string> {
  const payload = await request<{ signedRequestStr?: unknown }>("/api/primus/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ signParams }),
  });
  if (typeof payload.signedRequestStr !== "string" || payload.signedRequestStr.length === 0) {
    throw new ApiError("The signing server returned an empty signature.");
  }
  return payload.signedRequestStr;
}

export function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong. Please try again.";
}
