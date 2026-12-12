ARG UPSTREAM_VERSION=2.9.0
FROM ghcr.io/biolend83/tubehaus:${UPSTREAM_VERSION} AS server
ARG UPSTREAM_VERSION
ARG REVISION
LABEL org.opencontainers.image.source="https://github.com/GoryNickel9/tubehaus" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.version="${UPSTREAM_VERSION}-homelab"
COPY server/ /app/server/
COPY deploy/entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && \
    sed -i "s/^VERSION = .*/VERSION = \"${UPSTREAM_VERSION}\"/" /app/server/parts/base.py && \
    grep -Fq "VERSION = \"${UPSTREAM_VERSION}\"" /app/server/parts/base.py && \
    printf '%s\n' "$REVISION" > /app/homelab-revision && \
    python3 -m py_compile /app/server/tubehaus_server.py /app/server/parts/*.py

FROM ghcr.io/biolend83/tubehaus-web:${UPSTREAM_VERSION} AS web
ARG UPSTREAM_VERSION
ARG REVISION
LABEL org.opencontainers.image.source="https://github.com/GoryNickel9/tubehaus" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.version="${UPSTREAM_VERSION}-homelab"
COPY web/ /srv/web/
COPY deploy/Caddyfile.docker /etc/caddy/Caddyfile
COPY deploy/homelab/assets.sh /tmp/homelab-assets.sh
RUN sh /tmp/homelab-assets.sh "$UPSTREAM_VERSION" "$REVISION" && rm /tmp/homelab-assets.sh
