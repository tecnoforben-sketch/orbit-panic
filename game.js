"use strict";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const STAGES = [
  { name: "Small Orbit", max: 20, seconds: 60, rings: 2, speed: 8 },
  { name: "First Spin", max: 30, seconds: 75, rings: 3, speed: 9 },
  { name: "First Orbit", max: 40, seconds: 90, rings: 3, speed: 10 },
  { name: "Crowded Orbit", max: 50, seconds: 90, rings: 3, speed: 12 },
  { name: "Triple Trouble", max: 60, seconds: 90, rings: 4, speed: 13 },
  { name: "Speed Trap", max: 70, seconds: 85, rings: 4, speed: 15 },
  { name: "Crosswinds", max: 80, seconds: 75, rings: 4, speed: 17 },
  { name: "Reversal", max: 90, seconds: 70, rings: 5, speed: 18, reverseAt: 35 },
  { name: "Century Run", max: 100, seconds: 65, rings: 6, speed: 20 },
  { name: "Mirror Maze", max: 110, seconds: 60, rings: 6, speed: 22, reverseAt: 25 },
  { name: "Split Orbit", max: 120, seconds: 60, rings: 7, speed: 24 },
  { name: "Boss Rush", max: 130, seconds: 60, rings: 8, speed: 27, reverseAt: [18, 38, 52] },
];

const WORDS = [
  "BRAIN", "BRAND", "PLANT", "PLANE", "FLAME", "FRAME", "STONE", "STORE", "CLOUD", "CLOWN",
  "TRAIN", "TRAIL", "CROWN", "CROWD", "LIGHT", "NIGHT", "SIGHT", "SOUND", "ROUND", "FOUND",
  "SHARP", "SHARK", "SPACE", "SPARE", "TRACE", "TRACK", "FOCUS", "FORCE", "POINT", "PRINT",
  "MIND", "MINT", "RING", "RISK", "STORM", "STORY", "SCORE", "SCENE", "QUICK", "QUIET",
  "LASER", "LATER", "TIMER", "TIGER", "SNAKE", "SHAKE", "SHIFT", "SHORT", "SPEED", "SPELL",
  "EMBER", "ENTER", "ANGLE", "ANGEL", "ARROW", "ERROR", "RAVEN", "RIVER", "ROBOT", "ROCKET",
  "GHOST", "GLASS", "GRASS", "GREEN", "GREET", "BRAVE", "BRAKE", "BLINK", "BLACK", "BLOCK",
  "CIRCLE", "CIPHER", "CHANCE", "CHANGE", "CHARGE", "CHOICE", "DANGER", "DREAM", "DRIFT", "ECHO",
  "ENGINE", "ENERGY", "ESCAPE", "FUTURE", "GARDEN", "GALAXY", "JUNGLE", "JACKET", "JIGSAW", "JOURNEY",
  "MOTION", "MEMORY", "MIRROR", "NUMBER", "OBJECT", "ORBIT", "PATTERN", "PLANET", "PUZZLE", "RIDDLE",
  "SILVER", "SIGNAL", "TARGET", "TUNNEL", "VISION", "WONDER", "WISDOM", "YELLOW", "ZODIAC", "VIOLET",
  "CANDLE", "CAMERA", "CASTLE", "DANCER", "FINGER", "FLOWER", "HAMMER", "ISLAND", "LADDER", "MARKET",
];
const WORD_TARGETS = [
  "BRAIN", "PLANT", "STONE", "TRAIN", "CROWN", "LIGHT", "SHARP", "SOUND", "TRACE", "FOCUS",
  "SPACE", "SIGHT", "ROUND", "FRAME", "CLOUD", "FLAME", "TRACK", "QUICK", "TIMER", "GHOST",
  "ROCKET", "MIRROR", "NUMBER", "PATTERN", "PUZZLE", "SIGNAL", "TARGET", "VISION", "DANGER", "ESCAPE",
  "GALAXY", "MEMORY", "RIDDLE", "SILVER", "MOTION", "CHANGE", "CHARGE", "JOURNEY", "WISDOM", "ZODIAC",
];
const WORD_DECOYS = {
  BRAIN: "BRAND", PLANT: "PLANE", STONE: "STORE", TRAIN: "TRAIL", CROWN: "CROWD",
  LIGHT: "NIGHT", SHARP: "SHARK", SOUND: "FOUND", TRACE: "TRACK", FOCUS: "FORCE",
  SPACE: "SPARE", SIGHT: "NIGHT", ROUND: "SOUND", FRAME: "FLAME", CLOUD: "CLOWN",
  QUICK: "QUIET", TIMER: "TIGER", GHOST: "GLASS", ROCKET: "POCKET", MIRROR: "ERROR",
  NUMBER: "LUMBER", PATTERN: "PARTNER", PUZZLE: "MUZZLE", SIGNAL: "SINGLE", TARGET: "GARGET",
};

const PALETTE = ["#d4f46a", "#71ddcf", "#eebf6a", "#7fa9ed", "#e28fc5", "#8ed281", "#e98577", "#b2a0f1"];
const MODE_NAMES = { numbers: "NUMBERS", odd: "ODD ONLY", even: "EVEN ONLY", reverse: "REVERSE", mixed: "MIXED", words: "WORD STORM" };
const STORE_KEY = "orbit-panic-save-v1";

const defaultSave = () => ({
  unlocked: { numbers: 1, odd: 1, even: 1, reverse: 1, mixed: 1, words: 1 },
  bestRuns: {},
  history: [],
  sound: true,
});

function readSave() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (!parsed || typeof parsed !== "object") return defaultSave();
    return {
      ...defaultSave(),
      ...parsed,
      unlocked: { ...defaultSave().unlocked, ...(parsed.unlocked || {}) },
      bestRuns: parsed.bestRuns || {},
      history: Array.isArray(parsed.history) ? parsed.history : [],
    };
  } catch {
    return defaultSave();
  }
}

let saveData = readSave();
let selectedMode = "numbers";
let selectedStage = 0;
let dailyActive = false;
let ghostActive = false;
let currentPuzzle = null;
let sideView = "stages";
let leaderboardView = "top";
let animationFrame = 0;
let previousFrame = 0;
let feedbackTimeout = 0;
let surgeTimeout = 0;
let audio = null;

const state = {
  status: "ready",
  rings: [],
  sequence: [],
  nextIndex: 0,
  elapsed: 0,
  remaining: 60,
  wrong: 0,
  streak: 0,
  bestStreak: 0,
  score: 0,
  hitTimes: [],
  surgeRing: -1,
  surgeUntil: 0,
  reversedMarks: [],
  warnedReversals: [],
  resultRevealed: false,
  ghost: null,
  ghostIndex: 0,
  seed: null,
  random: Math.random,
};

const els = {
  board: $("#board"),
  boardWrap: $("#board-wrap"),
  boardFlash: $("#board-flash"),
  roundLabel: $("#round-label"),
  modeLabel: $("#mode-label"),
  roundStatus: $("#round-status"),
  instruction: $("#instruction-label"),
  target: $("#target-value"),
  timer: $("#timer-value"),
  timerBlock: $("#timer-block"),
  timerArc: $("#timer-arc"),
  progress: $("#progress-value"),
  progressFill: $("#progress-fill"),
  ghostFill: $("#ghost-fill"),
  ghostLabel: $("#ghost-label"),
  ghostValue: $("#ghost-value"),
  stageList: $("#stage-list"),
  unlockedCount: $("#unlocked-count"),
  startButton: $("#start-button"),
  restartButton: $("#restart-button"),
  feedback: $("#feedback-line"),
  streak: $("#streak-value"),
  multiplier: $("#multiplier-value"),
  status: $("#round-status"),
  overlay: $("#result-overlay"),
  resultKicker: $("#result-kicker"),
  resultTitle: $("#result-title"),
  resultQuestion: $("#result-question"),
  resultInputLabel: $("#result-input-label"),
  resultInput: $("#result-guess"),
  resultForm: $("#result-form"),
  resultReveal: $("#result-reveal"),
  resultActions: $("#result-actions"),
  continueButton: $("#continue-button"),
  retryButton: $("#retry-button"),
  shareButton: $("#share-button"),
  soundToggle: $("#sound-toggle"),
  dailyButton: $("#daily-button"),
  ghostButton: $("#ghost-button"),
  sideTitle: $("#side-title"),
  sideKicker: $("#side-kicker"),
  stageContent: $("#stage-content"),
  leaderboardContent: $("#leaderboard-content"),
  leaderboardButton: $("#leaderboard-button"),
  leaderboardList: $("#leaderboard-list"),
  historyTotal: $("#history-total"),
  historyBest: $("#history-best"),
  exportHistory: $("#export-history"),
  importHistory: $("#import-history"),
  historyBackupFile: $("#history-backup-file"),
  settingsButton: $("#settings-button"),
  reminderDialog: $("#reminder-dialog"),
  reminderForm: $("#reminder-form"),
  reminderEnabled: $("#reminder-enabled"),
  reminderCadence: $("#reminder-cadence"),
  dailyTime: $("#daily-time"),
  dailyTimeRow: $("#daily-time-row"),
  intervalRow: $("#interval-row"),
  intervalMinutes: $("#interval-minutes"),
  quietStart: $("#quiet-start"),
  quietEnd: $("#quiet-end"),
  startAtLogin: $("#start-at-login"),
  settingsNotice: $("#settings-notice"),
};

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(saveData)); } catch { /* local save is optional */ }
}

function runIdentity(run) {
  return run.runId || [run.createdAt, run.mode, run.stageIndex, run.progress, run.elapsed, run.score].join("|");
}

function exportHistoryBackup() {
  const backup = { format: "orbit-panic-backup-v1", exportedAt: new Date().toISOString(), data: saveData };
  const blobUrl = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = `orbit-panic-backup-${todayKey()}.json`;
  link.click();
  URL.revokeObjectURL(blobUrl);
  setFeedback("Leaderboard backup exported.", "good");
}

function validateSavedRun(value, keepHitTimes = false) {
  if (!value || typeof value !== "object" || !MODE_NAMES[value.mode]) return null;
  const createdAt = new Date(value.createdAt);
  const stageIndex = Number(value.stageIndex);
  const progress = Number(value.progress);
  const elapsed = Number(value.elapsed);
  const score = Number(value.score);
  const total = Number(value.total);
  if (!Number.isFinite(createdAt.getTime()) || !Number.isInteger(stageIndex) || stageIndex < 0 || stageIndex >= STAGES.length
    || !Number.isFinite(progress) || !Number.isFinite(elapsed) || !Number.isFinite(score) || !Number.isFinite(total)) return null;
  const run = {
    runId: typeof value.runId === "string" ? value.runId.slice(0, 100) : undefined,
    complete: Boolean(value.complete),
    progress: clamp(progress, 0, total),
    elapsed: Math.max(0, elapsed),
    score: Math.max(0, score),
    bestStreak: Math.max(0, Number(value.bestStreak) || 0),
    wrong: Math.max(0, Number(value.wrong) || 0),
    mode: value.mode,
    stageIndex,
    stageName: String(value.stageName || STAGES[stageIndex].name).slice(0, 80),
    total: Math.max(0, total),
    misses: Math.max(0, Number(value.misses) || 0),
    streak: Math.max(0, Number(value.streak) || 0),
    daily: Boolean(value.daily),
    dayKey: String(value.dayKey || "").slice(0, 20),
    createdAt: createdAt.toISOString(),
  };
  if (keepHitTimes && Array.isArray(value.hitTimes)) run.hitTimes = value.hitTimes.map(Number).filter(Number.isFinite).slice(0, 200);
  if (keepHitTimes && Number.isFinite(Number(value.seed))) run.seed = Number(value.seed) >>> 0;
  return run;
}

async function restoreHistoryBackup(file) {
  if (!file) return;
  try {
    const backup = JSON.parse(await file.text());
    if (backup.format !== "orbit-panic-backup-v1" || !backup.data || typeof backup.data !== "object") throw new Error("This is not an Orbit Panic backup.");
    const incoming = backup.data;
    const incomingRuns = Array.isArray(incoming.history) ? incoming.history.map((run) => validateSavedRun(run)).filter(Boolean) : [];
    const merged = new Map();
    [...saveData.history, ...incomingRuns].forEach((run) => merged.set(runIdentity(run), run));
    saveData.history = [...merged.values()].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5000);
    Object.entries(incoming.bestRuns || {}).forEach(([key, value]) => {
      const run = validateSavedRun(value, true);
      if (!run) return;
      const previous = saveData.bestRuns[key];
      if (!previous || run.progress > previous.progress || (run.progress === previous.progress && run.elapsed < previous.elapsed)) saveData.bestRuns[key] = run;
    });
    Object.entries(incoming.unlocked || {}).forEach(([mode, count]) => {
      if (MODE_NAMES[mode]) saveData.unlocked[mode] = clamp(Math.max(Number(saveData.unlocked[mode]) || 1, Number(count) || 1), 1, STAGES.length);
    });
    save();
    renderStageList();
    renderLeaderboard();
    window.alert(`Backup restored. ${incomingRuns.length.toLocaleString()} run records were merged with this PC's history.`);
  } catch (error) {
    window.alert(error.message || "Could not read this backup file.");
  } finally {
    els.historyBackupFile.value = "";
  }
}

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function currentStage() { return STAGES[selectedStage]; }
function progressKey() { return dailyActive ? `daily:${todayKey()}` : `${selectedMode}:${selectedStage}`; }
function todayKey() { return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(new Date()); }

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed) {
  let value = seed || 1;
  return () => {
    value += 0x6D2B79F5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random = Math.random) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function getRandom() {
  return state.random;
}

function stageTargetCount(stage) {
  if (selectedMode === "odd" || selectedMode === "even") return Math.floor(stage.max / 2);
  if (selectedMode === "words") return Math.min(10 + selectedStage * 3, 40);
  return stage.max;
}

function makeSequence(stage) {
  if (selectedMode === "words") {
    const count = stageTargetCount(stage);
    const words = WORD_TARGETS.slice(0, count);
    state.wordSequence = words;
    return words;
  }
  if (selectedMode === "odd") return Array.from({ length: stage.max }, (_, i) => i + 1).filter((n) => n % 2 === 1).map(String);
  if (selectedMode === "even") return Array.from({ length: stage.max }, (_, i) => i + 1).filter((n) => n % 2 === 0).map(String);
  if (selectedMode === "reverse") return Array.from({ length: stage.max }, (_, i) => String(stage.max - i));
  if (selectedMode === "mixed") {
    const sequence = [];
    for (let number = 1; sequence.length < stage.max; number += 1) {
      sequence.push(String(number));
      if (sequence.length < stage.max) sequence.push(alphaLabel(number - 1));
    }
    return sequence;
  }
  return Array.from({ length: stage.max }, (_, i) => String(i + 1));
}

function alphaLabel(index) {
  let value = index + 1;
  let label = "";
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

function makeItemPool(stage, sequence) {
  if (selectedMode === "words") {
    const targetSet = new Set(sequence);
    const paired = sequence.map((word) => WORD_DECOYS[word]).filter((word) => word && !targetSet.has(word));
    const extra = shuffle(WORDS.filter((word) => !targetSet.has(word) && !paired.includes(word)), getRandom());
    const decoys = [...new Set([...paired, ...extra])].slice(0, Math.max(10, Math.ceil(sequence.length * 0.45)));
    return shuffle([...sequence, ...decoys], getRandom()).map((value) => ({ value, kind: "word" }));
  }
  if (selectedMode === "mixed") {
    const values = new Set(sequence);
    const numberTargets = Math.ceil(stage.max / 2);
    const decoyCount = Math.max(6, Math.ceil(numberTargets * 0.18));
    for (let n = 1; n <= numberTargets + decoyCount; n += 1) values.add(String(n));
    for (let i = 0; i < numberTargets + 8; i += 1) values.add(alphaLabel(i));
    return shuffle([...values].map((value) => ({ value, kind: /^\d+$/.test(value) ? "number" : "letter" })), getRandom());
  }
  const values = new Set(sequence.map(Number));
  for (let n = 1; n <= stage.max; n += 1) values.add(n);
  const decoyCount = Math.max(8, Math.ceil(stage.max * 0.18));
  for (let n = stage.max + 1; n <= stage.max + decoyCount; n += 1) values.add(n);
  return shuffle([...values].map((value) => ({ value: String(value), kind: "number" })), getRandom());
}

function buildPuzzle() {
  const stage = currentStage();
  const priorBest = ghostActive ? saveData.bestRuns[`${selectedMode}:${selectedStage}`] : null;
  state.seed = dailyActive ? hashSeed(`${todayKey()}:orbit-panic-daily`) : priorBest && Number.isInteger(priorBest.seed) ? priorBest.seed : Math.floor(Math.random() * 4294967295);
  state.random = seededRandom(state.seed);
  state.sequence = makeSequence(stage);
  state.nextIndex = 0;
  state.elapsed = 0;
  state.remaining = stage.seconds;
  state.wrong = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.score = 0;
  state.hitTimes = [];
  state.surgeRing = -1;
  state.surgeUntil = 0;
  state.reversedMarks = [];
  state.warnedReversals = [];
  state.resultRevealed = false;
  state.ghostIndex = 0;
  state.ghost = ghostActive ? (saveData.bestRuns[progressKey()] || null) : null;
  currentPuzzle = makeItemPool(stage, state.sequence);
  buildBoard(stage, currentPuzzle);
  resetResultOverlay();
  updateUi();
  renderStageList();
  updateStatus("READY", "ready");
  setFeedback(dailyActive ? `Daily Trial · ${todayKey()} · same seed for every player` : "Choose a stage, then get ready.");
  els.startButton.hidden = false;
  els.restartButton.hidden = true;
  els.ghostLabel.hidden = !ghostActive || !state.ghost;
  els.ghostFill.style.width = "0%";
  els.ghostValue.textContent = "0";
  els.startButton.innerHTML = `<span class="play-triangle" aria-hidden="true"></span> ${dailyActive ? "START DAILY TRIAL" : ghostActive ? "RACE YOUR GHOST" : "START ROUND"}`;
}

function buildBoard(stage, items) {
  els.board.replaceChildren();
  state.rings = [];
  const ringCount = stage.rings;
  const minRadius = ringCount <= 2 ? 0.28 : ringCount >= 6 ? 0.255 : 0.22;
  const maxRadius = 0.465;
  const radii = Array.from({ length: ringCount }, (_, i) => ringCount === 1 ? 0.38 : minRadius + ((maxRadius - minRadius) * i) / (ringCount - 1));
  const buckets = Array.from({ length: ringCount }, () => []);
  const weights = radii.map((radius) => Math.max(0.12, radius));
  const totalWeight = weights.reduce((sum, value) => sum + value, 0);
  const normalizedWeights = weights.map((weight) => weight / totalWeight);
  const offsets = [];
  let accum = 0;
  normalizedWeights.forEach((weight) => { offsets.push(accum); accum += weight; });
  const random = getRandom();
  items.forEach((item) => {
    const position = random();
    let ring = normalizedWeights.findIndex((_, i) => position >= offsets[i] && position < offsets[i] + normalizedWeights[i]);
    if (ring < 0) ring = ringCount - 1;
    buckets[ring].push(item);
  });

  buckets.forEach((bucket, ringIndex) => {
    const ring = document.createElement("div");
    ring.className = "orbit-ring";
    ring.style.setProperty("--counter", "0deg");
    const stroke = document.createElement("div");
    stroke.className = "orbit-stroke";
    const radiusPx = radii[ringIndex] * Math.min(els.board.clientWidth, els.board.clientHeight) / 2;
    stroke.style.width = `${radiusPx * 2}px`;
    stroke.style.height = `${radiusPx * 2}px`;
    stroke.style.setProperty("--ring-color", PALETTE[ringIndex % PALETTE.length]);
    stroke.style.setProperty("--ring-opacity", String(0.43 + ((ringIndex % 3) * 0.12)));
    ring.append(stroke);

    const count = Math.max(1, bucket.length);
    const offset = random() * 360;
    const chips = bucket.map((item, itemIndex) => {
      const angle = offset + (360 * itemIndex) / count;
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `orbit-chip${item.kind === "word" ? " word-chip" : ""}`;
      chip.textContent = item.value;
      chip.dataset.value = item.value;
      chip.dataset.kind = item.kind;
      chip.setAttribute("aria-label", `Select ${item.kind} ${item.value}`);
      chip.style.setProperty("--angle", `${angle}deg`);
      chip.style.setProperty("--orbit-distance", `${-radiusPx}px`);
      chip.addEventListener("click", (event) => onChipClick(event.currentTarget));
      ring.append(chip);
      return chip;
    });
    els.board.append(ring);
    const direction = ringIndex % 2 === 0 ? 1 : -1;
    const speed = (stage.speed + ringIndex * 2.4) * direction * (ringIndex === ringCount - 1 ? 1.12 : 1);
    state.rings.push({ element: ring, stroke, chips, rotation: random() * 360, speed, radius: radii[ringIndex] });
  });
  layoutRingGeometry();
}

function layoutRingGeometry() {
  const size = Math.min(els.board.clientWidth, els.board.clientHeight);
  state.rings.forEach((ring) => {
    const radiusPx = ring.radius * size / 2;
    ring.stroke.style.width = `${radiusPx * 2}px`;
    ring.stroke.style.height = `${radiusPx * 2}px`;
    ring.chips.forEach((chip) => chip.style.setProperty("--orbit-distance", `${-radiusPx}px`));
  });
}

function setFeedback(message, tone = "") {
  window.clearTimeout(feedbackTimeout);
  els.feedback.textContent = message;
  els.feedback.className = `feedback-line${tone ? ` ${tone}` : ""}`;
  if (tone) feedbackTimeout = window.setTimeout(() => { els.feedback.className = "feedback-line"; }, 900);
}

function updateStatus(label, kind) {
  els.status.className = `round-status${kind === "live" ? " is-live" : kind === "danger" ? " is-danger" : ""}`;
  els.status.innerHTML = `<span class="status-dot"></span> ${label}`;
}

function updateUi() {
  const stage = currentStage();
  const total = state.sequence.length || stageTargetCount(stage);
  const target = state.sequence[state.nextIndex];
  const targetPrefix = selectedMode === "odd" ? "NEXT ODD" : selectedMode === "even" ? "NEXT EVEN" : selectedMode === "words" ? "FIND WORD" : selectedMode === "reverse" ? "FIND BACK" : selectedMode === "mixed" ? "NUMBER / LETTER" : "FIND NEXT";
  els.instruction.textContent = targetPrefix;
  els.target.textContent = target === undefined ? "—" : target;
  els.target.classList.toggle("word-target", selectedMode === "words");
  els.progress.textContent = `${state.nextIndex} / ${total}`;
  els.progressFill.style.width = `${total ? (state.nextIndex / total) * 100 : 0}%`;
  els.timer.textContent = String(Math.ceil(state.remaining));
  const ratio = clamp(state.remaining / stage.seconds, 0, 1);
  els.timerArc.style.strokeDashoffset = String(157.08 * (1 - ratio));
  els.timerBlock.classList.toggle("is-danger", state.remaining <= 10 && state.status === "playing");
  els.streak.textContent = String(state.streak);
  const multiplier = 1 + Math.floor(state.streak / 5) * 0.5;
  if (els.multiplier) els.multiplier.textContent = `×${Number.isInteger(multiplier) ? multiplier : multiplier.toFixed(1)}`;
  els.roundLabel.textContent = `STAGE ${String(selectedStage + 1).padStart(2, "0")} / ${stage.name.toUpperCase()}`;
  els.modeLabel.textContent = `${MODE_NAMES[selectedMode]}${dailyActive ? " · DAILY" : ""}`;
  $$(".mode-button").forEach((button) => button.classList.toggle("active", button.dataset.mode === selectedMode));
}

function stageMeta(stage, index) {
  if (selectedMode === "odd" || selectedMode === "even") return `${Math.floor(stage.max / 2)} targets · ${stage.seconds}s`;
  if (selectedMode === "words") return `${Math.min(10 + index * 3, 40)} words · ${stage.seconds}s`;
  if (selectedMode === "reverse") return `${stage.max} ↓ 1 · ${stage.seconds}s`;
  if (selectedMode === "mixed") return `${stage.max} mixed targets · ${stage.seconds}s`;
  return `1 – ${stage.max} · ${stage.seconds}s`;
}

function renderStageList() {
  const unlocked = clamp(Number(saveData.unlocked[selectedMode] || 1), 1, STAGES.length);
  els.unlockedCount.textContent = `${unlocked} / ${STAGES.length}`;
  els.stageList.replaceChildren();
  STAGES.forEach((stage, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `stage-item${index === selectedStage ? " active" : ""}${index < unlocked ? " cleared" : ""}`;
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", String(index === selectedStage));
    button.disabled = index >= unlocked;
    const personal = saveData.bestRuns[`${selectedMode}:${index}`];
    const trailing = index >= unlocked ? "⌑" : personal && personal.complete ? "✓" : "›";
    button.innerHTML = `<span class="stage-index">${String(index + 1).padStart(2, "0")}</span><span><span class="stage-name">${stage.name}</span><span class="stage-meta">${stageMeta(stage, index)}</span></span><span class="stage-trailing">${trailing}</span>`;
    button.addEventListener("click", () => {
      if (state.status === "playing") return;
      selectedStage = index;
      dailyActive = false;
      ghostActive = false;
      buildPuzzle();
    });
    els.stageList.append(button);
  });
}

function renderLeaderboard() {
  const allRuns = Array.isArray(saveData.history) ? saveData.history : [];
  els.historyTotal.textContent = String(allRuns.length);
  els.historyBest.textContent = String(allRuns.reduce((best, run) => Math.max(best, Number(run.score) || 0), 0));
  const challengeRuns = allRuns.filter((run) => dailyActive
    ? run.daily && run.dayKey === todayKey()
    : run.mode === selectedMode && run.stageIndex === selectedStage);
  const ordered = leaderboardView === "top"
    ? [...challengeRuns].sort((a, b) => (b.score - a.score) || (b.progress - a.progress) || (a.elapsed - b.elapsed))
    : [...allRuns].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const visible = ordered.slice(0, 20);
  els.leaderboardList.replaceChildren();
  if (visible.length === 0) {
    const empty = document.createElement("li");
    empty.className = "leaderboard-empty";
    empty.textContent = leaderboardView === "top" ? "No runs on this board yet. Play the stage to set the first score." : "Your run history will appear here after your first attempt.";
    els.leaderboardList.append(empty);
    return;
  }
  visible.forEach((run, index) => {
    const item = document.createElement("li");
    item.className = "leaderboard-entry";
    const rank = document.createElement("span");
    rank.className = "leaderboard-rank";
    rank.textContent = leaderboardView === "top" ? `#${String(index + 1).padStart(2, "0")}` : new Date(run.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const details = document.createElement("span");
    const title = document.createElement("strong");
    title.textContent = `${MODE_NAMES[run.mode] || run.mode} · ${run.stageName}${run.daily ? " · DAILY" : ""}`;
    const meta = document.createElement("small");
    meta.textContent = `${run.progress}/${run.total} · ${run.elapsed.toFixed(1)}s · ${run.misses} misses · streak ${run.streak}`;
    details.append(title, meta);
    const score = document.createElement("span");
    score.className = "leaderboard-score";
    score.textContent = Number(run.score).toLocaleString();
    item.append(rank, details, score);
    els.leaderboardList.append(item);
  });
}

function setSideView(view) {
  sideView = view;
  const showLeaderboard = view === "leaderboard";
  els.stageContent.hidden = showLeaderboard;
  els.leaderboardContent.hidden = !showLeaderboard;
  els.sideKicker.textContent = showLeaderboard ? "LOCAL RUN RECORDS" : "SELECT A RUN";
  els.sideTitle.textContent = showLeaderboard ? "Leaderboard" : "Stages";
  els.leaderboardButton.textContent = showLeaderboard ? "BACK TO STAGES ↗" : "LEADERBOARD ↗";
  if (showLeaderboard) renderLeaderboard();
}

function startRound() {
  if (state.status === "playing") return;
  if (state.rings.length === 0) buildPuzzle();
  state.status = "playing";
  state.elapsed = 0;
  state.remaining = currentStage().seconds;
  state.hitTimes = [];
  state.nextIndex = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.wrong = 0;
  state.score = 0;
  state.reversedMarks = [];
  state.warnedReversals = [];
  state.surgeRing = -1;
  state.surgeUntil = 0;
  state.ghostIndex = 0;
  els.overlay.hidden = true;
  els.startButton.hidden = true;
  els.restartButton.hidden = false;
  els.ghostLabel.hidden = !ghostActive || !state.ghost;
  els.board.querySelectorAll(".orbit-chip").forEach((chip) => { chip.disabled = false; chip.classList.remove("is-hit", "is-wrong"); });
  updateStatus("IN MOTION", "live");
  setFeedback(dailyActive ? "Daily trial is live. Same puzzle, one shot." : ghostActive ? "Your best run is out in front. Catch it." : "The rings are moving. Find 1.");
  updateUi();
  Sound.start();
  ensureAnimation();
}

function restartRound() {
  if (state.status === "playing") {
    state.status = "ready";
    Sound.stop();
  }
  buildPuzzle();
  startRound();
}

function onChipClick(chip) {
  if (state.status !== "playing" || chip.classList.contains("is-hit")) return;
  const expected = state.sequence[state.nextIndex];
  if (chip.dataset.value === expected) {
    const multiplier = 1 + Math.floor(state.streak / 5) * 0.5;
    chip.classList.add("is-hit");
    state.nextIndex += 1;
    state.streak += 1;
    state.bestStreak = Math.max(state.bestStreak, state.streak);
    state.score += Math.round(100 * multiplier);
    state.hitTimes.push(Number((currentStage().seconds - state.remaining).toFixed(3)));
    flashBoard("good");
    Sound.correct(state.streak);
    if (state.streak % 5 === 0 && state.nextIndex < state.sequence.length) triggerSurge();
    if (state.nextIndex >= state.sequence.length) {
      updateUi();
      finishRound(true);
      return;
    }
    const next = state.sequence[state.nextIndex];
    setFeedback(state.streak > 0 && state.streak % 5 === 0 ? `×${1 + Math.floor(state.streak / 5) * 0.5} multiplier · ring surge!` : `Clean. Next target: ${next}`, "good");
    updateUi();
    return;
  }
  chip.classList.add("is-wrong");
  window.setTimeout(() => chip.classList.remove("is-wrong"), 300);
  state.wrong += 1;
  state.streak = 0;
  state.remaining = Math.max(0, state.remaining - 1);
  flashBoard("bad");
  Sound.wrong();
  setFeedback("Wrong orbit. One second lost; streak broken.", "bad");
  updateUi();
  if (state.remaining <= 0) finishRound(false);
}

function flashBoard(kind) {
  els.boardFlash.className = `board-flash ${kind}`;
  window.setTimeout(() => { els.boardFlash.className = "board-flash"; }, 400);
}

function triggerSurge() {
  if (!state.rings.length) return;
  state.surgeRing = Math.floor(getRandom()() * state.rings.length);
  state.surgeUntil = state.elapsed + 3.5;
  window.clearTimeout(surgeTimeout);
  const ringNo = state.surgeRing + 1;
  setFeedback(`RING ${String(ringNo).padStart(2, "0")} SURGE · multiplier is live`, "good");
  Sound.surge();
}

function finishRound(completed) {
  if (state.status !== "playing") return;
  state.status = completed ? "complete" : "ended";
  if (completed) state.remaining = Math.max(0, state.remaining);
  Sound.stop();
  if (completed) Sound.finish();
  else Sound.fail();
  const key = progressKey();
  const oldBest = saveData.bestRuns[key];
  const run = {
    runId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
    complete: completed,
    progress: state.nextIndex,
    elapsed: Number((currentStage().seconds - state.remaining).toFixed(2)),
    hitTimes: [...state.hitTimes],
    score: state.score,
    bestStreak: state.bestStreak,
    wrong: state.wrong,
    seed: state.seed,
    mode: selectedMode,
    stageIndex: selectedStage,
    stageName: currentStage().name,
    total: state.sequence.length,
    misses: state.wrong,
    streak: state.bestStreak,
    daily: dailyActive,
    dayKey: todayKey(),
    createdAt: new Date().toISOString(),
  };
  const isBetter = !oldBest || run.progress > oldBest.progress || (run.progress === oldBest.progress && run.elapsed < oldBest.elapsed);
  if (isBetter) saveData.bestRuns[key] = run;
  if (completed && !dailyActive) {
    saveData.unlocked[selectedMode] = Math.max(Number(saveData.unlocked[selectedMode] || 1), Math.min(STAGES.length, selectedStage + 2));
    if (selectedMode === "numbers") saveData.unlocked.numbers = Math.max(saveData.unlocked.numbers, Math.min(STAGES.length, selectedStage + 2));
  }
  const { hitTimes: _hitTimes, ...historyRecord } = run;
  saveData.history.unshift(historyRecord);
  saveData.history = saveData.history.slice(0, 5000);
  save();
  renderStageList();
  if (sideView === "leaderboard") renderLeaderboard();
  updateStatus(completed ? "STAGE CLEARED" : "TRIAL ENDED", completed ? "ready" : "danger");
  els.restartButton.hidden = true;
  els.overlay.hidden = false;
  els.resultKicker.textContent = completed ? "ORBIT CLEARED" : dailyActive ? "DAILY TRIAL OVER" : "TIME'S UP";
  els.resultTitle.textContent = completed ? "How fast was that?" : selectedMode === "words" ? "How many words?" : "How far did you get?";
  els.resultQuestion.textContent = completed ? "Guess your finish time in seconds before the reveal." : "Guess the number of targets you found before the reveal.";
  els.resultInputLabel.textContent = completed ? "Your estimated finish time in seconds" : "Your estimated number of targets found";
  els.resultInput.placeholder = completed ? "Your time" : "Your guess";
  els.resultInput.min = "0";
  els.resultInput.max = completed ? String(currentStage().seconds) : String(state.sequence.length);
  els.resultInput.step = completed ? "0.1" : "1";
  els.resultInput.value = "";
  els.resultForm.hidden = false;
  els.resultReveal.hidden = true;
  els.resultActions.hidden = true;
  els.resultInput.focus({ preventScroll: true });
  setFeedback(completed ? "Stage cleared. Make your time guess." : `Trial ended at ${state.nextIndex} targets. Make your guess.`);
}

function resetResultOverlay() {
  els.overlay.hidden = true;
  els.resultForm.hidden = false;
  els.resultReveal.hidden = true;
  els.resultActions.hidden = true;
}

function revealResult(event) {
  event.preventDefault();
  if (state.resultRevealed) return;
  if (els.resultInput.value.trim() === "") {
    els.resultInput.focus();
    return;
  }
  const estimate = Number(els.resultInput.value);
  if (!Number.isFinite(estimate) || estimate < 0) {
    els.resultInput.focus();
    return;
  }
  state.resultRevealed = true;
  const completed = state.status === "complete";
  const actualTime = Number((currentStage().seconds - state.remaining).toFixed(2));
  const actualValue = completed ? actualTime : state.nextIndex;
  const difference = Math.abs(estimate - actualValue);
  if (completed) {
    els.resultReveal.innerHTML = `Your finish time was <strong>${actualTime.toFixed(2)}s</strong>.<br>Score <strong>${state.score.toLocaleString()}</strong> · best streak ${state.bestStreak} · ${state.wrong} misses.${difference < 0.6 ? " Nailed the time." : ` Your guess was ${difference.toFixed(1)}s off.`}`;
  } else {
    const highest = selectedMode === "reverse" ? (state.nextIndex ? Number(state.sequence[state.nextIndex - 1]) : "none") : (state.nextIndex ? state.sequence[state.nextIndex - 1] : "none");
    const unit = selectedMode === "words" ? "words" : "targets";
    els.resultReveal.innerHTML = `You found <strong>${state.nextIndex}</strong> ${unit} (your last target: <strong>${highest}</strong>).<br>Score <strong>${state.score.toLocaleString()}</strong> · best streak ${state.bestStreak} · ${state.wrong} misses.${difference === 0 ? " Perfect estimate." : ` You were ${difference} off.`}`;
  }
  els.resultForm.hidden = true;
  els.resultReveal.hidden = false;
  els.resultActions.hidden = false;
  els.continueButton.hidden = !completed || selectedStage >= STAGES.length - 1;
  if (completed && selectedStage === STAGES.length - 1) els.continueButton.textContent = "CAMPAIGN CLEARED ✓";
  else els.continueButton.innerHTML = "NEXT STAGE <span aria-hidden=\"true\">→</span>";
}

function ensureAnimation() {
  if (!animationFrame) {
    previousFrame = 0;
    animationFrame = window.requestAnimationFrame(animate);
  }
}

let resizeTimer = 0;
window.addEventListener("resize", () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(layoutRingGeometry, 80);
});

function animate(timestamp) {
  if (!previousFrame) previousFrame = timestamp;
  const rawDelta = Math.max(0, (timestamp - previousFrame) / 1000);
  const delta = Math.min(0.05, rawDelta);
  previousFrame = timestamp;
  const stage = currentStage();
  const activeSpeedFactor = state.status === "playing" ? 1 : 0.23;
  const reversalTimes = Array.isArray(stage.reverseAt) ? stage.reverseAt : stage.reverseAt ? [stage.reverseAt] : [];
  if (state.status === "playing") {
    reversalTimes.forEach((time, index) => {
      if (state.elapsed >= time - 1 && state.elapsed < time && !state.warnedReversals.includes(index)) {
        state.warnedReversals.push(index);
        flashBoard("bad");
        Sound.surge();
        setFeedback("RING SHIFT IN ONE SECOND", "bad");
      }
      if (state.elapsed >= time && !state.reversedMarks.includes(index)) {
        const ringIndex = (Math.floor(state.rings.length / 2) + index) % state.rings.length;
        state.rings[ringIndex].speed *= -1;
        state.reversedMarks.push(index);
        Sound.surge();
        setFeedback("A ring just reversed. Keep the sequence.", "bad");
      }
    });
  }
  state.rings.forEach((ring, index) => {
    let speed = ring.speed;
    if (state.status === "playing" && state.surgeRing === index && state.elapsed < state.surgeUntil) speed *= 2.35;
    if (state.status === "playing" && state.surgeRing === index && state.elapsed >= state.surgeUntil) state.surgeRing = -1;
    ring.rotation = (ring.rotation + speed * activeSpeedFactor * delta) % 360;
    ring.element.style.transform = `rotate(${ring.rotation}deg)`;
    ring.element.style.setProperty("--counter", `${-ring.rotation}deg`);
  });

  if (state.status === "playing") {
    state.elapsed += rawDelta;
    state.remaining = Math.max(0, currentStage().seconds - state.elapsed - state.wrong);
    if (state.ghost && state.ghost.hitTimes) {
      state.ghostIndex = state.ghost.hitTimes.filter((time) => time <= state.elapsed).length;
      els.ghostValue.textContent = String(state.ghostIndex);
      els.ghostFill.style.width = `${(state.ghostIndex / Math.max(1, state.sequence.length)) * 100}%`;
    }
    const whole = Math.ceil(state.remaining);
    if (whole !== Number(els.timer.textContent)) {
      updateUi();
      if (state.remaining <= 10) updateStatus("HURRY", "danger");
      if (state.remaining > 10) updateStatus(dailyActive ? "DAILY LIVE" : "IN MOTION", "live");
    }
    if (state.remaining <= 0) {
      finishRound(false);
    }
  }
  animationFrame = window.requestAnimationFrame(animate);
}

const Sound = {
  enabled: Boolean(saveData.sound),
  ctx: null,
  master: null,
  bedGain: null,
  bedNodes: [],
  tickTimer: 0,
  pulseTimer: 0,
  active: false,
  init() {
    if (!this.enabled) return false;
    if (!this.ctx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      this.ctx = new AudioContextClass();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.42;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return true;
  },
  tone(frequency, duration, volume, type = "sine", delay = 0) {
    if (!this.init()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  },
  sweep(from, to, duration, volume, type = "sawtooth", delay = 0) {
    if (!this.init()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(1, from), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration + 0.025);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  },
  noiseSweep(duration = 0.42, volume = 0.045) {
    if (!this.init()) return;
    const now = this.ctx.currentTime;
    const buffer = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * duration), this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    source.buffer = buffer;
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + duration * 0.72);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start(now);
    source.stop(now + duration + 0.03);
  },
  start() {
    if (!this.init()) return;
    this.stop();
    this.active = true;
    const drone = this.ctx.createOscillator();
    const undertone = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    drone.type = "triangle";
    drone.frequency.value = 54;
    undertone.type = "sine";
    undertone.frequency.value = 81;
    filter.type = "lowpass";
    filter.frequency.value = 185;
    gain.gain.value = 0.19;
    drone.connect(filter);
    undertone.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    drone.start();
    undertone.start();
    this.bedNodes = [drone, undertone, filter, gain];
    const tick = () => {
      if (!this.active || state.status !== "playing") return;
      const tense = state.remaining <= 10;
      this.tone(tense ? 760 : 470, tense ? 0.075 : 0.09, tense ? 0.065 : 0.035, "sine");
      const interval = tense ? Math.max(210, 510 * (state.remaining / 10)) : 1050;
      this.tickTimer = window.setTimeout(tick, interval);
    };
    const pulse = () => {
      if (!this.active || state.status !== "playing") return;
      const critical = state.remaining <= 10;
      const building = state.remaining <= 30;
      this.sweep(critical ? 96 : building ? 78 : 65, critical ? 43 : 50, critical ? 0.2 : 0.25, critical ? 0.15 : 0.105, "sine");
      this.tone(critical ? 166 : 116, critical ? 0.095 : 0.12, critical ? 0.075 : 0.05, "triangle", 0.025);
      const interval = critical ? 285 : building ? 410 : 680;
      this.pulseTimer = window.setTimeout(pulse, interval);
    };
    tick();
    pulse();
  },
  stop() {
    this.active = false;
    window.clearTimeout(this.tickTimer);
    window.clearTimeout(this.pulseTimer);
    this.bedNodes.forEach((node) => { try { if (typeof node.stop === "function") node.stop(); } catch { /* already stopped */ } });
    this.bedNodes = [];
  },
  correct(streak) {
    this.tone(740, 0.075, 0.085, "triangle");
    this.sweep(520, streak % 5 === 0 ? 1380 : 940, 0.16, 0.065, "sine", 0.025);
    if (streak % 5 === 0) this.noiseSweep(0.24, 0.035);
  },
  wrong() {
    this.sweep(230, 68, 0.22, 0.13, "sawtooth");
    this.noiseSweep(0.18, 0.055);
  },
  surge() {
    this.sweep(125, 920, 0.38, 0.13, "sawtooth");
    this.noiseSweep(0.42, 0.075);
    this.tone(72, 0.28, 0.12, "sine", 0.2);
  },
  finish() {
    this.tone(523, 0.3, 0.07, "triangle");
    this.tone(659, 0.3, 0.07, "triangle", 0.12);
    this.tone(784, 0.4, 0.065, "triangle", 0.24);
  },
  fail() {
    this.sweep(330, 42, 0.55, 0.16, "sawtooth");
    this.noiseSweep(0.62, 0.11);
    this.tone(54, 0.55, 0.18, "sine", 0.08);
  },
  toggle() {
    this.enabled = !this.enabled;
    saveData.sound = this.enabled;
    save();
    if (!this.enabled) this.stop();
    els.soundToggle.setAttribute("aria-label", this.enabled ? "Turn sound off" : "Turn sound on");
    els.soundToggle.title = this.enabled ? "Sound on" : "Sound off";
    els.soundToggle.querySelector(".sound-label").textContent = this.enabled ? "SOUND ON" : "SOUND OFF";
    els.soundToggle.classList.toggle("muted", !this.enabled);
    if (this.enabled && state.status === "playing") this.start();
  },
};

function setMode(mode) {
  if (!MODE_NAMES[mode] || state.status === "playing") return;
  selectedMode = mode;
  selectedStage = clamp(selectedStage, 0, Number(saveData.unlocked[mode] || 1) - 1);
  dailyActive = false;
  ghostActive = false;
  buildPuzzle();
}

function showCadenceFields() {
  const cadence = els.reminderCadence.value;
  els.dailyTimeRow.hidden = cadence !== "daily";
  els.intervalRow.hidden = cadence !== "interval";
}

async function openReminderSettings() {
  if (window.orbitDesktop) {
    try {
      const preferences = await window.orbitDesktop.getPreferences();
      els.reminderEnabled.checked = preferences.enabled;
      els.reminderCadence.value = preferences.cadence;
      els.dailyTime.value = preferences.dailyTime;
      els.intervalMinutes.value = String(preferences.intervalMinutes);
      els.quietStart.value = preferences.quietStart;
      els.quietEnd.value = preferences.quietEnd;
      els.startAtLogin.checked = preferences.startAtLogin;
      els.settingsNotice.textContent = "Saved privately on this PC.";
    } catch {
      els.settingsNotice.textContent = "Could not load saved reminder settings.";
    }
  } else {
    els.settingsNotice.textContent = "Install the desktop app to run reminders above other PC windows.";
  }
  showCadenceFields();
  els.reminderDialog.showModal();
}

async function saveReminderSettings(event) {
  event.preventDefault();
  if (!window.orbitDesktop) {
    els.settingsNotice.textContent = "Desktop reminders are available in the installed Windows app.";
    return;
  }
  const updated = {
    enabled: els.reminderEnabled.checked,
    cadence: els.reminderCadence.value,
    dailyTime: els.dailyTime.value,
    intervalMinutes: Number(els.intervalMinutes.value),
    quietStart: els.quietStart.value,
    quietEnd: els.quietEnd.value,
    startAtLogin: els.startAtLogin.checked,
  };
  try {
    await window.orbitDesktop.savePreferences(updated);
    els.settingsNotice.textContent = "Reminder saved. You can snooze or skip every prompt.";
  } catch {
    els.settingsNotice.textContent = "Settings could not be saved. Try again.";
  }
}

function launchDaily() {
  if (state.status === "playing") return;
  selectedMode = "numbers";
  selectedStage = 6;
  dailyActive = true;
  ghostActive = false;
  setSideView("stages");
  buildPuzzle();
  startRound();
}

function launchGhost() {
  if (state.status === "playing") return;
  dailyActive = false;
  const best = saveData.bestRuns[`${selectedMode}:${selectedStage}`];
  if (!best || !best.hitTimes || best.hitTimes.length === 0) {
    ghostActive = false;
    updateUi();
    setFeedback("Clear or play this stage once to leave a ghost run.", "bad");
    return;
  }
  ghostActive = true;
  setSideView("stages");
  buildPuzzle();
  startRound();
}

function onContinue() {
  if (selectedStage >= STAGES.length - 1) {
    els.resultTitle.textContent = "Campaign cleared.";
    els.resultQuestion.textContent = "You made it through the full number ladder.";
    return;
  }
  selectedStage += 1;
  dailyActive = false;
  ghostActive = false;
  buildPuzzle();
}

function shareRun() {
  const reached = `${state.nextIndex}/${state.sequence.length}`;
  const suffix = state.status === "complete" ? `cleared in ${(currentStage().seconds - state.remaining).toFixed(2)}s` : `reached ${reached}`;
  const text = `Orbit Panic · ${currentStage().name} · ${MODE_NAMES[selectedMode]} · ${suffix} · ${state.bestStreak} streak. Can you beat me?`;
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(text).then(() => setFeedback("Run copied. Challenge a friend.", "good")).catch(() => window.prompt("Copy your run to share", text));
  } else {
    window.prompt("Copy your run to share", text);
  }
}

function init() {
  const today = new Date();
  els.dailyButton.querySelector("small").textContent = `New puzzle · ${new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(today)}`;
  els.soundToggle.setAttribute("aria-label", Sound.enabled ? "Turn sound off" : "Turn sound on");
  els.soundToggle.title = Sound.enabled ? "Sound on" : "Sound off";
  els.soundToggle.querySelector(".sound-label").textContent = Sound.enabled ? "SOUND ON" : "SOUND OFF";
  els.soundToggle.classList.toggle("muted", !Sound.enabled);
  $$(".mode-button").forEach((button) => button.addEventListener("click", () => setMode(button.dataset.mode)));
  els.startButton.addEventListener("click", startRound);
  els.restartButton.addEventListener("click", restartRound);
  els.soundToggle.addEventListener("click", () => Sound.toggle());
  els.settingsButton.addEventListener("click", openReminderSettings);
  els.reminderCadence.addEventListener("change", showCadenceFields);
  els.reminderForm.addEventListener("submit", saveReminderSettings);
  $("#close-reminder-dialog").addEventListener("click", () => els.reminderDialog.close());
  els.leaderboardButton.addEventListener("click", () => setSideView(sideView === "stages" ? "leaderboard" : "stages"));
  els.exportHistory.addEventListener("click", exportHistoryBackup);
  els.importHistory.addEventListener("click", () => els.historyBackupFile.click());
  els.historyBackupFile.addEventListener("change", () => restoreHistoryBackup(els.historyBackupFile.files?.[0]));
  $$("[data-board-view]").forEach((button) => button.addEventListener("click", () => {
    leaderboardView = button.dataset.boardView;
    $$("[data-board-view]").forEach((tab) => tab.classList.toggle("active", tab === button));
    renderLeaderboard();
  }));
  els.dailyButton.addEventListener("click", launchDaily);
  els.ghostButton.addEventListener("click", launchGhost);
  els.resultForm.addEventListener("submit", revealResult);
  els.continueButton.addEventListener("click", onContinue);
  els.shareButton.addEventListener("click", shareRun);
  els.retryButton.addEventListener("click", () => {
    restartRound();
  });
  const dialog = $("#how-dialog");
  $("#how-button").addEventListener("click", () => dialog.showModal());
  $("#close-dialog").addEventListener("click", () => dialog.close());
  $("#got-it-button").addEventListener("click", () => dialog.close());
  window.orbitDesktop?.onAutoStartGame(() => {
    if (state.status === "playing") return;
    selectedMode = "numbers";
    selectedStage = 6;
    dailyActive = true;
    ghostActive = false;
    setSideView("stages");
    buildPuzzle();
    startRound();
  });
  buildPuzzle();
  ensureAnimation();
}

init();

