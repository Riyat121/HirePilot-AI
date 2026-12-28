FROM searxng/searxng@sha256:27a13eaba790db540066cde2a9de11fb2fe1b57dccea0c18da84dea054d989e6
WORKDIR /usr/local/searxng
COPY searxng/settings.yml /etc/searxng/settings.yml
COPY deploy/search.py hirepilot_search.py
# Keep upstream initialization and fail the build if its launch target changes.
RUN grep -q 'granian searx.webapp:app$' entrypoint.sh && sed -i 's/granian searx.webapp:app$/granian hirepilot_search:app/' entrypoint.sh
ENV GRANIAN_HOST=0.0.0.0 GRANIAN_WORKERS=1 GRANIAN_BLOCKING_THREADS=2
ENTRYPOINT ["/bin/sh", "-ec", "export SEARXNG_PORT=${PORT:-10000}; exec ./entrypoint.sh"]
