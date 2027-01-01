# School Elections

One Next.js application for the School, Red House, Blue House, Green House and Yellow House laptops. The default ballot has two posts per station. Students visit all five stations.

## Preview

The root page is a browser-only practice machine. Use the sample password shown at startup, keep the prefilled fictional teacher address and enter the on-screen code. No email goes out. Select a station and start the first ballot. Use number keys and Enter or the large blue keys. Each subsequent ballot requires a fresh unlock. To switch stations, end the practice session on the locked screen. Moderator on the station picker lets you rehearse special cases or enable “None of these”.

The sample adapter lives in app/machineData.ts. Its practice checks and local station counter are for demonstration only. No candidate selections are saved. Use the previous server prototype at /staff separately. The instructions below apply to that server prototype only. Connecting the new machine to real voting requires replacing the practice adapter and testing the complete installation before election day.

For local work use Node.js 24, then run `npm ci` and `npm run dev`. Run `npm test` for the disposable PostgreSQL test. Use `npm run build` followed by `npx playwright test` for the walkthrough with Chrome installed.

## First installation

1. Choose an empty Supabase project dedicated to this election. Run [supabase/setup.sql](supabase/setup.sql) once in the SQL editor. It creates the election schema, a service-only RPC and the private election-images bucket.
2. Have a trusted school administrator run the following in the SQL editor, replacing the placeholder with a registered teacher's lowercase email. Never commit real addresses.

   ```sql
   insert into election.teachers (email, approved) values ('teacher@example.org', true);
   ```

3. Import this repository in Vercel as Next.js. Configure the following server variables for production in the project settings. Keep preview deployments isolated from the real database.

| Variable | Value |
| --- | --- |
| SUPABASE_URL | Project URL |
| SUPABASE_SECRET_KEY | Backend secret key |
| MACHINE_PASSWORD | Password known only to the supervising teachers |
| MODERATOR_PASSWORD | Distinct password for the moderator |
| SESSION_SECRET | At least 32 random characters |
| GMAIL_USER | Gmail address sending the codes |
| GMAIL_APP_PASSWORD | Gmail app password for that address |

4. Redeploy after setting variables. The sender is independent of teacher registration. Use separate browser profiles for station, moderator and management sessions. A station session ends at midnight in India. Management sessions last up to 30 minutes.
5. In Moderator, set the school name, logo and election title. Use square photos under 4 MB. Uploads are automatically cropped and converted to WebP. Check each preview and save. New teacher addresses require an approved teacher's confirmation.
6. Test email delivery, cancelling, connection loss, correct photos and all five stations in Practice. Test the complete lifecycle, including closing, on a separate disposable database before using real data. Opening clears practice totals and freezes editing. Closing is permanent for this installation.

## Election day

Use Teacher access in a separate browser profile to open and close voting. The opening record shows the starting zeros. The dashboard lists assigned stations and allows releasing a failed laptop. Keep students on supervised, single-tab laptops. Keep an independent attendance checklist to ensure each student visits each station once. Never record choices on that list.

Only one permission can be active per station session. Refreshing discards unsent choices. The database serializes opening, closing and submissions on the settings row, validates the entire ballot and consumes the permission in the same transaction that updates aggregate counts. A retry with a consumed permission returns its outcome. Unopposed posts add no votes. Teachers can print results after closing. Ties remain ties.

This is an initial school project. Arrange an independent review and a full rehearsal before real use. Keep database administration, deployment and log access limited to trusted staff. Administrators with infrastructure access could observe changing totals or database history. Do not enable request-body logging, session recording, or analytics. Review storage retention and remove unused uploads under school policy. The app has no offline voting mode.
