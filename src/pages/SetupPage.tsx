import {
  ArrowUpRight,
  Check,
  CircleAlert,
  Copy,
  ExternalLink,
  FileCode2,
  Globe,
  KeyRound,
  LoaderCircle,
  Puzzle,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Link } from "react-router-dom";
import { SealMark } from "../components/SealMark";
import { modeLabel } from "../lib/labels";
import { useStatus } from "../state/StatusContext";
import { PRIMUS_EXTENSION_ID, PRIMUS_EXTENSION_URL, shortAddress } from "../lib/crypto";
import { TEMPLATE_SLUGS, TEMPLATES } from "../lib/templates";
import { formatDateTime } from "../lib/format";
import { useCopy, useDocumentTitle } from "../lib/hooks";

const LINKS = [
  {
    href: "https://dev.primuslabs.xyz",
    title: "Primus Developer Hub",
    blurb: "Create an app, copy its appId and appSecret, and browse templates.",
  },
  {
    href: "https://docs.primuslabs.xyz",
    title: "Primus zkTLS docs",
    blurb: "Learn how zkTLS attestations, templates and the verifier work.",
  },
  {
    href: "https://www.npmjs.com/package/@primuslabs/zktls-js-sdk",
    title: "@primuslabs/zktls-js-sdk",
    blurb: "The official browser and Node SDK. Signet pins 0.3.16.",
  },
  {
    href: PRIMUS_EXTENSION_URL,
    title: "Primus extension",
    blurb: "Chrome, Edge and Brave extension that runs the zkTLS session with the source.",
  },
  {
    href: "https://primuslabs.xyz",
    title: "Primus Labs",
    blurb: "The team building the zkTLS attestation network behind live proofs.",
  },
];

const FLOW_STEPS = [
  {
    n: "01",
    icon: Puzzle,
    title: "Init the browser SDK",
    text: "The browser creates a PrimusZKTLS instance with the configured appId and environment. No secret is ever sent to the browser.",
  },
  {
    n: "02",
    icon: Server,
    title: "Build the attestation request",
    text: "generateRequestParams(templateId, recipient) describes what to attest and which passport address the proof is bound to.",
  },
  {
    n: "03",
    icon: KeyRound,
    title: "Sign on the Signet server",
    text: "The request is posted to POST /api/primus/sign. The server verifies the appId and template allowlist, then signs with PRIMUS_APP_SECRET.",
  },
  {
    n: "04",
    icon: Globe,
    title: "Attest through the extension",
    text: "startAttestation opens the data source, completes the zkTLS session, and returns a raw attestation signed by the Primus attestor.",
  },
  {
    n: "05",
    icon: ShieldCheck,
    title: "Seal & verify",
    text: "Signet decodes the attestation into an envelope, then POST /api/verify runs the official SDK verifyAttestation plus binding, freshness and claim checks.",
  },
];

const ENDPOINTS = [
  ["GET", "/api/status", "Server mode, appId, live templates and SDK info"],
  ["GET", "/api/demo/fetch/:template?handle=", "Fetches a public GitHub / HN profile (or simulates X) for demo mode"],
  ["POST", "/api/verify", "Runs all verification checks and returns a report"],
  ["POST", "/api/primus/sign", "Signs a Primus attestation request server-side (live mode only)"],
  ["GET", "/api/health", "Liveness probe"],
];

function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, copy] = useCopy();
  return (
    <div className="code-block">
      <div className="code-block-head">
        <span>{label ?? "shell"}</span>
        <button
          type="button"
          className="code-copy"
          onClick={() => void copy(code)}
          aria-label="Copy code"
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre tabIndex={0}>{code}</pre>
    </div>
  );
}

export function SetupPage() {
  useDocumentTitle("Setup & live Primus mode");
  const { status, loading, error, refresh } = useStatus();
  const configured = status?.configured === true;

  return (
    <div className="page">
      <div className="container">
        <header className="page-head">
          <span className="eyebrow">Setup</span>
          <h1 className="page-title">
            Runs in demo mode. Goes live with <em>Primus zkTLS.</em>
          </h1>
          <p className="page-lead">
            Signet works right now with no credentials. Add a Primus app to the server's{" "}
            <code>.env</code> and the same Mint flow switches from the local demo attestor to real
            zkTLS attestations verified by the official SDK.
          </p>
        </header>

        {/* ------------------------------------------------------------ Status */}
        <section className="panel setup-status">
          <div className="setup-status-head">
            <div className="setup-status-title">
              <span className={`setup-status-icon ${configured ? "is-live" : "is-demo"}`}>
                {configured ? (
                  <ShieldCheck size={24} aria-hidden="true" />
                ) : (
                  <Sparkles size={24} aria-hidden="true" />
                )}
              </span>
              <div>
                <span className="eyebrow">Server status</span>
                <h2>{configured ? "Live Primus mode is enabled" : "Running in demo mode"}</h2>
                <p>
                  {configured
                    ? "Mint a credential and choose Live Primus to run a real zkTLS attestation."
                    : "Every flow works: public GitHub and Hacker News data, selective disclosure, share links, verification and the tamper lab. Proofs are signed by the local demo attestor."}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-outline"
              onClick={refresh}
              disabled={loading}
            >
              {loading ? (
                <LoaderCircle size={16} className="spin" aria-hidden="true" />
              ) : (
                <RefreshCw size={16} aria-hidden="true" />
              )}
              Refresh status
            </button>
          </div>

          {error ? (
            <div className="alert alert-error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <div>
                <strong>The Signet server isn't answering</strong>
                <p>{error}</p>
                <p>
                  Start it from the project folder with <code>npm run dev</code> (development) or{" "}
                  <code>npm run build &amp;&amp; npm start</code> (production).
                </p>
              </div>
            </div>
          ) : null}

          {status ? (
            <>
              <dl className="setup-facts">
                <div>
                  <dt>Mode</dt>
                  <dd>
                    <span className={`mode-chip ${configured ? "is-live" : "is-demo"}`}>
                      <span className="mode-dot" aria-hidden="true" />
                      {configured ? "Live + demo" : "Demo only"}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>App ID</dt>
                  <dd>
                    <code>{configured && status.appId ? status.appId : "not set"}</code>
                  </dd>
                </div>
                <div>
                  <dt>Primus environment</dt>
                  <dd>{modeLabel(status.env)}</dd>
                </div>
                <div>
                  <dt>SDK version</dt>
                  <dd>
                    <code>@primuslabs/zktls-js-sdk {status.sdkVersion}</code>
                  </dd>
                </div>
                <div>
                  <dt>Server time</dt>
                  <dd>{formatDateTime(status.serverTime)}</dd>
                </div>
                <div>
                  <dt>Extension ID</dt>
                  <dd>
                    <code>{shortAddress(PRIMUS_EXTENSION_ID, 10, 6)}</code>
                  </dd>
                </div>
              </dl>

              <div className="setup-templates">
                <span className="eyebrow">Live templates on this server</span>
                <div className="setup-template-grid">
                  {TEMPLATE_SLUGS.map((slug) => {
                    const template = TEMPLATES[slug];
                    const id = status.templates[slug];
                    return (
                      <div
                        key={slug}
                        className={`setup-template ${id ? "is-live" : "is-off"}`}
                      >
                        <div className="setup-template-top">
                          <strong>{template.name}</strong>
                          <span className={`live-tag ${id ? "is-live" : ""}`}>
                            {id ? "Live ready" : "Demo only"}
                          </span>
                        </div>
                        <code>{id ?? "Add a template ID in .env"}</code>
                        {!id && status.configured && slug !== "x" ? (
                          <p>
                            Set <code>PRIMUS_TEMPLATE_{slug === "github" ? "GITHUB" : "HACKERNEWS"}</code>{" "}
                            to a template you created in Primus Developer Hub.
                          </p>
                        ) : null}
                        {!id && !status.configured ? (
                          <p>
                            {slug === "x"
                              ? "Primus' public X Account Ownership template is used automatically once the app is configured."
                              : "Optional live template — configure it after adding your app credentials."}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : null}
        </section>

        {/* ---------------------------------------------------- Setup in 4 steps */}
        <section className="section section-tight">
          <div className="setup-two-col">
            <div>
              <span className="eyebrow">Enable live mode</span>
              <h2 className="section-title section-title-sm">Four steps, one optional upgrade.</h2>
              <ol className="setup-steps">
                <li>
                  <span className="setup-step-num">1</span>
                  <div>
                    <strong>Create a Primus app</strong>
                    <p>
                      Sign in at{" "}
                      <a
                        href="https://dev.primuslabs.xyz"
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        dev.primuslabs.xyz <ExternalLink size={12} aria-hidden="true" />
                      </a>{" "}
                      and create an application. Copy its <code>appId</code> and{" "}
                      <code>appSecret</code>.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="setup-step-num">2</span>
                  <div>
                    <strong>Write the server's .env</strong>
                    <p>
                      Create <code>.env</code> in the project root (never commit it). The secret
                      stays on the server and is only used by <code>/api/primus/sign</code>.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="setup-step-num">3</span>
                  <div>
                    <strong>Pick templates</strong>
                    <p>
                      X works with Primus' public <em>X Account Ownership</em> template out of the
                      box. For GitHub and Hacker News, create templates in Developer Hub, read
                      their response fields, and map them in{" "}
                      <code>src/lib/proofs.ts → parsePrimusRaw</code> if your field names differ.
                    </p>
                  </div>
                </li>
                <li>
                  <span className="setup-step-num">4</span>
                  <div>
                    <strong>Restart and install the extension</strong>
                    <p>
                      Restart the server, open Mint → Live Primus, and complete the attestation in
                      the Primus extension tab. The verifier will confirm the attestor with the
                      official SDK.
                    </p>
                  </div>
                </li>
              </ol>
            </div>

            <div className="setup-code-col">
              <CodeBlock
                label=".env"
                code={`PRIMUS_APP_ID=your-app-id
PRIMUS_APP_SECRET=your-app-secret
PRIMUS_ENV=production

# Optional custom templates (X defaults to the public one)
# PRIMUS_TEMPLATE_GITHUB=
# PRIMUS_TEMPLATE_HACKERNEWS=

PORT=8787`}
              />
              <CodeBlock
                label="shell"
                code={`# development: API on :8787 + Vite on :5173
npm run dev

# production: build the UI and serve it from Express
npm run build
npm start`}
              />
              <CodeBlock
                label=".env.example"
                code={`cp .env.example .env   # macOS / Linux
Copy-Item .env.example .env   # Windows PowerShell`}
              />
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------- Live pipeline */}
        <section className="section section-tight">
          <div className="section-head">
            <div>
              <span className="eyebrow">Under the hood</span>
              <h2 className="section-title">What happens during a live attestation.</h2>
            </div>
            <p className="section-lead">
              The same five stages appear as a live pipeline on the Mint page while the proof is
              being created.
            </p>
          </div>
          <ol className="live-flow">
            {FLOW_STEPS.map((step) => {
              const Icon = step.icon;
              return (
                <li key={step.n} className="live-flow-step">
                  <div className="live-flow-top">
                    <span className="live-flow-icon">
                      <Icon size={19} aria-hidden="true" />
                    </span>
                    <span className="live-flow-num">{step.n}</span>
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* --------------------------------------------------------- Architecture */}
        <section className="section section-tight">
          <div className="panel setup-arch">
            <div>
              <span className="eyebrow">Project shape</span>
              <h2 className="panel-title">A small, auditable codebase.</h2>
              <p className="panel-lead">
                One verification engine is shared by the server, the tests and the demo
                simulator. The browser only calls the API; the verification logic and the app
                secret stay on the server.
              </p>
              <ul className="tick-list tick-list-ink">
                <li>
                  <Check size={15} aria-hidden="true" />
                  <code>src/lib/proofs.ts</code> — envelope format, demo signing, Primus decoding,
                  verification, tamper helpers, share tokens
                </li>
                <li>
                  <Check size={15} aria-hidden="true" />
                  <code>src/lib/livePrimus.ts</code> — browser SDK flow with friendly error hints
                </li>
                <li>
                  <Check size={15} aria-hidden="true" />
                  <code>server/index.ts</code> — API, live request signing, static hosting
                </li>
                <li>
                  <Check size={15} aria-hidden="true" />
                  <code>server/demo.ts</code> — public GitHub / Hacker News fetchers with caching
                </li>
                <li>
                  <Check size={15} aria-hidden="true" />
                  <code>tests/</code> — demo proofs, tamper cases, share tokens, live parsing, demo
                  server logic
                </li>
              </ul>
            </div>

            <div>
              <span className="eyebrow">API endpoints</span>
              <div className="endpoint-table" role="table" aria-label="API endpoints">
                {ENDPOINTS.map(([method, route, purpose]) => (
                  <div key={route} className="endpoint-row" role="row">
                    <span className={`endpoint-method is-${method.toLowerCase()}`}>{method}</span>
                    <div>
                      <code>{route}</code>
                      <p>{purpose}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------------------- FAQ */}
        <section className="section section-tight">
          <div className="section-head">
            <div>
              <span className="eyebrow">Good to know</span>
              <h2 className="section-title">Questions people ask first.</h2>
            </div>
          </div>
          <div className="faq-grid">
            <details className="faq-item" open>
              <summary>Is a demo proof a real zkTLS proof?</summary>
              <p>
                No — and Signet says so everywhere. Demo proofs are signed with EIP-191 by a
                publicly known local key so that sealing, sharing, verification and tamper
                detection behave exactly like the real thing. They prove the pipeline works and
                are clearly labelled “Demo proof”. Only live Primus attestations are verified
                against the Primus attestor network.
              </p>
            </details>
            <details className="faq-item">
              <summary>Where does profile data go?</summary>
              <p>
                During minting, the Signet server reads public profile data (GitHub REST API,
                Hacker News Firebase API, or Primus for live attestations). The raw snapshot is
                never stored: only a keccak256 digest of it goes into the credential. Your
                passport lives in this browser's localStorage. Share links carry only the
                credential JSON, which contains only the claims you chose to reveal.
              </p>
            </details>
            <details className="faq-item">
              <summary>What happens to claims I hide?</summary>
              <p>
                The tier is computed from the full profile first. Then hidden claims are removed
                before the credential is built, so they never enter the signature, the stored
                credential, the share link or its token. The tier still travels, which is the
                point: verifiers learn your rank without the exact numbers.
              </p>
            </details>
            <details className="faq-item">
              <summary>Why is only X live-ready by default?</summary>
              <p>
                Primus publishes a public X Account Ownership template, so it works immediately
                with any configured app. GitHub and Hacker News need templates created in Primus
                Developer Hub (their response fields depend on the endpoint you attest). Set{" "}
                <code>PRIMUS_TEMPLATE_GITHUB</code> or <code>PRIMUS_TEMPLATE_HACKERNEWS</code>{" "}
                when you have them.
              </p>
            </details>
            <details className="faq-item">
              <summary>Why did a live attestation fail?</summary>
              <p>
                The usual causes are a missing or disabled Primus extension, not being signed in
                to the source when the extension tab opens, a previous attestation still running
                in the same tab, or an app secret / quota problem in Primus Developer Hub. Each
                SDK error is translated into a hint in the Mint page, and Demo mode is always one
                click away.
              </p>
            </details>
            <details className="faq-item">
              <summary>Can I back up or move my passport?</summary>
              <p>
                Yes. Passport → Export backup downloads a JSON file with your holder address,
                credentials and activity. Import backup merges credentials by proof ID, skipping
                any you already have. Reset passport creates a new holder identity and clears
                everything in this browser.
              </p>
            </details>
          </div>
        </section>

        {/* -------------------------------------------------------------- Links */}
        <section className="section section-tight">
          <div className="section-head">
            <div>
              <span className="eyebrow">Primus resources</span>
              <h2 className="section-title">Built on open infrastructure.</h2>
            </div>
          </div>
          <div className="resource-grid">
            {LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noreferrer noopener"
                className="resource-card"
              >
                <div className="resource-card-top">
                  <FileCode2 size={18} aria-hidden="true" />
                  <ArrowUpRight size={16} aria-hidden="true" />
                </div>
                <strong>{link.title}</strong>
                <p>{link.blurb}</p>
              </a>
            ))}
          </div>
        </section>

        {/* ----------------------------------------------------------- Closing */}
        <section className="cta-panel cta-panel-compact">
          <SealMark size={78} className="cta-seal" />
          <div className="cta-copy">
            <h2>Ready to see it work?</h2>
            <p>
              Demo mode needs nothing more than the server you're running now. Mint a credential,
              share its link, or head to the tamper lab and break it.
            </p>
          </div>
          <div className="cta-actions">
            <Link to="/mint" className="btn btn-seal btn-lg">
              Mint a credential
            </Link>
            <Link to="/lab" className="btn btn-outline btn-lg">
              Open tamper lab
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
