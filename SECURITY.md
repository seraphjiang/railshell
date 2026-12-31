# Security model

railshell puts a **shell and a file editor in a web page**. Treat the shell
server like SSH.

## Rules

1. **Authenticate every request** in the shell server, including WebSocket
   upgrades and static files. `server/example_fastapi.py` ships a
   **fail-closed** `current_user()` that rejects everything; replace it with a
   real verifier (signed identity from your authenticating proxy, or your OIDC
   session). Never accept an identity header without checking its signature.
2. **Authorize** terminals and files separately from login: only an explicit
   admin list. Non-admins get `hosts: []` and 403/4403.
3. **Hosts are never public.** ttyd and fsapi bind to loopback or a private
   address; only the shell server may reach them (security group / firewall).
   fsapi refuses a non-loopback bind without a token.
4. **Writes need intent.** `POST write` requires your exact `Origin` and the
   `X-Shell: 1` header; a cross-site form cannot set either.
5. **fsapi confinement.** Paths resolve (symlinks followed) inside `FSAPI_ROOTS`;
   `.ssh`, `.aws`, `.gnupg`, `.docker`, `.kube`, `.netrc`, `secrets`, … are denied;
   it runs as an ordinary user; text ≤ 2 MB; every save keeps `FILE.bak`;
   stale saves get 409.
6. **Previews cannot run code.** HTML preview is an `<iframe sandbox>` with no
   permissions; markdown is sanitized; raw files are served with `CSP: sandbox`
   and `nosniff`.
7. **Secrets stay out of the browser and out of logs.** Host tokens live in a
   secret store, are read by the shell server only, and never reach the page.
8. **Shell page CSP:** `default-src 'none'`, `frame-ancestors 'none'` for the
   shell; embedded pages use `frame-ancestors 'self'`.

## Reporting

Please open a private security advisory on the repository instead of a public issue.
