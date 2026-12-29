# Moving production to companies

One-time move: the current car wash becomes the first company, and its staff keep signing in with their usual username and password. Its data stays where it is; only the control database is new.

**Do not start without the owner's explicit yes that day.** Until the move is done, nothing may be deployed from `main`.

Run every command from the repository root, in the same `bash` terminal. Docker, `gcloud` and `firebase` must be available and signed in.

## Before the day

1. **Atlas tier.** Look it up and write it down. Free and Flex allow 100 databases and 500 collections in total, about 60 companies. Free has no backups of its own.
2. **Atlas permission.** The API's database user must be able to read and write any database of the cluster (`readWriteAnyDatabase`): each new company gets its own. This also means that a leaked connection string exposes every company.
3. **Atlas network access.** Allow the computer that will run the commands. Remove it afterwards.
4. **First company.** Choose its name; the panel can change it later.
5. **Super admin.** Choose a username that is hard to guess (five failed attempts block it for 15 minutes) and a password of 10 characters or more. There is no command to change that password later.
6. **Dependencies.** On the computer that will run the commands, install those of both packages (root README, "Setup"). Both commands build the backend first.
7. **Rehearse** on a copy (below).

## Connection string

This reads it from Secret Manager without showing it or leaving it in the shell history:

```bash
export MONGODB_URI="$(gcloud secrets versions access latest --secret waxline-mongodb-uri --project waxline-mza)"
unset CONTROL_DB_NAME
```

The commands use the database named in that string, the same one the API uses today. It is the API's own credential, with full access to the data: close this terminal when you finish. `CONTROL_DB_NAME` is left unset because the deployed API also uses the default, `waxline_control`.

## Backup

```bash
(set -o pipefail; umask 077; docker run --rm -e MONGODB_URI mongo:7 bash -c 'mongodump --config <(printf "uri: \"%s\"\n" "$MONGODB_URI") --archive --gzip' > ~/waxline-before-companies.gz) && echo "Backup finished" || echo "BACKUP FAILED"
```

The file holds customers' personal data: keep it out of the repository and of shared folders. A backup counts only once it has been restored, as the rehearsal does.

## Count the records

```bash
docker run --rm -e MONGODB_URI mongo:7 mongosh --nodb --quiet --eval 'const d = connect(process.env.MONGODB_URI); print("Database " + d.getName()); d.getCollectionNames().filter((n) => !n.startsWith("system.")).sort().forEach((n) => print(n + ": " + d.getCollection(n).countDocuments({})))'
```

`sessions` and `signInAttempts` may differ between two counts: the database deletes expired ones by itself, and the new version no longer uses them. Every other collection must be equal.

## Rehearsal

It needs a production backup, so the owner runs it. Nothing here writes to production.

1. Set the connection string, make a backup and count the records.
2. Start an empty local database and restore the copy into it:

   ```bash
   docker run -d --rm --name waxline-rehearsal -p 127.0.0.1:27029:27017 mongo:7
   ```

   ```bash
   docker exec -i waxline-rehearsal mongorestore --archive --gzip < ~/waxline-before-companies.gz
   ```

   It must end with `0 document(s) failed to restore`.

3. **Point the terminal at the copy.** Replace `<database>` with the name printed by the count:

   ```bash
   export MONGODB_URI="mongodb://127.0.0.1:27029/<database>"
   ```

4. Check where the terminal points. **Go on only if it says "Local copy"**; otherwise the next steps would write to production:

   ```bash
   [[ "$MONGODB_URI" == mongodb://127.0.0.1:27029/* ]] && echo "Local copy" || echo "STOP: this is not the copy"
   ```

5. Do steps 5 and 6 of the move. The counts must match those of production.
6. Start the API, and the front end in a second terminal:

   ```bash
   ALLOWED_ORIGINS=http://localhost:5173 PORT=8080 node backend/dist/server.js
   ```

   ```bash
   npm --prefix frontend run dev -- --port 5173 --strictPort
   ```

7. In Chrome or Firefox (Safari does not keep the session without HTTPS), at `http://localhost:5173`, the owner signs in with their usual username and password. At `http://localhost:5173/admin`, with the super admin account.
8. Stop both, then run `docker stop waxline-rehearsal`, which also deletes the copy. Delete the backup file if the move is not that day. Run `unset MONGODB_URI` before anything else.

## The move

Do it while the car wash is closed.

1. Confirm that the work is committed on `main` and pushed, its checks are green and the owner has said yes today.
2. Write down what to return to: the API revision receiving traffic, and the current release in Firebase Hosting (console, release history).

   ```bash
   gcloud run services describe waxline-api --project waxline-mza --region us-central1 --format 'value(status.traffic)'
   ```

3. On **every** phone and computer, signed in and with a connection, press "Pendientes" to open "Cambios pendientes" and wait for "No hay cambios pendientes." Resend or discard the refused ones. A change left there is never sent or shown after the move. From here on nobody uses the app.
4. Set the connection string, make a new backup and count the records. Keep the counts.
5. Register the current database as the first company:

   ```bash
   npm --prefix backend run register-company -- "<name>"
   ```

   It copies the usernames of the staff already in that database, so that the app finds their company at sign-in; it prints none of them. If one of them already belongs to another company it changes nothing and says so. Check in its answer the database (the same name as in the count), the control database `waxline_control`, and equal numbers before and after.

   **No staff account may be created between this step and step 8.** The old version does not tell the control database, so that person could not sign in afterwards. If one was created, run the registration again from the undo below.

   If the answer names a database that is not the one counted, **before step 7** the registration can be undone. Replace `<database>` with the database exactly as the answer printed it, check that it prints `Removed: 1`, and repeat this step. Never do it after step 7: that company's staff could no longer sign in.

   ```bash
   docker run --rm --network host -e MONGODB_URI mongo:7 mongosh --nodb --quiet --eval 'const r = connect(process.env.MONGODB_URI).getSiblingDB("waxline_control").companies.deleteOne({ dbName: "<database>" }); print("Removed: " + r.deletedCount)'
   ```

   `--network host` lets it reach the local copy too, in the rehearsal. It only removes the entry in the control database; the records of the car wash are not touched. A wrong name needs none of this: the panel can change it.

6. Create the super admin. It asks for the password twice and shows nothing while typing:

   ```bash
   npm --prefix backend run create-admin -- <username> "<name>"
   ```

   If either command says it could not confirm the result, run it again: it never registers or creates twice.

7. Deploy the API. Everyone is signed out, and nobody signs in again before step 11:

   ```bash
   bash deploy/deploy-api.sh
   ```

8. Deploy the front end right after:

   ```bash
   npm --prefix frontend run build && firebase deploy --only hosting --project waxline-mza
   ```

9. Check that `https://waxline-mza.web.app/api/health` answers `{"status":"ok"}`.
10. Count the records again and compare them with step 4, before anyone loads anything.
11. The owner signs in as staff with their usual username and password, and at `/admin` as super admin.
12. On every device, close the app, open it again and sign in. The sign-in screen looks the same in both versions. To tell them apart, open `https://waxline-mza.web.app/admin` in the same browser: only the new version shows the super admin sign-in. If it does not, close everything and open it again.
13. Close the terminal and remove this computer from the Atlas network access list. Move the backup to the place agreed with the owner, or delete it once it is no longer needed.

If anything from step 7 on does not match, go back.

## Going back

The previous version reads the same database, which the move does not change, so **no backup has to be restored** and nothing loaded since the move is lost.

1. Empty "Cambios pendientes" on every device that used the new version. The previous version does not know about companies: when someone of the first company signs in, it sends everything waiting on that device to the first company, whoever made it. If the new version does not work and the changes cannot be sent:
   - A device used only by the first company can go on: its changes belong there.
   - On a device where another company signed in, clear the site's data in the browser before anyone signs in. Its unsent changes are lost.
2. First the front end: in Firebase Hosting (console, release history), roll back to the release written down. The old one can sign in with either API; the new one cannot sign in with the previous API.
3. Then return the API to the revision written down:

   ```bash
   gcloud run services update-traffic waxline-api --project waxline-mza --region us-central1 --to-revisions <revision>=100
   ```

4. On every device, close the app, open it again and sign in. If signing in gives an error, the device still has the new version: close everything and open it again.
5. Do step 13 of the move.

What changes when going back:

- Companies created meanwhile become unreachable. Their data is kept.
- Disabled accounts and a suspended first company get access again, and sessions open before the move work again.
- The control database stays and is not used. To try again, repeat the move without steps 5 and 6. Do not create staff accounts while on the previous version: the control database would not know them.
- Traffic stays fixed on the old revision, so a later deploy does not reach anyone until this is run:

  ```bash
  gcloud run services update-traffic waxline-api --project waxline-mza --region us-central1 --to-latest
  ```
