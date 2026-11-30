#!/usr/bin/env python3
import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("provenance", pathlib.Path(__file__).with_name("release-provenance.py"))
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)

class ProvenanceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.directory = pathlib.Path(self.tmp.name) / "release"
        self.directory.mkdir()
        self.approval = pathlib.Path(self.tmp.name) / "acceptance.json"
        self.sha = "a" * 40

    def prepare(self, channel="direct"):
        names = ["Clutter_1.2.3_universal.zip", "Clutter_1.2.3_universal.dmg", "appcast.xml", "SHA256SUMS"] if channel == "direct" else ["Clutter-AppStore.pkg"]
        for n in names:
            (self.directory / n).write_text(n)
        p.prepare(self.directory, channel, "1.2.3", "7", self.sha)
        self.record = {"schema": 1, "approved": True, "source": self.sha, "channel": channel,
                       "version": "1.2.3", "build": "7", "provenance_sha256": p.digest(self.directory / p.RECORD),
                       "gates": {g: "owner evidence reference" for g in p.GATES}}
        self.approval.write_text(json.dumps(self.record))

    def verify(self, channel="direct", sha=None):
        return p.verify(self.directory, channel, "1.2.3", "7", sha or self.sha, self.approval)

    def test_exact_retry(self):
        self.prepare()
        self.assertEqual(self.verify(), self.verify())

    def test_changed_bytes(self):
        self.prepare()
        (self.directory / "appcast.xml").write_text("changed")
        with self.assertRaises(ValueError):
            self.verify()

    def test_missing_approval(self):
        self.prepare()
        self.approval.unlink()
        with self.assertRaises(ValueError):
            self.verify()

    def test_wrong_source(self):
        self.prepare()
        with self.assertRaises(ValueError):
            self.verify(sha="b" * 40)

    def test_wrong_channel(self):
        self.prepare("appstore")
        with self.assertRaises(ValueError):
            self.verify("direct")

    def test_appstore_and_missing_gate(self):
        self.prepare("appstore")
        self.verify("appstore")
        del self.record["gates"]["native"]
        self.approval.write_text(json.dumps(self.record))
        with self.assertRaises(ValueError):
            self.verify("appstore")

    def test_unexpected_artifact(self):
        self.prepare()
        (self.directory / "extra").touch()
        with self.assertRaises(ValueError):
            self.verify()

    def test_dirty_source(self):
        with patch.dict(p.os.environ, {"CLUTTER_RELEASE_SOURCE": self.sha}), patch.object(p.subprocess, "check_output", side_effect=[self.sha, " M file"]):
            with self.assertRaises(ValueError):
                p.source()

    def test_clean_source(self):
        with patch.dict(p.os.environ, {"CLUTTER_RELEASE_SOURCE": self.sha}), patch.object(p.subprocess, "check_output", side_effect=[self.sha, ""]):
            self.assertEqual(p.source(), self.sha)

if __name__ == "__main__":
    unittest.main()
