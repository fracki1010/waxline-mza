# waxline-mza

Two independent npm packages, one lockfile each: `backend/` (Express + MongoDB) and `frontend/` (React + Vite).

## Setup

```sh
nvm use                      # Node 24, see .nvmrc
npm --prefix backend install
npm --prefix frontend install
git config core.hooksPath .githooks   # pre-commit: lint, typecheck, tests in both packages
cp .env.example backend/.env
```

## Accounts and companies

Every company has its own database. The control database (`CONTROL_DB_NAME`, `waxline_control` by default) holds the companies, the super admins and the sessions.

- `create-admin`: creates a super admin, who signs in at `/admin` and creates companies there. Asks for the password in the terminal.
- `register-company -- "<name>"`: makes the database named in `MONGODB_URI`, which must already have staff, a company, and records its usernames so staff keep signing in with only their username and password. Usernames are unique across companies. Needed only for data from before companies.

Both read `MONGODB_URI` and `CONTROL_DB_NAME` from the environment, not from `backend/.env`. With that file, in `backend/`:

```sh
npm run build
node --env-file=.env dist/scripts/create-admin-cli.js <username> "<name>"
node --env-file=.env dist/server.js
```

For production, see [deploy/move-to-companies.md](deploy/move-to-companies.md).

## Checks (run in each package)

```sh
npm run lint
npm run typecheck
npm test
```

Backend tests use a real MongoDB in Docker (`mongo:7`, must be pulled already). `npm test` starts it
via `scripts/test-db.sh up` (port 27018); stop it with `bash scripts/test-db.sh down`.
Override with `MONGODB_TEST_URI`.
