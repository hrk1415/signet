import { Check, CircleCheck, CircleX, X } from "lucide-react";
import type { VerificationReport } from "../lib/types";
import {
  TEMPLATES,
  formatClaimValue,
  getPrimaryClaimKey,
  levelCount,
  revealedClaimSpecs,
} from "../lib/templates";
import { ModeBadge, TierPips } from "./Badges";

interface VerifyReportViewProps {
  report: VerificationReport;
  className?: string;
  /** Optional original report; newly failing checks are marked as "Caught". */
  baseline?: VerificationReport | null;
}

/** Full verification report: verdict, per-policy checks and disclosed claims. */
export function VerifyReportView({ report, className = "", baseline = null }: VerifyReportViewProps) {
  const template = report.template ? TEMPLATES[report.template] : null;
  const claims = report.claims;
  const level = report.level;
  const revealed =
    template && claims
      ? revealedClaimSpecs(template.slug, claims).filter((spec) => !spec.primary)
      : [];
  const primarySpec =
    template && claims ? template.claims.find((spec) => spec.key === getPrimaryClaimKey(template.slug)) : null;

  return (
    <section
      className={`report ${report.valid ? "is-valid" : "is-invalid"} ${className}`.trim()}
      aria-live="polite"
    >
      <header className="report-head">
        <div className="report-icon" aria-hidden="true">
          {report.valid ? <CircleCheck size={30} /> : <CircleX size={30} />}
        </div>
        <div className="report-headtext">
          <span className="eyebrow">Verification report</span>
          <h3>{report.trustLabel}</h3>
          <p>{report.trustNote}</p>
        </div>
        {report.mode !== "unknown" ? <ModeBadge mode={report.mode} /> : null}
      </header>

      <ul className="report-checks" aria-label="Verification checks">
        {report.checks.map((check) => {
          const baseCheck = baseline?.checks.find((item) => item.id === check.id);
          const caught = baseCheck?.ok === true && !check.ok;
          return (
            <li
              key={check.id}
              className={`report-check ${check.ok ? "is-ok" : "is-fail"} ${caught ? "is-caught" : ""}`.trim()}
            >
              <span className="report-check-icon" aria-hidden="true">
                {check.ok ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}
              </span>
              <div className="report-check-text">
                <strong>{check.label}</strong>
                <p>{check.detail}</p>
              </div>
              <span className={`report-check-status ${caught ? "is-caught" : ""}`.trim()}>
                {caught ? "Caught" : check.ok ? "Pass" : "Fail"}
              </span>
            </li>
          );
        })}
      </ul>

      {template && claims && level ? (
        <div className="report-claims">
          <div className="report-claims-head">
            <span className="eyebrow">
              {report.valid ? "What this proof reveals" : "Claims in the submitted proof (unverified)"}
            </span>
            <span className="report-tier">
              <TierPips tier={level.tier} count={levelCount(template.slug)} />
              {level.label}
            </span>
          </div>
          <dl className="report-claim-list">
            {primarySpec ? (
              <div className="report-claim">
                <dt>{primarySpec.label}</dt>
                <dd>{formatClaimValue(primarySpec, claims[primarySpec.key])}</dd>
              </div>
            ) : null}
            {revealed.map((spec) => (
              <div key={spec.key} className="report-claim">
                <dt>{spec.label}</dt>
                <dd>{formatClaimValue(spec, claims[spec.key])}</dd>
              </div>
            ))}
          </dl>
          {report.mode === "primus" ? (
            <p className="report-claim-note">
              Live proofs also carry the raw Primus attestation this envelope was decoded from.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
