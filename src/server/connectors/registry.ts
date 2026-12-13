import { asana } from "./asana";
import { confluence, jira } from "./atlassian";
import { azureDevops, bitbucket, bugsnag, gitlab, googleCalendar, monday, outlookCalendar, shortcut, trello, zoom } from "./more";
import { notion } from "./notion";
import type { AppId, ProviderDef, ProviderId } from "./types";

/** Every connector the generic engine runs, in the order the Integrations page shows them. */
export const PROVIDERS: Record<ProviderId, ProviderDef> = {
  jira,
  confluence,
  asana,
  notion,
  gitlab,
  bitbucket,
  "azure-devops": azureDevops,
  trello,
  shortcut,
  monday,
  bugsnag,
  zoom,
  "google-calendar": googleCalendar,
  "outlook-calendar": outlookCalendar,
};
export const PROVIDER_IDS = Object.keys(PROVIDERS) as ProviderId[];
export const isProvider = (p: string): p is ProviderId => (PROVIDER_IDS as string[]).includes(p);

/** Connections store `<provider>` (workspace) or `<provider>:<memberId>` (personal calendars). */
export const providerOf = (stored: string): ProviderDef | undefined => PROVIDERS[stored.split(":")[0] as ProviderId];
export const connectionKey = (def: ProviderDef, memberId: string) => (def.personal ? `${def.id}:${memberId}` : def.id);

export const APPS: Record<AppId, { label: string; providers: ProviderId[] }> = {
  atlassian: { label: "Atlassian (Jira and Confluence)", providers: ["jira", "confluence"] },
  asana: { label: "Asana", providers: ["asana"] },
  notion: { label: "Notion", providers: ["notion"] },
  gitlab: { label: "GitLab", providers: ["gitlab"] },
  bitbucket: { label: "Bitbucket", providers: ["bitbucket"] },
  microsoft: { label: "Microsoft (Azure DevOps and Outlook Calendar)", providers: ["azure-devops", "outlook-calendar"] },
  google: { label: "Google (Calendar)", providers: ["google-calendar"] },
  zoom: { label: "Zoom", providers: ["zoom"] },
  trello: { label: "Trello (API key)", providers: ["trello"] },
};
export const APP_IDS = Object.keys(APPS) as AppId[];
export const isApp = (a: string): a is AppId => (APP_IDS as string[]).includes(a);