import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { SealMark } from "../components/SealMark";
import { useDocumentTitle } from "../lib/hooks";

export function NotFoundPage() {
  useDocumentTitle("Page not found");

  return (
    <div className="page">
      <div className="container">
        <section className="panel missing-panel not-found-panel">
          <SealMark size={112} className="empty-seal" />
          <span className="eyebrow">404 · Misplaced stamp</span>
          <h1 className="page-title">
            This page isn't in the <em>ledger.</em>
          </h1>
          <p className="page-lead">
            The link may be old, mistyped, or belong to a credential that only lives in another
            browser. Try one of these instead:
          </p>
          <div className="empty-actions">
            <Link to="/" className="btn btn-seal btn-lg">
              <ArrowLeft size={16} aria-hidden="true" /> Back to home
            </Link>
            <Link to="/passport" className="btn btn-outline btn-lg">
              Open passport
            </Link>
            <Link to="/verify" className="btn btn-outline btn-lg">
              Verify a proof <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <div className="empty-templates">
            <Link to="/mint" className="empty-template-link">
              Mint a credential
            </Link>
            <Link to="/lab" className="empty-template-link">
              Tamper lab
            </Link>
            <Link to="/setup" className="empty-template-link">
              Setup &amp; live Primus
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
