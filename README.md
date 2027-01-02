# School voting machine

## Installation guide

Keep all seven values private. Do not paste them into chat, a GitHub issue, a screenshot or a source file. Enter them only in the production environment in Vercel. The application has no sample sign-in or local voting fallback.

### 1. Supabase

1. If a dedicated project already exists, open it in the [Supabase dashboard](https://supabase.com/dashboard). Otherwise click **New project**, choose your organization and the Free plan, choose a name, generate and securely save a database password, select a nearby region and click **Create new project**. Stop if the dashboard quotes a cost you do not want.
2. Wait for Healthy. Click **SQL Editor → New query**. On a fresh project run [001_schema.sql](supabase/migrations/001_schema.sql), [002_machine.sql](supabase/migrations/002_machine.sql), [the ballot editor migration](supabase/migrations/20270102044458_ballot_editor.sql), then [the results migration](supabase/migrations/20270102053000_results.sql) in separate queries. Copy each complete file using GitHub’s Copy raw file button. Do not repeat completed migrations. These files target a fresh dedicated project, not an installation of the old prototype.
3. For the first teacher only, open a new SQL query. Replace the example below with the school-approved teacher’s lowercase email and click **Run**. This gives that teacher authority to open, close, view results and delete an election. Skip if already registered.

```sql
insert into election.teachers(email,approved) values ('teacher@example.org',true);
```

4. Under **Storage**, confirm that **election-images** is private. Reserve this entire bucket for this election. Keep the election schema outside the exposed schemas. Only the service role should have API access to the voting function.
5. Click **Connect** for the project URL. Open **Project Settings → API Keys → Secret keys**. Use a backend secret key for Vercel. Never put the publishable key, database password or a connection string in its place. [Supabase key guide](https://supabase.com/docs/guides/api/api-keys)

### 2. Gmail

1. Sign in to the sending Gmail account. Open **Google Account → Security → 2-Step Verification**. Complete setup if needed.
2. Open [App passwords](https://myaccount.google.com/apppasswords), verify your identity, type School voting machine and select **Create**.
3. Copy the generated app password directly into Vercel without spaces. Do not enter your regular Google password. If this option is missing, check [Google’s requirements and account restrictions](https://support.google.com/accounts/answer/185833). Ask the school administrator for an approved sender if needed.

### 3. GitHub and Vercel

1. The existing repository already contains the application. For a new installation, open GitHub Desktop, choose **File → Add local repository**, select the project folder, review the changes and commit to main. Select **Publish repository** and keep the repository private. Exclude environment files, photos, passwords and student data.
2. For the current deployment open the existing project in [Vercel](https://vercel.com/dashboard). For a new deployment choose **Add New → Project → Import Git Repository**, select the repository, choose Next.js and keep the root directory at the repository root.
3. Open **Settings → Environment Variables → Add Environment Variable**. Set the environment to **Production**. Add each name and its matching value, then save. Use sensitive storage for secrets. Do not use a NEXT_PUBLIC prefix. Keep test and preview databases separate.

| Name | Where to get its value |
| --- | --- |
| SUPABASE_URL | Supabase project URL from Connect |
| SUPABASE_SECRET_KEY | Supabase backend secret key |
| MACHINE_PASSWORD | A unique machine password shared only with supervising teachers |
| MODERATOR_PASSWORD | A different strong password held by the moderator |
| SESSION_SECRET | Generate at least 48 random characters with a password manager |
| GMAIL_USER | Full sending Gmail address |
| GMAIL_APP_PASSWORD | Generated Google app password |

4. Click **Deployments → latest production deployment → … → Redeploy → Redeploy**. Wait for Ready and open the production URL. [Vercel environment settings](https://vercel.com/docs/environment-variables/managing-environment-variables)

### 4. Rehearsal and election day

1. Select Moderator on the initial screen. Use the moderator password to upload the crest and candidates, check all five stations and save. Use JPG, PNG or WebP files up to 10 MB. Drag and zoom to fit the portrait, then choose Save photo. Text saves on Enter or when you leave the field. Escape cancels the edit. Practice ballot edits clear practice totals. Finish or cancel active practice ballots before editing. Preview ballot never records votes. The moderator session expires after 30 minutes of inactivity. New teacher registrations require approval in election controls.
2. On a separate teacher browser profile enter the machine password, registered email and code. Use **Election controls and results**. A backup code from Moderator only sets up a station. Each new backup code invalidates the previous one.
3. Start each laptop with the machine password, email and code. Select a different station on each. Confirm a takeover only when replacing a laptop. The first ballot uses the startup unlock. After casting, unlock each next ballot separately. Rehearse with all five laptops and check the sound.
4. Use **Prepare to open voting**. Correct any listed issues. Preparation clears practice votes and freezes the stations. Check the zeros, then type OPEN. Keep a separate attendance checklist for each station. The machine counts ballots, not individual students.
5. Confirm no one is voting, type CLOSE and check the station totals. Reopening is disabled after the first results view. Save the final report before considering deletion. DELETE clears votes, election configuration and the dedicated image bucket. Retry photo cleanup if necessary. Teacher registrations and the action history remain. Provider backups have separate retention.
6. Keep database administration restricted. The votes table omits student, session, ballot and time fields. PostgreSQL transaction metadata and backups can still allow privileged administrators to correlate records. Avoid statement parameter logging, session recording and analytics. Have school staff review these limits before real voting.

### Local verification

Use Node 24, run npm ci, then npm test and npm run build. The database suite starts a temporary local PostgreSQL instance on port 55439 and supplies a test-only storage catalog. It never uses the hosted election database.

For the additional HTTP integration check, build first and run the following in PowerShell. The test uses the compiled Next.js routes with a local replacement for Supabase's HTTP transport. No email is sent.

```powershell
$env:TEST_NEXT_ROUTES='1'
npm test
```

For the moderator walkthrough, install Chrome and run the following after building. The test uses disposable data, two browser sessions, and synthetic images. Screenshots are saved in `.test-output`.

```powershell
$env:TEST_EDITOR='1'
node --test tests/backend.mjs
Remove-Item Env:TEST_EDITOR
```

## Results and assembly

1. Sign in with a registered teacher's email code. Open **Election controls and results**. Close voting after the last ballot. Confirm that no students are still voting.
2. To practise without seeing results, choose **Assembly reveal → Rehearse**. Rehearsal uses fictional names. Press Esc to return to setup. If the browser consumes Esc to exit fullscreen, press it again.
3. In private, choose **Open results**. Opening real results or starting the real presentation prevents reopening voting. Compare the count checks. Resolve each tie using the school's decision and reason. Check before confirming, as the app records the decision permanently. A winning “None of these” leaves that post vacant.
4. Use **Print result sheet** with A4 portrait and browser headers and footers turned off. **Download CSV** includes student names and counts. Keep both files private.
5. Choose **Assembly reveal**, check the sound and leave **Winners only** selected unless the school agrees to publish all counts. Press **Start the reveal** and keep the connection until all presentation portraits load. Use Space, → or Page Down to advance. Use ← to go back. The poster stays on screen. Refreshing requires connectivity to check the teacher session again. Only the step and display options are kept in this tab.
6. Disconnect the projector before returning to private results. Sign out of the teacher account when finished.

For the projector test, install Chrome and run these commands after the production build. The test uses synthetic data and writes the screenshots, A4 PDF and CSV to `.test-output`.

```powershell
$env:TEST_REVEAL='1'
node --test tests/backend.mjs
Remove-Item Env:TEST_REVEAL
```
