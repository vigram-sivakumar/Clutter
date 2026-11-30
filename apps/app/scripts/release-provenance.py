#!/usr/bin/env python3
"""Local release provenance gate; owner approval is an explicit trust boundary."""
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys

RECORD = "provenance.json"
GATES = {"full_app", "production_build", "native", "packaged", "channel_checks"}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def digest(path):
    require(path.is_file() and not path.is_symlink(), f"Invalid artifact: {path}")
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def source():
    sha = os.environ.get("CLUTTER_RELEASE_SOURCE", "")
    require(re.fullmatch(r"[0-9a-f]{40}", sha), "Set CLUTTER_RELEASE_SOURCE to the exact approved commit SHA")
    def git(*args):
        return subprocess.check_output(["git", *args], text=True).strip()
    require(git("rev-parse", "HEAD") == sha, "Release source SHA differs from HEAD")
    require(not git("status", "--porcelain", "--untracked-files=all"), "Release source tree must be clean")
    return sha

def artifact_names(directory, channel, version):
    if channel == "direct":
        names = {f"Clutter_{version}_universal.zip", f"Clutter_{version}_universal.dmg", "appcast.xml", "SHA256SUMS"}
        names.update(p.name for p in directory.glob("*.delta"))
        require(len([n for n in names if n.endswith(".delta")]) <= 1, "Unexpected delta inventory")
    elif channel == "appstore":
        names = {"Clutter-AppStore.pkg"}
    else:
        raise ValueError("Unknown channel")
    require(directory.is_dir() and not directory.is_symlink(), "Invalid release directory")
    require({p.name for p in directory.iterdir()} - {RECORD} == names, "Unexpected or missing packaged artifacts")
    return sorted(names)

def manifest(directory, channel, version, build, sha):
    require(re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version), "Invalid version")
    require(re.fullmatch(r"[0-9]+(?:\.[0-9]+){0,2}", build), "Invalid build number")
    return {"schema": 1, "source": sha, "channel": channel, "version": version, "build": build,
            "artifacts": {n: digest(directory / n) for n in artifact_names(directory, channel, version)}}

def prepare(directory, channel, version, build, sha):
    record = manifest(directory, channel, version, build, sha)
    with (directory / RECORD).open("x") as f:
        json.dump(record, f, sort_keys=True, indent=2)
        f.write("\n")

def verify(directory, channel, version, build, sha, approval_path):
    record_path = directory / RECORD
    record_hash = digest(record_path)
    record = json.loads(record_path.read_text())
    require(record == manifest(directory, channel, version, build, sha), "Prepared release provenance differs from current source or artifacts")
    require(approval_path.is_file() and not approval_path.is_symlink(), "Missing explicit owner acceptance record")
    approval = json.loads(approval_path.read_text())
    require(approval.get("schema") == 1 and approval.get("provenance_sha256") == record_hash,
            "Acceptance is not for this exact prepared release")
    require(approval.get("source") == sha and approval.get("channel") == channel and
            approval.get("version") == version and approval.get("build") == build,
            "Acceptance source/channel/version/build mismatch")
    gates = approval.get("gates")
    require(isinstance(gates, dict) and set(gates) == GATES and
            all(isinstance(v, str) and v.strip() for v in gates.values()), "Missing acceptance evidence references")
    require(approval.get("approved") is True, "Owner approval required")
    return record

def main():
    action = sys.argv[1]
    sha = source()
    if action == "source":
        require(len(sys.argv) == 2, "Unexpected arguments")
        print(sha)
        return
    directory, channel, version, build = sys.argv[2:6]
    directory = pathlib.Path(directory)
    if action == "prepare":
        require(len(sys.argv) == 6, "Unexpected arguments")
        prepare(directory, channel, version, build, sha)
    elif action == "verify":
        require(len(sys.argv) == 6, "Unexpected arguments")
        approval = os.environ.get("CLUTTER_RELEASE_ACCEPTANCE", "")
        require(bool(approval), "Set CLUTTER_RELEASE_ACCEPTANCE to the owner acceptance JSON")
        verify(directory, channel, version, build, sha, pathlib.Path(approval))
    else:
        raise ValueError("Unknown action")

if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError, IndexError) as error:
        sys.exit(f"Release provenance refused: {error}")
