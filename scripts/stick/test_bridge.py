import json
import os
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import bridge


SCHEMA = {
    "events": ["playback", "startup"],
    "numbers": ["duration_ms", "count"],
    "flags": ["direct"],
    "enums": {"result": ["ok", "failed"], "kind": ["video", "audio"]},
}


def valid_event(**updates):
    event = {
        "v": 1,
        "inst": "validation",
        "build": "1234567890",
        "ts": int(time.time() * 1000),
        "ev": "playback",
        "d": {"duration_ms": 1200, "direct": True, "result": "ok"},
    }
    event.update(updates)
    return event


class CollectorHandler(BaseHTTPRequestHandler):
    records = []
    authorization = None

    def do_POST(self):
        type(self).authorization = self.headers.get("X-Astra-Token")
        length = int(self.headers["Content-Length"])
        body = json.loads(self.rfile.read(length))
        type(self).records.append((self.path, body))
        self.send_response(202)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, *_args):
        pass


class BridgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.collector = ThreadingHTTPServer(("127.0.0.1", 0), CollectorHandler)
        cls.collector_thread = threading.Thread(target=cls.collector.serve_forever, daemon=True)
        cls.collector_thread.start()
        bridge.COLLECTOR_HOST = "127.0.0.1"
        bridge.COLLECTOR_PORT = cls.collector.server_address[1]

    @classmethod
    def tearDownClass(cls):
        cls.collector.shutdown()
        cls.collector.server_close()

    def setUp(self):
        CollectorHandler.records.clear()
        CollectorHandler.authorization = None
        self.temp = tempfile.TemporaryDirectory()
        self.schema = bridge.load_schema(self._schema_path())
        self.tokens = []
        self.server = bridge.RelayServer(("127.0.0.1", 0), self.schema,
                                         token_provider=lambda: self.tokens.append("called") or "opaque-test-token")
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}/ingest"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.temp.cleanup()

    def _schema_path(self):
        path = Path(self.temp.name) / "validation-schema.json"
        path.write_text(json.dumps(SCHEMA))
        return path

    def post(self, payload, path="/ingest", raw=None):
        body = raw if raw is not None else json.dumps(payload).encode()
        req = Request(self.url.rsplit("/", 1)[0] + path, data=body, method="POST",
                      headers={"Content-Type": "application/json"})
        try:
            response = urlopen(req, timeout=2)
        except HTTPError as err:
            return err.code, json.loads(err.read())
        with response:
            return response.status, json.loads(response.read())

    def test_valid_allowlisted_batch_forwards_only_to_ingest_and_hides_token(self):
        status, result = self.post({"batch": [valid_event(), valid_event(ev="startup", d={})]})
        self.assertEqual((status, result), (200, {"status": "ok", "accepted": 2}))
        self.assertEqual(CollectorHandler.records[0][0], "/ingest")
        self.assertEqual(len(CollectorHandler.records[0][1]["batch"]), 2)
        self.assertEqual(CollectorHandler.authorization, "opaque-test-token")
        self.assertNotIn("opaque-test-token", json.dumps(result))

    def test_rejects_extra_envelope_fields_and_unapproved_strings_before_token_lookup(self):
        bad = valid_event()
        bad["user"] = "nope"
        status, result = self.post({"batch": [bad]})
        self.assertEqual((status, result["accepted"]), (400, 0))
        self.assertEqual(self.tokens, [])
        bad = valid_event(d={"result": "arbitrary user supplied text"})
        status, result = self.post({"batch": [bad]})
        self.assertEqual((status, result["accepted"]), (400, 0))
        self.assertEqual(self.tokens, [])

    def test_rejects_unknown_fields_types_events_and_batch_over_40(self):
        cases = [
            {"batch": [valid_event(d={"mystery": 1})]},
            {"batch": [valid_event(d={"direct": "true"})]},
            {"batch": [valid_event(d={"result": ["ok"]})]},
            {"batch": [valid_event(v=1.0)]},
            {"batch": [valid_event(ev="not-allowlisted")]},
            {"batch": [valid_event()] * 41},
        ]
        for payload in cases:
            status, result = self.post(payload)
            self.assertEqual((status, result["accepted"]), (400, 0))
        self.assertEqual(self.tokens, [])

    def test_rejects_non_ingest_paths_and_oversized_body(self):
        self.assertEqual(self.post({"batch": [valid_event()]}, path="/anything")[0], 404)
        status, result = self.post({}, raw=b" " * (bridge.MAX_BODY_BYTES + 1))
        self.assertEqual((status, result["accepted"]), (413, 0))
        self.assertEqual(self.tokens, [])

    def test_optional_output_is_mode_600_and_respects_byte_limit(self):
        output_path = Path(self.temp.name) / "capture.jsonl"
        self.server.output = bridge.BoundedOutput(output_path, 2048)
        status, _ = self.post({"batch": [valid_event()]})
        self.assertEqual(status, 200)
        self.assertEqual(output_path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(json.loads(output_path.read_text())["inst"], "validation")
        self.server.output = bridge.BoundedOutput(output_path, output_path.stat().st_size)
        status, result = self.post({"batch": [valid_event()]})
        self.assertEqual((status, result["accepted"]), (507, 0))


if __name__ == "__main__":
    unittest.main()
