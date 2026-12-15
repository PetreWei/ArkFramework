const token = location.hash.slice(1) || sessionStorage.session;
history.replaceState(null, "", "/");
if (token) sessionStorage.session = token;
const headers = { Authorization: "Bearer " + token };
async function api(path, method = "GET") {
  const r = await fetch("/api/v1/" + path, { headers, method, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error(String(r.status));
  return r;
}
async function postBattle(payload) {
  const r = await fetch("/api/v1/battle", {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw Error(String(r.status));
  return r.json();
}
async function json(path) {
  return (await api(path)).json();
}
