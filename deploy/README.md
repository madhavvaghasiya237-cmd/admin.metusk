# Hostinger VPS deployment

`admin.metusk.com` uses its own Node.js 24 runtime under `/opt/metusk-admin/node`, a `metusk-admin` system account, the `metusk-admin.service` systemd service, and a loopback-only listener on port 3002. Existing websites and their Node runtime are separate.

Source releases live in `/opt/metusk-admin/releases/<commit>`; `/opt/metusk-admin/current` selects the deployed release. Run `npm ci --include=dev --no-audit --no-fund` with the isolated Node runtime and build the release before changing this symlink. Build-time TypeScript dependencies are needed even when `NODE_ENV=production`. Keep the previous release for rollback. The prepared `.github/workflows/deploy-vps.yml` runs on pushes to `main` in `madhavvaghasiya237-cmd/admin.metusk`. It becomes operational after the deployment helper, restricted deployment account and repository Actions secrets are configured. Until then, a Git push alone does not update the VPS.

Production settings are stored only in `/etc/metusk-admin.env` with root-only permissions. Use `.env.example` for variable names, generate independent secrets for this environment, and set these paths:

```text
BETTER_AUTH_URL=https://admin.metusk.com
AUTH_DATABASE_PATH=/var/lib/metusk-admin/auth.sqlite
SELLER_STORAGE_PATH=/var/lib/metusk-admin/sellers
UPLOAD_STORAGE_PATH=/var/lib/metusk-admin/uploads
PAYOUTS_ENABLED=0
```

Back up the persistent database, private uploads, and encryption keys separately. Never copy development databases, `.env.local`, or saved development passwords to the VPS.

With production environment variables loaded, run `npm run auth:migrate`, `npm run kyc:setup`, and `npm run backend:setup` using the isolated Node runtime. Provision or approve only the owner's chosen production account; public registrations remain pending. The admin uses database records. Storefront activity and recovery delivery require their separate integrations.

Install the service file in `/etc/systemd/system/`. Install the nginx configuration in `sites-available`, link it in `sites-enabled`, and run `nginx -t` before reloading. After DNS resolves to the VPS, use the existing Certbot account to obtain the subdomain certificate and enable HTTPS redirection. Keep Certbot renewal enabled.

Verify the HTTPS login page, unauthenticated API rejection, sign-in/sign-out, service restart, and existing website responses after deployment. Roll back the `current` symlink and restart `metusk-admin.service` if this release fails; database changes require their own migration/backup review.


## GitHub push deployment

The confirmed repository is `https://github.com/madhavvaghasiya237-cmd/admin.metusk`. The local remote name is `metusk`; use `git push metusk main`. This checkout sets `remote.pushDefault=metusk` so an ordinary push does not select the separate `origin` repository.

Install the reviewed `deploy/deploy-vps.sh` as root-owned `/usr/local/sbin/metusk-admin-deploy` with mode 750. Use a dedicated `metusk-deploy` account with an SSH key restricted against forwarding and PTY allocation, and a sudoers rule allowing only that helper. Never grant the deployment account unrestricted sudo. The helper validates the commit argument before use.

Repository Actions secrets: `VPS_HOST`, `VPS_USER`, `VPS_PORT`, `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`. Verify the server host key through the authenticated VPS console before saving the known-hosts entry. The private deployment key stays in GitHub encrypted secrets and private local storage; it must never be committed or printed in logs.

The workflow runs the typecheck and complete test suite before sending the exact Git commit to the VPS. The helper backs up the SQLite database, builds a new release, performs additive migrations, switches the live symlink, restarts the existing service and checks login/API responses. A failed post-activation health check restores the previous code release; database migrations are not automatically reversed. Environment values and private data remain outside source releases. This helper intentionally rejects PostgreSQL until a PostgreSQL backup step is added.
