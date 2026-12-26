import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  Eye,
  EyeOff,
  ExternalLink,
  Link2,
  LoaderCircle,
  Lock,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { CredentialCard } from "../components/CredentialCard";
import { IdentitySeal } from "../components/IdentitySeal";
import { ProfileCard } from "../components/ProfileCard";
import { SealMark } from "../components/SealMark";
import { TemplateGlyph } from "../components/TemplateGlyph";
import { TierPips } from "../components/Badges";
import { VerifyReportView } from "../components/VerifyReportView";
import { useStatus } from "../state/StatusContext";
import { usePassport } from "../state/PassportContext";
import {
  ApiError,
  apiFetchDemoProfile,
  describeError,
} from "../lib/api";
import {
  LivePrimusError,
  mintLivePrimusProof,
  type LiveStage,
} from "../lib/livePrimus";
import { createDemoProof, encodeProofToken } from "../lib/proofs";
import {
  TEMPLATES,
  TEMPLATE_SLUGS,
  computeLevel,
  formatClaimValue,
  getPrimaryClaimKey,
  hiddenClaimSpecs,
  isTemplateSlug,
  levelCount,
  revealedClaimSpecs,
} from "../lib/templates";
import { PRIMUS_EXTENSION_URL, shortAddress } from "../lib/crypto";
import { formatDateTime, pluralize } from "../lib/format";
import { useCopy, useDocumentTitle } from "../lib/hooks";
import type {
  DemoFetchResult,
  ProofEnvelope,
  TemplateDef,
  TemplateSlug,
} from "../lib/types";

type Mode = "demo" | "live";

const LIVE_STAGES: Array<{ id: LiveStage; label: string }> = [
  { id: "init", label: "Connect to the Primus extension" },
  { id: "sign", label: "Get the request signed by the Signet server" },
  { id: "attest", label: "Complete the zkTLS attestation in the Primus tab" },
  { id: "verify", label: "Verify the attestation and seal it" },
];

function Stepper({ current }: { current: 1 | 2 | 3 }) {
  const steps = ["Source", "Review & disclose", "Sealed"];
  return (
    <ol className="stepper" aria-label="Progress">
      {steps.map((label, index) => {
        const n = index + 1;
        const state = n < current ? "done" : n === current ? "active" : "todo";
        return (
          <li key={label} className={`stepper-item is-${state}`} aria-current={n === current ? "step" : undefined}>
            <span className="stepper-num">{n < current ? <Check size={12} strokeWidth={3} /> : n}</span>
            <span className="stepper-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function PickerCard({ slug }: { slug: TemplateSlug }) {
  const template = TEMPLATES[slug];
  const { status } = useStatus();
  const liveId = status?.templates[slug] ?? null;
  return (
    <Link to={`/mint/${slug}`} className={`picker-card picker-card-${slug}`}>
      <div className="picker-card-head">
        <TemplateGlyph slug={slug} size="lg" />
        <span className="template-index">{template.index}</span>
      </div>
      <span className="template-kicker">{template.kicker}</span>
      <h3>{template.name}</h3>
      <p>{template.tagline}</p>
      <div className="picker-card-foot">
        <span className="picker-claims">
          {template.claims.length} claim{template.claims.length === 1 ? "" : "s"}
          {template.optionalKeys.length > 0 ? ` · ${template.optionalKeys.length} optional` : ""}
        </span>
        <span className={`live-tag ${liveId ? "is-live" : ""}`}>
          {liveId ? "Live ready" : "Demo ready"}
        </span>
      </div>
      <span className="picker-go">
        Start <ArrowRight size={15} aria-hidden="true" />
      </span>
    </Link>
  );
}

function SourcePicker() {
  return (
    <div className="page">
      <div className="container">
        <header className="page-head">
          <span className="eyebrow">Mint a credential</span>
          <h1 className="page-title">
            Choose what you want to <em>prove.</em>
          </h1>
          <p className="page-lead">
            Pick a source. Signet reads its public profile, computes your tier, and lets you
            decide which claims travel in the signed credential.
          </p>
        </header>
        <div className="picker-grid">
          {TEMPLATE_SLUGS.map((slug) => (
            <PickerCard key={slug} slug={slug} />
          ))}
        </div>
        <div className="inline-note">
          <ShieldCheck size={16} aria-hidden="true" />
          <p>
            Demo mode works right away. Live Primus attestations unlock when the server has an
            appId and appSecret — <Link to="/setup">see Setup</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Source step                                                                 */
/* -------------------------------------------------------------------------- */

interface SourceStepProps {
  slug: TemplateSlug;
  template: TemplateDef;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  handle: string;
  onHandleChange: (value: string) => void;
  onDemoFetch: (event: FormEvent) => void;
  onLiveStart: () => void;
  busy: "fetch" | "seal" | "live" | null;
  error: string | null;
  liveError: LivePrimusError | null;
}

function SourceStep({
  slug,
  template,
  mode,
  onModeChange,
  handle,
  onHandleChange,
  onDemoFetch,
  onLiveStart,
  busy,
  error,
  liveError,
  liveStage,
}: SourceStepProps & { liveStage: { stage: LiveStage; message: string } | null }) {
  const { status, loading: statusLoading } = useStatus();
  const { state } = usePassport();
  const liveTemplateId = status?.configured ? status.templates[slug] : null;
  const liveAvailable = Boolean(liveTemplateId);
  const liveDisabledReason = !status
    ? statusLoading
      ? "Checking the Signet server…"
      : "The Signet server is unreachable."
    : !status.configured
      ? "The server has no Primus credentials yet."
      : `No live template is configured for ${template.name}.`;

  const liveStageIndex = liveStage
    ? LIVE_STAGES.findIndex((item) => item.id === liveStage.stage)
    : -1;

  return (
    <div className="mint-grid">
      <section className="panel mint-form-panel">
        <div className="seg" role="tablist" aria-label="Attestation mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "demo"}
            className={`seg-btn ${mode === "demo" ? "is-active" : ""}`}
            onClick={() => onModeChange("demo")}
            disabled={busy !== null}
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>
              <strong>Demo mode</strong>
              <small>No setup · full flow</small>
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "live"}
            className={`seg-btn ${mode === "live" ? "is-active" : ""}`}
            onClick={() => onModeChange("live")}
            disabled={!liveAvailable || busy !== null}
            title={liveAvailable ? "Run a real Primus zkTLS attestation" : liveDisabledReason}
          >
            {liveAvailable ? (
              <ShieldCheck size={15} aria-hidden="true" />
            ) : (
              <Lock size={15} aria-hidden="true" />
            )}
            <span>
              <strong>Live Primus</strong>
              <small>{liveAvailable ? "Real zkTLS attestation" : "Needs server setup"}</small>
            </span>
          </button>
        </div>

        {mode === "live" && !liveAvailable ? (
          <div className="inline-note inline-note-tight">
            <Lock size={15} aria-hidden="true" />
            <p>
              {liveDisabledReason}{" "}
              {!statusLoading ? <Link to="/setup">Open the setup guide</Link> : null}
            </p>
          </div>
        ) : null}

        {mode === "demo" ? (
          <form className="mint-form" onSubmit={onDemoFetch} noValidate>
            <div className="field">
              <label htmlFor="handle-input" className="field-label">
                {template.handleLabel}
                <span className="field-tag">public profile</span>
              </label>
              <div className="input-wrap">
                <span className="input-prefix">{template.handlePrefix}</span>
                <input
                  id="handle-input"
                  className="input"
                  type="text"
                  value={handle}
                  onChange={(event) => onHandleChange(event.target.value)}
                  placeholder={template.handlePlaceholder}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  maxLength={64}
                  disabled={busy !== null}
                  aria-invalid={error ? true : undefined}
                  aria-describedby="handle-help"
                />
              </div>
              <p id="handle-help" className="field-help">
                {template.handleHelp}
              </p>
              <div className="sample-row">
                <span>Try</span>
                {template.sampleHandles.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    className="sample-chip"
                    onClick={() => onHandleChange(sample)}
                    disabled={busy !== null}
                  >
                    {template.handlePrefix}
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            {error ? (
              <div className="alert alert-error" role="alert">
                <TriangleAlert size={17} aria-hidden="true" />
                <div>
                  <strong>Couldn't read that profile</strong>
                  <p>{error}</p>
                </div>
              </div>
            ) : null}

            <button type="submit" className="btn btn-seal btn-lg btn-block" disabled={busy !== null}>
              {busy === "fetch" ? (
                <>
                  <LoaderCircle size={18} className="spin" aria-hidden="true" /> Reading public
                  profile…
                </>
              ) : slug === "x" ? (
                <>
                  Preview demo identity <ArrowRight size={18} aria-hidden="true" />
                </>
              ) : (
                <>
                  <ScanSearch size={18} aria-hidden="true" /> Read public profile
                </>
              )}
            </button>

            {slug === "x" ? (
              <p className="form-footnote">
                Demo mode simulates the X claim from the handle you type — X's API requires
                authentication. Use Live Primus for a real X attestation.
              </p>
            ) : (
              <p className="form-footnote">
                Fetched server-side from <code>{template.sourceLabel}</code>. No login or token
                is used, and only the public profile snapshot is read.
              </p>
            )}
          </form>
        ) : (
          <div className="live-panel">
            <div className="live-facts">
              <div>
                <span>Primus app</span>
                <strong>{status?.appId ? shortAddress(status.appId, 10, 4) : "—"}</strong>
              </div>
              <div>
                <span>Template</span>
                <strong className="mono-break">{liveTemplateId ?? "—"}</strong>
              </div>
              <div>
                <span>Environment</span>
                <strong>{status?.env ?? "production"}</strong>
              </div>
              <div>
                <span>Bound recipient</span>
                <strong>{shortAddress(state.identity.address)}</strong>
              </div>
            </div>

            <ul className="checklist">
              <li>
                <span className="checklist-mark">
                  <Check size={13} strokeWidth={3} aria-hidden="true" />
                </span>
                <div>
                  <strong>Install the Primus extension</strong>
                  <p>
                    Required in Chrome, Edge or Brave.{" "}
                    <a href={PRIMUS_EXTENSION_URL} target="_blank" rel="noreferrer noopener">
                      Get it from the Chrome Web Store <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </p>
                </div>
              </li>
              <li>
                <span className="checklist-mark">
                  <Check size={13} strokeWidth={3} aria-hidden="true" />
                </span>
                <div>
                  <strong>Be signed in to the real source</strong>
                  <p>
                    The extension opens the data source in a new tab. Sign in there as you
                    normally would — Signet never sees your password.
                  </p>
                </div>
              </li>
              <li>
                <span className="checklist-mark">
                  <Check size={13} strokeWidth={3} aria-hidden="true" />
                </span>
                <div>
                  <strong>Let the attestor seal it to your passport</strong>
                  <p>
                    The Signet server signs the request with its app secret, Primus produces the
                    attestation, and the official SDK verifies the attestor's signature.
                  </p>
                </div>
              </li>
            </ul>

            {busy === "live" && liveStage ? (
              <ol className="live-pipeline" aria-live="polite">
                {LIVE_STAGES.map((item, index) => {
                  const stateName =
                    index < liveStageIndex ? "done" : index === liveStageIndex ? "active" : "todo";
                  return (
                    <li key={item.id} className={`pipeline-step is-${stateName}`}>
                      <span className="pipeline-dot">
                        {stateName === "done" ? (
                          <Check size={12} strokeWidth={3} aria-hidden="true" />
                        ) : stateName === "active" ? (
                          <LoaderCircle size={14} className="spin" aria-hidden="true" />
                        ) : null}
                      </span>
                      <span>{item.label}</span>
                    </li>
                  );
                })}
              </ol>
            ) : null}

            {busy === "live" && liveStage ? (
              <p className="live-message">
                <ShieldCheck size={15} aria-hidden="true" /> {liveStage.message}
              </p>
            ) : null}

            {liveError ? (
              <div className="alert alert-error" role="alert">
                <TriangleAlert size={17} aria-hidden="true" />
                <div>
                  <strong>{liveError.message}</strong>
                  {liveError.hint ? <p>{liveError.hint}</p> : null}
                  {liveError.code ? <p className="alert-code">SDK code {liveError.code}</p> : null}
                </div>
              </div>
            ) : null}

            {liveError?.report ? <VerifyReportView report={liveError.report} /> : null}

            <div className="live-actions">
              <button
                type="button"
                className="btn btn-seal btn-lg"
                onClick={onLiveStart}
                disabled={busy !== null || !liveAvailable}
              >
                {busy === "live" ? (
                  <>
                    <LoaderCircle size={18} className="spin" aria-hidden="true" /> Waiting for
                    Primus…
                  </>
                ) : (
                  <>
                    <ShieldCheck size={18} aria-hidden="true" /> Start live attestation
                  </>
                )}
              </button>
              {liveError ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => onModeChange("demo")}
                  disabled={busy !== null}
                >
                  Switch to demo mode
                </button>
              ) : null}
            </div>
            <p className="form-footnote">
              During attestation the extension opens a tab on the data source. Keep this page
              open; the proof usually arrives within seconds.
            </p>
          </div>
        )}
      </section>

      <aside className="mint-side">
        <div className="side-card">
          <span className="eyebrow">This credential</span>
          <h3>{template.name}</h3>
          <ul className="side-claims">
            {template.claims.map((spec) => (
              <li key={spec.key}>
                <div>
                  <strong>{spec.label}</strong>
                  <p>{spec.hint}</p>
                </div>
                <span className={`side-tag ${spec.primary ? "is-primary" : ""}`}>
                  {spec.primary ? "Always shown" : "You choose"}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="side-card side-card-holder">
          <span className="eyebrow">Sealed to</span>
          <div className="holder-row">
            <IdentitySeal address={state.identity.address} size={54} />
            <div>
              <strong>Your passport</strong>
              <code>{shortAddress(state.identity.address, 8, 6)}</code>
            </div>
          </div>
          <p>
            The credential is bound to this local holder address. It lives in this browser until
            you share a proof link.
          </p>
        </div>

        <div className="side-card side-card-quiet">
          <span className="eyebrow">Source endpoint</span>
          <code className="side-url">{template.sourceLabel}</code>
          <p>{template.description}</p>
        </div>
      </aside>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Review step                                                                 */
/* -------------------------------------------------------------------------- */

interface ReviewStepProps {
  slug: TemplateSlug;
  template: TemplateDef;
  fetched: DemoFetchResult;
  revealKeys: string[];
  onToggleKey: (key: string) => void;
  onSeal: () => void;
  onBack: () => void;
  busy: "fetch" | "seal" | "live" | null;
  error: string | null;
}

function ReviewStep({
  slug,
  template,
  fetched,
  revealKeys,
  onToggleKey,
  onSeal,
  onBack,
  busy,
  error,
}: ReviewStepProps) {
  const level = useMemo(() => computeLevel(slug, fetched.fullClaims), [slug, fetched.fullClaims]);
  const totalPips = levelCount(slug);
  const primaryKey = getPrimaryClaimKey(slug);

  const visible = template.claims.map((spec) => {
    const optional = !spec.primary;
    const revealed = spec.primary || revealKeys.includes(spec.key);
    return { spec, optional, revealed };
  });
  const revealedCount = visible.filter((item) => item.revealed).length;
  const hiddenCount = visible.length - revealedCount;
  const hiddenLabels = visible
    .filter((item) => !item.revealed)
    .map((item) => item.spec.label);

  return (
    <div className="review-grid">
      <div className="review-left">
        <section className="panel">
          <span className="eyebrow">Public profile snapshot</span>
          <div className="review-profile">
            <ProfileCard profile={fetched.profile} />
          </div>
          <dl className="source-facts">
            <div>
              <dt>Source</dt>
              <dd>
                <code>{fetched.source.label}</code>
              </dd>
            </div>
            <div>
              <dt>Request</dt>
              <dd>
                <code>{fetched.source.url}</code>
              </dd>
            </div>
            <div>
              <dt>Read at</dt>
              <dd>{formatDateTime(fetched.fetchedAt)}</dd>
            </div>
            <div>
              <dt>Evidence</dt>
              <dd>
                The snapshot is hashed into the credential's evidence digest. The raw snapshot is
                never stored.
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <div className="review-right">
        <section className="panel">
          <span className="eyebrow">Shape your disclosure</span>
          <h2 className="panel-title">What should this credential reveal?</h2>
          <p className="panel-lead">
            Your primary identity claim is always shown. Everything else is your call — hidden
            claims are dropped before the credential is signed.
          </p>

          <ul className="claim-toggles">
            {visible.map(({ spec, optional, revealed }) => (
              <li key={spec.key} className={`claim-toggle ${revealed ? "is-on" : "is-off"}`}>
                <div className="claim-toggle-info">
                  <strong>
                    {spec.label}
                    {spec.key === primaryKey ? <span className="lock-tag">Required</span> : null}
                  </strong>
                  <p>{spec.hint}</p>
                </div>
                <div className="claim-toggle-value">
                  {revealed ? (
                    <span className="claim-value">
                      {formatClaimValue(spec, fetched.fullClaims[spec.key])}
                    </span>
                  ) : (
                    <span className="claim-hidden">
                      <EyeOff size={14} aria-hidden="true" /> Kept private
                    </span>
                  )}
                </div>
                {optional ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={revealed}
                    aria-label={`Reveal ${spec.label}`}
                    className={`switch ${revealed ? "is-on" : ""}`}
                    onClick={() => onToggleKey(spec.key)}
                    disabled={busy !== null}
                  >
                    <span className="switch-thumb" />
                    {revealed ? <Eye size={13} aria-hidden="true" /> : <EyeOff size={13} aria-hidden="true" />}
                  </button>
                ) : (
                  <span className="switch-spacer" aria-hidden="true">
                    <Lock size={14} />
                  </span>
                )}
              </li>
            ))}
          </ul>

          <div className="tier-preview">
            <div className="tier-preview-main">
              <span className="eyebrow">Your tier</span>
              <div className="tier-preview-row">
                <TierPips tier={level.tier} count={totalPips} />
                <strong>{level.label}</strong>
                <span>
                  Tier {level.tier}/{totalPips}
                </span>
              </div>
            </div>
            <p>
              Computed from the full profile before hiding anything. Verifiers always see this
              rank — never the numbers you kept private.
            </p>
          </div>

          {error ? (
            <div className="alert alert-error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <div>
                <strong>Couldn't seal this credential</strong>
                <p>{error}</p>
              </div>
            </div>
          ) : null}

          <div className="seal-bar">
            <div className="seal-bar-summary">
              <strong>
                {revealedCount} of {visible.length} {pluralize(visible.length, "claim")} revealed
              </strong>
              <span>
                {hiddenCount === 0
                  ? "Nothing hidden — the full profile travels."
                  : `${hiddenCount} kept private: ${hiddenLabels.join(", ")}.`}
              </span>
            </div>
            <div className="seal-bar-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={onBack}
                disabled={busy !== null}
              >
                <ArrowLeft size={16} aria-hidden="true" /> Change source
              </button>
              <button
                type="button"
                className="btn btn-seal btn-lg"
                onClick={onSeal}
                disabled={busy !== null}
              >
                {busy === "seal" ? (
                  <>
                    <LoaderCircle size={18} className="spin" aria-hidden="true" /> Stamping your
                    credential…
                  </>
                ) : (
                  <>
                    <SealMark size={18} /> Seal credential
                  </>
                )}
              </button>
            </div>
          </div>
          <p className="form-footnote">
            Demo mode signs with a publicly known local demo key. It exercises the full
            verification pipeline but is not a real Primus zkTLS proof.
          </p>
        </section>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Sealed step                                                                 */
/* -------------------------------------------------------------------------- */

function SealedStep({
  envelope,
  onMintAnother,
}: {
  envelope: ProofEnvelope;
  onMintAnother: () => void;
}) {
  const { recordShare } = usePassport();
  const [copied, copy] = useCopy(2600);
  const [copyFailed, setCopyFailed] = useState(false);
  const template = TEMPLATES[envelope.template];
  const token = useMemo(() => encodeProofToken(envelope), [envelope]);
  const shareUrl = `${window.location.origin}/p/${token}`;
  const verifyUrl = `/verify?proof=${token}`;

  const revealed = revealedClaimSpecs(envelope.template, envelope.claims);
  const hidden = hiddenClaimSpecs(envelope.template, envelope.claims);

  const onCopy = async () => {
    setCopyFailed(false);
    const ok = await copy(shareUrl);
    if (ok) recordShare(envelope);
    else setCopyFailed(true);
  };

  return (
    <div className="sealed">
      <div className="sealed-hero">
        <div className="sealed-stamp">
          <SealMark size={132} className="seal-stamp-in" title="Credential sealed" />
        </div>
        <span className="eyebrow">Credential sealed</span>
        <h1 className="sealed-title">
          {envelope.mode === "primus" ? "Attested by the network." : "Freshly stamped."}
        </h1>
        <p className="sealed-lead">
          {envelope.mode === "primus"
            ? "Primus zkTLS produced a live attestation and the official SDK confirmed the attestor's signature. It now lives in your passport."
            : "The local demo attestor signed your credential. It now lives in your passport, ready to share or verify."}
        </p>
      </div>

      <div className="sealed-grid">
        <div className="sealed-card-wrap">
          <CredentialCard envelope={envelope} ribbon="valid" />
          <div className="sealed-actions">
            <Link to="/passport" className="btn btn-seal btn-lg">
              Open passport <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <button type="button" className="btn btn-outline btn-lg" onClick={onCopy}>
              {copied ? (
                <>
                  <Check size={17} aria-hidden="true" /> Link copied
                </>
              ) : (
                <>
                  <Link2 size={17} aria-hidden="true" /> Copy share link
                </>
              )}
            </button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={onMintAnother}>
              Mint another
            </button>
          </div>
          {copyFailed ? (
            <p className="copy-warning" role="alert">
              Clipboard access was blocked. Open the credential from your passport and copy the
              link from there.
            </p>
          ) : null}
          <p className="sealed-verify-link">
            Want to see it pass?{" "}
            <Link to={verifyUrl} className="text-link">
              Verify this proof in the verifier <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </p>
        </div>

        <aside className="sealed-summary panel">
          <span className="eyebrow">What travels in the link</span>
          <h2 className="panel-title">{template.credentialTitle}</h2>
          <p className="sealed-summary-handle">
            Issued to <code>{shortAddress(envelope.recipient, 8, 6)}</code>
          </p>

          <dl className="report-claim-list sealed-claims">
            {revealed.map((spec) => (
              <div key={spec.key} className="report-claim">
                <dt>{spec.label}</dt>
                <dd>{formatClaimValue(spec, envelope.claims[spec.key])}</dd>
              </div>
            ))}
            <div className="report-claim">
              <dt>Tier</dt>
              <dd>
                {envelope.level.label} · {envelope.level.tier}/{levelCount(envelope.template)}
              </dd>
            </div>
          </dl>

          <div className={`sealed-behind ${hidden.length === 0 ? "is-empty" : ""}`}>
            <Lock size={15} aria-hidden="true" />
            <div>
              <strong>
                {hidden.length === 0
                  ? "Nothing is hidden"
                  : `${hidden.length} ${pluralize(hidden.length, "claim")} stay behind`}
              </strong>
              <p>
                {hidden.length === 0
                  ? "Every claim in this template is part of the signed credential."
                  : `${hidden.map((spec) => spec.label).join(", ")} are not present in the proof, the share link or its token.`}
              </p>
            </div>
          </div>

          <div className="sealed-meta">
            <div>
              <span>Proof id</span>
              <code>{envelope.id}</code>
            </div>
            <div>
              <span>Mode</span>
              <strong>{envelope.mode === "primus" ? "Live Primus zkTLS" : "Local demo attestor"}</strong>
            </div>
            <div>
              <span>Expires</span>
              <strong>{new Date(envelope.expiresAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}</strong>
            </div>
          </div>

          <p className="sealed-note">
            {envelope.mode === "primus"
              ? "Live proofs carry the raw Primus attestation alongside these normalized claims. The recipient is bound in the signed attestation."
              : "Demo proofs are local simulations. Anyone can also create one with the public demo key — they demonstrate the pipeline, not real-world identity."}
          </p>
        </aside>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                        */
/* -------------------------------------------------------------------------- */

export function MintPage() {
  const params = useParams();
  const navigate = useNavigate();
  const slug: TemplateSlug | null = isTemplateSlug(params.slug) ? params.slug : null;
  const template = slug ? TEMPLATES[slug] : null;

  useDocumentTitle(template ? `Mint ${template.credentialTitle}` : "Mint a credential");
  const { state, issueCredential } = usePassport();
  const { status } = useStatus();

  const [mode, setMode] = useState<Mode>("demo");
  const [handle, setHandle] = useState("");
  const [fetched, setFetched] = useState<DemoFetchResult | null>(null);
  const [revealKeys, setRevealKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState<"fetch" | "seal" | "live" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<LivePrimusError | null>(null);
  const [liveStage, setLiveStage] = useState<{ stage: LiveStage; message: string } | null>(null);
  const [sealed, setSealed] = useState<ProofEnvelope | null>(null);

  // Reset the flow whenever the chosen template changes.
  useEffect(() => {
    setMode("demo");
    setHandle("");
    setFetched(null);
    setRevealKeys([]);
    setBusy(null);
    setError(null);
    setLiveError(null);
    setLiveStage(null);
    setSealed(null);
  }, [slug]);

  const onModeChange = (next: Mode) => {
    setMode(next);
    setError(null);
    setLiveError(null);
  };

  const onDemoFetch = async (event: FormEvent) => {
    event.preventDefault();
    if (!slug || !template || busy) return;
    const normalized = template.normalizeHandle(handle);
    setHandle(normalized);
    const invalid = template.validateHandle(normalized);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setBusy("fetch");
    try {
      const result = await apiFetchDemoProfile(slug, normalized);
      setFetched(result);
      setRevealKeys(
        result.optionalKeys.filter((key) => result.claims[key] !== undefined),
      );
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const onLiveStart = async () => {
    if (!slug || !template || !status || busy) return;
    setLiveError(null);
    setLiveStage({ stage: "init", message: "Connecting to the Primus extension…" });
    setBusy("live");
    try {
      const proof = await mintLivePrimusProof({
        status,
        template: slug,
        recipient: state.identity.address,
        onStage: (stage, message) => setLiveStage({ stage, message }),
      });
      issueCredential(proof);
      setSealed(proof);
      window.scrollTo({ top: 0 });
    } catch (err) {
      if (err instanceof LivePrimusError) {
        setLiveError(err);
      } else if (err instanceof ApiError) {
        setLiveError(new LivePrimusError(err.message, "verify"));
      } else {
        setLiveError(new LivePrimusError(describeError(err), "init"));
      }
    } finally {
      setBusy(null);
      setLiveStage(null);
    }
  };

  const onToggleKey = (key: string) => {
    setRevealKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const onSeal = async () => {
    if (!slug || !fetched || !template || busy) return;
    setBusy("seal");
    setError(null);
    try {
      const proof = await createDemoProof(state.identity.address, {
        template: slug,
        fullClaims: fetched.fullClaims,
        revealKeys: template.optionalKeys.filter((key) => revealKeys.includes(key)),
        source: fetched.source,
        snapshot: fetched.snapshot,
      });
      const added = issueCredential(proof);
      if (!added) {
        setError("This credential is already in your passport.");
      }
      setSealed(proof);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(null);
    }
  };

  const onBackToSource = () => {
    setFetched(null);
    setError(null);
  };

  const onMintAnother = () => {
    setSealed(null);
    setFetched(null);
    setRevealKeys([]);
    setHandle("");
    setError(null);
    setLiveError(null);
    setMode("demo");
    window.scrollTo({ top: 0 });
  };

  const onPickSlug = (next: TemplateSlug) => {
    navigate(`/mint/${next}`);
  };

  if (!slug || !template) return <SourcePicker />;

  if (sealed) {
    return (
      <div className="page">
        <div className="container">
          <Stepper current={3} />
          <SealedStep envelope={sealed} onMintAnother={onMintAnother} />
        </div>
      </div>
    );
  }

  const step: 1 | 2 = fetched ? 2 : 1;

  return (
    <div className="page">
      <div className="container">
        <div className="mint-topline">
          <Link to="/mint" className="text-link text-link-muted">
            <ArrowLeft size={15} aria-hidden="true" /> All sources
          </Link>
          <Stepper current={step} />
        </div>

        <header className="page-head page-head-mint">
          <div className="mint-heading">
            <TemplateGlyph slug={slug} size="lg" />
            <div>
              <span className="eyebrow">
                {template.index} · {template.kicker} template
              </span>
              <h1 className="page-title">
                {step === 1 ? (
                  <>
                    Mint your <em>{template.credentialTitle}.</em>
                  </>
                ) : (
                  <>
                    Choose what you <em>disclose.</em>
                  </>
                )}
              </h1>
              <p className="page-lead">{template.tagline}</p>
            </div>
          </div>
          {step === 1 ? (
            <div className="mode-picker-inline" role="group" aria-label="Choose a template">
              {TEMPLATE_SLUGS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`mode-picker-btn ${item === slug ? "is-active" : ""}`}
                  onClick={() => onPickSlug(item)}
                  disabled={busy !== null}
                >
                  {TEMPLATES[item].kicker}
                </button>
              ))}
            </div>
          ) : null}
        </header>

        {step === 1 ? (
          <SourceStep
            slug={slug}
            template={template}
            mode={mode}
            onModeChange={onModeChange}
            handle={handle}
            onHandleChange={(value) => {
              setHandle(value);
              if (error) setError(null);
            }}
            onDemoFetch={onDemoFetch}
            onLiveStart={onLiveStart}
            busy={busy}
            error={error}
            liveError={liveError}
            liveStage={liveStage}
          />
        ) : fetched ? (
          <ReviewStep
            slug={slug}
            template={template}
            fetched={fetched}
            revealKeys={revealKeys}
            onToggleKey={onToggleKey}
            onSeal={onSeal}
            onBack={onBackToSource}
            busy={busy}
            error={error}
          />
        ) : null}
      </div>
    </div>
  );
}
