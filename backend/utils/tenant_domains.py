"""Domain trust shared by the gateway, authentication, and Android directory."""

import ipaddress
import os
import re
import socket
import ssl
from urllib.parse import urlsplit

from flask import g, jsonify, request
from werkzeug.middleware.proxy_fix import ProxyFix


DOMAIN_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\Z")
TENANT_CODE = re.compile(r"[a-zA-Z0-9_-]{1,64}\Z")


def canonical_domain(value):
    if not isinstance(value, str) or len(value) > 254:
        raise ValueError("Enter a DNS domain name")
    try:
        domain = value.strip().removesuffix(".").encode("idna").decode("ascii").lower()
    except UnicodeError as error:
        raise ValueError("Enter a DNS domain name") from error
    labels = domain.split(".")
    if len(domain) > 253 or len(labels) < 2 or labels[-1].isdigit() or not all(map(DOMAIN_LABEL.fullmatch, labels)):
        raise ValueError("Enter a DNS domain name")
    return domain


def bootstrap_mapping():
    host = os.getenv("SHINE_BOOTSTRAP_DOMAIN", "").strip()
    return (canonical_domain(host), os.getenv("SHINE_BOOTSTRAP_TENANT", "default")) if host else (None, None)


def find_domain(db, host):
    bootstrap_host, bootstrap_tenant = bootstrap_mapping()
    if host and host == bootstrap_host:
        return {"_id": host, "tenantId": bootstrap_tenant, "status": "verified"}
    return db.tenant_domains.find_one({"_id": host, "status": "verified"}) if host else None


def resolve_tenant(db, *, tenant=None, domain=None):
    if domain:
        entry = find_domain(db, canonical_domain(domain))
    else:
        if not isinstance(tenant, str) or not TENANT_CODE.fullmatch(tenant):
            raise ValueError("Enter a valid institution code")
        org = db.organizations.find_one({"tenantId": tenant})
        bootstrap_host, bootstrap_tenant = bootstrap_mapping()
        host = (org or {}).get("primaryDomain") or (bootstrap_host if tenant == bootstrap_tenant else None)
        entry = find_domain(db, host)
        if entry and entry["tenantId"] != tenant:
            return None
    if not entry:
        return None
    org = db.organizations.find_one({"tenantId": entry["tenantId"]})
    if not org or org.get("status") in {"inactive", "suspended"}:
        return None
    return {"tenantId": entry["tenantId"], "origin": f"https://{entry['_id']}",
            "name": org.get("brandTitle") or org.get("name") or entry["tenantId"],
            "screenProtection": ((org.get("securityPolicy") or {}).get("enforceScreenShield") is not False
                                 and (org.get("features") or {}).get("screenProtection") is not False)}


def install_domain_context(app):
    required = os.getenv("SHINE_REQUIRE_VERIFIED_DOMAINS", "false").lower() == "true"
    proxy_hops = int(os.getenv("SHINE_TRUSTED_HTTPS_PROXY_HOPS", "0"))
    if proxy_hops:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxy_hops, x_proto=proxy_hops, x_host=0, x_port=0, x_prefix=0)
    if not required:
        return
    bootstrap_host, bootstrap_tenant = bootstrap_mapping()
    if not bootstrap_host or not TENANT_CODE.fullmatch(bootstrap_tenant):
        raise RuntimeError("Verified domain mode requires a configured bootstrap domain and tenant")

    @app.before_request
    def require_verified_domain():
        if request.path == "/" and request.method in {"GET", "HEAD"}:
            return None  # The backend health probe contains no tenant data.
        if not request.is_secure:
            return jsonify({"error": "HTTPS is required"}), 400
        try:
            authority = urlsplit(f"//{request.host}")
            host = canonical_domain(authority.hostname)
            if authority.port not in {None, 443} or authority.username is not None or authority.path or authority.query or authority.fragment:
                raise ValueError("Invalid request authority")
        except ValueError:
            return jsonify({"error": "Unregistered institution domain"}), 421
        from config.db import get_raw_db

        entry = find_domain(get_raw_db(), host)
        if not entry:
            return jsonify({"error": "Unregistered institution domain"}), 421
        g.verified_tenant_id = entry["tenantId"]
        g.verified_tenant_domain = host
        return None


def verify_ownership(domain, token):
    import dns.exception
    import dns.resolver

    try:
        answers = dns.resolver.resolve(f"_shine-tenant.{domain}.", "TXT", lifetime=4.0, search=False)
        if not any(b"".join(answer.strings) == f"vsc-tenant={token}".encode("ascii") for answer in answers):
            return False
        addresses = socket.getaddrinfo(domain, 443, type=socket.SOCK_STREAM)
        public = [item for item in addresses if ipaddress.ip_address(item[4][0]).is_global]
        if not public or len(public) != len(addresses):
            return False
        context = ssl.create_default_context()
        # Make a TLS handshake to the checked address only. Send no HTTP request.
        for family, socktype, protocol, _, address in public[:4]:
            try:
                with socket.socket(family, socktype, protocol) as connection:
                    connection.settimeout(3)
                    connection.connect(address)
                    with context.wrap_socket(connection, server_hostname=domain):
                        return True
            except OSError:
                continue
    except (OSError, dns.exception.DNSException):
        return False
    return False
