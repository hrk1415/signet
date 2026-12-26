import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  CircleX,
  LoaderCircle,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import { CredentialCard } from "../components/CredentialCard";
import { SealMark } from "../components/SealMark";
import { VerifyReportView } from "../components/VerifyReportView";
import { apiVerifyProof, describeError } from "../lib/api";
import { decodeProofToken, isProofEnvelopeLike } from "../lib/proofs";
import { TEMPLATES, getPrimaryClaimKey } from "../lib/templates";
import { formatClaimValue } from "../lib/templates";
import { useDocumentTitle } from "../lib/hooks";
import type { VerificationReport } from "../lib/types";

export function SharePage() {
  const { token = "" } = useParams();
  const decoded = useMemo(() => decodeProofToken(token), [token]);
  const envelope = isProofEnvelopeLike(decoded) ? decoded : null;
  const template = envelope ? TEMPLATES[envelope.template] : null;

  const [report, setReport] = useState<VerificationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const title = template
    ? `${template.credentialTitle} · shared proof`
    : "Shared proof";
  useDocumentTitle(title);

  useEffect(() => {
    let cancelled = false;
    setReport(null);
    setError(null);

    if (decoded === null) {
      setLoading(false);
      setError("This proof link couldn't be decoded. It may have been truncated when copied.");
      return;
    }

    setLoading(true);
    apiVerifyProof(decoded)
      .then((result) => {
        if (cancelled) return;
        setReport(result);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(describeError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [decoded, token]);

  const valid = report?.valid === true;
  const handle =
    envelope && template
      ? formatClaimValue(
          template.claims.find((spec) => spec.key === getPrimaryClaimKey(envelope.template))!,
          envelope.claims[getPrimaryClaimKey(envelope.template)],
        )
      : null;

  return (
    <div className="page share-page">
      <div className="container">
        {loading ? (
          <section className="panel share-loading" aria-live="polite">
            <LoaderCircle size={28} className="spin" aria-hidden="true" />
            <span className="eyebrow">Shared proof</span>
            <h1>Verifying this credential…</h1>
            <p>Checking the attestor signature, template, binding, freshness and claims.</p>
          </section>
        ) : error ? (
          <section className="panel share-result-panel">
            <div className="share-verdict-icon is-invalid">
              <TriangleAlert size={30} aria-hidden="true" />
            </div>
            <span className="eyebrow">Shared proof · unreadable</span>
            <h1 className="page-title">
              This link is <em>damaged or incomplete.</em>
            </h1>
            <p className="page-lead">
              {error} Ask the holder to copy the share link again, or paste the proof JSON
              directly into the verifier.
            </p>
            <div className="empty-actions">
              <Link to="/verify" className="btn btn-seal">
                Open the verifier <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link to="/" className="btn btn-outline">
                What is Signet?
              </Link>
            </div>
          </section>
        ) : report ? (
          <>
            <header className="share-head">
              <div className={`share-verdict-icon ${valid ? "is-valid" : "is-invalid"}`}>
                {valid ? <ShieldCheck size={30} aria-hidden="true" /> : <CircleX size={30} aria-hidden="true" />}
              </div>
              <span className="eyebrow">
                Shared credential · {valid ? "verified" : "rejected"}
              </span>
              <h1 className="page-title">
                {valid ? (
                  envelope && template ? (
                    <>
                      {template.credentialTitle} <em>{handle}</em>
                    </>
                  ) : (
                    <>This credential checks out.</>
                  )
                ) : (
                  <>This proof <em>did not verify.</em></>
                )}
              </h1>
              <p className="page-lead share-lead">
                {valid
                  ? report.mode === "primus"
                    ? "The attestor signature was confirmed with the official Primus zkTLS SDK, and every revealed claim matches the signed attestation. Only the claims shown here were shared."
                    : "This is a valid demo proof: its signature, template, binding, validity window and claims all check out. It was signed by Signet's local demo attestor and demonstrates the flow — it is not a real Primus zkTLS attestation."
                  : "Don't rely on the claims below. Signet rejected this proof — the verification report explains exactly which checks failed."}
              </p>
            </header>

            <div className="share-grid">
              <div className="share-left">
                {envelope ? (
                  <CredentialCard envelope={envelope} ribbon={valid ? "valid" : "invalid"} />
                ) : (
                  <div className="panel share-invalid-note">
                    <TriangleAlert size={20} aria-hidden="true" />
                    <div>
                      <strong>Not a readable credential envelope</strong>
                      <p>
                        The payload decoded from this link isn't a complete Signet credential, so
                        there's no card to display. The report still shows what failed.
                      </p>
                    </div>
                  </div>
                )}

                <div className="share-context panel">
                  <span className="eyebrow">About this proof</span>
                  <p>
                    {envelope
                      ? valid
                        ? `Issued to ${envelope.recipient}. A valid until ${new Date(envelope.expiresAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}. Anyone with this link can view the revealed claims and verify the same proof.`
                        : "This proof failed verification, so its claims should be treated as untrusted. The recipient and source shown on the card are simply what the payload claimed."
                      : "The decoded payload failed structural validation before any signature check. See the report for the first problem found."}
                  </p>
                </div>
              </div>

              <div className="share-right">
                <VerifyReportView report={report} />
                <details className="raw-details">
                  <summary>View the shared proof JSON</summary>
                  <pre tabIndex={0}>{JSON.stringify(decoded, null, 2)}</pre>
                </details>
              </div>
            </div>
          </>
        ) : null}

        <section className="share-cta">
          <div className="share-cta-mark">
            <SealMark size={72} />
          </div>
          <div className="share-cta-copy">
            <h2>Want a passport of your own?</h2>
            <p>
              Signet turns public X, GitHub and Hacker News profiles into credentials you can
              choose how much to reveal. It runs instantly in demo mode.
            </p>
          </div>
          <div className="share-cta-actions">
            <Link to="/mint" className="btn btn-seal">
              Mint a credential <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/verify" className="btn btn-outline">
              Verify another proof
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
