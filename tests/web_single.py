"""Check concurrent launch, reactivation and clean restart without opening a browser."""
import hashlib
import os
from pathlib import Path
import shutil
import contextlib
import http.client
import json
import subprocess
import sys
import tempfile
import time
import urllib.parse
import uuid


def stop(url):
    parts = urllib.parse.urlsplit(url)
    assert parts.hostname == "127.0.0.1" and len(parts.fragment) == 64
    client = http.client.HTTPConnection(parts.hostname, parts.port, timeout=4)
    client.request("POST", "/api/v1/stop", headers={"Authorization": "Bearer " + parts.fragment})
    assert client.getresponse().status == 204
    client.close()


with tempfile.TemporaryDirectory() as root:
    subprocess.run([sys.argv[1], root, "window-fixture"], check=True, timeout=5)
    subprocess.run([sys.argv[1], root, "reminder-fixture"], check=True, timeout=5)
    subprocess.run([sys.argv[1], root, "broker-fixture"], check=True, timeout=5)
    subprocess.run([sys.argv[1], root, "cancel-fixture"], check=True, timeout=5)
    cmd = [sys.argv[1], root, "single-" + uuid.uuid4().hex]
    children = []
    try:
        owner = subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True)
        children.append(owner)
        url = owner.stdout.readline().strip()
        assert url
        parts = urllib.parse.urlsplit(url)
        client = http.client.HTTPConnection(parts.hostname, parts.port, timeout=4)
        client.request("GET", "/api/v1/system", headers={"Authorization": "Bearer " + parts.fragment})
        settings = json.loads(client.getresponse().read())
        assert settings["pid"] == owner.pid
        assert settings["launcher"] == 1 and settings["managed"] == 0
        client.request("POST", "/api/v1/system", body="launcher=1", headers={
            "Authorization": "Bearer " + parts.fragment, "Content-Type": "text/plain",
            "Origin": "http://" + parts.netloc})
        assert client.getresponse().status == 400
        client.close()
        def status():
            c = http.client.HTTPConnection(parts.hostname, parts.port, timeout=4)
            try:
                c.request("GET", "/api/v1/system", headers={"Authorization": "Bearer " + parts.fragment})
                result = json.loads(c.getresponse().read())
                phase = result["phase"]
                assert result["launcher"] == [1, 2, 7, 8, 9, 3, 10][phase], result
                assert result["managed"] == int(phase != 0), result
                if result["launchFailed"]:
                    assert result["lastFailure"]["code"] == result["launchError"]
                    assert result["lastFailure"]["observedAtMs"] > 0
                elif phase == 5 or not phase:
                    assert result["lastFailure"] is None
                return phase, result["launchFailed"], result["launchError"]
            finally:
                c.close()

        assert status() == (0, 0, 0)
        with tempfile.TemporaryDirectory() as other:
            for directory in (other, root):
                fixture = subprocess.Popen([sys.argv[1], directory, "status-fixture"],
                                           stdout=subprocess.PIPE, stdin=subprocess.PIPE, text=True)
                children.append(fixture)
                assert fixture.stdout.readline().strip() == "ready"
                assert status() == (int(directory == root), 0, 0)
                for step, expected in [
                    ("wait", (2, 0, 0)), ("load", (4, 0, 0)), ("error", (6, 1, 5)),
                    ("restart", (3, 1, 5)), ("load", (4, 1, 5)), ("connect", (5, 0, 0)),
                ]:
                    print(step, file=fixture.stdin, flush=True)
                    assert fixture.stdout.readline().strip() == "ok"
                    assert status() == (expected if directory == root else (0, 0, 0))
                fixture.stdin.close()
                assert fixture.wait(timeout=4) == 0
                assert status() == (0, 0, 0)
        time.sleep(1.7)
        for _ in range(5):
            children.append(subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True))
        for peer in children[-5:]:
            assert peer.wait(timeout=4) == 0 and not peer.stdout.read()
        assert owner.stdout.readline().strip() == url
        # A second, distinguishable copy of the isolated test host. The marker
        # is test data appended to our own unsigned test executable.
        exe = Path(sys.argv[1])
        assert settings["build"] == hashlib.sha256(exe.read_bytes()).hexdigest()[:10]
        replacement = Path(root) / "updated-test.exe"
        shutil.copyfile(exe, replacement)
        with replacement.open("ab") as f:
            f.write(b"second-test-build")
        update = [str(replacement), root, cmd[2]]
        accept = dict(os.environ, ARK_TEST_ACCEPT_UPDATE="1")
        decline = {k:v for k,v in os.environ.items() if k != "ARK_TEST_ACCEPT_UPDATE"}
        with tempfile.TemporaryDirectory() as other:
            for folder, env in [(other, accept), (root, decline)]:
                peer = subprocess.Popen([str(replacement), folder, cmd[2]], env=env,
                                        stdout=subprocess.PIPE, text=True)
                children.append(peer)
                assert peer.wait(timeout=5) == 0
                assert owner.poll() is None and status() == (0, 0, 0)
        saved = Path(root) / "web-squad-1.json"
        saved.write_bytes(b'{"test":"saved"}')
        ini = Path(root) / "workspace.ini"
        assert not ini.exists()
        ini.write_bytes(b"[ui]\nbrowser=0\n")
        previous = ini.read_bytes()
        def observer():
            child = subprocess.Popen([sys.argv[1], root, "stop-fixture"], stdout=subprocess.PIPE, text=True)
            children.append(child)
            assert child.stdout.readline().strip() == "waiting"
            return child

        watcher = observer()
        updated = subprocess.Popen(update, stdout=subprocess.PIPE, text=True, env=accept)
        children.append(updated)
        assert owner.wait(timeout=10) == 0
        newer = updated.stdout.readline().strip()
        assert newer and newer != url
        next_parts = urllib.parse.urlsplit(newer)
        c = http.client.HTTPConnection(next_parts.hostname, next_parts.port, timeout=5)
        c.request("GET", "/api/v1/system", headers={"Authorization": "Bearer " + parts.fragment})
        assert c.getresponse().status == 401
        c.close()
        c.request("GET", "/api/v1/system", headers={"Authorization": "Bearer " + next_parts.fragment})
        after = json.loads(c.getresponse().read())
        c.close()
        assert after["build"] == hashlib.sha256(replacement.read_bytes()).hexdigest()[:10]
        assert after["pid"] == updated.pid and ini.read_bytes() == previous
        assert saved.read_bytes() == b'{"test":"saved"}'
        assert watcher.poll() is None, "Handoff cancelled the session"
        stop(newer)
        assert watcher.wait(timeout=4) == 0
        assert all(line.strip() == url for line in owner.stdout)
        restarted = subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True)
        children.append(restarted)
        fresh = restarted.stdout.readline().strip()
        assert updated.wait(timeout=5) == 0
        assert fresh and fresh != url
        watcher = observer()
        stop(fresh)
        assert watcher.wait(timeout=4) == 0
        assert restarted.wait(timeout=5) == 0

        # Use an isolated owner so cancellation cannot affect the handoff checks.
        instance = subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True)
        children.append(instance)
        address = instance.stdout.readline().strip()
        endpoint = urllib.parse.urlsplit(address)
        def cancel(token=endpoint.fragment):
            with contextlib.closing(http.client.HTTPConnection(endpoint.hostname, endpoint.port, timeout=4)) as conn:
                conn.request("POST", "/api/v1/system", body="cancel-wait", headers={
                    "Authorization": "Bearer " + token, "Content-Type": "text/plain",
                    "Origin": "http://" + endpoint.netloc})
                return conn.getresponse().status
        assert cancel() == 409
        watcher = observer()
        fixture = subprocess.Popen([sys.argv[1], root, "status-fixture"],
                                   stdout=subprocess.PIPE, stdin=subprocess.PIPE, text=True)
        children.append(fixture)
        assert fixture.stdout.readline().strip() == "ready"
        for step in ("load", "connect", "restart"):
            print(step, file=fixture.stdin, flush=True)
            assert fixture.stdout.readline().strip() == "ok"
            assert cancel("invalid") == 401
            assert cancel() == (204 if step == "restart" else 409)
        assert watcher.wait(timeout=4) == 0 and instance.poll() is None
        assert cancel() == 409
        fixture.stdin.close()
        assert fixture.wait(timeout=4) == 0
        stop(address)
        assert instance.wait(timeout=5) == 0
    finally:
        for proc in children:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            proc.stdout.close()
