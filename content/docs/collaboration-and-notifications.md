# Collaboration and notifications

You can discuss work where it lives, and TrueZehn tells you about what needs you through the channels you choose.

## Comments, replies and reactions

Every Activity record, goal, Library item and Memory record has a **Discussion** section at the bottom. On the team check-ins page, each check-in has reactions and a **Comment** link to its discussion page, `/w/<workspace>/discuss/checkin/<id>`.

- **Reactions**: 👍 🎉 ❤️ 👀 🙏 💡, on records and on comments. Click again to remove yours.
- **Comments and replies**: comment on anything you can see. You can reply under any comment, one level deep. You can edit and delete your own. Admins can delete any. A deleted comment shows "Comment deleted" so replies keep their context.
- **Mentions**: type `@username` or use **Mention**. Only people who can see the record are notified. Anyone who can't is listed as "Not notified".

A discussion is exactly as visible as its record. Comments on a private record are seen only by its owner.

## Notifications

The bell in the top bar shows your unread count. It refreshes as you move between pages and never polls in the background. Click a notification to open its record and mark it read.

The **Notification centre**, at `/w/<workspace>/notifications`, lists everything with its category, time, read state and delivery status per channel. You can filter by category or unread only, and mark one or all as read or unread.

Today you are notified when:

- a blocker waits on you
- an action item is assigned to you
- a decision is recorded in your team
- an agent ships in your team
- you are added to a team or your role changes
- someone mentions you or replies to your comment
- (admins) an integration fails to sync

You are never notified about records you can't see, or about your own actions.

## Channels and preferences

Open **Settings → Notifications**. For each category (Needs you, Team work, People and teams, Integrations, and Briefs and reminders), choose channels and timing.

Channels are **In TrueZehn**, **Browser push**, **Email**, **Microsoft Teams** and **Slack**. Timing is right away or **Daily digest**. Turning off "In TrueZehn" turns the category off. A channel you haven't set up says "Not configured". Your choice is kept and starts working once you connect.

Set up each channel like this:

- **Browser push**: the instance owner turns it on in **Admin → Integration apps**. Then you click **Allow notifications on this device** and can **Send a test push**. On iPhone or iPad, add TrueZehn to the Home Screen first.
- **Email**: the owner connects Resend. You verify your address in **Account → Email verification** with a 6-digit code.
- **Slack**: paste your Slack member ID under **Settings → Notifications → Email, Slack and Teams → Slack**, then **Send a test**.
- **Microsoft Teams**: paste a workflow URL under **Settings → Notifications → Microsoft Teams**.

## Quiet hours and focus

You can set quiet hours, including overnight ranges. You can choose to be interrupted only on working days, and mute teams. **Focus mode and snooze** hold interruptions for 1, 2 or 4 hours or until tomorrow. Held notifications still collect in the centre, and daily digest items are sent once a day as one message per channel.

## Delivery problems

If a message can't be sent, TrueZehn retries after 1, 5 and 30 minutes, then gives up. A broken Teams workflow or an uninstalled Slack app shows **Needs attention** with the reason. Push devices that the browser reports as gone are removed, and so are devices that fail 5 times in a row.

Admins can open **Settings → Delivery problems** to see failed, given-up and retrying messages from the last 30 days, and use **Retry now**.

## Related

- [Getting started](/docs/getting-started)
- [Activity and integrations](/docs/activity-and-integrations)
- [Security and admin](/docs/security-and-admin)
