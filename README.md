# BikeLog

Motorcycle expense and maintenance logbook. Your Google Sheet is the permanent record.

    Phone / PC (React app)  <-- HTTPS -->  Apps Script web app  <-->  Your Google Sheet

## 1. Google Sheets setup and authorization (about 5 minutes)

1. Create a blank Google Spreadsheet, for example "BikeLog".
2. Open **Extensions > Apps Script**. Delete what is there, paste all of `apps-script/Code.gs`, and save.
3. Choose the function **setup** and press **Run**.
4. Google asks for permission. On "Google hasn't verified this app", choose **Advanced > Go to project**. This appears because the script is your own and unpublished.
5. Open the execution log and copy **Your access key**. (Run `showKey` to see it again.)
6. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**. Deploy and copy the URL ending in `/exec`.

"Anyone" means the address is reachable without a Google sign-in; the script rejects every request without your key. Anyone holding both the URL and the key can read and change your log, so keep them private. If the key leaks, run `resetKey`.

After changing the script later: **Deploy > Manage deployments > Edit > New version**. This keeps the same URL.

## 2. Put the app online (free)

Easiest, no coding tools: in Cloudflare, create a **Pages** project using **direct upload** and upload `bikelog-website.zip`.

From source instead: push the project to GitHub and import it in Vercel or Cloudflare Pages. Build command `npm run build`, output folder `dist`.

## 3. Connect

1. Open your site, go to **Google Sheets Sync**, paste the URL and key, press **Save and sync**.
2. Fill in **Bike Profile** first, so entries are linked to your bike.
3. On Android, open the site in Chrome and choose **Add to Home screen / Install app**.
4. Repeat step 1 on each device.

## 4. Check it against your real sheet

1. Add a fuel entry in the app; it should appear in `Fuel_Logs`.
2. Type a row directly into `Fuel_Logs` (Date, Litres, Total_Cost are enough), press **Sync now**; it should appear in the app with an ID filled in.
3. Turn on flight mode, add an entry, check it says "Offline, 1 waiting", then reconnect.

## Working directly in the sheet

- Write dates as `YYYY-MM-DD`.
- Leave ID and timestamp columns empty on new rows. Never change an existing ID.
- To remove a record, set **Status** to `Deleted` rather than deleting the row.
- Rows the app cannot read (bad date or number) are left untouched, listed on the Sync page and excluded from totals.
- You may reorder columns, but do not rename headers.

## How it behaves

**Synchronisation.** An entry is stored on the device first, then sent. It is removed from the waiting list only after the script has written it. IDs are created on the device, so retries do not duplicate. The app syncs after a save, on opening, when the internet returns, every 3 minutes while open, and on **Sync now**. A script trigger runs every 5 minutes to give hand-typed rows IDs and refresh reminder dates. Sheet edits are **not instant** in the app. If a record changed both in the sheet and on your device, you choose the version.

**Dates.** `Date` is when the event happened (today by default, editable). `Created_At` is when you entered it, stored in UTC. `Updated_At` changes on edits. Time zone: Asia/Karachi.

**Mileage.** Measured from one full tank to the next, adding any partial refills between. It shows nothing until you have two full-tank entries with odometer readings. If you forgot to log a refill, tick "I missed logging a refill" on the next one.

**Totals.** Exclude the bike's purchase price. A part linked to a repair or maintenance entry is counted once.

## Spreadsheet structure

Your nine worksheets with your columns, plus:

| Sheet | Added column | Purpose |
|---|---|---|
| Fuel_Logs | Missed_Previous | Stops a false mileage figure |
| Maintenance_Logs | Reminder_ID | Links a service to its reminder |
| Parts_History | Linked_Record_ID | Prevents double counting |
| Bikes | Current_Odometer, Photo, Created_At, Updated_At | Profile |
| Reminders | Created_At | History |

## Local development

Needs Node 22.18 or newer.

    npm install
    npm run dev       # local app
    npm run build     # production files in dist/
    npm test          # backend and calculation tests
    node tests/e2e.cjs  # browser test; also needs Playwright, run after build

## Project structure

    apps-script/Code.gs   Google backend
    src/calc.ts           mileage, totals, reminders
    src/store.ts          offline queue and sync
    src/forms.tsx         entry forms
    src/pages.tsx         screens
    tests/                simulated sheet and tests
    public/               icons, manifest, offline support

## Testing results

All run against a **simulated** Google Sheet, not real Google servers.

| Required test | Result |
|---|---|
| 1 Fuel entry reaches the sheet | Pass |
| 2 Historical date stored | Pass |
| 3 Today selected by default | Pass |
| 4 Maintenance updates history and totals | Pass |
| 5 Major repair in repair total | Pass |
| 6 Hand-typed sheet row detected | Pass (simulated) |
| 7 Full-tank mileage | Pass |
| 8 Reminder next odometer | Pass |
| 9 Repeated sync, no duplicates | Pass |
| 10 Internet failure and lost reply | Pass |

Also passing: wrong key rejected, conflicts, safe delete, over 1,000 rows, 11 screens without horizontal overflow at 360, 390 and 1280 px, and reopening offline.

## Known limitations

- Not yet run on real Google servers or a physical Android phone. Do section 4 before relying on it.
- Reminders show in the app only; no phone notifications.
- Unsent entries live in the browser. Clearing site data before they sync loses them.
- One owner; no separate user accounts.
- PDF export uses the browser's print dialog.
- The bike photo is shrunk to fit in one sheet cell.
- Hand-typed rows with no Bike_ID go to the first bike.
- Very large logs (many thousands of rows) will make sync slower.
