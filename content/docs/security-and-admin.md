# Security and admin

This page covers how to protect your account and workspace, and what the instance owner and admins can do.

TrueZehn is not SOC 2 certified. SSO and SCIM are planned.

## Two-factor sign-in

Open **Account** to set up two-factor sign-in with an authenticator app. On a phone you can use a link. Otherwise type in the key. You get 10 one-time backup codes. Confirm with your first code.

After that, signing in asks for a code, or a backup code. You can choose "Trust this device for 30 days". To turn it off, enter your password.

## Sessions and password

In **Account** you can change your password and sign out other sessions. Five wrong passwords lock an account for 15 minutes. If you forget your password, use **Forgot your password?** on the sign-in page. If your account has a verified email, a one-time link arrives and works for 60 minutes. Otherwise the instance owner can give you a reset link from **Admin → Password reset links**. That link works for 24 hours and signs you out everywhere.

## Data and access

Owners and admins open **Settings → Data and access**.

- **Access review**: every person and agent with their role, two-factor status, live sessions, and keys and tokens with last use. You can **Sign out everywhere** and **Revoke keys** for each person.
- **Export**: the whole workspace as one JSON file. Secrets, tokens and password data are never included. You can also export the **audit log as CSV**.
- **Retention**: keep activity, check-ins, notifications, Ask Zehn conversations and AI usage for 30 days to 5 years, or forever. The audit log is kept for at least a year. Retention is applied daily.
- **Security controls**: a plain-words description of what protects the workspace.
- **Delete workspace**: only the owner can do this. Type the workspace's short name to confirm. Everything in it, including public recap links, is removed.

## Delete your account

In **Account**, delete your account with your password. If you own a shared workspace, hand over ownership first. Workspaces where you were alone are deleted with you.

## Audit log

Admins can see the audit log in **Settings**. It lists sensitive changes, newest first. Role changes, access changes and removals are recorded.

## Admin for the instance owner

The instance owner opens `/admin`. Other people can't. It has:

- **Platform health** checks.
- **Public sign-up limits**. The defaults are 2 a day and 15 in total.
- **Low-power mode**. It closes sign-ups and pauses AI for everyone but the owner.
- **Usage & limits** for AI. The defaults are 30 AI calls per person per day and a monthly budget of 60 credits. It also shows month-to-date usage and blocked, failed and rejected counts.
- **Integration apps**, where the owner registers vendor apps and turns on browser push and email.
- **Password reset links**.

## Privacy basics

- Private records are never sent to AI.
- Every workspace query is scoped by membership.
- Check-in reflections and energy are visible only to you.
- Private teams are invisible to non-members below admin.

## Related

- [Getting started](/docs/getting-started)
- [API, MCP and CLI](/docs/api-mcp-and-cli)
- [FAQ](/docs/faq)
