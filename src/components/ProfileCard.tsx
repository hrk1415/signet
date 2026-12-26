import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { DemoProfile } from "../lib/types";

function initialsFor(name: string): string {
  const cleaned = name.replace(/^@/, "").replace(/[^A-Za-z0-9 ]/g, " ").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function ProfileAvatar({ profile }: { profile: DemoProfile }) {
  const [failed, setFailed] = useState(false);
  const name = profile.displayName ?? "Profile";

  useEffect(() => {
    setFailed(false);
  }, [profile.avatarUrl]);

  if (profile.avatarUrl && !failed) {
    return (
      <img
        className="profile-avatar"
        src={profile.avatarUrl}
        alt=""
        width={64}
        height={64}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span className="profile-avatar profile-avatar-fallback" aria-hidden="true">
      {initialsFor(name)}
    </span>
  );
}

export function ProfileCard({ profile }: { profile: DemoProfile }) {
  const name = profile.displayName ?? "Public profile";
  return (
    <div className="profile-card">
      <div className="profile-head">
        <ProfileAvatar profile={profile} />
        <div className="profile-names">
          <h3>{name}</h3>
          {profile.profileUrl ? (
            <a
              className="profile-link"
              href={profile.profileUrl}
              target="_blank"
              rel="noreferrer noopener"
            >
              View public profile <ExternalLink size={12} aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>
      {profile.bio ? <p className="profile-bio">{profile.bio}</p> : null}
      {profile.meta && profile.meta.length > 0 ? (
        <dl className="profile-meta">
          {profile.meta.map((item) => (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {profile.note ? <p className="profile-note">{profile.note}</p> : null}
    </div>
  );
}
