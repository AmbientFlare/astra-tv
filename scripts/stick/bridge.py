#!/usr/bin/env python3
"""Strict, loopback-only relay for isolated Astra telemetry validation."""
from __future__ import annotations

import argparse
import http.client
import json
import math
import os
import re
import stat
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

COLLECTOR_HOST = "127.0.0.1"
COLLECTOR_PORT = 8787
COLLECTOR_PATH = "/ingest"
MAX_BODY_BYTES = 256 * 1024
MAX_BATCH = 40
UPSTREAM_TIMEOUT = 4.0


class InvalidPayload(ValueError):
    pass


def _no_duplicate_pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise InvalidPayload("duplicate JSON key")
        result[key] = value
    return result


def decode_json(raw: bytes) -> Any:
    try:
        return json.loads(raw.decode("utf-8"), object_pairs_hook=_no_duplicate_pairs,
                          parse_constant=lambda _value: (_ for _ in ()).throw(InvalidPayload("invalid number")))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise InvalidPayload("invalid JSON") from exc


def load_schema(path: Path) -> dict[str, Any]:
    schema = decode_json(path.read_bytes())
    if (not isinstance(schema, dict) or set(schema) != {"events", "numbers", "flags", "enums"}
            or not isinstance(schema["events"], list)
            or not isinstance(schema["numbers"], list)
            or not isinstance(schema["flags"], list)
            or not isinstance(schema["enums"], dict)):
        raise ValueError("validation-schema.json has an invalid shape")
    for key in ("events", "numbers", "flags"):
        values = schema[key]
        if any(not isinstance(item, str) or not item for item in values) or len(set(values)) != len(values):
            raise ValueError("validation schema contains invalid names")
    for key, values in schema["enums"].items():
        if (not isinstance(key, str) or not key or not isinstance(values, list)
                or any(not isinstance(value, str) or not value for value in values)
                or len(set(values)) != len(values)):
            raise ValueError("validation schema contains invalid enum")
    names = set(schema["numbers"]) | set(schema["flags"]) | set(schema["enums"])
    if len(names) != len(schema["numbers"]) + len(schema["flags"]) + len(schema["enums"]):
        raise ValueError("validation schema field categories overlap")
    return schema


def validate_payload(payload: Any, schema: dict[str, Any]) -> list[dict[str, Any]]:
    if not isinstance(payload, dict) or set(payload) != {"batch"}:
        raise InvalidPayload("expected batch envelope")
    batch = payload["batch"]
    if not isinstance(batch, list) or not 1 <= len(batch) <= MAX_BATCH:
        raise InvalidPayload("batch size must be 1..40")
    allowed_fields = set(schema["numbers"]) | set(schema["flags"]) | set(schema["enums"])
    clean: list[dict[str, Any]] = []
    for event in batch:
        if not isinstance(event, dict) or set(event) != {"v", "inst", "build", "ts", "ev", "d"}:
            raise InvalidPayload("invalid event envelope")
        if not isinstance(event["v"], int) or isinstance(event["v"], bool) or event["v"] != 1:
            raise InvalidPayload("unsupported event version")
        if event["inst"] != "validation":
            raise InvalidPayload("invalid instance")
        if not isinstance(event["build"], str) or not re.fullmatch(r"[0-9]{10}", event["build"]):
            raise InvalidPayload("invalid build")
        ts = event["ts"]
        if not isinstance(ts, int) or isinstance(ts, bool) or ts < 0 or ts > int(time.time() * 1000) + 86_400_000:
            raise InvalidPayload("invalid timestamp")
        if not isinstance(event["ev"], str) or event["ev"] not in schema["events"]:
            raise InvalidPayload("unknown event")
        data = event["d"]
        if not isinstance(data, dict) or not set(data) <= allowed_fields:
            raise InvalidPayload("unknown event field")
        for key, value in data.items():
            if key in schema["numbers"]:
                if (isinstance(value, bool) or not isinstance(value, (int, float))
                        or abs(value) > 1e20 or not math.isfinite(value)):
                    raise InvalidPayload("invalid numeric field")
            elif key in schema["flags"]:
                if not isinstance(value, bool):
                    raise InvalidPayload("invalid flag field")
            elif key in schema["enums"]:
                if not isinstance(value, str) or value not in schema["enums"][key]:
                    raise InvalidPayload("invalid enum field")
            else:
                raise InvalidPayload("unknown field")
        clean.append({"v": 1, "inst": "validation", "build": event["build"],
                      "ts": ts, "ev": event["ev"], "d": data})
    return clean


def get_token() -> str:
    token = os.environ.get("ASTRA_COLLECTOR_TOKEN", "").strip()
    if not token or "\n" in token or "\r" in token:
        raise RuntimeError("telemetry token unavailable")
    return token


class BoundedOutput:
    def __init__(self, path: Path, limit: int):
        self.path = path
        self.limit = limit
        self.lock = threading.Lock()

    def reserve(self, encoded: bytes) -> None:
        with self.lock:
            current = self.path.stat().st_size if self.path.exists() else 0
            if current + len(encoded) > self.limit:
                raise OverflowError("output limit reached")

    def append(self, encoded: bytes) -> None:
        with self.lock:
            flags = os.O_WRONLY | os.O_CREAT | os.O_APPEND
            if hasattr(os, "O_NOFOLLOW"):
                flags |= os.O_NOFOLLOW
            fd = os.open(self.path, flags, 0o600)
            try:
                os.fchmod(fd, 0o600)
                st = os.fstat(fd)
                if not stat.S_ISREG(st.st_mode) or st.st_size + len(encoded) > self.limit:
                    raise OverflowError("output limit reached")
                with os.fdopen(fd, "ab", closefd=False) as stream:
                    stream.write(encoded)
            finally:
                os.close(fd)


class RelayServer(HTTPServer):
    allow_reuse_address = False

    def __init__(self, address: tuple[str, int], schema: dict[str, Any],
                 token_provider=get_token, output: BoundedOutput | None = None):
        self.schema = schema
        self.token_provider = token_provider
        self.output = output
        super().__init__(address, RelayHandler)
        self.socket.settimeout(2.0)


class RelayHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    server: RelayServer

    def setup(self) -> None:
        super().setup()
        self.connection.settimeout(5.0)

    def log_message(self, _format: str, *_args: Any) -> None:
        return

    def _reply(self, status: int, body: dict[str, Any]) -> None:
        raw = json.dumps(body, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(raw)
        self.close_connection = True

    def do_POST(self) -> None:
        if self.path != "/ingest":
            self._reply(404, {"status": "error", "accepted": 0})
            return
        if self.headers.get("Transfer-Encoding") is not None:
            self._reply(400, {"status": "error", "accepted": 0})
            return
        length_header = self.headers.get("Content-Length")
        if length_header is None or not length_header.isascii() or not length_header.isdigit():
            self._reply(411, {"status": "error", "accepted": 0})
            return
        length = int(length_header) if len(length_header) <= 8 else MAX_BODY_BYTES + 1
        if length > MAX_BODY_BYTES:
            self._reply(413, {"status": "error", "accepted": 0})
            return
        try:
            raw = self.rfile.read(length)
            if len(raw) != length:
                raise InvalidPayload("incomplete body")
            clean = validate_payload(decode_json(raw), self.server.schema)
            encoded = json.dumps({"batch": clean}, separators=(",", ":"), allow_nan=False).encode("utf-8") + b"\n"
            records = b"".join(json.dumps(row, separators=(",", ":")).encode() + b"\n" for row in clean)
            if self.server.output:
                self.server.output.reserve(records)
            token = self.server.token_provider()
            conn = http.client.HTTPConnection(COLLECTOR_HOST, COLLECTOR_PORT, timeout=UPSTREAM_TIMEOUT)
            try:
                conn.request("POST", COLLECTOR_PATH, body=encoded,
                             headers={"Content-Type": "application/json", "X-Astra-Token": token,
                                      "Content-Length": str(len(encoded)), "Connection": "close"})
                response = conn.getresponse()
                upstream_status = response.status
                response.read(1024)
            finally:
                conn.close()
            if upstream_status < 200 or upstream_status >= 300:
                self._reply(502, {"status": "error", "accepted": 0})
                return
            if self.server.output:
                self.server.output.append(records)
            self._reply(200, {"status": "ok", "accepted": len(clean)})
        except (InvalidPayload, RecursionError):
            self._reply(400, {"status": "error", "accepted": 0})
        except OverflowError:
            self._reply(507, {"status": "error", "accepted": 0})
        except (OSError, RuntimeError, http.client.HTTPException):
            self._reply(502, {"status": "error", "accepted": 0})


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8788)
    parser.add_argument("--output", type=Path, help="optional mode-0600 sanitized JSONL capture")
    parser.add_argument("--max-output-bytes", type=int, default=1_000_000)
    args = parser.parse_args()
    if not 0 <= args.port <= 65535 or args.max_output_bytes <= 0:
        parser.error("invalid port or output limit")
    schema_path = Path(__file__).resolve().parents[2] / "src/services/telemetry/validation-schema.json"
    schema = load_schema(schema_path)
    output = BoundedOutput(args.output, args.max_output_bytes) if args.output else None
    server = RelayServer(("127.0.0.1", args.port), schema, output=output)
    try:
        server.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
