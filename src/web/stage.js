async function load(e) {
  current = e;
  followStage = true;
  category = e.category || "";
  zone = e.zone || "";
  keywords = "";
  if (variant && kind(e) !== variant) variant = "";
  if (restriction && e.preset !== (restriction === "preset")) restriction = "";
  if (scope === "star" && !starred.has(e.id)) scope = "";
  sessionStorage.stage = e.id;
  const v = ++serial;
  d = null;
  render();
  try {
    const next = info.details ? await json("stages/" + encodeURIComponent(e.id)) : false;
    if (serial !== v) return;
    d = next;
  } catch {
    if (serial !== v) return;
    d = false;
  }
  if (mode === "stage") render();
}
let stageCatalog;
function stage() {
  if (!current) return ArkUI.stage(null);
  if (stageCatalog?.source !== stages || stageCatalog.english !== en) {
    const catalog = stages.map(s => ({...s, path: stagePath(s), difficulty: kind(s)}));
    stageCatalog = { source: stages, english: en, catalog,
      byId: new Map(catalog.map(s => [s.id, s])), originals: new Map(stages.map(s => [s.id,s])) };
  }
  roster();
  function panel(value) { squadPanel = value; }
  ArkUI.stage({
    selection: serial, english: en, catalog: stageCatalog.catalog, current: stageCatalog.byId.get(current.id),
    categories: Object.fromEntries(Object.entries(categories).map(([k,v]) => [k,t(...v)])),
    adjacent: neighbours(stages, current).map(s => s && stageCatalog.byId.get(s.id)),
    filters: {category,zone,variant,restriction,scope,keywords,followStage},
    change(f) { ({category,zone,variant,restriction,scope,keywords,followStage} = f); },
    starred, recent: recentStages, squad: squadPanel, details: d, panel,
    mark(id) {
      if (starred.has(id)) starred.delete(id);
      else starred.add(id);
      sessionStorage.starred = JSON.stringify([...starred]);
    },
    select(id) {
      recentStages = [id, ...recentStages.filter(x => x !== id)].slice(0, 24);
      sessionStorage.recentStages = JSON.stringify(recentStages);
      load(stageCatalog.originals.get(id));
    },
  });
}
