FROM kong:3.9
USER root
RUN apt-get update \
    && apt-get install --yes --no-install-recommends --only-upgrade libc6 libc-bin \
    && rm -rf /var/lib/apt/lists/*
USER kong
HEALTHCHECK CMD ["kong", "health"]
