"""Isolated provider contract tests. The mock never loads a game or plugin."""
from concurrent.futures import ThreadPoolExecutor
import http.client
import json
from pathlib import Path
import subprocess
import sqlite3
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
    (root / "data/enemy-index.json").write_text(json.dumps({
        key + "@0": {"lifePointReduce": 1, "notCountInTotal": False}
        for key in ("enemy_1007_slime", "enemy_1002_nsabr")
    }))
    proc = subprocess.Popen([exe, root, "180"], stdout=subprocess.PIPE, text=True)
    stop = threading.Event()
    seen = []
    entered, release = threading.Event(), threading.Event()

    def respond():
        import ctypes as c
        from ctypes import wintypes as w
        dll = c.WinDLL("kernel32", use_last_error=True)
        dll.CreateNamedPipeW.restype = w.HANDLE
        identity = 14695981039346656037
        for char in str(root.resolve()).lower():
            identity = (identity ^ ord(char)) * 1099511628211 % (1 << 64)
        name = rf"\\.\pipe\ArkFramework.Workspace.v1.{identity}"
        pipe = w.HANDLE(dll.CreateNamedPipeW(name, 3, 15, 1, 65536, 20480, 100, None))
        assert pipe.value != c.c_void_p(-1).value
        try:
            data = c.create_string_buffer(20480)
            n = w.DWORD()
            while not stop.wait(.002):
                if not dll.ConnectNamedPipe(pipe, None) and c.get_last_error() != 535:
                    continue
                if not dll.ReadFile(pipe, data, len(data), c.byref(n), None):
                    if c.get_last_error() == 232:
                        continue
                    dll.DisconnectNamedPipe(pipe)
                    continue
                msg = json.loads(data.raw[:n.value])
                assert msg["protocol"] == 1
                seen.append(msg["action"])
                if msg["action"] == "start":
                    entered.set()
                    release.wait(3)
                if msg["action"] != "start":
                    body = json.dumps(dict(protocol=1, id=msg["id"], connected=True,
                                           instance="fixture", ready=True)).encode()
                    assert dll.WriteFile(pipe, body, len(body), c.byref(n), None)
                    dll.FlushFileBuffers(pipe)
                dll.DisconnectNamedPipe(pipe)
        finally:
            dll.CloseHandle(pipe)

    worker = threading.Thread(target=respond)
    worker.start()
    try:
        url = urlsplit(proc.stdout.readline().strip())
        assert url.hostname == "127.0.0.1" and len(url.fragment) == 64

        def call(endpoint, data=None, expect=200):
            c = http.client.HTTPConnection(url.hostname, url.port, timeout=8)
            try:
                c.request("GET" if data is None else "POST", "/api/v1/" + endpoint,
                          None if data is None else json.dumps(data),
                          {"Authorization": "Bearer " + url.fragment,
                           "Origin": "http://" + url.netloc, "Content-Type": "application/json"})
                r = c.getresponse()
                if expect != 200:
                    assert r.status == expect, (endpoint, r.status)
                    return r.read()
                assert r.status in (200, 204), (endpoint, r.status)
                return json.loads(r.read() or b"null")
            finally:
                c.close()

        status = call("status")
        assert status["details"] and status["workspaceVersion"] == 6
        assert call("history") == []
        history = root / "trial-history"
        history.mkdir()
        for i in range(52):
            row = dict(time=i, rows=[], series=[], squad=dict(members=[]))
            (history / f"{1700000000000+i}.json").write_text(json.dumps(row))
        (history / "1700000000099.json").write_text("not json")
        (history / "1700000000098.json").write_text('{"rows":[],"squad":{"members":[]},"series":[],"time":"bad"}')
        (history / "1700000000097.json").write_text(json.dumps(dict(stage="s", code=7, rows=[], series=[], time=97)))
        assert [r["time"] for r in call("history")] == list(range(51, 1, -1))
        assert [r["time"] for r in call("history/50")] == [1,0]
        assert call("history/100") == []
        newest = history / "1700000000100.json"
        newest.write_text(json.dumps(dict(time=100, rows=[], series=[], squad=dict(members=[]))))
        assert call("history")[0]["time"] == 100
        newest.unlink()
        assert call("history")[0]["time"] == 51
        assert (root / "history-index.db").exists()
        trial = history / "1700000000051.json"
        def replay(life, remaining, partial=False, **fields):
            raw = json.dumps(dict(time=51, stage="main_00-01", rows=[], series=[], squad=dict(members=[]),
                                  partial=partial, hud=dict(kills=0, life=life, remaining=remaining,
                                                           estimatedKills=99, estimatedLeaks=99, enemyTotal=99, **fields)))
            trial.write_text(raw)
            hud = call("history")[0]["hud"]
            assert trial.read_text() == raw
            assert hud["loggerKills"] == 0 and "kills" not in hud
            return hud

        for killed, missed in [(11, 0), (0, 0), (3, 2)]:
            exact = replay(None, 11 - killed - missed, schedulerTotal=11, schedulerKills=42,
                           validKills=killed, validLeaks=missed)
            assert (exact["countedKills"], exact["countedLeaks"]) == (killed, missed)
            assert exact["enemyTotal"] == 11 and "estimatedKills" not in exact
        for bad in (replay(20, 0, True, schedulerTotal=11, validKills=11, validLeaks=0),
                    replay(20, 0, schedulerTotal=11, validKills=0, validLeaks=0),
                    replay(20, 0, schedulerTotal=12, validKills=11),
                    replay(None, 0, schedulerTotal=11, validKills=-1, validLeaks=12),
                    replay(None, 0, schedulerTotal=11, validKills=2**64-1, validLeaks=12),
                    replay(None, 0, countedKills=11, countedLeaks=0)):
            assert not {"countedKills", "countedLeaks", "estimatedKills", "estimatedLeaks"}.intersection(bad)
        assert replay(20, 0, schedulerTotal=11, validKills=11)["estimatedKills"] == 11

        clear = replay(20, 0)
        assert clear["enemyTotal"] == clear["estimatedKills"] == 11 and clear["estimatedLeaks"] == 0
        assert call("history?stage=main_00-01")[0]["hud"] == clear
        assert call("history?stage=main_01-07") == []
        assert call("history/1?stage=main_00-01") == []
        leak = replay(19, 5)
        assert leak["estimatedKills"] == 5 and leak["estimatedLeaks"] == 1
        assert "estimatedKills" not in replay(16, 8)
        for bad in (replay(20, 0, True), replay(20, 12)):
            assert not {"enemyTotal", "estimatedKills", "estimatedLeaks"}.intersection(bad)
        assert seen == [], "Catalog and history must not poll the runtime"
        # The envelope holds both the previous and the new squad document.
        call("squads", {"extra":"x"*20000}, expect=400)
        call("battle", {"extra":"x"*20000}, expect=413)
        member = dict(id="char_286_cast3", elite=0, level=30, potential=6, skill=0,
                      skillLevel=1, module="", moduleLevel=0)
        squad = dict(stage="main_00-01", label="0-1", members=[member])
        database = root / "workspace.db"
        catalog = call("catalog")
        assert "slots" not in catalog and "filters" in catalog and not database.exists()
        old = root / "config/web-squad-2.json"
        old.write_text(json.dumps(squad), encoding="utf8")
        broken = root / "config/web-squad-3.json"
        broken.write_bytes(b"not json")
        oversized = root / "config/web-squad-5.json"
        oversized.write_bytes(b"x" * 16385)
        assert call("squads") == [None] * 26
        assert call("squads", dict(slot=2, expected=None, squad=squad))[1] == squad
        with sqlite3.connect(database) as con:
            con.execute("insert into squads values(3, 'not json')")
        con.close()
        assert call("squads", dict(slot=3, expected=None, squad=squad))["error"] == "slot-corrupt"
        assert broken.read_bytes() == b"not json"
        assert not (root / "config/web-squad-1.json").exists()

        def save(label):
            return call("squads", dict(slot=1, expected=None,
                                      squad=dict(squad, label=label)))
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(save, ["A", "B"]))
        winner, = [r for r in results if isinstance(r, list)]
        loser, = [r for r in results if isinstance(r, dict)]
        assert loser == {"error": "slot-conflict", "slots": winner}
        call("training", expect=404)
        assert call("squads") == winner and winner[1] == squad
        assert json.loads(old.read_text()) == squad
        assert not (root / "config/web-squad-1.json").exists()
        call("battle", dict(action="saveSlot", slot=1, expected=None, squad=squad), expect=400)
        expanded = dict(squad,name="Team 6",notes="1-7",tags="test",favorite=True)
        saved = call("squads", dict(slot=6,expected=None,squad=expanded))
        expected = winner.copy()
        expected[5] = expanded
        assert saved == expected == call("squads")
        assert call("squads", dict(slot=6,expected=None,squad=squad))["error"] == "slot-conflict"
        call("squads", dict(slot=27,expected=None,squad=squad), expect=400)
        empty = dict(expanded, name="Blank", members=[])
        expected[6] = empty
        assert call("squads", dict(slot=7, expected=None, squad=empty)) == expected
        assert call("squads") == expected
        call("squads", dict(slot=4, expected=None, squad=None), expect=400)
        assert call("squads", dict(slot=6, expected=empty, squad=None)) == {
            "error":"slot-conflict", "slots":expected}
        expected[5] = None
        assert call("squads", dict(slot=6, expected=expanded, squad=None)) == expected
        assert call("squads", dict(slot=7, expected=empty, squad=None)) == winner
        remaining = [winner[0], None, False] + [None] * 23
        assert call("squads", dict(slot=2, expected=squad, squad=None)) == remaining
        assert call("squads") == remaining
        trusted = dict(squad, members=[dict(member, trust=2)])
        assert call("squads", dict(slot=4, expected=None, squad=trusted))[3] == trusted
        invalid = dict(squad, members=[dict(member, trust=201)])
        call("squads", dict(slot=4, expected=trusted, squad=invalid), expect=400)
        assert call("squads")[3] == trusted
        assert call("squads", dict(slot=3, expected=squad, squad=None))["error"] == "slot-corrupt"
        assert seen == []
        with sqlite3.connect(database) as con:
            assert con.execute("pragma integrity_check").fetchone() == ("ok",)
            assert con.execute("pragma user_version").fetchone() == (3,)
            con.execute("update squads set body='broken' where slot=1")
        con.close()
        assert save("C")["error"] == "slot-corrupt"
        assert call("squads")[0] is False
        assert call("catalog") == catalog
        assert call("battle")["instance"] == "fixture"
        call("battle", dict(action="sync", instance="fixture", stage=squad["stage"], members=[member["id"]]), expect=400)
        start = dict(action="start", instance="fixture", stage=squad["stage"], members=[member["id"]])
        with ThreadPoolExecutor(max_workers=1) as pool:
            first = pool.submit(call, "battle", start)
            try:
                assert entered.wait(2)
                assert call("battle", start)["error"] == "busy"
            finally:
                release.set()
            assert first.result()["error"] == "unconfirmed"
        assert call("battle")["ready"] and seen == ["status", "start", "status"]
        call("battle", dict(action="end", instance="fixture"), expect=400)
        assert seen == ["status", "start", "status"]
        for _ in range(25):
            assert call("battle")["ready"]
        stream = http.client.HTTPConnection(url.hostname, url.port, timeout=6)
        try:
            stream.request("GET","/api/v1/events?battle=1",headers={"Authorization":"Bearer "+url.fragment})
            response = stream.getresponse()
            assert response.status == 200
            for _ in range(8):
                if response.readline().strip() == b"event: battle":
                    snapshot = json.loads(response.readline().removeprefix(b"data: "))
                    assert snapshot["ready"] and snapshot["instance"] == "fixture"
                    break
            else:
                raise AssertionError("no live status")
        finally:
            stream.close()
            response.close()
        if "--soak" in sys.argv:
            from web_host import usage
            samples = [usage(proc)[0]]
            timings = {"battle": [], "squads": []}
            started = time.monotonic()
            for batch in range(10):
                for i in range(100):
                    before = time.perf_counter()
                    assert call("battle")["ready"]
                    timings["battle"].append((time.perf_counter() - before) * 1000)
                    if i % 20 == 0:
                        before = time.perf_counter()
                        assert call("squads")[0] is False
                        timings["squads"].append((time.perf_counter() - before) * 1000)
                samples.append(usage(proc)[0])
            from statistics import median, quantiles
            for key, times in timings.items():
                print(key, "p50 %.2f ms, p95 %.2f ms, max %.2f ms" %
                      (median(times), quantiles(times, n=100, method="inclusive")[94], max(times)))
            print("1000 polls, 50 squad reads, %.2f seconds, working set MiB" %
                  (time.monotonic()-started), [round(n, 2) for n in samples])
        assert not list(root.rglob("*.lock"))
        # Reopening a new service must not import old files again.
        call("stop", {})
        assert proc.wait(timeout=6) == 0
        proc.stdout.close()
        old.write_text(json.dumps(dict(squad, label="legacy change")), encoding="utf8")
        proc = subprocess.Popen([exe, root, "180"], stdout=subprocess.PIPE, text=True)
        url = urlsplit(proc.stdout.readline().strip())
        assert url.hostname == "127.0.0.1" and len(url.fragment) == 64
        assert call("squads")[1] is None  # The deleted slot stays deleted.
        assert call("catalog") == catalog
        # Exercise both v1 layouts. Malformed upgrades must roll back all DDL.
        with sqlite3.connect(database) as con:
            con.execute("pragma user_version=1")
            con.execute("create table extra_squads(slot integer primary key, body text not null)")
            con.execute("insert into extra_squads values(4, 'invalid')")
        con.close()
        call("squads", expect=500)
        with sqlite3.connect(database) as con:
            assert con.execute("pragma user_version").fetchone() == (1,)
            assert con.execute("select slot from extra_squads").fetchall() == [(4,)]
            assert not con.execute("select name from sqlite_master where name='squads_old'").fetchall()
            con.execute("delete from extra_squads")
            con.execute("insert into extra_squads values(26, ?)", (json.dumps(expanded),))
        con.close()
        migrated = call("squads")
        assert len(migrated) == 26 and migrated[25] == expanded and migrated[3] == trusted
        call("squads", dict(slot=27, expected=None, squad=empty), expect=400)
        assert call("squads", dict(slot=26, expected=expanded, squad=empty))[25] == empty
        with sqlite3.connect(database) as con:
            assert con.execute("pragma user_version").fetchone() == (3,)
            assert not con.execute("select name from sqlite_master where name='extra_squads'").fetchall()
            assert con.execute("select body from squads where slot=1").fetchone() == ("broken",)
            con.execute("delete from squads where slot>5")
            con.execute("pragma user_version=1")
        con.close()
        assert call("squads")[3] == trusted
        with sqlite3.connect(database) as con:
            assert con.execute("pragma user_version").fetchone() == (3,)
            con.execute("create table old_slots as select * from squads")
            con.execute("drop table squads")
            con.execute("alter table old_slots rename to squads")
            con.executemany("insert into squads values(?, ?)", [(26, json.dumps(empty)), (27, json.dumps(squad))])
            con.execute("pragma user_version=2")
        con.close()
        assert call("squads") == migrated[:25] + [empty]
        with sqlite3.connect(database) as con:
            assert con.execute("pragma user_version").fetchone() == (3,)
            try:
                con.execute("insert into squads values(27, 'invalid')")
            except sqlite3.IntegrityError:
                pass
            else:
                raise AssertionError("Missing slot constraint")
            con.execute("pragma user_version=99")
        con.close()
        call("squads", expect=500)
        assert call("catalog") == catalog
        with sqlite3.connect(database) as con:
            assert con.execute("pragma user_version").fetchone() == (99,)
        con.close()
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
        # One extra directory is common after extracting a versioned ZIP.
        nested = Path(temp) / "unpacked 8.x"
        nested.mkdir()
        check(sys.argv[1], nested)
