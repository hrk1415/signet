import { Lock } from "lucide-react";
import type { ProofEnvelope } from "../lib/types";
import {
  TEMPLATES,
  formatClaimValue,
  getPrimaryClaimKey,
  hiddenClaimSpecs,
  levelCount,
  revealedClaimSpecs,
} from "../lib/templates";
import { formatDate } from "../lib/format";
import { shortAddress } from "../lib/crypto";
import { SealMark } from "./SealMark";
import { ModeBadge, TierPips } from "./Badges";

interface CredentialCardProps {
  envelope: ProofEnvelope;
  className?: string;
  ribbon?: "valid" | "invalid" | null;
}

/**
 * The passport ticket: a dark, engraved credential showing only the claims the
 * holder chose to reveal (plus the tier, computed before anything was hidden).
 */
export function CredentialCard({ envelope, className = "", ribbon = null }: CredentialCardProps) {
  const template = TEMPLATES[envelope.template];
  const primaryKey = getPrimaryClaimKey(envelope.template);
  const primarySpec = template.claims.find((spec) => spec.key === primaryKey)!;
  const primaryValue = formatClaimValue(primarySpec, envelope.claims[primaryKey]);
  const revealed = revealedClaimSpecs(envelope.template, envelope.claims).filter(
    (spec) => !spec.primary,
  );
  const hidden = hiddenClaimSpecs(envelope.template, envelope.claims);
  const totalPips = levelCount(envelope.template);

  return (
    <article
      className={`cred ${ribbon ? `cred-has-ribbon cred-${ribbon}` : ""} ${className}`.trim()}
      aria-label={`${template.credentialTitle} credential ${envelope.id}`}
    >
      <SealMark size={230} className="cred-watermark" />
      <header className="cred-top">
        <span className="cred-brand">
          <span className="cred-brand-diamond" aria-hidden="true" />
          SIGNET <span className="cred-brand-sep">·</span> PROOF PASSPORT
        </span>
        <ModeBadge mode={envelope.mode} />
      </header>

      <div className="cred-body">
        <p className="cred-kicker">
          {template.kicker} <span aria-hidden="true">/</span> {template.name}
        </p>
        <h3 className="cred-title">{template.credentialTitle}</h3>
        <p className="cred-handle">{primaryValue}</p>

        <div className="cred-tier">
          <TierPips tier={envelope.level.tier} count={totalPips} tone="gold" />
          <span className="cred-tier-label">{envelope.level.label}</span>
          <span className="cred-tier-num">
            Tier {envelope.level.tier}/{totalPips}
          </span>
        </div>

        {revealed.length > 0 ? (
          <ul className="cred-claims" aria-label="Revealed claims">
            {revealed.map((spec) => (
              <li key={spec.key} className="cred-claim">
                <span className="cred-claim-label">{spec.label}</span>
                <span className="cred-claim-value">
                  {formatClaimValue(spec, envelope.claims[spec.key])}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {hidden.length > 0 ? (
          <p className="cred-hidden">
            <Lock size={12} aria-hidden="true" />
            {hidden.length} claim{hidden.length === 1 ? "" : "s"} kept private:{" "}
            {hidden.map((spec) => spec.label).join(", ")}
          </p>
        ) : null}
      </div>

      <footer className="cred-foot">
        <span className="cred-id">{envelope.id}</span>
        <span className="cred-meta">Valid until {formatDate(envelope.expiresAt)}</span>
        <span className="cred-meta cred-attestor">
          {envelope.mode === "primus" ? "Attestor" : "Simulator"}{" "}
          {shortAddress(envelope.attestor)}
        </span>
      </footer>

      {ribbon ? (
        <span className={`cred-ribbon cred-ribbon-${ribbon}`}>
          {ribbon === "valid" ? "Verified" : "Rejected"}
        </span>
      ) : null}
    </article>
  );
}
