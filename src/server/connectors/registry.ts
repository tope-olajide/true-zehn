import { asana } from "./asana";
import { confluence, jira } from "./atlassian";
import { notion } from "./notion";
import type { AppId, ProviderDef, ProviderId } from "./types";

/** Every connector the generic engine runs. Task 31 adds providers here. */
export const PROVIDERS: Record<ProviderId, ProviderDef> = { jira, confluence, asana, notion };
export const PROVIDER_IDS = Object.keys(PROVIDERS) as ProviderId[];
export const isProvider = (p: string): p is ProviderId => (PROVIDER_IDS as string[]).includes(p);

export const APPS: Record<AppId, { label: string; providers: ProviderId[] }> = {
  atlassian: { label: "Atlassian (Jira and Confluence)", providers: ["jira", "confluence"] },
  asana: { label: "Asana", providers: ["asana"] },
  notion: { label: "Notion", providers: ["notion"] },
};
export const APP_IDS = Object.keys(APPS) as AppId[];
export const isApp = (a: string): a is AppId => (APP_IDS as string[]).includes(a);
