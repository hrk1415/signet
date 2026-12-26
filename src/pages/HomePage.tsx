import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  EyeOff,
  FlaskConical,
  Lock,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { SealMark } from "../components/SealMark";
import { TemplateGlyph } from "../components/TemplateGlyph";
import { useStatus } from "../state/StatusContext";
import { usePassport } from "../state/PassportContext";
import { useDocumentTitle } from "../lib/hooks";
import { TEMPLATES, TEMPLATE_SLUGS } from "../lib/templates";
import { shortAddress } from "../lib/crypto";
import type { TemplateSlug } from "../lib/types";

function TemplateCard({ slug }: { slug: TemplateSlug }) {
  const template = TEMPLATES[slug];
  const { status } = useStatus();
  const liveId = status?.templates[slug] ?? null;

  return (
    <article className={`template-card template-card-${slug}`}>
      <div className="template-card-top">
        <span className="template-index">{template.index}</span>
        <TemplateGlyph slug={slug} size="md" />
      </div>
      <p className="template-kicker">{template.kicker}</p>
      <h3 className="template-name">{template.name}</h3>
      <p className="template-tagline">{template.tagline}</p>

      <ul className="template-claims" aria-label="Claims in this template">
        {template.claims.map((spec) => (
          <li key={spec.key} className={spec.primary ? "is-primary" : ""}>
            {spec.label}
            {!spec.primary ? <span className="optional-tag">optional</span> : null}
          </li>
        ))}
      </ul>

      <div className="template-source">
        <span className="source-dot" aria-hidden="true" />
        <code>{template.sourceLabel}</code>
      </div>

      <div className="template-card-foot">
        <Link to={`/mint/${slug}`} className="text-link">
          Mint {template.credentialTitle} <ArrowRight size={15} aria-hidden="true" />
        </Link>
        <span className={`live-tag ${liveId ? "is-live" : ""}`}>
          {liveId ? "Live template ready" : "Demo ready"}
        </span>
      </div>
    </article>
  );
}

export function HomePage() {
  useDocumentTitle("Private proof passport for the open web");
  const { status } = useStatus();
  const { state } = usePassport();
  const credentialCount = state.credentials.length;

  return (
    <div className="home">
      {/* ---------------------------------------------------------------- Hero */}
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="hero-eyebrow">
              <span className="hero-eyebrow-rule" aria-hidden="true" />
              Proof passport for the open web
            </p>
            <h1 className="hero-title">
              Your internet reputation, <em>without the oversharing.</em>
            </h1>
            <p className="hero-lead">
              Signet turns your public X, GitHub and Hacker News accounts into portable,
              tamper-evident credentials. Reveal the claims you choose, keep the rest to
              yourself — and let anyone verify what remains.
            </p>
            <div className="hero-cta">
              <Link to="/passport" className="btn btn-seal btn-lg">
                {credentialCount > 0 ? "Open your passport" : "Start your passport"}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link to="/mint" className="btn btn-outline btn-lg">
                Mint a credential
              </Link>
            </div>
            <ul className="hero-meta">
              <li>
                <Check size={14} aria-hidden="true" /> Works instantly in demo mode
              </li>
              <li>
                <Check size={14} aria-hidden="true" /> Live Primus zkTLS attestations when
                configured
              </li>
              <li>
                <Check size={14} aria-hidden="true" /> No password ever leaves your session
              </li>
            </ul>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="hero-stage">
              <div className="hero-orbit hero-orbit-a" />
              <div className="hero-orbit hero-orbit-b" />
              <SealMark size={330} spin className="hero-seal" />

              <div className="hero-ticket hero-ticket-gh">
                <div className="hero-ticket-top">
                  <span>
                    <span className="hero-ticket-mark">◆</span> SIGNET · PROOF PASSPORT
                  </span>
                  <span className="hero-ticket-mode">Demo proof</span>
                </div>
                <p className="hero-ticket-kicker">Builder / GitHub Builder</p>
                <p className="hero-ticket-name">@torvalds</p>
                <div className="hero-ticket-tier">
                  <span className="hero-ticket-pips">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  Fellow · Tier 4/4
                </div>
                <div className="hero-ticket-chips">
                  <span>Age 15.3 yrs</span>
                  <span className="is-muted">2 claims kept private</span>
                </div>
              </div>

              <div className="hero-ticket hero-ticket-x">
                <div className="hero-ticket-top">
                  <span>
                    <span className="hero-ticket-mark">◆</span> SIGNET · PROOF PASSPORT
                  </span>
                  <span className="hero-ticket-mode">Demo proof</span>
                </div>
                <p className="hero-ticket-kicker">Identity / X Account Ownership</p>
                <p className="hero-ticket-name">@primus_labs</p>
                <div className="hero-ticket-tier">
                  <span className="hero-ticket-pips is-one">
                    <i />
                  </span>
                  Verified Handle
                </div>
              </div>

              <div className="hero-stamp">
                <SealMark size={86} />
                <span>
                  Verified
                  <em>tamper-evident</em>
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ Templates */}
      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">Pick your source</span>
              <h2 className="section-title">Three reputations, one passport.</h2>
            </div>
            <p className="section-lead">
              Every template reads a public profile, computes a tier before anything is
              hidden, and seals the claims you decide to reveal.
            </p>
          </div>
          <div className="template-grid">
            {TEMPLATE_SLUGS.map((slug) => (
              <TemplateCard key={slug} slug={slug} />
            ))}
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------- Selective reveal */}
      <section className="section section-tint">
        <div className="container reveal-grid">
          <div className="reveal-copy">
            <span className="eyebrow">Privacy is the feature</span>
            <h2 className="section-title">
              Show the rank.
              <br />
              <em>Hide the numbers.</em>
            </h2>
            <p className="section-lead">
              Most reputation checks demand your exact follower count or karma. Signet
              computes your tier from the full profile first, then lets you drop the raw
              figures before the credential is signed.
            </p>
            <ul className="feature-list">
              <li>
                <span className="feature-icon">
                  <EyeOff size={16} aria-hidden="true" />
                </span>
                <div>
                  <strong>You choose every optional claim.</strong>
                  <p>Hidden claims never enter the credential, the share link or the QR-sized token.</p>
                </div>
              </li>
              <li>
                <span className="feature-icon">
                  <Lock size={16} aria-hidden="true" />
                </span>
                <div>
                  <strong>What is signed cannot be edited.</strong>
                  <p>The attestor signs every field; verification recomputes the tier and rejects drift.</p>
                </div>
              </li>
              <li>
                <span className="feature-icon">
                  <ShieldCheck size={16} aria-hidden="true" />
                </span>
                <div>
                  <strong>Anyone can check the result.</strong>
                  <p>Share a link. The verifier sees the revealed claims, the tier and the verdict — nothing else.</p>
                </div>
              </li>
            </ul>
            <Link to="/mint/github" className="text-link text-link-lg">
              Try selective disclosure on GitHub <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>

          <div className="reveal-demo" aria-hidden="true">
            <div className="reveal-panel reveal-raw">
              <span className="reveal-label">What GitHub returns</span>
              <p className="reveal-name">torvalds</p>
              <dl>
                <div>
                  <dt>Followers</dt>
                  <dd>254,900</dd>
                </div>
                <div>
                  <dt>Public repos</dt>
                  <dd>12</dd>
                </div>
                <div>
                  <dt>Account age</dt>
                  <dd>15.3 yrs</dd>
                </div>
                <div>
                  <dt>Joined</dt>
                  <dd>Sep 2011</dd>
                </div>
              </dl>
            </div>

            <div className="reveal-arrow" aria-hidden="true">
              <span>seal</span>
              <ArrowRight size={20} />
            </div>

            <div className="reveal-panel reveal-sealed">
              <div className="reveal-sealed-top">
                <span>
                  <span className="hero-ticket-mark">◆</span> SIGNET · PROOF PASSPORT
                </span>
                <span className="hero-ticket-mode">Demo proof</span>
              </div>
              <p className="reveal-kicker">Builder / GitHub Builder</p>
              <p className="reveal-sealed-name">GitHub Builder</p>
              <p className="reveal-handle">@torvalds</p>
              <div className="reveal-tier">
                <span className="hero-ticket-pips">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                <strong>Fellow</strong>
                <span>Tier 4/4</span>
              </div>
              <div className="reveal-chips">
                <span>
                  <small>Account age</small> 15.3 yrs
                </span>
              </div>
              <p className="reveal-hidden">
                <Lock size={12} /> 2 claims kept private: Followers, Public repos
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- How it works */}
      <section className="section">
        <div className="container">
          <div className="section-head section-head-center">
            <div>
              <span className="eyebrow">How it works</span>
              <h2 className="section-title">From public profile to sealed claim.</h2>
            </div>
          </div>
          <ol className="steps">
            <li className="step">
              <span className="step-num">01</span>
              <span className="step-icon">
                <ScanSearch size={22} aria-hidden="true" />
              </span>
              <h3>Prove</h3>
              <p>
                Signet reads a real public profile — or, in live mode, the Primus extension
                completes a zkTLS session with the source and an attestor signs the response.
              </p>
              <span className="step-foot">GitHub · Hacker News · X</span>
            </li>
            <li className="step">
              <span className="step-num">02</span>
              <span className="step-icon">
                <EyeOff size={22} aria-hidden="true" />
              </span>
              <h3>Disclose</h3>
              <p>
                Your tier is computed from the full data. Then toggle off any optional claim
                you'd rather not carry. What you hide is gone before signing.
              </p>
              <span className="step-foot">Tier preserved · Numbers optional</span>
            </li>
            <li className="step">
              <span className="step-num">03</span>
              <span className="step-icon">
                <ShieldCheck size={22} aria-hidden="true" />
              </span>
              <h3>Verify</h3>
              <p>
                Share a portable link or paste the proof JSON. Signet checks the attestor
                signature, template allowlist, data binding, freshness and claim limits.
              </p>
              <span className="step-foot">Signature · Binding · Freshness · Claims</span>
            </li>
          </ol>
        </div>
      </section>

      {/* ---------------------------------------------------------- Demo vs live */}
      <section className="section">
        <div className="container">
          <div className="section-head">
            <div>
              <span className="eyebrow">Two ways to run it</span>
              <h2 className="section-title">Start in demo. Go live with Primus.</h2>
            </div>
            <p className="section-lead">
              Demo mode needs no credentials and works out of the box. Live mode swaps the
              simulator for real Primus zkTLS attestations signed by the official network.
            </p>
          </div>

          <div className="mode-grid">
            <article className="mode-panel mode-panel-demo">
              <div className="mode-panel-head">
                <span className="mode-panel-tag is-demo">Demo mode · always on</span>
                <Sparkles size={20} aria-hidden="true" />
              </div>
              <h3>Try every flow right now</h3>
              <p>
                GitHub and Hacker News credentials are built from live public API data. X is
                simulated because its API needs authentication. Sealing, sharing, verification
                and the tamper lab all run for real — against a local demo attestor key.
              </p>
              <ul className="tick-list">
                <li>
                  <Check size={15} aria-hidden="true" /> Real public data for GitHub &amp; HN
                </li>
                <li>
                  <Check size={15} aria-hidden="true" /> Real EIP-191 signatures &amp; tamper detection
                </li>
                <li>
                  <Check size={15} aria-hidden="true" /> No credentials, accounts or extension needed
                </li>
              </ul>
              <p className="mode-panel-note">
                Honest limit: demo proofs are local simulations and carry no real-world trust.
              </p>
              <div className="mode-panel-foot">
                <Link to="/mint" className="btn btn-ink">
                  Mint in demo mode <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </article>

            <article className="mode-panel mode-panel-live">
              <div className="mode-panel-head">
                <span className={`mode-panel-tag ${status?.configured ? "is-live" : "is-setup"}`}>
                  {status?.configured ? "Live Primus · enabled" : "Live Primus · optional"}
                </span>
                <ShieldCheck size={20} aria-hidden="true" />
              </div>
              <h3>
                {status?.configured
                  ? "This server is ready for live attestations"
                  : "Bring your own Primus app"}
              </h3>
              <p>
                {status?.configured
                  ? `App ${status.appId ? shortAddress(status.appId, 10, 4) : ""} is configured on the server. Open Mint, switch to Live Primus, and the browser SDK will run a real attestation through the Primus extension.`
                  : "Add a Primus appId and appSecret to the server's .env file. Signet keeps the secret server-side, signs attestation requests, and verifies proofs with the official Primus SDK."}
              </p>
              <ul className="tick-list">
                <li>
                  <Check size={15} aria-hidden="true" /> Official @primuslabs/zktls-js-sdk 0.3.16
                </li>
                <li>
                  <Check size={15} aria-hidden="true" /> Server-side request signing — secret never in the browser
                </li>
                <li>
                  <Check size={15} aria-hidden="true" /> Public X Account Ownership template built in
                </li>
              </ul>
              <p className="mode-panel-note">
                Live proofs are verified with the SDK's attestor recovery and bound to your passport address.
              </p>
              <div className="mode-panel-foot">
                <Link to="/setup" className="btn btn-outline">
                  {status?.configured ? "View live setup" : "Setup live mode"}{" "}
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- Tamper */}
      <section className="section tamper-band">
        <div className="container tamper-band-inner">
          <div>
            <span className="eyebrow eyebrow-light">Tamper lab</span>
            <h2 className="section-title section-title-light">Trust isn't a badge. It's a test.</h2>
            <p>
              Inflate a handle, redirect the recipient or stretch the expiry date. Then watch
              verification catch it, check by check. Every credential you mint can be put
              through the lab.
            </p>
          </div>
          <Link to="/lab" className="btn btn-cream btn-lg">
            <FlaskConical size={18} aria-hidden="true" /> Open the tamper lab
          </Link>
        </div>
      </section>

      {/* --------------------------------------------------------------- Final */}
      <section className="section">
        <div className="container">
          <div className="cta-panel">
            <SealMark size={92} className="cta-seal" />
            <div className="cta-copy">
              <h2>Start your proof passport.</h2>
              <p>
                Your holder address is created in this browser. No sign-up, no email, no
                wallet connection. Mint a credential in under a minute.
              </p>
            </div>
            <div className="cta-actions">
              <Link to="/mint" className="btn btn-seal btn-lg">
                Mint a credential <ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link to="/verify" className="btn btn-outline btn-lg">
                Verify a proof
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
