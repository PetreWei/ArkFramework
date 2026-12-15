let en = sessionStorage.lang === "en",
  mode = "stage",
  stages = [],
  ops = [],
  team = [],
  current,
  d,
  info,
  ready = false,
  connection = "loading",
  serial = 0;
let category = "",
  squadPanel = false;

let zone = "",
  variant = "",
  restriction = "",
  scope = "",
  keywords = "";
const starred = new Set(JSON.parse(sessionStorage.starred || "[]"));
let recentStages = JSON.parse(sessionStorage.recentStages || "[]");
let followStage = true;

let chosen = -1;

let training = {},
  presets = [],
  builds = {},
  slotIndex = 0,
  editing = "";

let undoTraining;

let live = null,
  sending = false,
  reading = false;

let requestGeneration = 0;
