# Isolated staging proposal — not deployed

Do not run this stack on the live production host without a separately reviewed infrastructure plan and explicit approval. No staging hostname, bind IP, policy URL or production secret has been supplied. No containers, DNS or infrastructure were changed while preparing these files.

This separate Compose project uses bridge networks, a dedicated Mongo instance/database and least-privilege application user, private database networking, dedicated uploads/TLS volumes, a shared HTTPS gateway, and the existing backend. It has no host-network mode, production uploads bind mount, production database connection or default accounts. Backend/frontend build contexts exclude environment files, uploads and secrets. The database image tag is a template input; pin reviewed image digests before actual provisioning.

After approval of a separate staging host, DNS, firewall and configuration:

1. Copy `environment.example` to an ignored `.env` here. Populate only approved staging host/IP and new independent secrets. Application database password must be base64url and at least 32 characters, as checked by initialization. Session secret must also be at least 32 characters. Never copy production secrets.
2. Review the build/configuration with the owner. Compose rejects missing values. Do not print expanded Compose configuration containing passwords into chat/logs.
3. Provision only on that approved host using this exact Compose file/project, not the root production Compose file. Ports 80/443 require a dedicated approved host/interface. The HTTPS gateway obtains a certificate for the actual approved hostname.
4. Provision synthetic test organizations/accounts through a reviewed one-time procedure; no production backup/import. Run all tenant/role, file and assessment workflows. Mail remains unconfigured; use an approved mail sandbox if needed.
5. Review password/session migration, media ownership and rollback. Approve production rollout separately after acceptance. This template has not been built or run against Docker infrastructure in this session.

Use [the staging architecture review](../../docs/mobile/staging-proposal.md) and [local development](../../docs/mobile/local-development.md) while hosting decisions are pending. Volume/project names deliberately differ from production; do not share any volume or database with the live deployment.
