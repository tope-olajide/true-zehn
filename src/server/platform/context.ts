export type DeployContext = "production" | "deploy-preview" | "branch-deploy" | "dev" | "unknown";

/**
 * Netlify gives each deploy a context. Blobs site-wide stores are shared by ALL contexts,
 * so every store name and every queued job carries this value (cost firewall rule 7).
 * Task 2 probes confirm which env var is visible at runtime in Next.js server code.
 */
export function getDeployContext(env: NodeJS.ProcessEnv = process.env): DeployContext {
  const raw =
    env.TRUEZEHN_CONTEXT ||
    env.CONTEXT ||
    (env.NETLIFY_DEV === "true" ? "dev" : undefined) ||
    env.TRUEZEHN_BUILD_CONTEXT ||
    undefined;
  switch (raw) {
    case "production":
    case "deploy-preview":
    case "branch-deploy":
    case "dev":
      return raw;
    default:
      return "unknown";
  }
}

/** Blob store names cannot contain "/" or ":" and are limited to 64 bytes. */
export function contextStoreName(base: string, context: DeployContext = getDeployContext()): string {
  const name = `${context}-${base}`.replace(/[/:]/g, "-");
  if (new TextEncoder().encode(name).length > 64) throw new Error(`Blob store name too long: ${name}`);
  return name;
}

export function isProduction(context: DeployContext = getDeployContext()): boolean {
  return context === "production";
}
