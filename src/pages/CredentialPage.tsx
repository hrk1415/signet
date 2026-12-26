import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Link2,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { CredentialCard } from "../components/CredentialCard";
import { SealMark } from "../components/SealMark";
import { VerifyReportView } from "../components/VerifyReportView";
import { usePassport } from "../state/PassportContext";
import { apiVerifyProof, describeError } from "../lib/api";
import { encodeProofToken } from "../lib/proofs";
import {
  TEMPLATES,
  formatClaimValue,
  getPrimaryClaimKey,
  hiddenClaimSpecs,
} from "../lib/templates";
import { daysUntil, formatDateTime, pluralize } from "../lib/format";
import { shortAddress } from "../lib/crypto";
import { useCopy, useDocumentTitle } from "../lib/hooks";
import type { ProofEnvelope, VerificationReport } from "../lib/types";

export function CredentialPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state, recordVerification, recordShare, removeCredential } = usePassport();

  const entry = state.credentials.find((item) => item.envelope.id === id);
  const envelope = entry?.envelope ?? null;
  const template = envelope ? TEMPLATES[envelope.template] : null;
  useDocumentTitle(template ? `${template.credentialTitle} credential` : "Credential");

  const [report, setReport] = useState<VerificationReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, copy] = useCopy();
  const [shareFailed, setShareFailed] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const runVerify = useCallback(
    async (proof: ProofEnvelope, log: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const result = await apiVerifyProof(proof);
        setReport(result);
        if (log) recordVerification(proof, result.valid);
      } catch (err) {
        setError(describeError(err));
      } finally {
        setLoading(false);
      }
    },
    [recordVerification],
  );

  useEffect(() => {
    if (envelope) void runVerify(envelope, false);
    // Re-run only when a different credential is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [envelope?.id]);

  if (!envelope || !template || !entry) {
    return (
      <div className="page">
        <div className="container">
          <section className="panel missing-panel">
            <SealMark size={96} className="empty-seal" />
            <span className="eyebrow">Credential not found</span>
            <h1>This proof isn't in your passport.</h1>
            <p>
              It may have been removed, or the link belongs to a passport in another browser.
              You can still paste its JSON into the verifier, or import a backup from your
              passport.
            </p>
            <div className="empty-actions">
              <Link to="/passport" className="btn btn-seal">
                Back to passport
              </Link>
              <Link to="/verify" className="btn btn-outline">
                Open the verifier
              </Link>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const primaryKey = getPrimaryClaimKey(envelope.template);
  const primarySpec = template.claims.find((spec) => spec.key === primaryKey)!;
  const handle = formatClaimValue(primarySpec, envelope.claims[primaryKey]);
  const hidden = hiddenClaimSpecs(envelope.template, envelope.claims);
  const token = encodeProofToken(envelope);
  const shareUrl = `${window.location.origin}/p/${token}`;
  const hiddenCount = hidden.length;

  const onShare = async () => {
    setShareFailed(false);
    const ok = await copy(shareUrl);
    if (ok) recordShare(envelope);
    else setShareFailed(true);
  };

  const onRemove = () => {
    removeCredential(envelope.id);
    navigate("/passport");
  };

  const ribbon = report ? (report.valid ? "valid" : "invalid") : null;

  return (
    <div className="page">
      <div className="container">
        <div className="detail-topline">
          <Link to="/passport" className="text-link text-link-muted">
            <ArrowLeft size={15} aria-hidden="true" /> Back to passport
          </Link>
          <span className="detail-added">Added {formatDateTime(entry.addedAt)}</span>
        </div>

        <header className="page-head page-head-detail">
          <span className="eyebrow">
            {template.kicker} · {envelope.id}
          </span>
          <h1 className="page-title">
            {template.credentialTitle} <em>{handle}</em>
          </h1>
          <p className="page-lead">{template.tagline}</p>
        </header>

        <div className="detail-grid">
          <div className="detail-left">
            <CredentialCard envelope={envelope} ribbon={ribbon} />

            <div className="detail-actions">
              <button
                type="button"
                className="btn btn-seal"
                onClick={() => void runVerify(envelope, true)}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <LoaderCircle size={16} className="spin" aria-hidden="true" /> Verifying…
                  </>
                ) : (
                  <>
                    <ShieldCheck size={16} aria-hidden="true" /> Verify &amp; log check
                  </>
                )}
              </button>
              <button type="button" className="btn btn-outline" onClick={onShare}>
                {copied ? (
                  <>
                    <Check size={16} aria-hidden="true" /> Share link copied
                  </>
                ) : (
                  <>
                    <Link2 size={16} aria-hidden="true" /> Copy share link
                  </>
                )}
              </button>
              <Link to={`/p/${token}`} className="btn btn-ghost" target="_blank" rel="noreferrer">
                Open share page <ExternalLink size={15} aria-hidden="true" />
              </Link>
            </div>
            {shareFailed ? (
              <p className="copy-warning" role="alert">
                Clipboard access was blocked. Open the share page in a new tab and copy its URL
                from the address bar.
              </p>
            ) : null}

            <div className="detail-share-note">
              <p>
                The share link is self-contained: it carries this credential's signed JSON.{" "}
                {hiddenCount > 0
                  ? `${hiddenCount} ${pluralize(hiddenCount, "claim")} not revealed here ${hiddenCount === 1 ? "is" : "are"} absent from the link.`
                  : "Every claim in this credential is part of the link."}
              </p>
            </div>

            <div className="detail-remove">
              {confirmRemove ? (
                <span className="confirm-inline">
                  <span className="confirm-text">
                    Remove this credential from your passport? Links already shared keep working.
                  </span>
                  <button type="button" className="mini-btn is-danger" onClick={onRemove}>
                    Confirm remove
                  </button>
                  <button
                    type="button"
                    className="mini-btn"
                    onClick={() => setConfirmRemove(false)}
                  >
                    Cancel
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  className="mini-btn is-quiet"
                  onClick={() => setConfirmRemove(true)}
                >
                  <Trash2 size={14} aria-hidden="true" /> Remove from passport
                </button>
              )}
            </div>
          </div>

          <div className="detail-right">
            {report ? (
              <VerifyReportView report={report} />
            ) : loading ? (
              <section className="panel detail-verifying" aria-live="polite">
                <LoaderCircle size={22} className="spin" aria-hidden="true" />
                <div>
                  <strong>Running verification checks…</strong>
                  <p>Signature, template allowlist, data binding, freshness and claims.</p>
                </div>
              </section>
            ) : null}

            {error ? (
              <div className="alert alert-error" role="alert">
                <TriangleAlert size={17} aria-hidden="true" />
                <div>
                  <strong>Couldn't verify this credential</strong>
                  <p>{error}</p>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void runVerify(envelope, false)}
                  >
                    <RefreshCw size={14} aria-hidden="true" /> Try again
                  </button>
                </div>
              </div>
            ) : null}

            <section className="panel detail-facts">
              <span className="eyebrow">Credential facts</span>
              <h2 className="panel-title">What's inside</h2>

              <div className="disclosure-table">
                {template.claims.map((spec) => {
                  const value = envelope.claims[spec.key];
                  const present = value !== undefined;
                  return (
                    <div
                      key={spec.key}
                      className={`disclosure-row ${present ? "is-shown" : "is-hidden"}`}
                    >
                      <div>
                        <strong>{spec.label}</strong>
                        <small>{spec.primary ? "Primary claim — always revealed" : "Optional claim"}</small>
                      </div>
                      <span>
                        {present ? formatClaimValue(spec, value) : "Kept private"}
                      </span>
                    </div>
                  );
                })}
              </div>

              <dl className="meta-list">
                <div>
                  <dt>Tier</dt>
                  <dd>
                    {envelope.level.label} · tier {envelope.level.tier} of {template.claims.length > 1 ? 4 : 1}
                  </dd>
                </div>
                <div>
                  <dt>Mode</dt>
                  <dd>
                    {envelope.mode === "primus"
                      ? "Live Primus zkTLS attestation"
                      : "Local demo attestation (simulation)"}
                  </dd>
                </div>
                <div>
                  <dt>Issuer</dt>
                  <dd>{envelope.issuerName}</dd>
                </div>
                <div>
                  <dt>Attestor</dt>
                  <dd>
                    <code>{envelope.attestor}</code>
                  </dd>
                </div>
                <div>
                  <dt>Recipient</dt>
                  <dd>
                    <code>{envelope.recipient}</code>
                    {envelope.recipient === state.identity.address ? (
                      <span className="you-tag">This passport</span>
                    ) : (
                      <span className="you-tag is-other">
                        {shortAddress(envelope.recipient)}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Template</dt>
                  <dd>
                    {envelope.templateName}
                    <code className="meta-code">{envelope.templateId}</code>
                  </dd>
                </div>
                <div>
                  <dt>Issued</dt>
                  <dd>{formatDateTime(envelope.issuedAt)}</dd>
                </div>
                <div>
                  <dt>Expires</dt>
                  <dd>
                    {formatDateTime(envelope.expiresAt)}{" "}
                    <span className="you-tag">{daysUntil(envelope.expiresAt)} days left</span>
                  </dd>
                </div>
                <div>
                  <dt>Source request</dt>
                  <dd>
                    <code className="meta-code">
                      {envelope.source.method} {envelope.source.url}
                    </code>
                  </dd>
                </div>
                {envelope.evidenceHash ? (
                  <div>
                    <dt>Evidence digest</dt>
                    <dd>
                      <code className="meta-code">{envelope.evidenceHash}</code>
                    </dd>
                  </div>
                ) : null}
              </dl>

              <p className="detail-facts-note">
                {envelope.mode === "primus"
                  ? "The raw Primus attestation below is what the official SDK verified. The envelope's claims were decoded from it and checked against its signed payload."
                  : "This demo credential was signed by the local simulator key. The evidence digest commits to the fetched snapshot without storing it, and every listed field is covered by the signature."}
              </p>
            </section>

            <details className="raw-details">
              <summary>View raw proof JSON</summary>
              <pre tabIndex={0}>{JSON.stringify(envelope, null, 2)}</pre>
            </details>
          </div>
        </div>
      </div>
    </div>
  );
}
