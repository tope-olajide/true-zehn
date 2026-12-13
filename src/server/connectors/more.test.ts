import { describe, expect, it } from "vitest";
import { skipReason } from "../checkins/rules";
import { fromAdoPr, fromBitbucketPr, fromBugsnagError, fromGitlabMr, fromMondayItem, fromShortcutStory, fromTrelloAction, fromZoomRecording, googleLeave, lastDay, outlookLeave } from "./more";
import { connectionKey, PROVIDERS, providerOf } from "./registry";
import { tokenRequest } from "./oauth";

describe("@FR-105 normalization fixtures per provider", () => {
  it("GitLab: merged MRs are Shipped, credited to the author", () => {
    expect(fromGitlabMr({ id: 9, iid: 3, title: "Add search", merged_at: "2026-12-01T10:00:00Z", web_url: "https://gitlab.com/acme/app/-/merge_requests/3", author: { id: 42, name: "Ada" }, references: { full: "acme/app!3" } })).toMatchObject({ key: "gitlab:mr:9:merged", kind: "shipped", title: "Merged acme/app!3: Add search", url: "https://gitlab.com/acme/app/-/merge_requests/3", user: { id: "42", name: "Ada" } });
    expect(fromGitlabMr({ id: 9, iid: 3, merged_at: null })).toBeNull();
    expect(fromGitlabMr({ id: 9, iid: 3, merged_at: "2026-12-01T10:00:00Z", web_url: "https://evil.example/x" })?.url).toBeNull();
  });
  it("Bitbucket: only MERGED pull requests", () => {
    expect(fromBitbucketPr({ id: 5, title: "Fix", state: "MERGED", updated_on: "2026-12-02T10:00:00Z", author: { uuid: "{u1}", display_name: "Bea" }, links: { html: { href: "https://bitbucket.org/acme/app/pull-requests/5" } } }, "app")).toMatchObject({ key: "bitbucket:pr:app:5:merged", user: { id: "{u1}" }, url: "https://bitbucket.org/acme/app/pull-requests/5" });
    expect(fromBitbucketPr({ id: 5, state: "OPEN", updated_on: "2026-12-02T10:00:00Z" }, "app")).toBeNull();
  });
  it("Azure DevOps: completed PRs with a safe link", () => {
    const a = fromAdoPr({ pullRequestId: 77, title: "Billing", status: "completed", closedDate: "2026-12-03T10:00:00Z", createdBy: { id: "ado-1", displayName: "Cy", uniqueName: "CY@acme.com" }, repository: { name: "web", project: { name: "Main Project" } } }, "acme")!;
    expect(a).toMatchObject({ key: "azure-devops:pr:acme:77:completed", url: "https://dev.azure.com/acme/Main%20Project/_git/web/pullrequest/77", user: { email: "cy@acme.com" } });
    expect(fromAdoPr({ pullRequestId: 1, status: "abandoned", closedDate: "2026-12-03T10:00:00Z" }, "acme")).toBeNull();
  });
  it("Trello: cards moved into a Done-like list", () => {
    const base = { id: "act1", type: "updateCard", date: "2026-12-04T10:00:00Z", memberCreator: { id: "m1", fullName: "Dee" }, data: { card: { id: "c1", name: "Launch page", shortLink: "AbC123x" }, board: { name: "Web" } } };
    expect(fromTrelloAction({ ...base, data: { ...base.data, listAfter: { name: "Done ✅" } } })).toMatchObject({ key: "trello:card:c1:done:act1", title: "Done: Launch page", url: "https://trello.com/c/AbC123x", body: "On Web" });
    expect(fromTrelloAction({ ...base, data: { ...base.data, listAfter: { name: "Doing" } } })).toBeNull();
  });
  it("Shortcut: completed stories, owner names from the member list", () => {
    const m = new Map([["o1", { name: "Eve", email: "eve@acme.com" }]]);
    expect(fromShortcutStory({ id: 12, name: "Onboarding", completed_at: "2026-12-05T10:00:00Z", owner_ids: ["o1"], app_url: "https://app.shortcut.com/acme/story/12" }, m)).toMatchObject({ key: "shortcut:story:12:completed:2026-12-05", title: "Completed sc-12: Onboarding", user: { id: "o1", name: "Eve", email: "eve@acme.com" } });
    expect(fromShortcutStory({ id: 13, completed_at: null }, m)).toBeNull();
  });
  it("monday.com, Bugsnag and Zoom", () => {
    expect(fromMondayItem({ id: "i1", name: "Ship v2", updated_at: "2026-12-06T10:00:00Z", url: "https://acme.monday.com/boards/1/pulses/i1", creator: { id: 5, name: "Fay" }, board: { name: "Roadmap" } })).toMatchObject({ key: "monday:item:i1:done", user: { id: "5" }, url: "https://acme.monday.com/boards/1/pulses/i1" });
    expect(fromBugsnagError({ id: "e1", error_class: "TypeError", status: "fixed", last_seen: "2026-12-07T10:00:00Z" }, "web")).toMatchObject({ kind: "progress", title: "Fixed TypeError in web" });
    expect(fromBugsnagError({ id: "e2", status: "open", last_seen: "2026-12-07T10:00:00Z" }, "web")).toBeNull();
    expect(fromZoomRecording({ uuid: "z1", topic: "Planning", start_time: "2026-12-08T10:00:00Z", share_url: "https://us02web.zoom.us/rec/share/x" }, "host1")).toMatchObject({ key: "zoom:recording:z1", title: 'Recorded "Planning"', user: { id: "host1" }, url: "https://us02web.zoom.us/rec/share/x" });
  });
  it("every new provider has setup steps; Bitbucket and Zoom use HTTP Basic token requests", () => {
    for (const id of ["gitlab", "bitbucket", "azure-devops", "trello", "shortcut", "monday", "bugsnag", "zoom", "google-calendar", "outlook-calendar"] as const) expect(PROVIDERS[id].setup.steps.length).toBeGreaterThan(0);
    const r = tokenRequest(PROVIDERS.bitbucket, { clientId: "k", clientSecret: "s", webhookSecret: null }, { grant_type: "authorization_code", code: "c" });
    expect((r.init.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("k:s").toString("base64")}`);
    expect(String(r.init.body)).toBe("grant_type=authorization_code&code=c");
  });
});

describe("@FR-096 @FR-105 calendar time off feeds the skip rules", () => {
  it("Google: out-of-office events and all-day time off; the end date is exclusive", () => {
    expect(googleLeave({ id: "g1", eventType: "outOfOffice", summary: "OOO", start: { dateTime: "2026-12-21T00:00:00Z" }, end: { dateTime: "2026-12-23T23:59:00Z" } })).toEqual({ externalId: "g1", startsOn: "2026-12-21", endsOn: "2026-12-23", note: "OOO" });
    expect(googleLeave({ id: "g2", summary: "Vacation 🌴", start: { date: "2026-12-24" }, end: { date: "2026-12-27" } })).toMatchObject({ startsOn: "2026-12-24", endsOn: "2026-12-26" });
    expect(googleLeave({ id: "g3", summary: "Team offsite planning", start: { date: "2026-12-24" }, end: { date: "2026-12-25" } })).toBeNull();
    expect(googleLeave({ id: "g4", eventType: "outOfOffice", status: "cancelled", start: { date: "2026-12-24" }, end: { date: "2026-12-25" } })).toBeNull();
  });
  it("Outlook: shown as Out of office", () => {
    expect(outlookLeave({ id: "o1", subject: "Dentist", showAs: "oof", start: { dateTime: "2026-12-22T09:00:00.0000000" }, end: { dateTime: "2026-12-22T12:00:00.0000000" } })).toMatchObject({ startsOn: "2026-12-22", endsOn: "2026-12-22" });
    expect(outlookLeave({ id: "o2", subject: "Sprint review", showAs: "busy", start: { dateTime: "2026-12-22T09:00:00" }, end: { dateTime: "2026-12-22T10:00:00" } })).toBeNull();
    expect(lastDay("2026-12-23", true)).toBe("2026-12-22");
  });
  it("leave from a calendar makes the day on_leave, so reminders skip it", () => {
    const leave = [googleLeave({ id: "g2", summary: "PTO", start: { date: "2026-12-24" }, end: { date: "2026-12-27" } })!];
    const ctx = { teamDays: [1, 2, 3, 4, 5], holidays: new Set<string>(), leave };
    expect(skipReason("2026-12-24", ctx)).toBe("on_leave");
    expect(skipReason("2026-12-28", ctx)).toBeNull();
  });
  it("calendars are personal: one connection per person", () => {
    expect(connectionKey(PROVIDERS["google-calendar"], "m1")).toBe("google-calendar:m1");
    expect(connectionKey(PROVIDERS.gitlab, "m1")).toBe("gitlab");
    expect(providerOf("outlook-calendar:m1")?.id).toBe("outlook-calendar");
  });
});
