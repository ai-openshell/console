"""Shared test plumbing: a fake upstream, stand-in tools and a throwaway repository.

Nothing here opens a socket, starts a container or needs Go or Node:

  * FakeUpstream answers the two network questions from a fixture;
  * FakeTools stands in for `go get`, `go mod tidy`, `npm install` and the
    README script. Each does to a file what the real tool does to it in
    kind: a lock file is derived from its manifest, the README block from the
    pins. That is enough for a conflict in one to be a real git conflict and
    for regenerating it to be a real resolution;
  * Repo is a real git repository on disk with a bare `origin`, because what
    making a bump branch does is git, and only git can show it works.
"""

import atexit
import copy
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile

import pinmove
import pins
import upstream

HERE = os.path.dirname(os.path.abspath(__file__))
FIXTURES = os.path.join(HERE, "fixtures")
REPO_ROOT = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))

QUAY = "quay.io/ai-openshell"
GHCR = "ghcr.io/nvidia/openshell"
SANDBOX = "ghcr.io/nvidia/openshell-community/sandboxes/base:latest@sha256:" + "5a" * 32
README_BEGIN = "<!-- gateway-range:begin (generated) -->"
README_END = "<!-- gateway-range:end -->"


def fixture(name):
    with open(os.path.join(FIXTURES, name), encoding="utf-8") as fh:
        return json.load(fh)


def digest(text):
    return "sha256:" + hashlib.sha256(text.encode()).hexdigest()


def commit_of(version):
    """A made-up but stable 40-character commit for a made-up release."""
    return hashlib.sha1(("commit of " + version).encode()).hexdigest()


def sdk_commit_of(version):
    """A made-up commit for ai-openshell/sdk-go's tag of a release (no leading v)."""
    return hashlib.sha1(("sdk-go commit of " + version).encode()).hexdigest()


def sdk_of(version):
    """The plan's SDK for a release: sdk-go's tag of it."""
    return {"module": pins.SDK_MODULE, "version": "v" + version, "commit": sdk_commit_of(version)}


def image(name, version, salt=""):
    return "ghcr.io/nvidia/openshell/%s:%s@%s" % (name, version, digest(name + version + salt))


def pins_doc(release="0.1.3", sdk=None):
    return {
        "_comment": ["A fixture."],
        "release": release,
        "sdk": sdk or sdk_version(commit_of(release)),
        "gateway_image": image("gateway", release),
        "supervisor_image": image("supervisor", release),
        "sandbox_image": SANDBOX,
        "config_schema": "v2",
    }


def sdk_version(commit):
    """The pseudo-version `go get <module>@<commit>` would write."""
    return "v0.0.0-20261001000000-%s" % commit[:12]


def pins_of_2026_10_09():
    """What `main` pinned on 2026-10-09: OpenShell 0.1.3, with its real digests.

    A copy, on purpose. A test that read the checked-in pins file for its
    values would fail on a bump branch the moment the workflow moved the pin there.
    """
    return {
        "_comment": ["A fixture: main on 2026-10-09."],
        "release": "0.1.3",
        "sdk": "v0.0.0-20261009050449-e1f3c82caa3e",
        "gateway_image": "ghcr.io/nvidia/openshell/gateway:0.1.3@sha256:ea14aa4db0980fab4769fb6b5509ac42ae3dc8495e645b1ba1fe1ada49892fa6",
        "supervisor_image": "ghcr.io/nvidia/openshell/supervisor:0.1.3@sha256:4ab2b970cdb02c7518ba4ccbbadb4861ae9a8d0b8770e5b160697f0453b0a8e4",
        "sandbox_image": SANDBOX,
        "config_schema": "v2",
    }


def target(version, salt="", stable=None):
    """A plan's target for a made-up release, shaped like plan.build() makes it."""
    is_stable = "-pre." not in version if stable is None else stable
    return {
        "version": version,
        "tag": "v" + version,
        "commit": commit_of(version),
        "stable": is_stable,
        "base": version.split("-")[0],
        "line": ".".join(version.split(".")[:2]),
        "gateway_image": image("gateway", version, salt),
        "supervisor_image": image("supervisor", version, salt),
        "ready": True,
        "waiting_for": None,
        "sdk": sdk_of(version),
        "sdk_waiting_for": None,
    }


class FakeUpstream(object):
    """Answers the network questions from a fixture and records them."""

    def __init__(self, data):
        self.data = data
        self.digest_lookups = []

    def release_tags(self):
        return "\n".join(self.data["tags"]) + "\n"

    def sdk_tags(self):
        if "sdk_tags" in self.data.get("outage", []):
            raise upstream.UpstreamError("git ls-remote %s failed: simulated" % upstream.SDK_REPO)
        return "\n".join(self.data["sdk_tags"]) + "\n"

    def image_digest(self, repository, tag):
        """A fixture's images are keyed by the whole reference
        (`quay.io/ai-openshell/gateway:0.1.10`) or, for the GHCR home that
        every release up to 0.1.9 is in, by `name:tag` alone."""
        reference = "%s:%s" % (repository, tag)
        self.digest_lookups.append(reference)
        short = None
        if repository.startswith(GHCR + "/"):
            short = "%s:%s" % (repository.rsplit("/", 1)[-1], tag)
        outage = self.data.get("outage", [])
        if reference in outage or short in outage:
            raise upstream.UpstreamError("%s: registry answered HTTP 503" % reference)
        images = self.data["images"]
        if reference in images:
            return images[reference]
        return images.get(short) if short else None

    def proto_files(self, version):
        """The protos of a release: a test's own, else none, as for a tag without a proto directory."""
        if "protos" in self.data.get("outage", []):
            raise upstream.UpstreamError("reading the protos of v%s failed: simulated" % version)
        return self.data.get("protos", {}).get(version, {})


def upstream_data(tags=None, images=None, outage=None, drop=(), sdk_missing=()):
    """The real upstream of 2026-10-09, with a test's additions on top.

    ai-openshell/sdk-go has a tag for every core release tag, except the
    versions in sdk_missing (no leading v): the ones it has not cut yet.
    """
    data = copy.deepcopy(fixture("upstream.json"))
    data["tags"] = [text for text in data["tags"] if text.split("refs/tags/")[1] not in drop]
    data["tags"] += ["%s\trefs/tags/%s" % (commit_of(name), name) for name in (tags or [])]
    names = sorted({text.split("refs/tags/")[1] for text in data["tags"] if not text.endswith("^{}")})
    data["sdk_tags"] = [
        "%s\trefs/tags/%s" % (sdk_commit_of(name[1:]), name)
        for name in names
        if name.startswith("v") and name[1:] not in sdk_missing
    ]
    data["images"].update(images or {})
    data["outage"] = list(outage or [])
    return data


# --- stand-in tools --------------------------------------------------------


def _lock_from(manifest_lines):
    """One line per requirement: what a lock file is, reduced to its essence."""
    return "".join("%s h1:%s\n" % (text, hashlib.sha1(text.encode()).hexdigest()[:16]) for text in manifest_lines)


def go_sum_for(go_mod_text):
    return _lock_from(sorted(text.strip() for text in go_mod_text.splitlines() if text.startswith("\t")))


def package_lock_for(package_json_text):
    # One line, so two changes to it always collide, as they do in the real
    # file's nested integrity entries.
    return json.dumps({"locked": sorted(json.loads(package_json_text)["dependencies"].items())}) + "\n"


def readme_block(doc):
    return "\n".join(
        [README_BEGIN, "| Tested on | `%s` |" % doc["release"], "| OpenShell Go SDK | `%s` |" % doc["sdk"], README_END]
    )


class FakeTools(object):
    """Runs in place of pinmove.run_command, and records what was asked of it."""

    def __init__(self, fail=None, stray=None, origin=None):
        self.calls = []
        # {SDK version: commit}: what the module metadata says a tag points
        # at, when a test wants it to differ from sdk-go's real tag.
        self.origin = origin or {}
        self.fail = fail  # a command prefix that fails, e.g. ("go", "get")
        self.stray = stray  # a path `go mod tidy` also writes, which it must not

    def __call__(self, command, cwd):
        self.calls.append(list(command))
        if self.fail and tuple(command[: len(self.fail)]) == tuple(self.fail):
            return 1, "%s: simulated failure" % " ".join(command)
        if command[:2] == ["go", "get"]:
            module, _, version = command[2].partition("@")
            path = os.path.join(cwd, "go.mod")
            text = _read(path)
            line = re.compile(r"(?m)^\t%s \S+$" % re.escape(module))
            if line.search(text):
                text = line.sub("\t%s %s" % (module, version), text)
            else:
                text = text.replace("require (\n", "require (\n\t%s %s\n" % (module, version), 1)
            _write(path, text)
            return 0, ""
        if command[:3] == ["go", "list", "-m"]:
            module, _, version = command[-1].partition("@")
            commit = self.origin.get(version, sdk_commit_of(version[1:]))
            return 0, json.dumps({"Path": module, "Version": version, "Origin": {"Hash": commit, "Ref": "refs/tags/" + version}})
        if command[:3] == ["go", "mod", "tidy"]:
            path = os.path.join(cwd, "go.mod")
            text = _read(path)
            if not _imports(cwd, pins.LEGACY_SDK_MODULE):
                # tidy drops a requirement nothing imports.
                text = re.sub(r"(?m)^\t%s \S+\n" % re.escape(pins.LEGACY_SDK_MODULE), "", text)
                _write(path, text)
            _write(os.path.join(cwd, "go.sum"), go_sum_for(text))
            if self.stray:
                _write(os.path.join(cwd, self.stray), "left behind\n")
            return 0, ""
        if command[:2] == ["npm", "install"]:
            _write(os.path.join(cwd, "package-lock.json"), package_lock_for(_read(os.path.join(cwd, "package.json"))))
            return 0, ""
        if command[0] == "node" and command[1].endswith(pinmove.README_SCRIPT):
            readme = command[command.index("--readme") + 1]
            doc = pins.load(command[command.index("--pins") + 1])
            text = _read(readme)
            begin, end = text.index(README_BEGIN), text.index(README_END) + len(README_END)
            _write(readme, text[:begin] + readme_block(doc) + text[end:])
            return 0, ""
        return 127, "FakeTools does not know %r" % (command,)


def _read(path):
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def _imports(directory, module):
    for root, _, files in os.walk(directory):
        for name in files:
            if name.endswith(".go") and module in _read(os.path.join(root, name)):
                return True
    return False


def _write(path, text):
    directory = os.path.dirname(path)
    if directory:
        os.makedirs(directory, exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)


# --- a throwaway repository ------------------------------------------------

GO_MOD = """module example.com/dashboard/backend

go 1.26.7

require (
\texample.com/aaa v1.0.0
\texample.com/bbb v1.0.0
\texample.com/ccc v1.0.0
\texample.com/ddd v1.0.0
\texample.com/eee v1.0.0
\texample.com/fff v1.0.0
\texample.com/ggg v1.0.0
\t%s %s
\texample.com/ttt v1.0.0
\texample.com/uuu v1.0.0
\texample.com/vvv v1.0.0
\texample.com/www v1.0.0
\texample.com/xxx v1.0.0
\texample.com/yyy v1.0.0
\texample.com/zzz v1.0.0
)
"""

SDK_USER = "backend/pkg/services/sandbox.go"
SDK_USER_SOURCE = """package services

import openshell "%s/openshell/v1"

var _ openshell.ClientInterface
"""

LINE_SOURCE = """package models

// The gateway minor release line this build is for.
const BuiltInGatewayReleaseLine = "%s"
"""


class Repo(object):
    """A clone with a bare `origin`, holding the files a pin move touches."""

    # One repository per release is built with git and then copied for every
    # test that asks: a dozen git commands cost more than copying their result.
    _templates = {}

    def __init__(self, release="0.1.3", legacy=False):
        """legacy: on the SDK's old path, as main was until it moved past OpenShell 0.1.8."""
        self.root = tempfile.mkdtemp(prefix="upstream-test-")
        self.origin = os.path.join(self.root, "origin.git")
        self.path = os.path.join(self.root, "work")
        key = (release, legacy)
        if key not in Repo._templates:
            self._build(release, legacy)
            template = tempfile.mkdtemp(prefix="upstream-template-")
            atexit.register(shutil.rmtree, template, ignore_errors=True)
            for name in ("origin.git", "work"):
                shutil.copytree(os.path.join(self.root, name), os.path.join(template, name), symlinks=True)
            Repo._templates[key] = template
            return
        for name in ("origin.git", "work"):
            shutil.copytree(os.path.join(Repo._templates[key], name), os.path.join(self.root, name), symlinks=True)

    def _build(self, release, legacy):
        self._git(self.root, "init", "-q", "--bare", self.origin)
        self._git(self.root, "init", "-q", "-b", "main", self.path)
        # Relative, so a copy of the pair still points at its own origin.
        self.git("remote", "add", "origin", "../origin.git")
        if legacy:
            module, doc = pins.LEGACY_SDK_MODULE, pins_doc(release)
        else:
            module, doc = pins.SDK_MODULE, pins_doc(release, sdk="v" + release)
        go_mod = GO_MOD % (module, doc["sdk"])
        self.write(pinmove.PINS, pins.dump(doc))
        self.write(pinmove.GO_MOD, go_mod)
        self.write(pinmove.GO_SUM, go_sum_for(go_mod))
        self.write(pinmove.LINE_SOURCE, LINE_SOURCE % ".".join(release.split(".")[:2]))
        self.write(SDK_USER, SDK_USER_SOURCE % module)
        self.write(pinmove.README, "# Dashboard\n\n%s\n\nMore prose.\n" % readme_block(doc))
        package = json.dumps({"dependencies": {"react": "18.0.0"}}, indent=2) + "\n"
        self.write("frontend/package.json", package)
        self.write("frontend/package-lock.json", package_lock_for(package))
        self.write("app.txt", "one\ntwo\nthree\n")
        # A template for the config schema the pins name, as deploy/ci has.
        self.write("deploy/ci/gateway.e2e.v2.toml.tmpl", "version = 2\n")
        self.commit("start")
        self.git("push", "-q", "origin", "main")

    def close(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def _git(self, cwd, *args):
        env = {key: value for key, value in os.environ.items() if not key.startswith("GIT_")}
        env.update(
            GIT_AUTHOR_NAME="A Person",
            GIT_AUTHOR_EMAIL="person@example.com",
            GIT_COMMITTER_NAME="A Person",
            GIT_COMMITTER_EMAIL="person@example.com",
            GIT_CONFIG_GLOBAL=os.devnull,
            GIT_CONFIG_NOSYSTEM="1",
        )
        return subprocess.run(
            ("git",) + args, cwd=cwd, env=env, universal_newlines=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True
        ).stdout.strip()

    def git(self, *args):
        return self._git(self.path, *args)

    def read(self, path, ref=None):
        if ref:
            return self._git(self.path, "show", "%s:%s" % (ref, path)) + "\n"
        return _read(os.path.join(self.path, path))

    def write(self, path, text):
        _write(os.path.join(self.path, path), text)

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", message)
        return self.git("rev-parse", "HEAD")

    def rev(self, ref):
        return self.git("rev-parse", ref)

    def log(self, base, tip):
        """Subjects of base..tip, oldest first."""
        out = self.git("log", "--reverse", "--format=%s", "%s..%s" % (base, tip))
        return out.splitlines() if out else []

    def on_main(self, message, files):
        """Commit to main and push it, the way a merged pull request arrives."""
        self.git("checkout", "-q", "main")
        for path, text in files.items():
            self.write(path, text)
        sha = self.commit(message)
        self.git("push", "-q", "origin", "main")
        self.git("fetch", "-q", "origin")
        return sha

    def push_branch(self, sha, name):
        """Put a commit on origin as branch `name`, as a person or the publish step would."""
        self.git("push", "-q", "--force", "origin", "%s:refs/heads/%s" % (sha, name))
        self.git("fetch", "-q", "origin")

    def origin_branch(self, name):
        self.git("fetch", "-q", "--prune", "origin")
        try:
            return self.git("rev-parse", "--verify", "-q", "refs/remotes/origin/%s" % name)
        except subprocess.CalledProcessError:
            return None


def proto_repo(directory, releases):
    """A clone of "upstream" in `directory`: one commit and one tag per release.

    releases: [(version, {file name: text})], oldest first. Returns the path.
    Made with nobody's git configuration, like Repo: a signing key or a hook
    of the person running the tests has no say here.
    """
    git = lambda *args: Repo._git(None, directory, *args)  # noqa: E731
    os.makedirs(os.path.join(directory, "proto"))
    git("init", "-q")
    for version, files in releases:
        for name, text in files.items():
            _write(os.path.join(directory, "proto", name), text)
        git("add", "-A")
        git("commit", "-q", "-m", "release %s" % version)
        git("tag", "v%s" % version)
    return directory
