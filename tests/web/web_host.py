"""Exercise the real HTTP listener. Optional second argument selects a local data root."""
from pathlib import Path
import ctypes as ct
import http.client
import json
import statistics
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse


def usage(process):
    # Windows PROCESS_MEMORY_COUNTERS and FILETIME, no third-party modules.
    handle = ct.c_void_p(int(process._handle))
    counters = (ct.c_size_t * 9)()
    counters[0] = ct.sizeof(counters)
    times = (ct.c_uint64 * 4)()
    if not ct.windll.psapi.GetProcessMemoryInfo(handle, counters, ct.sizeof(counters)):
        raise ct.WinError()
    if not ct.windll.kernel32.GetProcessTimes(handle, *(ct.byref(times, 8*i) for i in range(4))):
        raise ct.WinError()
    return counters[2]/1048576, (times[2]+times[3])/1e7


def run(exe, root, real, offline=False):
    start = time.perf_counter()
    proc = subprocess.Popen([exe, root], stdout=subprocess.PIPE, text=True)
    try:
        url = urllib.parse.urlsplit(proc.stdout.readline().strip())
        assert url.hostname == "127.0.0.1" and len(url.fragment) == 64
        auth = {"Authorization": "Bearer " + url.fragment}

        def request(path, expected=200, headers=None, method="GET", body=None):
            c = http.client.HTTPConnection(url.hostname, url.port, timeout=6)
            try:
                c.request(method, path, body=body, headers=auth if headers is None else headers)
                r = c.getresponse()
                assert r.status == expected, (path, r.status, expected)
                return r.read(), r.headers
            finally:
                c.close()

        def read(path):
            return json.loads(request("/api/v1/"+path)[0])

        status = read("status")
        ready = (time.perf_counter()-start)*1000
        assert status["loaded"]
        page, h = request("/", headers={})
        assert b"@RELEASE@" not in page
        assert b"ArkFramework" in page and url.fragment.encode() not in page
        assert "frame-ancestors 'none'" in h["Content-Security-Policy"]
        request("/api/v1/draft", 413, dict(auth, Origin="http://" + url.netloc, **{"Content-Type":"application/json"}), "POST", b"x" * 16385)
        request("/api/v1/status", 401, {})
        request("/api/v1/status", 403, dict(auth, Host="localhost"))
        request("/api/v1/status", 403, dict(auth, Origin="https://example.org"))
        system = "/api/v1/system"
        request(system, 401, {})
        request("/api/v1/logs", 401, {})
        assert len(request("/api/v1/logs")[0]) <= 96 * 1024
        if not real:
            log = root / "logs" / "ArkFramework.log"
            log.parent.mkdir(exist_ok=True)
            boundary = b"x" * (96 * 1024 - 1) + b"\n"
            log.write_bytes(b"older\n" + boundary)
            assert request("/api/v1/logs")[0] == boundary
            log.write_bytes(b"older" + boundary + b"next\n")
            assert request("/api/v1/logs")[0] == b"next\n"
            log.write_bytes(b"x" * (96 * 1024 + 1))
            assert request("/api/v1/logs")[0] == b""
        settings = read("system")
        assert settings["pid"] == proc.pid
        assert [(p["id"], p["name"]) for p in settings["plugins"]] == [(1, "ArkOperation.dll"), (2, "ArkAnalytics.dll")]
        form = {**auth, "Origin": "http://" + url.netloc, "Content-Type": "text/plain"}
        request(system, 403, auth, "POST", "english=1")
        request(system, 403, dict(form, Origin="https://example.org"), "POST", "english=1")
        for invalid in ("plugin:214748365:1:1", "plugin:03:1:1", "plugin:3x:1:1", "plugin:0:8:1", "plugin:../x.dll", "english=2", "path=1", "locale=../../test", "locale=xx"):
            request(system, 400, form, "POST", invalid)
        request(system, 503, form, "POST", "connect")
        if not real:
            assert settings["missingFiles"] == ["ArkFramework.dll", "ArkBootstrap.dll"]
            for legacy in ("browser=0", "browser=1", "plugin:0:1:1"):
                request(system, 400, form, "POST", legacy)
            request(system, 503, form, "POST", "plugin:1:1:1")
            request(system, 204, form, "POST", "english=1")
            assert read("system")["english"] == 1
            for locale in ("en", "zh-TW", "zh-CN", "ja", "ko"):
                request(system, 204, form, "POST", "locale=" + locale)
                assert read("system")["locale"] == locale
        draft = "/api/v1/draft"
        request(draft, 401, {})
        request(draft, 403, auth, "POST", "{}")
        if not real:
            initial, head = request(draft)
            assert json.loads(initial) is None
            edit = {**form, "Content-Type": "application/json", "If-Match": head["ETag"]}
            body = '{"version":1,"stage":"main","team":[],"recent":[],"starred":[]}'
            request(draft, 400, edit, "POST", "{}")
            request(draft, 403, dict(edit, Origin="https://example.org"), "POST", body)
            _, saved = request(draft, 204, edit, "POST", body)
            assert saved["ETag"] != head["ETag"]
            request(draft, 412, edit, "POST", body.replace("main", "stale"))
            plans = "/api/v1/plans/" + "a" * 64
            request(plans, 401, {})
            request(plans + "b", 404)
            payload = '{"version":1,"stage":"main","layouts":[]}'
            request(plans, 204, edit, "POST", payload)
            request(plans, 412, edit, "POST", payload)
            assert json.loads(request(plans)[0]) == json.loads(payload)
            assert json.loads(request("/api/v1/plans/" + "b" * 64)[0]) is None
            run = "/api/v1/runs/123-456-7"
            request(run, 401, {})
            request(run, 204, edit, "POST", payload)
            request(run, 412, {**edit, "If-Match": '"1"'}, "POST", payload)
            assert json.loads(request(run)[0]) == json.loads(payload)
            assert read("draft") == json.loads(body)
            assert (root/"config/web-draft.json").read_text() == body
            assert not list(root.rglob("web-draft-*.tmp"))
        battle = "/api/v1/battle"
        request("/api/v1/catalog", 401, {})
        request("/api/v1/catalog", 405, auth, "POST")
        request("/api/v1/squads", 401, {})
        request("/api/v1/squads", 401, {}, "POST")
        request("/api/v1/history", 401, {})
        request("/api/v1/history", 405, auth, "POST")
        request("/api/v1/training", 401, {})
        request(battle, 401, {})
        request(battle, 401, {}, "POST")
        request(battle, 403, dict(auth, Origin="https://example.org"), "POST")
        request(battle, 403, dict(auth, **{"Sec-Fetch-Site": "cross-site"}))
        if status["details"]:
            request("/api/v1/squads", 403, auth, "POST")
            request(battle, 403, auth, "POST")
            request(battle, 403, dict(auth, Origin="http://" + url.netloc), "POST")
        else:
            assert status["catalog"] == (offline or (root/"data/catalog-v1/metadata.json").is_file())
            if not status["catalog"]:
                request("/api/v1/catalog", 404)
            if offline:
                assert read("catalog") == {"ops": {}, "filters": {}}
                path = "/api/v1/stages/main"
                body, headers = request(path)
                assert json.loads(body)["total"] == 2
                request(path, 304, dict(auth, **{"If-None-Match": headers["ETag"]}))
                request("/api/v1/stages/unindexed", 404)
                (root/"data/catalog-v1/stage-main.json").write_bytes(b"x" * 1048577)
                request(path, 404)
            request("/api/v1/squads", 404)
            request(battle, 404)
            request("/api/v1/training", 404)
            request("/api/v1/history", 404)
        request("/api/v1/stop", 401, {}, "POST")
        request("/api/v1/stop", 404, auth, "GET")
        request("/api/v1/status", 405, auth, "POST")
        request("/api/v1/avatars/unknown", 404)
        if not real:
            icon, _ = request("/api/v1/images/branch_charger")
            assert icon.startswith(b"\x89PNG")
            request("/api/v1/images/branch_unknown", 404)
            icon, _ = request("/api/v1/images/class_pioneer")
            assert icon.startswith(b"\x89PNG")
            request("/api/v1/images/class_unknown", 404)
            icon, _ = request("/api/v1/images/module_soc-x")
            assert icon.startswith(b"\x89PNG")
            request("/api/v1/images/module_soc-y", 404)
            body, _ = request("/api/v1/images/char_promoted")
            assert body.startswith(b"\x89PNG")
        request("/api/v1/images/missing", 404)
        request("/api/v1/images/enemy_fixture", 401, {})
        if not real:
            body, meta = request("/api/v1/images/enemy_fixture")
            assert meta["Content-Type"] == "image/png" and body.startswith(b"\x89PNG")
            request("/api/v1/images/enemy_fixture", 304, dict(auth, **{"If-None-Match":meta["ETag"]}))
        request("/not-an-api", 404)
        rows, headers = request("/api/v1/stages")
        assert len(json.loads(rows)) == status["stages"]
        request("/api/v1/stages", 304, dict(auth, **{"If-None-Match": headers["ETag"]}))
        operators = read("operators")
        assert len(operators) == status["operators"]
        # Run the shipped TypeScript decoder against actual host replies, including optional providers.
        node = shutil.which("node")
        if node:
            subprocess.run([node, "--experimental-strip-types", Path(__file__).with_name("web_contract.mjs")],
                           input=json.dumps([status, json.loads(rows), operators]).encode(), check=True, timeout=10)
        avatar = "char_286_cast3" if real else "char_test"
        png, h = request("/api/v1/avatars/" + avatar)
        assert h["Content-Type"] == "image/png" and png.startswith(b"\x89PNG")
        if real and status["catalog"]:
            body, meta = request("/api/v1/catalog")
            request("/api/v1/catalog", 304, dict(auth, **{"If-None-Match":meta["ETag"]}))
            training = json.loads(body)
            if status["details"]:
                request("/api/v1/training", 404)
                assert len(read("squads")) == 26
                assert isinstance(read("history"), list)
            filters = training["filters"]
            assert filters["main_00-01"]["zone"] == "main_0"
            expected = {
                "main_00-01": ("MAIN", "序章 黑暗时代·上"),
                "sub_02-01": ("MAIN", "第二章 异卵同生"),
                "main_15-01": ("MAIN", "第十五章 离解复合"),
                "act9d0_01": ("INTERMEZZI", "生于黑夜"),
                "a001_01": ("SIDE", "骑兵与猎人"),
                "act6d5_01": ("VIGNETTE", "洪炉示岁"),
            }
            for key, path in expected.items():
                assert (filters[key]["category"], filters[key]["area"]) == path, key
            assert filters["act9d0_01"]["zone"] == filters["act9d0_ex01#f#"]["zone"]
            assert filters["lt_01_01"]["area"] == "钢铁萝卜矿场"
            assert filters["camp_02"]["area"] == "炎国龙门"
            labels = {}
            for item in filters.values():
                assert item["area"] and item["area"] == labels.setdefault(item["zone"], item["area"]), item
            assert training["filters"]["main_01-07#f#"]["variant"] == "突袭"
            bagpipe = training["ops"]["char_222_bpipe"]
            assert bagpipe["position"] == "MELEE" and bagpipe["branch"] == "冲锋手"
            assert "维多利亚" in bagpipe["factions"]
            assert bagpipe["levels"] == [50, 80, 90]
            assert len(bagpipe["skills"]) == 3
            module = next(m for m in bagpipe["modules"] if m["id"] == "uniequip_002_bpipe")
            assert module["code"] == "CHG-X" and module["gate"] == [2, 60] and module["max"] == 3
            first = read("stages/main_00-01")
            rock = read("stages/main_01-07")
            challenge = read("stages/main_01-07%23f%23")
            assert challenge["id"] == "main_01-07#f#"
            assert first["total"] == 11 and first["enemies"][0]["hp"] != "--"
            assert rock["total"] == 41 and len(rock["routes"]) == 27
            assert len(rock["cells"]) == 7 and len(rock["cells"][0]) == 11
        if real:
            for path in ("stages", "operators", "catalog"):
                if path == "catalog" and not status["catalog"]:
                    continue
                endpoint = "/api/v1/" + path
                body, head = request(endpoint)
                conditional = {**auth, "If-None-Match": head["ETag"]}
                samples = []
                for _ in range(60):
                    start_read = time.perf_counter()
                    response, meta = request(endpoint, 304, conditional)
                    samples.append(1000 * (time.perf_counter() - start_read))
                    assert not response and meta["ETag"] == head["ETag"]
                print(path, len(body), "bytes, 304 p50 %.2f ms p95 %.2f ms" %
                      (statistics.median(samples), sorted(samples)[56]))
        streams = []
        for _ in range(2):
            c = http.client.HTTPConnection(url.hostname, url.port, timeout=6)
            c.request("GET", "/api/v1/events", headers=auth)
            r = c.getresponse()
            assert r.status == 200 and r.readline().strip() == b"event: status"
            assert json.loads(r.readline()[6:]) == status
            streams.append((c,r))
        request("/api/v1/events", 429)
        request("/api/v1/events?fallback=1", 401, {})
        assert read("events?fallback=1") == {"changed": False}
        if not real:
            with (root / "data/resource-index.tsv").open("ab") as file:
                file.write(b"\n")
            assert read("events?fallback=1") == {"changed": True}
            reader = streams[0][1]
            assert reader.readline().strip() == b""
            assert reader.readline().strip() == b"event: index-changed"
        ms = []
        for _ in range(50):
            begin = time.perf_counter()
            read("status")
            ms.append(1000*(time.perf_counter()-begin))
        mem, cpu = usage(proc)
        begin = time.perf_counter()
        time.sleep(2)
        pct = (usage(proc)[1]-cpu)*100/(time.perf_counter()-begin)
        print(status, "ready %.0f ms, working set %.1f MiB, idle %.2f%% of one core, status p50 %.2f ms p95 %.2f ms"
              % (ready, mem, pct, statistics.median(ms), sorted(ms)[47]))
        request("/api/v1/stop", 204, method="POST")
        assert proc.wait(timeout=6) == 0
        for c,r in streams:
            r.close()
            c.close()
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()


def fixture(root):
    (root/"data").mkdir()
    (root/"config").mkdir()
    (root/"data/resource-index.tsv").write_text(
        "ark-resources-v1\t1\t1\nS\tmain\tTest\t0-1\tMAIN\t0\n"
        "C\tchar_test\tTest unit\tT1\tMEDIC\t2\n", encoding="utf8")
    images = root/"ArknightsGameResource/avatar"
    images.mkdir(parents=True)
    (images/"char_test.png").write_bytes(b"\x89PNG\r\n\x1a\n" + b"x"*16)
    branches = root/"data/branch-icons"
    branches.mkdir()
    (branches/"charger.png").write_bytes((images/"char_test.png").read_bytes())
    classes = root/"data/class-icons"
    classes.mkdir()
    (classes/"pioneer.png").write_bytes((images/"char_test.png").read_bytes())
    modules = root/"data/module-icons"
    modules.mkdir()
    (modules/"soc-x.png").write_bytes((images/"char_test.png").read_bytes())
    portraits = images.parent / "portrait"
    portraits.mkdir()
    (portraits/"char_promoted_2.png").write_bytes((images/"char_test.png").read_bytes())
    enemies = images.parent / "enemy"
    enemies.mkdir()
    (enemies/"enemy_fixture.png").write_bytes((images/"char_test.png").read_bytes())


if __name__ == "__main__":
    if len(sys.argv) == 3:
        run(sys.argv[1], Path(sys.argv[2]), True)
    else:
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            fixture(root)
            run(sys.argv[1], root, False)
