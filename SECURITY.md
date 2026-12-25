# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| Latest stable | :white_check_mark: |
| Older releases | :x: |

Only the latest stable release receives security updates. Update to the latest release before reporting an issue; fixes are not guaranteed to be backported.

## Reporting a Vulnerability

Please report suspected vulnerabilities privately. Do not open a public issue or pull request containing exploit details, credentials, personal data, or information that could put an installation at risk.

For this GitHub mirror, use **Report a vulnerability** on the repository's **Security** tab to create a private GitHub Security Advisory. If private vulnerability reporting is unavailable, contact the maintainer through the private contact options on the [GitHub profile](https://github.com/zknld) and ask for a secure reporting channel. Do not post technical details publicly while arranging contact.

Include, where possible:

- The affected release, deployment type, and relevant configuration (with secrets removed).
- A concise description of the security impact and the conditions needed to reproduce it.
- Steps to reproduce or a minimal proof of concept, avoiding access to or modification of other people's data.
- Any suggested mitigation.

The maintainer will review reports and may ask for additional information. This is a personal project, so no response or remediation timeline is guaranteed. If possible, the maintainer will acknowledge the report, provide updates during investigation, and explain whether it is accepted or declined. Accepted reports may result in a fix or mitigation in a future release; fixes are not guaranteed for unsupported releases. Please allow time for investigation and a fix before public disclosure.

## Scope and security notes

In-scope issues include authentication or session bypass, exposure or modification of installation data, vulnerabilities in the application or its dependencies, and security problems in the supported Docker deployment.

Paimon's Ledger is a self-hosted, single-password application: an installation has one shared `APP_PASSWORD`, not separate user accounts. The application does not connect to a game account or import game wish history. The repository is a personal project, has not been independently security audited, and is not represented as production-ready.

For safer deployments:

- Use a long, unique `APP_PASSWORD` and keep it out of source control and public logs.
- Keep the persistent `data` directory, including `.auth-session.key`, private and backed up. Protect exported JSON backups and the `backup` directory as they contain tracker data.
- Use HTTPS and restrict access to a trusted network when exposing the application beyond localhost.
- Set `APP_TRUSTED_CLIENT_IP_HEADER` only behind a trusted reverse proxy that overwrites the configured header. Leave it unset for direct access; do not trust client-supplied forwarding headers.
- Keep the application and its Docker image updated. Automatic database snapshots are an additional safeguard, not a substitute for independent backups.

Security issues in upstream dependencies should be reported to their respective maintainers as well. Please do not report game mechanics, forecast accuracy, or version-schedule inaccuracies as security vulnerabilities unless they create a separate security impact.
