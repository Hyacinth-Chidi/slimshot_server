# Running the SlimShot API on Dokploy

Dokploy (https://dokploy.techfamz.com, project **Slimshot**) builds and runs
`docker-compose.yml`. It replaces `deploy.sh`, the push webhook and the hand-edited `.env`
described in [vps-setup.md](vps-setup.md).

| To | Do |
|---|---|
| Deploy new code | Push to `main`. Dokploy builds it, applies the migrations, then restarts the API. |
| Change a setting | The service's **Environment** tab, save, then **Deploy** |
| Read the logs | The service's **Logs** tab |
| Undo a bad deploy | `git revert` it and push |

## How a deploy works

1. The images are built. If that fails, the running API is not touched.
2. `migrate` applies the database migrations and the seed.
3. The API restarts only if `migrate` succeeded.

Dokploy writes the Environment tab to `.env` beside `docker-compose.yml` on every deploy, so
edits made to that file on the server are lost.

## Settings that differ from vps-setup.md

- **`TRUST_PROXY=2`** while nginx sits in front of Dokploy's Traefik. Once nginx is removed,
  set it to `1`. With the wrong number, sign-in limits see a proxy's address, not the visitor's.

## The data

Postgres and Redis live in the Docker volumes `slimshot-postgres-data` and
`slimshot-redis-data`. They are `external`: neither a deploy nor deleting the service in Dokploy
removes them. If they are missing, a deploy stops with `external volume … not found` rather
than starting on an empty database.

## Restoring a backup

The steps in [vps-setup.md](vps-setup.md#restoring) are the same, but run them from Dokploy's
copy of the code:

```bash
cd /etc/dokploy/compose/slimshot-server-*/code
./deploy/scripts/restore-db.sh --check 'https://…'
```

Don't deploy while a restore is running: Dokploy doesn't know about the restore's lock.
