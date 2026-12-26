import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CircleCheck,
  CircleX,
  FlaskConical,
  LoaderCircle,
  Lock,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { VerifyReportView } from "../components/VerifyReportView";
import { usePassport } from "../state/PassportContext";
import { apiVerifyProof, describeError } from "../lib/api";
import {
  createSampleProof,
  describeTamper,
  tamperEnvelope,
} from "../lib/proofs";
import {
  TEMPLATES,
  formatClaimValue,
  getPrimaryClaimKey,
} from "../lib/templates";
import { useDocumentTitle } from "../lib/hooks";
import type {
  ProofEnvelope,
  TamperKind,
  VerificationReport,
} from "../lib/types";

type TamperChoice = "none" | TamperKind;

const TAMPER_OPTIONS: Array<{ id: TamperChoice; title: string; blurb: string }> = [
  {
    id: "claim",
    title: "Inflate a claim",
    blurb: "Swap the primary handle for “mallory”.",
  },
  {
    id: "recipient",
    title: "Redirect recipient",
    blurb: "Rebind the credential to 0x…dEaD.",
  },
  {
    id: "expiry",
    title: "Extend expiry",
    blurb: "Add 180 days to the validity window.",
  },
  {
    id: "none",
    title: "Leave untouched",
    blurb: "Control group — both sides pass.",
  },
];

export function LabPage() {
  useDocumentTitle("Tamper lab");
  const { state } = usePassport();

  const [sourceId, setSourceId] = useState<string>("builtin");
  const [builtin, setBuiltin] = useState<ProofEnvelope | null>(null);
  const [choice, setChoice] = useState<TamperChoice>("claim");
  const [baseReport, setBaseReport] = useState<VerificationReport | null>(null);
  const [tamperedReport, setTamperedReport] = useState<VerificationReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [manualText, setManualText] = useState("");
  const [manualReport, setManualReport] = useState<VerificationReport | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualBusy, setManualBusy] = useState(false);

  const seqRef = useRef(0);

  // The built-in control credential is always available, even with an empty passport.
  useEffect(() => {
    let cancelled = false;
    createSampleProof("github", state.identity.address)
      .then((proof) => {
        if (!cancelled) setBuiltin(proof);
      })
      .catch(() => {
        if (!cancelled) setBuiltin(null);
      });
    return () => {
      cancelled = true;
    };
  }, [state.identity.address]);

  const selectedCredential =
    sourceId === "builtin"
      ? null
      : state.credentials.find((entry) => entry.envelope.id === sourceId) ?? null;
  const effectiveSource =
    sourceId === "builtin" || !selectedCredential ? "builtin" : sourceId;
  const baseProof = selectedCredential ? selectedCredential.envelope : builtin;

  const tamperedProof = useMemo(() => {
    if (!baseProof) return null;
    if (choice === "none") return baseProof;
    return tamperEnvelope(baseProof, choice);
  }, [baseProof, choice]);

  useEffect(() => {
    if (!baseProof || !tamperedProof) return;
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    setLoading(true);
    setError(null);
    Promise.all([apiVerifyProof(baseProof), apiVerifyProof(tamperedProof)])
      .then(([original, tampered]) => {
        if (seq !== seqRef.current) return;
        setBaseReport(original);
        setTamperedReport(tampered);
      })
      .catch((err) => {
        if (seq !== seqRef.current) return;
        setError(describeError(err));
      })
      .finally(() => {
        if (seq === seqRef.current) setLoading(false);
      });
  }, [baseProof, tamperedProof, reloadKey]);

  useEffect(() => {
    if (tamperedProof) {
      setManualText(JSON.stringify(tamperedProof, null, 2));
    } else {
      setManualText("");
    }
    setManualReport(null);
    setManualError(null);
  }, [tamperedProof]);

  const tamperNote =
    baseProof && tamperedProof
      ? choice === "none"
        ? "Control group: nothing was changed. Both sides should produce identical, valid reports."
        : describeTamper(baseProof, tamperedProof, choice)
      : "Preparing the built-in sample credential…";

  const onManualVerify = async () => {
    setManualError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(manualText);
    } catch {
      setManualReport(null);
      setManualError("That isn't valid JSON. Fix the syntax and try again.");
      return;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      setManualReport(null);
      setManualError("A proof must be a JSON object.");
      return;
    }
    setManualBusy(true);
    try {
      const result = await apiVerifyProof(parsed);
      setManualReport(result);
    } catch (err) {
      setManualReport(null);
      setManualError(describeError(err));
    } finally {
      setManualBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="container">
        <header className="page-head">
          <span className="eyebrow">Tamper lab</span>
          <h1 className="page-title">
            Break a proof. <em>Watch it get caught.</em>
          </h1>
          <p className="page-lead">
            A credential is a sealed bundle of claims. Change one signed field without the
            attestor's key and verification should notice. Pick a credential, choose a tamper
            move, and compare the two reports side by side.
          </p>
        </header>

        <section className="panel lab-controls">
          <div className="lab-controls-top">
            <div className="field lab-source">
              <label htmlFor="lab-source" className="field-label">
                Credential to test
                <span className="field-tag">from this browser</span>
              </label>
              <select
                id="lab-source"
                className="select"
                value={effectiveSource}
                onChange={(event) => {
                  setSourceId(event.target.value);
                  setBaseReport(null);
                  setTamperedReport(null);
                }}
              >
                <option value="builtin">Built-in sample · GitHub Builder @torvalds (demo)</option>
                {state.credentials.map((entry) => {
                  const template = TEMPLATES[entry.envelope.template];
                  const primaryKey = getPrimaryClaimKey(entry.envelope.template);
                  const primarySpec = template.claims.find((spec) => spec.key === primaryKey)!;
                  const handle = formatClaimValue(primarySpec, entry.envelope.claims[primaryKey]);
                  return (
                    <option key={entry.envelope.id} value={entry.envelope.id}>
                      {template.credentialTitle} · {handle} · {entry.envelope.id} (
                      {entry.envelope.mode === "primus" ? "live" : "demo"})
                    </option>
                  );
                })}
              </select>
            </div>
            <span className="lab-status" aria-live="polite">
              {loading ? (
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
              ) : (
                <ShieldCheck size={15} aria-hidden="true" />
              )}
              {loading ? "Running both verifications…" : "Both sides checked on the server"}
            </span>
          </div>

          <div className="field">
            <span className="field-label">Tamper move</span>
            <div className="tamper-options" role="group" aria-label="Tamper move">
              {TAMPER_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`tamper-option ${choice === option.id ? "is-active" : ""} ${
                    option.id === "none" ? "is-control" : ""
                  }`}
                  aria-pressed={choice === option.id}
                  onClick={() => setChoice(option.id)}
                >
                  <strong>{option.title}</strong>
                  <span>{option.blurb}</span>
                </button>
              ))}
            </div>
          </div>

          <p className="tamper-note">
            <FlaskConical size={15} aria-hidden="true" /> {tamperNote}
          </p>
        </section>

        {error && !baseReport ? (
          <div className="alert alert-error" role="alert">
            <TriangleAlert size={17} aria-hidden="true" />
            <div>
              <strong>Couldn't run the tamper lab</strong>
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setReloadKey((n) => n + 1)}
              >
                <RefreshCw size={14} aria-hidden="true" /> Try again
              </button>
            </div>
          </div>
        ) : null}

        {!baseReport || !tamperedReport ? (
          <section className="panel lab-loading" aria-live="polite">
            <LoaderCircle size={24} className="spin" aria-hidden="true" />
            <div>
              <strong>Sealing the sample and running the checks…</strong>
              <p>The original credential and its tampered twin are both verified on the server.</p>
            </div>
          </section>
        ) : (
          <>
            {error ? (
              <p className="copy-warning" role="alert">
                {error}
              </p>
            ) : null}
            <div className={`lab-results ${loading ? "is-refreshing" : ""}`}>
              <div className="lab-col">
                <div className="lab-col-head">
                  <div>
                    <span className="lab-col-tag">Original</span>
                    <h2>Untouched credential</h2>
                  </div>
                  <span className="lab-expect is-valid">
                    <CircleCheck size={14} aria-hidden="true" /> Expected: valid
                  </span>
                </div>
                <VerifyReportView report={baseReport} />
              </div>

              <div className="lab-col">
                <div className="lab-col-head">
                  <div>
                    <span className="lab-col-tag is-tampered">Tampered</span>
                    <h2>After the edit</h2>
                  </div>
                  <span
                    className={`lab-expect ${tamperedReport.valid ? "is-valid" : "is-invalid"}`}
                  >
                    {tamperedReport.valid ? (
                      <CircleCheck size={14} aria-hidden="true" />
                    ) : (
                      <CircleX size={14} aria-hidden="true" />
                    )}
                    {tamperedReport.valid ? "Still valid" : "Rejected as expected"}
                  </span>
                </div>
                <VerifyReportView report={tamperedReport} baseline={baseReport} />
              </div>
            </div>
          </>
        )}

        <details className="raw-details lab-editor">
          <summary>Advanced: edit the proof JSON by hand</summary>
          <p className="lab-editor-help">
            Change anything you like, then verify. A valid demo proof must keep every signed
            field identical; a live proof must also carry a raw Primus attestation signed by the
            network.
          </p>
          <textarea
            className="textarea code-textarea"
            rows={14}
            value={manualText}
            onChange={(event) => setManualText(event.target.value)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Editable proof JSON"
          />
          <div className="lab-editor-actions">
            <button
              type="button"
              className="btn btn-seal btn-sm"
              onClick={() => void onManualVerify()}
              disabled={manualBusy || !manualText.trim()}
            >
              {manualBusy ? (
                <LoaderCircle size={15} className="spin" aria-hidden="true" />
              ) : (
                <ShieldCheck size={15} aria-hidden="true" />
              )}
              Verify edited JSON
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                if (tamperedProof) {
                  setManualText(JSON.stringify(tamperedProof, null, 2));
                }
                setManualReport(null);
                setManualError(null);
              }}
            >
              Reset editor
            </button>
          </div>
          {manualError ? (
            <div className="alert alert-error" role="alert">
              <TriangleAlert size={17} aria-hidden="true" />
              <div>
                <strong>Couldn't verify that JSON</strong>
                <p>{manualError}</p>
              </div>
            </div>
          ) : null}
          {manualReport ? (
            <div className="lab-manual-result">
              <VerifyReportView report={manualReport} baseline={baseReport} />
            </div>
          ) : null}
        </details>

        <section className="lab-explain-grid">
          <article className="panel lab-explain">
            <span className="lab-explain-icon">
              <Lock size={18} aria-hidden="true" />
            </span>
            <h3>One signature covers everything</h3>
            <p>
              In demo mode the attestor signs a canonical JSON payload of every envelope field
              except <code>signature</code> and <code>raw</code>. Change the claim, recipient or
              expiry and signature recovery returns a different address — so the issuer check
              fails.
            </p>
          </article>
          <article className="panel lab-explain">
            <span className="lab-explain-icon">
              <ShieldCheck size={18} aria-hidden="true" />
            </span>
            <h3>Binding catches the rest</h3>
            <p>
              Even without the signature check, data binding compares the envelope's claims,
              recipient, source URL and timestamp with the signed data — so a re-signed but
              mismatched live attestation still fails.
            </p>
          </article>
          <article className="panel lab-explain">
            <span className="lab-explain-icon">
              <FlaskConical size={18} aria-hidden="true" />
            </span>
            <h3>Live mode uses the real SDK</h3>
            <p>
              For live credentials, Signet calls <code>verifyAttestation</code> from{" "}
              <code>@primuslabs/zktls-js-sdk</code>, which recovers the attestor address from the
              raw Primus attestation. Tampering breaks that recovery the same way.
            </p>
          </article>
        </section>

        <p className="lab-footer-link">
          Want to try your own JSON?{" "}
          <Link to="/verify" className="text-link">
            Open the verifier <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </p>
      </div>
    </div>
  );
}
