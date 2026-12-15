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
let filter = -1,
  selected = -1,
  group = "*",
  zoom = 1,
  dx = 0,
  dy = 0,
  cell = null,
  showRoute = true;

let category = "",
  squadPanel = false,
  showLabels = true;

let zone = "",
  variant = "",
  restriction = "",
  scope = "",
  keywords = "";
const starred = new Set(JSON.parse(sessionStorage.starred || "[]"));
let recentStages = JSON.parse(sessionStorage.recentStages || "[]");
let followStage = true;

let records = [],
  recordA = 0,
  recordB = -1;

const opFilters = { branch: "", position: "", factions: "" };

let search = "",
  profession = "",
  stars = "",
  page = 0,
  dragId = "",
  chosen = -1;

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
