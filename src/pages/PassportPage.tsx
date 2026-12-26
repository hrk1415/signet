import { useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { Link } from "react-router-dom";
import {
  Check,
  CircleCheck,
  CircleX,
  Copy,
  Download,
  FileJson,
  Fingerprint,
  Link2,
  LoaderCircle,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Stamp,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { CredentialCard } from "../components/CredentialCard";
import { IdentitySeal } from "../components/IdentitySeal";
import { SealMark } from "../components/SealMark";
import { TemplateGlyph } from "../components/TemplateGlyph";
import { usePassport } from "../state/PassportContext";
import { apiVerifyProof, describeError } from "../lib/api";
import { encodeProofToken } from "../lib/proofs";
import { TEMPLATES } from "../lib/templates";
import { formatDate, formatDateTime, timeAgo } from "../lib/format";
import { useCopy, useDocumentTitle } from "../lib/hooks";
import type {
  ActivityEvent,
  ProofEnvelope,
  StoredCredential,
  VerificationReport,
} from "../lib/types";

type Tab = "credentials" | "activity";

interface VerifyState {
  loading: boolean;
  report?: VerificationReport;
  error?: string;
}

function ActivityIcon({ type }: { type: ActivityEvent["type"] }) {
  const size = 15;
  switch (type) {
    case "issued":
      return <Stamp size={size} aria-hidden="true" />;
    case "verified":
      return <ShieldCheck size={size} aria-hidden="true" />;
    case "shared":
      return <Link2 size={size} aria-hidden="true" />;
    case "removed":
      return <Trash2 size={size} aria-hidden="true" />;
    case "imported":
      return <Download size={size} aria-hidden="true" />;
    default:
      return <Fingerprint size={size} aria-hidden="true" />;
  }
}

interface PassportCardProps {
  entry: StoredCredential;
  verifyState?: VerifyState;
  onVerify: (envelope: ProofEnvelope) => void;
  onShare: (envelope: ProofEnvelope) => void;
  onRemove: (id: string) => void;
  confirmingRemove: boolean;
  onAskRemove: (id: string | null) => void;
}

function PassportCard({
  entry,
  verifyState,
  onVerify,
  onShare,
  onRemove,
  confirmingRemove,
  onAskRemove,
}: PassportCardProps) {
  const { envelope } = entry;
  const [copied, copy] = useCopy();
  const [copyFailed, setCopyFailed] = useState(false);

  const share = async () => {
    setCopyFailed(false);
    const url = `${window.location.origin}/p/${encodeProofToken(envelope)}`;
    const ok = await copy(url);
    if (ok) onShare(envelope);
    else setCopyFailed(true);
  };

  const report = verifyState?.report;
  const passed = report ? report.checks.filter((check) => check.ok).length : 0;
  const total = report ? report.checks.length : 0;

  return (
    <div className="passport-card">
      <Link
        to={`/credential/${envelope.id}`}
        className="passport-card-main"
        aria-label={`Open credential ${envelope.id}`}
      >
        <CredentialCard envelope={envelope} />
      </Link>

      {report ? (
        <div className={`card-verdict ${report.valid ? "is-valid" : "is-invalid"}`} role="status">
          {report.valid ? (
            <CircleCheck size={15} aria-hidden="true" />
          ) : (
            <CircleX size={15} aria-hidden="true" />
          )}
          <span>
            {report.valid
              ? `${report.trustLabel} · ${passed}/${total} checks passed`
              : `${report.trustLabel} · ${total - passed} of ${total} checks failed`}
          </span>
          <Link to={`/credential/${envelope.id}`} className="card-verdict-link">
            Details
          </Link>
        </div>
      ) : verifyState?.error ? (
        <div className="card-verdict is-invalid" role="alert">
          <CircleX size={15} aria-hidden="true" />
          <span>{verifyState.error}</span>
        </div>
      ) : null}

      {copyFailed ? (
        <p className="copy-warning" role="alert">
          Clipboard access was blocked by the browser. Open the credential to copy its link.
        </p>
      ) : null}

      <div className="passport-card-actions">
        <button
          type="button"
          className="mini-btn"
          onClick={() => onVerify(envelope)}
          disabled={verifyState?.loading}
        >
          {verifyState?.loading ? (
            <LoaderCircle size={14} className="spin" aria-hidden="true" />
          ) : (
            <ShieldCheck size={14} aria-hidden="true" />
          )}
          {verifyState?.loading ? "Verifying…" : report ? "Verify again" : "Verify"}
        </button>
        <button type="button" className="mini-btn" onClick={share}>
          {copied ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Link2 size={14} aria-hidden="true" />
          )}
          {copied ? "Link copied" : "Share"}
        </button>
        <Link to={`/credential/${envelope.id}`} className="mini-btn">
          <FileJson size={14} aria-hidden="true" /> Details
        </Link>

        {confirmingRemove ? (
          <span className="confirm-inline">
            <button
              type="button"
              className="mini-btn is-danger"
              onClick={() => onRemove(envelope.id)}
            >
              Confirm remove
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={() => onAskRemove(null)}
            >
              Cancel
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="mini-btn is-quiet"
            onClick={() => onAskRemove(envelope.id)}
            aria-label={`Remove credential ${envelope.id}`}
          >
            <Trash2 size={14} aria-hidden="true" /> Remove
          </button>
        )}
      </div>
    </div>
  );
}

export function PassportPage() {
  useDocumentTitle("Your passport");
  const {
    state,
    addSampleCredentials,
    removeCredential,
    recordVerification,
    recordShare,
    importCredentials,
    resetPassport,
    exportPassport,
  } = usePassport();

  const [tab, setTab] = useState<Tab>("credentials");
  const [verifications, setVerifications] = useState<Record<string, VerifyState>>({});
  const [confirmingRemove, setConfirmingRemove] = useState<string | null>(null);
  const [samplesBusy, setSamplesBusy] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedAddress, copyAddress] = useCopy();

  const { identity, credentials, activity, stats } = state;
  const sourceCount = useMemo(
    () => new Set(credentials.map((entry) => entry.envelope.template)).size,
    [credentials],
  );
  const credentialIds = useMemo(
    () => new Set(credentials.map((entry) => entry.envelope.id)),
    [credentials],
  );

  const onVerify = async (envelope: ProofEnvelope) => {
    setVerifications((prev) => ({
      ...prev,
      [envelope.id]: { loading: true, report: prev[envelope.id]?.report },
    }));
    try {
      const report = await apiVerifyProof(envelope);
      setVerifications((prev) => ({
        ...prev,
        [envelope.id]: { loading: false, report },
      }));
      recordVerification(envelope, report.valid);
    } catch (error) {
      setVerifications((prev) => ({
        ...prev,
        [envelope.id]: { loading: false, error: describeError(error) },
      }));
    }
  };

  const onRemove = (id: string) => {
    removeCredential(id);
    setConfirmingRemove(null);
    setVerifications((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const onAddSamples = async () => {
    setSampleError(null);
    setSamplesBusy(true);
    try {
      await addSampleCredentials();
      setTab("credentials");
    } catch (error) {
      setSampleError(describeError(error));
    } finally {
      setSamplesBusy(false);
    }
  };

  const onExport = () => {
    const blob = new Blob([exportPassport()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `signet-passport-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const onImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setImportMessage(null);
    try {
      if (file.size > 1_500_000) {
        setImportMessage({ kind: "error", text: "That file is too large to be a Signet backup." });
        return;
      }
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        setImportMessage({ kind: "error", text: "That file isn't valid JSON." });
        return;
      }
      const result = importCredentials(parsed);
      if (result.error) {
        setImportMessage({ kind: "error", text: result.error });
        return;
      }
      const extras: string[] = [];
      if (result.duplicates > 0) extras.push(`${result.duplicates} already in your passport`);
      if (result.invalid > 0) extras.push(`${result.invalid} not valid proofs`);
      const suffix = extras.length > 0 ? ` (${extras.join(", ")} skipped)` : "";
      if (result.imported === 0) {
        setImportMessage({
          kind: "error",
          text: `Nothing new to import${extras.length > 0 ? ` — ${extras.join(", ")}` : ""}.`,
        });
      } else {
        setImportMessage({
          kind: "ok",
          text: `Imported ${result.imported} credential${result.imported === 1 ? "" : "s"}${suffix}.`,
        });
        setTab("credentials");
      }
    } catch {
      setImportMessage({ kind: "error", text: "Could not read that file." });
    }
  };

  const onReset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    resetPassport();
    setConfirmReset(false);
    setVerifications({});
    setConfirmingRemove(null);
    setImportMessage(null);
    setTab("credentials");
  };

  const empty = credentials.length === 0;

  return (
    <div className="page">
      <div className="container">
        <header className="page-head">
          <span className="eyebrow">Your passport</span>
          <h1 className="page-title">
            Everything you've proven, in one <em>private passport.</em>
          </h1>
          <p className="page-lead">
            Credentials live in this browser only. Verify them, share a link that reveals only
            what you chose, or export a backup whenever you like.
          </p>
        </header>

        <section className="panel identity-panel">
          <div className="identity-main">
            <IdentitySeal address={identity.address} size={104} />
            <div className="identity-info">
              <span className="eyebrow">Holder address</span>
              <div className="identity-address-row">
                <code className="identity-address">{identity.address}</code>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => copyAddress(identity.address)}
                  aria-label="Copy holder address"
                  title="Copy holder address"
                >
                  {copiedAddress ? <Check size={15} /> : <Copy size={15} />}
                </button>
              </div>
              <p>
                Generated in this browser on {formatDate(identity.createdAt)}. Signet stores no
                private key — this address only binds credentials to your passport.
              </p>
            </div>
          </div>
          <dl className="identity-stats">
            <div>
              <dt>Credentials</dt>
              <dd>{credentials.length}</dd>
            </div>
            <div>
              <dt>Sources</dt>
              <dd>{sourceCount}</dd>
            </div>
            <div>
              <dt>Verifications</dt>
              <dd>{stats.verifications}</dd>
            </div>
          </dl>
        </section>

        <div className="passport-tools">
          <button type="button" className="mini-btn" onClick={onExport}>
            <Download size={14} aria-hidden="true" /> Export backup
          </button>
          <button
            type="button"
            className="mini-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} aria-hidden="true" /> Import backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="visually-hidden"
            onChange={onImportFile}
            tabIndex={-1}
          />
          {confirmReset ? (
            <span className="confirm-inline">
              <span className="confirm-text">Clear all credentials and create a new holder address?</span>
              <button type="button" className="mini-btn is-danger" onClick={onReset}>
                Yes, reset passport
              </button>
              <button type="button" className="mini-btn" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="mini-btn is-quiet passport-reset"
              onClick={() => setConfirmReset(true)}
            >
              <RotateCcw size={14} aria-hidden="true" /> Reset passport
            </button>
          )}
          <span className="passport-tools-note">Backups are plain JSON files kept on your device.</span>
        </div>

        {importMessage ? (
          <div
            className={`inline-banner ${importMessage.kind === "ok" ? "is-ok" : "is-error"}`}
            role="status"
          >
            {importMessage.kind === "ok" ? (
              <CircleCheck size={16} aria-hidden="true" />
            ) : (
              <TriangleAlert size={16} aria-hidden="true" />
            )}
            <span>{importMessage.text}</span>
          </div>
        ) : null}

        <div className="tabs-row">
          <div className="tabs" role="tablist" aria-label="Passport views">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "credentials"}
              className={`tab ${tab === "credentials" ? "is-active" : ""}`}
              onClick={() => setTab("credentials")}
            >
              Credentials <span className="tab-count">{credentials.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "activity"}
              className={`tab ${tab === "activity" ? "is-active" : ""}`}
              onClick={() => setTab("activity")}
            >
              Activity <span className="tab-count">{activity.length}</span>
            </button>
          </div>
          <div className="tabs-actions">
            {!state.samplesLoaded && !empty ? (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onAddSamples}
                disabled={samplesBusy}
              >
                {samplesBusy ? (
                  <LoaderCircle size={15} className="spin" aria-hidden="true" />
                ) : (
                  <Sparkles size={15} aria-hidden="true" />
                )}
                Load samples
              </button>
            ) : null}
            <Link to="/mint" className="btn btn-seal btn-sm">
              <Plus size={15} aria-hidden="true" /> Mint credential
            </Link>
          </div>
        </div>

        {tab === "credentials" ? (
          empty ? (
            <section className="panel empty-state">
              <SealMark size={96} className="empty-seal" />
              <span className="eyebrow">Nothing sealed yet</span>
              <h2>Your passport is empty — for now.</h2>
              <p>
                Mint a credential from a public profile, or load three sample credentials to
                explore instantly. Samples cover X, GitHub and Hacker News and are signed by the
                local demo attestor.
              </p>
              <div className="empty-actions">
                <Link to="/mint" className="btn btn-seal btn-lg">
                  Mint your first credential
                </Link>
                <button
                  type="button"
                  className="btn btn-outline btn-lg"
                  onClick={onAddSamples}
                  disabled={samplesBusy}
                >
                  {samplesBusy ? (
                    <>
                      <LoaderCircle size={17} className="spin" aria-hidden="true" /> Sealing
                      samples…
                    </>
                  ) : (
                    <>
                      <Sparkles size={17} aria-hidden="true" /> Load sample credentials
                    </>
                  )}
                </button>
              </div>
              {sampleError ? (
                <p className="copy-warning" role="alert">
                  {sampleError}
                </p>
              ) : null}
              <div className="empty-templates">
                {Object.values(TEMPLATES).map((template) => (
                  <Link
                    key={template.slug}
                    to={`/mint/${template.slug}`}
                    className="empty-template-link"
                  >
                    <TemplateGlyph slug={template.slug} size="sm" /> {template.name}
                  </Link>
                ))}
              </div>
            </section>
          ) : (
            <div className="passport-grid">
              {credentials.map((entry) => (
                <PassportCard
                  key={entry.envelope.id}
                  entry={entry}
                  verifyState={verifications[entry.envelope.id]}
                  onVerify={onVerify}
                  onShare={recordShare}
                  onRemove={onRemove}
                  confirmingRemove={confirmingRemove === entry.envelope.id}
                  onAskRemove={setConfirmingRemove}
                />
              ))}
            </div>
          )
        ) : (
          <section className="panel activity-panel">
            <ol className="activity-list">
              {activity.map((event) => {
                const linked = event.credentialId && credentialIds.has(event.credentialId);
                return (
                  <li key={event.id} className={`activity-item activity-${event.type}`}>
                    <span className="activity-icon">
                      <ActivityIcon type={event.type} />
                    </span>
                    <div className="activity-body">
                      <div className="activity-head">
                        <strong>{event.title}</strong>
                        <time dateTime={new Date(event.timestamp).toISOString()} title={formatDateTime(event.timestamp)}>
                          {timeAgo(event.timestamp)}
                        </time>
                      </div>
                      <p>{event.detail}</p>
                      {linked && event.credentialId ? (
                        <Link to={`/credential/${event.credentialId}`} className="text-link text-link-sm">
                          Open credential
                        </Link>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
            {activity.length === 0 ? (
              <p className="activity-empty">No activity recorded yet.</p>
            ) : null}
          </section>
        )}
      </div>
    </div>
  );
}
