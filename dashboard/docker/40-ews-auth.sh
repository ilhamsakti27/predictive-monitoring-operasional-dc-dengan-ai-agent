#!/bin/sh
# Dashboard login (HTTP basic auth over the whole site, API included) from DASHBOARD_USER / DASHBOARD_PASSWORD.
# The password is stored hashed (apr1). Without DASHBOARD_PASSWORD the dashboard stays open (local use only).
set -eu
if [ -n "${DASHBOARD_PASSWORD:-}" ]; then
  printf '%s:%s\n' "${DASHBOARD_USER:-ews}" "$(openssl passwd -apr1 "$DASHBOARD_PASSWORD")" > /etc/nginx/ews.htpasswd
  chown root:nginx /etc/nginx/ews.htpasswd
  chmod 640 /etc/nginx/ews.htpasswd
  printf 'auth_basic "EWS Serpong";\nauth_basic_user_file /etc/nginx/ews.htpasswd;\n' > /etc/nginx/ews-auth.conf
  echo "Dashboard login enabled for user ${DASHBOARD_USER:-ews}."
else
  : > /etc/nginx/ews-auth.conf
  echo "WARNING: DASHBOARD_PASSWORD is empty, the dashboard has no login. Set it in .env before opening port ${DASHBOARD_PORT:-8080} to a network." >&2
fi
