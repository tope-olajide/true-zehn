# Activity and integrations

Activity is the shared record of work, and integrations fill it in from the tools your team already uses.

## Log work

Use **Log work** in the top bar, the jump menu or the brief. Choose a kind: Shipped, Progress, Decision, Blocker (with "waiting on"), Plan, or Action item (with an owner and due date). Add a summary and details, then pick a team, who can see it (only me, my team or everyone), a project, a link, and "follows up on". A double submit saves once.

## Activity feed

Open **Activity** at `/w/<workspace>/activity`. Pick a view: **All**, **Mine** or **My teams**. You can filter by dates, team, person, project and category. Under **More filters** you can filter by source, automated or human, and agent or human.

Filters live in the page address, so you can share them. They survive opening a record and coming back. **Saved views** keep a set of filters under a name. The timeline is grouped by day. A **Details** drawer shows the full record, and **Older activity** loads more.

Every record has its own page at `/w/<workspace>/activity/<id>`. Records you can't see answer like missing pages.

## Projects

Open **Projects** to see work you can see, grouped by project. A project page shows shipped work, decisions, open blockers and recent work. The creator, a team lead or an admin can rename or archive it.

## Who sets up what

- **Instance owner**: registers the vendor apps once in **Admin → Integration apps**. Each form shows the exact callback and webhook URLs to paste into the vendor's console.
- **Workspace admin**: connects each tool for the workspace on the **Integrations** page.
- **Everyone**: maps their accounts, links their own Slack for direct messages, and connects their own calendar.

## Integrations

Each tool has a card with its status, **Connect**, recent syncs, **Sync now**, **Disconnect**, a team setting and **Member mapping**. Disconnecting keeps history. Everything is read-only, except the Notion recap export you ask for.

- **GitHub**: opened and merged pull requests, closed issues and published releases. 12 months import first. New work arrives in about 2 minutes. Bots, drafts and "not planned" issues are skipped.
- **Linear**: completed issues, shown as "Completed ENG-12: …".
- **Jira**: issues moved to Done arrive as Shipped.
- **Confluence**: new pages arrive as Progress. It syncs daily.
- **Asana**: completed tasks arrive as Shipped.
- **Notion**: new pages shared with TrueZehn arrive as Progress. Admins can also pick a Notion page for recap exports.
- **GitLab, Bitbucket, Azure DevOps**: merged merge requests or pull requests arrive as Shipped.
- **Trello**: cards moved to a Done, Complete, Shipped or Released list.
- **Shortcut** and **monday.com**: completed stories and items with Status "Done". You paste a token to connect.
- **Bugsnag**: errors marked Fixed arrive as Progress. You paste a token.
- **Zoom**: cloud recordings arrive as Progress with the share link.

The smaller connectors sync daily, and 12 months of history import when you connect.

### Slack and Microsoft Teams

Workspace admins add Slack from **Integrations → Slack → Add to Slack**, choose a channel and decide what is posted (Decisions, Shipped work). Only workspace-visible records are posted. For Teams, an admin pastes a workflow webhook URL on **Integrations → Microsoft Teams**.

After you link your Slack account in **Settings → Notifications**, these commands work:

- `/truezehn checkin` opens a check-in form.
- `/truezehn update [goal name]` opens a goal update form.
- `/truezehn ask <question>` answers privately with links to the records it cites.

You act with exactly your own role.

### Calendars

Google Calendar and Outlook Calendar are personal. Each person connects their own. Only time off is read, such as out-of-office events and all-day events named OOO, vacation, PTO, holiday or leave. Check-in reminders and the brief then skip those days.

### Member mapping

People with the same verified email are matched automatically. Use **Member mapping** for the rest. Unmapped work shows under the tool's name, for example "GitHub". You can also set a **Team for … work**, so imported work stays within one team.

## Related

- [Collaboration and notifications](/docs/collaboration-and-notifications)
- [API, MCP and CLI](/docs/api-mcp-and-cli)
- [Security and admin](/docs/security-and-admin)
