export const PRIMUS_ENV_LABEL: Record<"production" | "development", string> = {
  production: "Production",
  development: "Development",
};

export function modeLabel(env: "production" | "development"): string {
  return PRIMUS_ENV_LABEL[env];
}
