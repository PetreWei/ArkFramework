"""Isolated provider contract tests. The mock never loads a game or plugin."""
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit


def check(exe, root):
    for folder in ("config", "data", "plugins"):
        (root / folder).mkdir()
    (root / "plugins/local_battle.dll").touch()  # availability marker only
    (root / "data/resource-index.tsv").write_text(
        "ark-resources-v1\t1\t1\nS\tmain_00-01\tTest\t0-1\tMAIN\t0\n"
        "C\tchar_286_cast3\tTest\tT1\tWARRIOR\t1\n", encoding="utf8")
    proc = subprocess.Popen([exe, root, "180"], stdout=subprocess.PIPE, text=True)
    stop = threading.Event()
    seen = []

    def respond():
        request = root / "web-editor-request.json"
        reply = root / "web-editor-reply.json"
        while not stop.wait(.01):
            if not request.exists():
                continue
            msg = json.loads(request.read_bytes())
            request.unlink()
            seen.append(msg["action"])
            if msg["action"] == "sync":
                continue  # lost reply after consumption
            tmp = reply.with_suffix(".tmp")
            tmp.write_text(json.dumps(dict(id=msg["id"], connected=True, tick=0,
                                          instance="fixture", ready=True)), encoding="utf8")
            tmp.replace(reply)

    worker = threading.Thread(target=respond)
    worker.start()
    try:
        url = urlsplit(proc.stdout.readline().strip())
        assert url.hostname == "127.0.0.1" and len(url.fragment) == 64

        def call(endpoint, data=None):
            c = http.client.HTTPConnection(url.hostname, url.port, timeout=8)
            try:
                c.request("GET" if data is None else "POST", "/api/v1/" + endpoint,
                          None if data is None else json.dumps(data),
                          {"Authorization": "Bearer " + url.fragment,
                           "Origin": "http://" + url.netloc, "Content-Type": "application/json"})
                r = c.getresponse()
                assert r.status in (200, 204), (endpoint, r.status)
                return json.loads(r.read() or b"null")
            finally:
                c.close()

        status = call("status")
        assert status["details"] and status["workspaceVersion"] == 2
        member = dict(id="char_286_cast3", elite=0, level=30, potential=6, skill=0,
                      skillLevel=1, module="", moduleLevel=0)
        squad = dict(stage="main_00-01", label="0-1", members=[member])
        def save(label):
            return call("battle", dict(action="saveSlot", slot=1, expected=None,
                                      squad=dict(squad, label=label)))
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(save, ["A", "B"]))
        winner, = [r for r in results if isinstance(r, list)]
        loser, = [r for r in results if isinstance(r, dict)]
        assert loser == {"error": "slot-conflict", "slots": winner}
        assert call("training")["slots"] == winner
        file = root / "config/web-squad-1.json"
        file.write_bytes(b"not json")
        assert save("C")["error"] == "slot-corrupt"
        assert file.read_bytes() == b"not json"
        assert call("battle")["instance"] == "fixture"
        assert call("battle", dict(action="sync", instance="fixture", stage=squad["stage"],
                                   members=[member["id"]]))["error"] == "unconfirmed"
        assert call("battle")["ready"] and seen == ["status", "sync", "status"]
        for _ in range(25):
            assert call("battle")["ready"]
        if "--soak" in sys.argv:
            from web_host import usage
            samples = [usage(proc)[0]]
            started = time.monotonic()
            for batch in range(10):
                for i in range(100):
                    assert call("battle")["ready"]
                    if i % 20 == 0:
                        assert call("training")["slots"][0] is None
                samples.append(usage(proc)[0])
            print("1000 polls, 50 catalog reads, %.2f seconds, working set MiB" %
                  (time.monotonic()-started), [round(n, 2) for n in samples])
        assert not list(root.rglob("*.lock"))
        call("stop", {})
        assert proc.wait(timeout=6) == 0
    finally:
        stop.set()
        worker.join()
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        proc.stdout.close()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=Path(sys.argv[2]).resolve()) as temp:
        check(sys.argv[1], Path(temp))
