# Local development only. No dependency on withdrawn Docker Hub MinIO images.
# Upstream release/license: https://github.com/minio/minio/releases/tag/RELEASE.2025-10-15T17-29-55Z
FROM golang:1.24-bookworm AS server-build
ARG MINIO_TAG=RELEASE.2025-10-15T17-29-55Z
RUN CGO_ENABLED=0 GOBIN=/out go install github.com/minio/minio@${MINIO_TAG}

FROM golang:1.24-bookworm AS client-build
ARG MC_TAG=RELEASE.2025-08-13T08-35-41Z
RUN CGO_ENABLED=0 GOBIN=/out go install github.com/minio/mc@${MC_TAG}

FROM debian:bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 10001 objectstore && useradd -u 10001 -g objectstore -m objectstore \
    && mkdir -p /data && chown objectstore:objectstore /data
USER 10001:10001

FROM base AS server
COPY --from=server-build /out/minio /usr/local/bin/minio
EXPOSE 9000 9001
ENTRYPOINT ["minio"]
CMD ["server", "/data", "--console-address", ":9001"]

FROM base AS client
COPY --from=client-build /out/mc /usr/local/bin/mc
ENTRYPOINT ["mc"]
