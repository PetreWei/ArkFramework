const totalOf = (m) => m.rows.reduce((sum, r) => sum + r.actual, 0);
const number = (n) =>
  Number.isFinite(n) ? n.toLocaleString(en ? "en-US" : "zh-CN", { maximumFractionDigits: 2 }) : "—";
function chart(m) {
  const length = Math.max(1, Math.ceil(m.elapsed)),
    step = Math.max(1, Math.ceil(length / 180));
  const points = Array(Math.ceil(length / step)).fill(0);
  for (const [sec, amount] of m.series || [])
    points[Math.min(points.length - 1, Math.floor(sec / step))] += amount / step;
  const peak = Math.max(1, ...points);
  const path = points
    .map(
      (value, i) =>
        ((i * 800) / points.length).toFixed(1) +
        "," +
        (110 - (100 * value) / peak).toFixed(1) +
        " " +
        (((i + 1) * 800) / points.length).toFixed(1) +
        "," +
        (110 - (100 * value) / peak).toFixed(1),
    )
    .join(" ");
  return (
    '<div class="plot"><div>' +
    t("每秒伤害", "Damage per second") +
    " · " +
    step +
    "s <small>" +
    t("峰值 ", "Peak ") +
    number(Math.max(...points)) +
    '</small></div><svg viewBox="0 0 800 112" preserveAspectRatio="none" role="img" aria-label="DPS"><polygon fill="#63e6cf25" points="0,110 ' +
    path +
    ' 800,110"/><polyline fill="none" stroke="#63e6cf" stroke-width="2" points="' +
    path +
    '"/></svg><small>0 s</small><small>' +
    number(m.elapsed) +
    " s</small></div>"
  );
}
function analysisHtml(m, history = false) {
  if (!m?.battle) return "<p>" + t("等待本地战斗事件", "Waiting for local battle events") + "</p>";
  const hud = m.hud || {},
    total = totalOf(m);
  const count = m.stage === current?.id && d && !d.conditional && !d.branchCount ? d.total : null;
  const valid = (x) => (Number.isFinite(x) && x >= 0 ? x : "—");
  const progress =
    count && Number.isInteger(hud.remaining) && hud.remaining >= 0 && hud.remaining <= count
      ? count - hud.remaining + " / " + count
      : null;
  // Native kills stays zero on some builds. Remaining includes leaks, so it cannot infer kills.
  const metrics = history
    ? [
        [t("游戏时间", "Duration"), number(m.elapsed) + " s"],
        [t("总伤害", "Damage"), number(total)],
        ["DPS", number(total / m.elapsed)],
      ]
    : [
        [t("游戏时间", "Duration"), number(m.elapsed) + " s"],
        [t("部署费用", "DP"), valid(hud.dp)],
        [t("生命值", "Life"), valid(hud.life)],
        [
          progress ? t("敌方进度 · 含漏怪", "Progress incl. leaks") : t("剩余敌人", "Enemies left"),
          progress || valid(hud.remaining),
        ],
        [t("剩余部署位", "Free slots"), valid(hud.slots)],
        [t("近 5 秒 DPS", "5s DPS"), number(m.recent)],
        [t("总伤害", "Damage"), number(total)],
        [t("全队 DPS", "Team DPS"), number(total / m.elapsed)],
      ];
  const headings = [
    t("干员", "Operator"),
    t("伤害", "Damage"),
    "DPS",
    t("物理", "Physical"),
    t("法术", "Arts"),
    t("真实", "True"),
    t("元素", "Elemental"),
    t("占比", "Share"),
  ];
  return (
    '<div class="metrics">' +
    metrics.map(([k, v]) => "<div><small>" + k + "</small><b>" + esc(v) + "</b></div>").join("") +
    "</div>" +
    chart(m) +
    '<div class="breakdown"><table><thead><tr>' +
    headings.map((x) => "<th>" + x + "</th>").join("") +
    "</tr></thead><tbody>" +
    [...m.rows]
      .sort((a, b) => b.actual - a.actual)
      .map(
        (r) =>
          '<tr><td><img alt="" data-id="' +
          esc(r.id) +
          '">' +
          esc(lookup(r.id)?.name || r.id) +
          "</td>" +
          [r.actual, r.actual / m.elapsed, ...r.types].map((v) => "<td>" + number(v) + "</td>").join("") +
          "<td>" +
          (total ? ((100 * r.actual) / total).toFixed(2) : "0") +
          "%</td></tr>",
      )
      .join("") +
    "</tbody></table></div>"
  );
}
function updateLive() {
  if (mode !== "live" || !$("analysis")) return;
  const m = live?.queued ? null : live?.damage;
  $("analysis").innerHTML = !live?.connected
    ? t("插件未连接", "Plugin offline")
    : m?.available === false
      ? t("伤害统计未连接", "Meter unavailable")
      : analysisHtml(m);
  $("analysisTitle").textContent =
    (m?.code || current?.code || "") +
    "  /  " +
    (m?.ended ? t("上次战斗", "Last battle") : t("实时战斗", "Live battle")) +
    (m?.partial ? t(" · 部分数据", " · Partial") : "");
  pictures($("analysis"));
}
async function historyPage() {
  const app = $("app");
  app.innerHTML =
    '<div class="title"><h1>' +
    t("战斗记录", "Battle records") +
    '</h1><button id="refreshHistory">' +
    t("刷新", "Refresh") +
    '</button></div><div id="compare"></div>';
  $("refreshHistory").onclick = () => {
    recordA = 0;
    recordB = -1;
    historyPage();
  };
  const view = $("compare");
  try {
    const list = await json("history");
    if (view !== $("compare")) return;
    records = list;
    if (!records.length) {
      view.textContent = t("结束本地试验后，记录会显示在这里。", "Records appear after a local trial.");
      return;
    }
    if (!records[recordA]) recordA = 0;
    if (!records[recordB]) recordB = -1;
    function draw() {
      view.innerHTML = "";
      view.className = recordB < 0 ? "" : "paired";
      for (const [index, n] of [recordA, recordB].entries()) {
        const col = document.createElement("section"),
          select = document.createElement("select");
        select.setAttribute("aria-label", index ? t("对比场次", "Compare") : t("查看场次", "Record"));
        if (index) select.add(new Option(t("＋ 选择对比场次", "+ Compare a battle"), -1));
        records.forEach((m, i) =>
          select.add(
            new Option(
              m.code +
                " · " +
                new Date(m.time).toLocaleString(en ? "en-US" : "zh-CN") +
                " · " +
                number(totalOf(m)),
              i,
            ),
          ),
        );
        select.value = n;
        select.onchange = () => {
          if (index) recordB = +select.value;
          else recordA = +select.value;
          draw();
        };
        col.append(select);
        view.append(col);
        if (n < 0) continue;
        const m = records[n];
        const use = document.createElement("button");
        use.textContent = t("载入编队", "Load squad");
        use.onclick = () => {
          try {
            restore(m.squad);
            mode = "team";
            render();
          } catch {
            flash(t("无法载入此编队", "Cannot restore squad"));
          }
        };
        col.append(use);
        if (m.partial) col.append(t(" · 部分数据", " · Partial"));
        col.insertAdjacentHTML(
          "beforeend",
          '<div class="members">' +
            m.squad.members
              .map(
                (r) =>
                  "<span>" +
                  esc(lookup(r.id)?.name || r.id) +
                  " · E" +
                  esc(r.elite) +
                  " Lv." +
                  esc(r.level) +
                  " P" +
                  esc(r.potential) +
                  " S" +
                  esc(r.skill) +
                  "/" +
                  esc(r.skillLevel) +
                  (r.module
                    ? " · " +
                      esc(training[r.id]?.modules.find((x) => x.id === r.module)?.code || r.module) +
                      " " +
                      esc(r.moduleLevel)
                    : "") +
                  "</span>",
              )
              .join("") +
            "</div>" +
            analysisHtml(m, true),
        );
        pictures(col);
      }
    }
    draw();
  } catch {
    view.textContent = t("无法读取记录", "Could not load records");
  }
}
