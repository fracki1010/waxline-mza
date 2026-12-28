# Deployment

The API runs on Cloud Run (`waxline-api`, `us-central1`); the frontend runs on Firebase Hosting, which forwards `/api/**` to the API. The Blaze plan is already enabled.

**Production still runs the version without companies. Do not deploy from `main` until [the move to companies](move-to-companies.md) is done.** An urgent fix starts from the last deployed commit, `a5e30c8`.

## First deploy (human steps)

1. Create the Atlas cluster and a dedicated database user that can read and write any database of that cluster (each company has its own) and nothing else. Allow Cloud Run's outbound traffic in the Atlas network access list.
2. Create the Secret Manager secret `waxline-mongodb-uri` holding the Atlas connection string, and let the Cloud Run runtime service account read it.
3. Confirm the Hosting origin in `deploy/deploy-api.sh` (`ALLOWED_ORIGINS`).
4. Deploy the API: `bash deploy/deploy-api.sh`.
5. Build and deploy the frontend: `npm --prefix frontend run build`, then `firebase deploy --only hosting --project waxline-mza`.
6. Create the first super admin (see "Accounts and companies" in the root [README](../README.md)); companies are then created at `/admin`.

`CONTROL_DB_NAME` is not set in `deploy-api.sh`, so the API uses `waxline_control`. To use another name, add it to that script's `--set-env-vars` and set it for both commands too.

## Rollback

- API: in Cloud Run, route 100% of traffic back to the previous revision of `waxline-api`.
- Frontend: in Firebase Hosting, roll back to the previous release.
- After a rollback, traffic stays fixed on that revision: a later deploy needs `gcloud run services update-traffic waxline-api --project waxline-mza --region us-central1 --to-latest`.
- To go back to the version before companies, follow [its own steps](move-to-companies.md#going-back).
