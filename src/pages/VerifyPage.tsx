import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  CircleCheck,
  Eraser,
  FlaskConical,
  LoaderCircle,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { SealMark } from "../components/SealMark";
import { VerifyReportView } from "../components/VerifyReportView";
import { usePassport } from "../state/PassportContext";
import { apiVerifyProof, describeError } from "../lib/api";
import {
  createSampleProof,
  isProofEnvelopeLike,
  parseProofText,
  tamperEnvelope,
} from "../lib/proofs";
import { useDocumentTitle } from "../lib/hooks";
import type { VerificationReport } from "../lib/types";

const POLICY_POINTS = [
  {
    title: "Envelope structure",
    detail: "Required fields, types and size limits are checked before anything is trusted.",
  },
  {
    title: "Attestor signature",
    detail: "Demo proofs recover the demo attestor from EIP-191; live proofs call the official Primus SDK verifier.",
  },
  {
    title: "Template allowlist",
    detail: "The template id must be the registered demo template or an allowlisted live Primus template.",
  },
  {
    title: "Recipient & data binding",
    detail: "Recipient, source URL, timestamp and revealed claims must agree with the signed data.",
  },
  {
    title: "Validity window",
    detail: "Expired, future-issued or longer-than-365-day credentials are rejected.",
  },
  {
    title: "Claim constraints",
    detail: "Claim types, handle formats, numeric bounds and the tier label must all hold up.",
  },
];

export function VerifyPage() {
  useDocumentTitle("Verify a proof");
  const [searchParams] = useSearchParams();
  const { state, recordVerification } = usePassport();
  const initialParam = searchParams.get("proof") ?? "";

  const [input, setInput] = useState(initialParam);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<VerificationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState<"valid" | "tampered" | null>(null);
  const autoRan = useRef(false);

  const verifyText = useCallback(
    async (text: string, log: boolean) => {
      setFormError(null);
      setError(null);
      const parsed = parseProofText(text);
      if (!parsed.ok) {
        setReport(null);
        setFormError(parsed.error);
        return;
      }
      setBusy(true);
      try {
        const result = await apiVerifyProof(parsed.value);
        setReport(result);
        if (log && isProofEnvelopeLike(parsed.value)) {
          recordVerification(parsed.value, result.valid);
        }
      } catch (err) {
        setReport(null);
        setError(describeError(err));
      } finally {
        setBusy(false);
      }
    },
    [recordVerification],
  );

  // Auto-run when arriving from a credential's "Verify this proof" link.
  useEffect(() => {
    if (!initialParam || autoRan.current) return;
    autoRan.current = true;
    void verifyText(initialParam, true);
  }, [initialParam, verifyText]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    void verifyText(input, true);
  };

  const onClear = () => {
    setInput("");
    setReport(null);
    setError(null);
    setFormError(null);
  };

  const loadSample = async (kind: "valid" | "tampered") => {
    if (busy || sampleBusy) return;
    setFormError(null);
    setError(null);
    setSampleBusy(kind);
    try {
      const proof = await createSampleProof("github", state.identity.address);
      const payload = kind === "tampered" ? tamperEnvelope(proof, "claim") : proof;
      const text = JSON.stringify(payload, null, 2);
      setInput(text);
      await verifyText(text, true);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSampleBusy(null);
    }
  };

  return (
    <div className="page">
      <div className="container">
        <header className="page-head">
          <span className="eyebrow">Verifier</span>
          <h1 className="page-title">
            Does this proof <em>hold up?</em>
          </h1>
          <p className="page-lead">
            Paste a proof JSON, a share link, or a Signet token. The verifier checks the
            attestor's signature, the template allowlist, data binding, freshness and claim
            limits — then shows every check it ran.
          </p>
        </header>

        <div className="verify-grid">
          <section className="panel verify-input-panel">
            <form onSubmit={onSubmit} noValidate>
              <label htmlFor="proof-input" className="field-label">
                Proof input
                <span className="field-tag">JSON · link · token</span>
              </label>
              <textarea
                id="proof-input"
                className="textarea"
                rows={10}
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  if (formError) setFormError(null);
                  if (report) setReport(null);
                }}
                placeholder={'{\n  "v": 1,\n  "id": "SGN-…",\n  "mode": "demo",\n  …\n}'}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                disabled={busy}
                aria-invalid={formError ? true : undefined}
                aria-describedby="proof-input-help"
              />
              <p id="proof-input-help" className="field-help">
                Accepts proof JSON, a share link like <code>/p/…</code>, a{" "}
                <code>/verify?proof=…</code> link, or a bare token.
              </p>

              {formError ? (
                <div className="alert alert-error" role="alert">
                  <TriangleAlert size={17} aria-hidden="true" />
                  <div>
                    <strong>Couldn't read that proof input</strong>
                    <p>{formError}</p>
                  </div>
                </div>
              ) : null}

              <div className="verify-actions">
                <button type="submit" className="btn btn-seal btn-lg" disabled={busy || !input.trim()}>
                  {busy ? (
                    <>
                      <LoaderCircle size={18} className="spin" aria-hidden="true" /> Verifying…
                    </>
                  ) : (
                    <>
                      <ShieldCheck size={18} aria-hidden="true" /> Verify proof
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={onClear}
                  disabled={busy || (!input && !report && !formError)}
                >
                  <Eraser size={16} aria-hidden="true" /> Clear
                </button>
              </div>
            </form>

            <div className="verify-samples">
              <span className="eyebrow">No proof handy?</span>
              <div className="verify-sample-buttons">
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => void loadSample("valid")}
                  disabled={busy || sampleBusy !== null}
                >
                  {sampleBusy === "valid" ? (
                    <LoaderCircle size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <Sparkles size={14} aria-hidden="true" />
                  )}
                  Load a valid demo proof
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => void loadSample("tampered")}
                  disabled={busy || sampleBusy !== null}
                >
                  {sampleBusy === "tampered" ? (
                    <LoaderCircle size={14} className="spin" aria-hidden="true" />
                  ) : (
                    <FlaskConical size={14} aria-hidden="true" />
                  )}
                  Load a tampered one
                </button>
              </div>
              <p className="form-footnote">
                Samples are generated locally for this demo with the public demo attestor and
                verified immediately.
              </p>
            </div>
          </section>

          <div className="verify-result-col">
            {busy && !report ? (
              <section className="panel verify-loading" aria-live="polite">
                <LoaderCircle size={26} className="spin" aria-hidden="true" />
                <div>
                  <strong>Running verification checks…</strong>
                  <p>Signature, template allowlist, binding, freshness and claims.</p>
                </div>
              </section>
            ) : null}

            {error ? (
              <div className="alert alert-error" role="alert">
                <TriangleAlert size={17} aria-hidden="true" />
                <div>
                  <strong>Verification couldn't run</strong>
                  <p>{error}</p>
                </div>
              </div>
            ) : null}

            {report ? (
              <>
                <VerifyReportView report={report} />
                <p className="verify-timestamp">
                  <CircleCheck size={14} aria-hidden="true" /> Checked{" "}
                  {new Date(report.verifiedAt).toLocaleString("en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                  {report.valid
                    ? " · every policy check passed."
                    : " · at least one policy check failed."}
                </p>
              </>
            ) : !busy && !error ? (
              <section className="panel verify-policy">
                <div className="verify-policy-head">
                  <SealMark size={58} />
                  <div>
                    <span className="eyebrow">What gets checked</span>
                    <h2 className="panel-title">Six checks, one verdict.</h2>
                  </div>
                </div>
                <ul className="policy-list">
                  {POLICY_POINTS.map((point, index) => (
                    <li key={point.title}>
                      <span className="policy-num">{String(index + 1).padStart(2, "0")}</span>
                      <div>
                        <strong>{point.title}</strong>
                        <p>{point.detail}</p>
                      </div>
                      <ScanSearch size={16} aria-hidden="true" className="policy-icon" />
                    </li>
                  ))}
                </ul>
                <p className="verify-policy-note">
                  Verification runs on the Signet server so the same policy applies to every
                  proof. Live proofs are checked with the official{" "}
                  <code>@primuslabs/zktls-js-sdk</code> attestor recovery.
                </p>
              </section>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
