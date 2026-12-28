"""Render-only WSGI gateway. Local Compose uses the original SearXNG app."""
import hmac
import os
from urllib.parse import parse_qs

token = os.environ.pop("SEARXNG_API_TOKEN")
if len(token) < 32 or len(os.environ.get("SEARXNG_SECRET", "")) < 32:
    raise RuntimeError("Search credentials missing or too short")

from searx.webapp import app as search

expected = ("Bearer " + token).encode()


def app(environ, start_response):
    def respond(status, body):
        start_response(status, [("Cache-Control", "no-store"), ("Content-Type", "text/plain")])
        return [body]

    path = environ.get("PATH_INFO")
    if path == "/healthz":
        return respond("200 OK", b"ok")
    auth = environ.pop("HTTP_AUTHORIZATION", "").encode()
    if not hmac.compare_digest(auth, expected):
        return respond("403 Forbidden", b"Forbidden")
    if path != "/search" or environ["REQUEST_METHOD"] != "GET":
        return respond("404 Not Found", b"Not found")
    params = parse_qs(environ.get("QUERY_STRING", ""), keep_blank_values=True)
    if (params.get("format") != ["json"] or set(params) - {"q", "engines", "categories", "format"}
            or len(params.get("q", [])) != 1 or not 1 <= len(params["q"][0]) <= 500):
        return respond("400 Bad Request", b"Invalid search")
    return search(environ, start_response)
