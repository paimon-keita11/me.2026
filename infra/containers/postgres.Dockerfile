FROM postgres:16@sha256:a58e0deb74f7f4e9241cabc21dc18b9ba9d1e6d311fe099edbfd52fc8692c811
RUN rm -f /usr/local/bin/gosu /etc/ssl/private/ssl-cert-snakeoil.key /etc/ssl/certs/ssl-cert-snakeoil.pem
USER postgres
HEALTHCHECK CMD pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"
