ARG BUILD_FROM
FROM ${BUILD_FROM}

SHELL ["/bin/bash", "-o", "pipefail", "-c"]
ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        python3 \
        python3-aiohttp \
        python3-yarl \
        python3-paho-mqtt \
        ca-certificates \
        curl \
    && rm -rf /var/lib/apt/lists/*

COPY rootfs /

# xterm.js (Terminal im Browser) – noVNC liegt bereits im Repository
ARG XTERM_VERSION=5.5.0
ARG XTERM_FIT_VERSION=0.10.0
RUN mkdir -p /tmp/x /opt/pvm/web/vendor/xterm \
    && curl -fsSL "https://registry.npmjs.org/@xterm/xterm/-/xterm-${XTERM_VERSION}.tgz" | tar -xz -C /tmp/x \
    && cp /tmp/x/package/lib/xterm.js /tmp/x/package/css/xterm.css /opt/pvm/web/vendor/xterm/ \
    && rm -rf /tmp/x && mkdir -p /tmp/x \
    && curl -fsSL "https://registry.npmjs.org/@xterm/addon-fit/-/addon-fit-${XTERM_FIT_VERSION}.tgz" | tar -xz -C /tmp/x \
    && cp /tmp/x/package/lib/addon-fit.js /opt/pvm/web/vendor/xterm/ \
    && rm -rf /tmp/x

RUN chmod 755 /etc/services.d/pvm/run /etc/services.d/pvm/finish
