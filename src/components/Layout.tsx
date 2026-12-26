import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { SealMark } from "./SealMark";
import { useStatus } from "../state/StatusContext";
import { usePassport } from "../state/PassportContext";

const NAV_ITEMS = [
  { to: "/mint", label: "Mint" },
  { to: "/passport", label: "Passport", count: true },
  { to: "/verify", label: "Verify" },
  { to: "/lab", label: "Tamper lab" },
  { to: "/setup", label: "Setup" },
] as const;

function ServerModeChip() {
  const { status, loading } = useStatus();

  let tone = "is-pending";
  let label = "Connecting…";
  let hint = "Checking the Signet server";
  if (status) {
    if (status.configured) {
      tone = "is-live";
      label = "Live Primus ready";
      hint = "The server has Primus credentials. Live zkTLS is available in Mint.";
    } else {
      tone = "is-demo";
      label = "Demo mode";
      hint = "The server runs in demo mode. Add Primus credentials in Setup to enable live zkTLS.";
    }
  } else if (!loading) {
    tone = "is-offline";
    label = "Server offline";
    hint = "The Signet server is unreachable. Start it with npm run dev.";
  }

  return (
    <Link to="/setup" className={`server-pill ${tone}`} title={hint}>
      <span className="server-dot" aria-hidden="true" />
      {label}
    </Link>
  );
}

export function Layout() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const { state } = usePassport();
  const credentialCount = state.credentials.length;

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [location.pathname]);

  return (
    <div className={`site ${menuOpen ? "menu-open" : ""}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand" aria-label="Signet home">
            <SealMark size={42} className="brand-mark" />
            <span className="brand-text">
              <span className="brand-name">Signet</span>
              <span className="brand-sub">Private proof passport</span>
            </span>
          </Link>

          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="primary-nav"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <div id="primary-nav" className={`nav-links ${menuOpen ? "is-open" : ""}`}>
            <nav className="main-nav" aria-label="Primary">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => `nav-link ${isActive ? "is-active" : ""}`}
                >
                  {item.label}
                  {"count" in item ? (
                    <span className="nav-count" aria-label={`${credentialCount} credentials`}>
                      {credentialCount}
                    </span>
                  ) : null}
                </NavLink>
              ))}
            </nav>
            <ServerModeChip />
          </div>
        </div>
      </header>

      <main id="main" className="site-main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <Link to="/" className="brand brand-footer" aria-label="Signet home">
              <SealMark size={46} className="brand-mark" />
              <span className="brand-text">
                <span className="brand-name">Signet</span>
                <span className="brand-sub">Private proof passport</span>
              </span>
            </Link>
            <p>
              Turn the public web into portable, privacy-preserving credentials. Prove the
              claim, keep the data.
            </p>
          </div>

          <div className="footer-col">
            <h3>Passport</h3>
            <ul>
              <li>
                <Link to="/mint">Mint a credential</Link>
              </li>
              <li>
                <Link to="/passport">Your passport</Link>
              </li>
              <li>
                <Link to="/verify">Verify a proof</Link>
              </li>
              <li>
                <Link to="/lab">Tamper lab</Link>
              </li>
              <li>
                <Link to="/setup">Server &amp; Primus setup</Link>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h3>Primus zkTLS</h3>
            <ul>
              <li>
                <a href="https://primuslabs.xyz" target="_blank" rel="noreferrer noopener">
                  Primus Labs <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </li>
              <li>
                <a href="https://docs.primuslabs.xyz" target="_blank" rel="noreferrer noopener">
                  Documentation <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </li>
              <li>
                <a href="https://dev.primuslabs.xyz" target="_blank" rel="noreferrer noopener">
                  Developer Hub <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </li>
              <li>
                <a
                  href="https://www.npmjs.com/package/@primuslabs/zktls-js-sdk"
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  Browser SDK <ArrowUpRight size={13} aria-hidden="true" />
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="container footer-bottom">
          <p>
            © 2026 Signet · an independent demonstration built on Primus zkTLS. Demo proofs are
            local simulations signed by a public demo key and carry no real-world trust.
          </p>
          <p>
            Developer: <strong>Hasinur</strong> · X:{" "}
            <a href="https://x.com/hasinur1995" target="_blank" rel="noreferrer noopener">
              @hasinur1995
            </a>{" "}
            · GitHub:{" "}
            <a href="https://github.com/hrk1415" target="_blank" rel="noreferrer noopener">
              github.com/hrk1415
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
