# CI/CD

One workflow, `.github/workflows/ci.yml`. It checks every push and pull request, and deploys `main` to the Oracle server once deploying is switched on.

```
push / PR ──► check ──┐
          ├─► smoke ──┼──► deploy   (main only, DEPLOY_ENABLED=true, all three green)
          └─► build ──┘
```

| Job | What it proves | Time |
|---|---|---|
| `check` | `tsc --noEmit` and `eslint` pass | ~2 min |
| `smoke` | The whole smoke suite passes against a throwaway Postgres 17, an S3 server standing in for R2 (RustFS), and `next dev`. Files run one at a time in name order: Linux lists directories unsorted, and `00-preflight` must warm the server first and `99-teardown` clean up last. | ~10 min |
| `build` | The production Docker image builds (amd64 here; the server builds its own arm64) | ~5 min |
| `deploy` | SSH to the server, which runs `infra/deploy.sh` | ~5 min |

CI never touches the real R2 buckets, the real database or any real key: `smoke` writes its own `.env` with throwaway values. A pull request from a fork gets no secrets at all.

## What a deploy does

`infra/deploy.sh` on the server:

1. `git fetch` + `git reset --hard origin/main`.
2. Starts Postgres if it isn't running.
3. Tags the running image `peacenursery-app:previous`, for rollback.
4. Builds the app and migrate images on the server (native arm64, no emulation).
5. `prisma migrate deploy` in the migrate container.
6. Recreates `app`, waiting for its health check. If it never gets healthy: prints its log, **puts the previous image back** and fails the deploy. Then the rest (backups, cron, Caddy), if their config changed.
7. `curl` checks `/robots.txt` on `127.0.0.1:3000`, then prunes old images.

Postgres, backups and Caddy keep running throughout. While the new app container starts, Caddy holds requests (up to 30 s) instead of failing them.

If the build or a migration fails, the script stops before step 6 and the old container keeps serving.

## One-time setup

Do this after the server exists (`docs/DEPLOYMENT.md` "First deploy") and one manual `infra/deploy.sh` has worked.

The repo belongs to the personal account **`peacenursery`**, so every GitHub step below (deploy key, secrets, variables) is done signed in as that account: a collaborator can't change them.

### 1. A deploy key that can only deploy

On your machine:

```bash
ssh-keygen -t ed25519 -f pn-deploy -N "" -C github-deploy
```

On the server, append `pn-deploy.pub` to `~/.ssh/authorized_keys` **with the lock in front**:

```
command="/srv/peacenursery/app/infra/deploy.sh",no-port-forwarding,no-agent-forwarding,no-pty ssh-ed25519 AAAA… github-deploy
```

With `command=`, the key runs `deploy.sh` and nothing else, whatever the client asks for. A leaked key can only redeploy `main` (or roll back).

### 2. The server can pull the repo

Already done in the first deploy (`docs/DEPLOYMENT.md` "First deploy", step 3).

### 3. GitHub secrets

GitHub → repo → **Settings → Secrets and variables → Actions → Secrets**:

| Secret | Value |
|---|---|
| `DEPLOY_HOST` | The server's public IP (or hostname) |
| `DEPLOY_USER` | `ubuntu` |
| `DEPLOY_SSH_KEY` | The whole contents of `pn-deploy` (the private key) |
| `DEPLOY_KNOWN_HOSTS` | Output of `ssh-keyscan <DEPLOY_HOST>`, so the runner can tell it's the real server |

Then delete `pn-deploy` from your machine, or keep it in a password manager.

### 4. Switch deploys on

Same page → **Variables** → **New repository variable**: `DEPLOY_ENABLED` = `true`.

Until it's set, pushes to `main` run `check`, `smoke` and `build` only, so the pipeline stays green before the server exists.

### 5. Optional: approve each deploy (needs GitHub Pro: the repo is private)

GitHub → **Settings → Environments → `production`** → **Required reviewers**: add yourself. Each deploy then waits for a click in the Actions tab.

### 6. Optional: protect `main` (needs GitHub Pro too)

GitHub → **Settings → Branches → Add rule** for `main`: require a pull request, and require the `check`, `smoke` and `build` checks to pass. Then nothing reaches the server without green CI.

## Day to day

| You want to | Do |
|---|---|
| Ship a change | Merge (or push) to `main`. Watch it in the Actions tab. |
| See why CI failed | Actions → the run → the red job. `smoke` prints the dev server log on failure. |
| Run the same checks locally | `bunx tsc --noEmit && bun run lint && bun test scripts/smoke` (dev server running; `docs/DEPLOYMENT.md` "Local development") |
| Roll back | `ssh -i pn-deploy ubuntu@<host> rollback`, or on the server `infra/deploy.sh rollback`. Restarts the previous image. Migrations aren't undone, so keep them additive (add columns, don't drop them in the same release). |
| Deploy without CI (emergency) | On the server: `infra/deploy.sh` |
| Pause deploys | Set `DEPLOY_ENABLED` to `false`. |

## When something breaks

| Symptom | Likely cause | Fix |
|---|---|---|
| `deploy` fails at "Permission denied (publickey)" | `DEPLOY_SSH_KEY` doesn't match the line in `authorized_keys` | Re-paste the private key; check the `.pub` line on the server |
| `deploy` fails at "Host key verification failed" | `DEPLOY_KNOWN_HOSTS` is stale (server rebuilt) | Run `ssh-keyscan` again and update the secret |
| `deploy` fails in `git fetch` | The server's GitHub deploy key is missing | `docs/DEPLOYMENT.md` "First deploy", step 3 |
| `deploy` fails in the build | Out of memory or disk on the server | `df -h`, `docker system prune -af`; the old container is still serving |
| `smoke` fails, but it passes locally | A test depends on local data or env | Run `bun test scripts/smoke/<file>` with a fresh database (`docs/DEPLOYMENT.md` "Local development") |
| Site down after a deploy | The new container fails its health check | `docker logs peacenursery-app-1 --tail 100`, then `infra/deploy.sh rollback` |
