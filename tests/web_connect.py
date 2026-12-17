"""Exercise the authenticated System connection request and launch failures."""
import http.client
import json
import subprocess
import sys
import tempfile
import time
import urllib.parse


def wait_for(read, check, label):
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        value = read()
        if check(value):
            return value
        time.sleep(0.05)
    raise AssertionError("Timed out waiting for " + label)


with tempfile.TemporaryDirectory() as root:
    process = subprocess.Popen([sys.argv[1], root, "connect-fixture"],
                               stdout=subprocess.PIPE, text=True)
    try:
        url = process.stdout.readline().strip()
        parts = urllib.parse.urlsplit(url)
        assert parts.hostname == "127.0.0.1" and len(parts.fragment) == 64, url
        auth = {"Authorization": "Bearer " + parts.fragment}
        form = {**auth, "Origin": "http://" + parts.netloc, "Content-Type": "text/plain"}

        def request(method, path, body=None, headers=None):
            connection = http.client.HTTPConnection(parts.hostname, parts.port, timeout=4)
            try:
                connection.request(method, path, body=body, headers=auth if headers is None else headers)
                response = connection.getresponse()
                return response.status, response.read()
            finally:
                connection.close()

        def system():
            status, body = request("GET", "/api/v1/system")
            assert status == 200, status
            return json.loads(body)

        def post(body, headers=form):
            return request("POST", "/api/v1/system", body=body, headers=headers)[0]

        initial = system()
        assert initial["launcher"] == 1 and initial["managed"] == 0, initial
        assert initial["phase"] == 0 and initial["native"] == 0, initial
        assert initial["lastFailure"] is None, initial

        assert post("connect", auth) == 403
        assert post("connect", {**form, "Origin": "https://example.org"}) == 403
        assert post("launcher=1") == 400
        assert post("connect") == 202

        assert system()["launcher"] == 2
        assert post("connect") == 409
        failed = wait_for(system,
                          lambda value: value["launcher"] == 5 and value["lastFailure"],
                          "launch failure")
        assert failed["launchFailed"] == 0 and failed["managed"] == 0, failed
        assert failed["lastFailure"]["code"] == 5, failed
        observed = failed["lastFailure"]["observedAtMs"]
        assert observed > 0
        again = wait_for(system, lambda value: value["launcher"] == 6, "fresh inspection")
        status, log = request("GET", "/api/v1/logs")
        assert status == 200 and b"][ERROR][Session] Request failed (error 5)" in log
        assert again["lastFailure"]["observedAtMs"] == observed, again
        assert post("connect") == 202

        connected = wait_for(system, lambda value: value["launcher"] == 3,
                             "second launch attempt")
        assert connected["lastFailure"] is None, connected
        assert post("connect") == 409

        status, _ = request("POST", "/api/v1/stop", headers=auth)
        assert status == 204
        assert process.wait(timeout=6) == 0
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()
        process.stdout.close()
