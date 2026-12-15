function analysisPage() {
  const history = mode === "history";
  const meter = history || live?.queued ? undefined : live?.damage;
  const count = meter && meter.stage === current?.id && d && !d.conditional && !d.branchCount
    ? d.total : undefined;
  ArkUI.analysisPage({
    history, english: en, code: current?.code || "", connected: !!live?.connected,
    meter, count,
    name: id => lookup(id)?.name || id,
    avatar: (img,id) => image(img,id,false),
    module: (id,mod) => training[id]?.modules.find(x => x.id === mod)?.code || mod,
    records: () => json("history"),
    restore(squad) {
      try {
        restore(squad);
        mode = "team";
        saveDraft();
        render();
      } catch {
        flash(t("无法载入此编队", "Cannot restore squad"));
      }
    },
  });
}
