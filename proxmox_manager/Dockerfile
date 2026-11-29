ARG BUILD_FROM=guacamole/guacd:1.6.0
FROM ${BUILD_FROM}

USER root
ENV PYTHONUNBUFFERED=1

# Python für die App (guacd ist im Basis-Image bereits enthalten)
RUN apk add --no-cache \
        python3 \
        py3-aiohttp \
        py3-yarl \
        py3-paho-mqtt \
        py3-paramiko \
        ca-certificates \
        curl \
        bash

COPY rootfs /

# xterm.js (Terminal im Browser) – noVNC und Guacamole-Client liegen bereits im Repository
ARG XTERM_VERSION=5.5.0
ARG XTERM_FIT_VERSION=0.10.0
RUN mkdir -p /tmp/x /opt/pvm/web/vendor/xterm \
    && curl -fsSL "https://registry.npmjs.org/@xterm/xterm/-/xterm-${XTERM_VERSION}.tgz" | tar -xz -C /tmp/x \
    && cp /tmp/x/package/lib/xterm.js /tmp/x/package/css/xterm.css /opt/pvm/web/vendor/xterm/ \
    && rm -rf /tmp/x && mkdir -p /tmp/x \
    && curl -fsSL "https://registry.npmjs.org/@xterm/addon-fit/-/addon-fit-${XTERM_FIT_VERSION}.tgz" | tar -xz -C /tmp/x \
    && cp /tmp/x/package/lib/addon-fit.js /opt/pvm/web/vendor/xterm/ \
    && rm -rf /tmp/x \
    && chmod 755 /run.sh

# Eigene, schnelle Statusprüfung (die des guacd-Images läuft nur alle 5 Minuten und hält HA so lange
# auf „startet“). Die App legt /tmp/pvm_ready an, sobald die Weboberfläche bereit ist.
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 CMD test -f /tmp/pvm_ready || exit 1

WORKDIR /opt/pvm
ENTRYPOINT []
CMD ["/run.sh"]
