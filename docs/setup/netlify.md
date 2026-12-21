# Netlify setup (Task 2)

Everything here is on the **Free** plan. Do not enable auto-recharge, buy credit packs, or upgrade.

## 1. Check the plan and credits

1. Open https://app.netlify.com and pick the team you will use for TrueZehn.
2. Go to **Team settings → Billing** (or **Usage & billing**). Confirm the plan says **Free** and is **credit-based**
   (300 credits per month). A team on a legacy plan cannot use AI Gateway or Netlify Database.
3. Note two numbers in [credit-log.md](../operations/credit-log.md): credits used so far and the date the cycle resets.
4. Check that no other project on this team is using credits. When credits run out, every project on the team pauses.

## 2. Create the project from GitHub

1. **Add new project → Import an existing project → GitHub**, authorize if asked, and choose `tope-olajide/true-zehn`.
2. Branch to deploy: **`main`**. Leave the build command as detected (`npm run build`); `netlify.toml` sets it.
3. Click **Deploy**. This first production deploy costs 15 credits and is checkpoint **CP1**. It provisions the database,
   runs the migrations, and activates AI Gateway.
4. Optional: **Project configuration → General → Project details → Change project name** to `truezehn` so the URL is
   `https://truezehn.netlify.app` (if the name is taken, choose another).

## 3. Visibility

1. **Project configuration → General → Visitor access → Project visibility.**
2. Production deploys: **Public** (visitors and incoming webhooks need this). Previews: **Private** is fine.
3. **Make public** only appears after the first successful production deploy.

## 4. Branch deploys for `dev`

1. **Project configuration → Developer settings → Continuous deployment → Branches and deploy contexts → Configure.**
2. **Branch deploys:** choose **Let me add individual branches** and enter `dev`. Save.
3. Every push to `dev` then deploys free to `https://dev--<project-name>.netlify.app`.

## 5. Async Workloads extension

1. Open https://app.netlify.com/extensions/async-workloads and click **Install** for your team.
2. In the project: **Project configuration → Developer settings → Async Workloads**. Set the scheduler polling interval to
   **300** seconds (`AWL_SCHEDULER_INTERVAL`). If your team plan requires a project-level API key, create one there.

## 6. Environment variables

1. On your computer, in the repository folder, run `npm run secrets`. It prints three values and saves nothing.
2. In Netlify: **Project configuration → Environment variables → Add a variable**. Add each one, tick
   **Contains secret values**, and keep the scope including **Functions**:
   - `BETTER_AUTH_SECRET`
   - `INSTANCE_SETUP_TOKEN` (keep a private copy: you use it once at `/setup`, and for the Task 2 probes)
   - `TRUEZEHN_ENCRYPTION_KEY`: choose **Different value for each deploy context**. Run `npm run secrets` again and use
     a different key for Deploy Previews and Branch deploys than for Production.
3. Env var changes only apply to the next deploy.

## 7. Link the CLI

In the repository folder:

```bash
netlify login
netlify link   # choose the project created above
```

After linking, `netlify dev` can use the project's Blobs sandbox and (after the first production deploy) AI Gateway.
