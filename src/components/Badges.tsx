import type { ReactNode } from "react";
import type { ProofMode } from "../lib/types";

export function ModeBadge({
  mode,
  className = "",
}: {
  mode: ProofMode;
  className?: string;
}) {
  const live = mode === "primus";
  return (
    <span
      className={`mode-chip ${live ? "is-live" : "is-demo"} ${className}`.trim()}
      title={
        live
          ? "Signed by the Primus zkTLS attestor network"
          : "Simulated locally by Signet's demo attestor"
      }
    >
      <span className="mode-dot" aria-hidden="true" />
      {live ? "Live Primus" : "Demo proof"}
    </span>
  );
}

export function TierPips({
  tier,
  count,
  tone = "ink",
}: {
  tier: number;
  count: number;
  tone?: "ink" | "gold";
}) {
  return (
    <span className={`pips pips-${tone}`} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span key={index} className={`pip ${index < tier ? "is-on" : ""}`} />
      ))}
    </span>
  );
}

export function Eyebrow({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <span className={`eyebrow ${className}`.trim()}>{children}</span>;
}
