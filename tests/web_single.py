"""Check concurrent launch, reactivation and clean restart without opening a browser."""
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
        assert settings["browser"] == 1 and settings["pid"] == owner.pid
        assert settings["launcher"] == 1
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
                return result["phase"], result["launchFailed"], result["launchError"]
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
        stop(url)
        assert owner.wait(timeout=5) == 0
        assert not owner.stdout.read()
        restarted = subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True)
        children.append(restarted)
        fresh = restarted.stdout.readline().strip()
        assert fresh and fresh != url
        stop(fresh)
        assert restarted.wait(timeout=5) == 0
    finally:
        for proc in children:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            proc.stdout.close()
