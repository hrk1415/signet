const DATE_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const DATE_TIME_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const MONTH_YEAR_FMT = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
});

export function formatDate(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return "—";
  return DATE_FMT.format(new Date(timestamp));
}

export function formatDateTime(timestamp: number): string {
  if (!Number.isFinite(timestamp)) return "—";
  return DATE_TIME_FMT.format(new Date(timestamp));
}

export function formatMonthYear(input: string | number): string {
  const time = typeof input === "number" ? input : Date.parse(input);
  if (!Number.isFinite(time)) return "—";
  return MONTH_YEAR_FMT.format(new Date(time));
}

export function timeAgo(timestamp: number, now = Date.now()): string {
  const diff = Math.max(0, now - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < 45_000) return "just now";
  if (diff < hour) return `${Math.round(diff / minute)} min ago`;
  if (diff < day) return `${Math.round(diff / hour)} hr ago`;
  if (diff < 7 * day) return `${Math.round(diff / day)} days ago`;
  return formatDate(timestamp);
}

export function daysUntil(timestamp: number, now = Date.now()): number {
  return Math.max(0, Math.ceil((timestamp - now) / (24 * 60 * 60 * 1000)));
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`);
}
