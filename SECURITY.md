# Security Policy

## Supported versions

Only the latest version on the `main` branch (and the hosted app built from it) receives fixes.

## Reporting a vulnerability

Please **do not open a public issue** for security problems.
Report privately via [GitHub Security Advisories](https://github.com/NachiketPatil26/readez/security/advisories/new).
Include steps to reproduce and, if possible, a sample file. You'll get a response within a week.

Areas of particular interest:

- Malicious book files (EPUB/MOBI/PDF/FB2) that execute script or escape sanitisation
- The `api/proxy.ts` edge function (it must only fetch allow-listed hosts)
- Anything that could leak a user's library or reading data off the device
