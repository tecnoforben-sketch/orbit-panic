"use strict";

const { app, BrowserWindow, Menu, Tray, nativeImage, powerMonitor, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const APP_NAME = "Orbit Panic";
const DEFAULT_PREFERENCES = {
  enabled: true,
  cadence: "daily",
  dailyTime: "15:00",
  intervalMinutes: 60,
  quietStart: "09:00",
  quietEnd: "19:00",
  startAtLogin: true,
  lastDailyDate: "",
  lastReminderAt: 0,
  snoozeUntil: 0,
};

let mainWindow;
let reminderWindow;
let tray;
let preferencesFile;
let preferences = { ...DEFAULT_PREFERENCES };
let quitting = false;
let scheduleTimer;
let reminderWasHandled = false;

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function clockMinutes(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(String(value || ""));
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

function withinQuietHours(now = new Date()) {
  const start = clockMinutes(preferences.quietStart);
  const end = clockMinutes(preferences.quietEnd);
  const current = now.getHours() * 60 + now.getMinutes();
  if (start === end) return false;
  if (start < end) return current < start || current >= end;
  return current >= start || current < end;
}

function sanitizePreferences(input = {}) {
  const cadence = ["off", "daily", "interval"].includes(input.cadence) ? input.cadence : DEFAULT_PREFERENCES.cadence;
  const interval = Number(input.intervalMinutes);
  const intervalMinutes = [30, 45, 60, 90, 120].includes(interval) ? interval : DEFAULT_PREFERENCES.intervalMinutes;
  const validTime = (value, fallback) => /^\d{2}:\d{2}$/.test(String(value || "")) ? value : fallback;
  return {
    ...DEFAULT_PREFERENCES,
    ...input,
    enabled: input.enabled !== false,
    cadence,
    dailyTime: validTime(input.dailyTime, DEFAULT_PREFERENCES.dailyTime),
    intervalMinutes,
    quietStart: validTime(input.quietStart, DEFAULT_PREFERENCES.quietStart),
    quietEnd: validTime(input.quietEnd, DEFAULT_PREFERENCES.quietEnd),
    startAtLogin: Boolean(input.startAtLogin),
    lastDailyDate: String(input.lastDailyDate || ""),
    lastReminderAt: Number(input.lastReminderAt) || 0,
    snoozeUntil: Number(input.snoozeUntil) || 0,
  };
}

function loadPreferences() {
  try {
    preferences = sanitizePreferences(JSON.parse(fs.readFileSync(preferencesFile, "utf8")));
  } catch {
    preferences = { ...DEFAULT_PREFERENCES, lastReminderAt: Date.now() };
    persistPreferences();
  }
}

function persistPreferences() {
  try {
    fs.mkdirSync(path.dirname(preferencesFile), { recursive: true });
    fs.writeFileSync(preferencesFile, JSON.stringify(preferences, null, 2), "utf8");
  } catch (error) {
    console.error("Could not save Orbit Panic preferences:", error);
  }
}

function updateLoginSetting() {
  if (process.platform !== "win32" || !app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: preferences.startAtLogin,
      args: preferences.startAtLogin ? ["--hidden"] : [],
    });
  } catch (error) {
    console.error("Could not update launch-at-login setting:", error);
  }
}

function createMainWindow(showOnReady = true) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 880,
    minHeight: 700,
    show: false,
    backgroundColor: "#090c12",
    title: APP_NAME,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadFile(path.join(__dirname, "..", "index.html"));
  mainWindow.once("ready-to-show", () => {
    if (showOnReady) mainWindow.show();
  });
  mainWindow.on("close", (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on("closed", () => { mainWindow = null; });
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([typeBytes, data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([length, body, checksum]);
}

function makeTrayPng() {
  const size = 32;
  const pixels = Buffer.alloc(size * (1 + size * 4));
  const orbit = (dx, dy, angle, rx, ry) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const x = dx * cos + dy * sin;
    const y = -dx * sin + dy * cos;
    return Math.abs(Math.sqrt((x / rx) ** 2 + (y / ry) ** 2) - 1) < 0.11;
  };
  for (let y = 0; y < size; y += 1) {
    const row = y * (1 + size * 4);
    pixels[row] = 0;
    for (let x = 0; x < size; x += 1) {
      const dx = x - 15.5;
      const dy = y - 15.5;
      let color = null;
      if (Math.abs(Math.hypot(dx, dy) - 13) < 0.9) color = [212, 244, 106];
      else if (orbit(dx, dy, 0.95, 4.8, 12.8)) color = [113, 221, 207];
      else if (orbit(dx, dy, -0.95, 4.8, 12.8)) color = [238, 191, 106];
      else if (Math.hypot(dx, dy) < 2.1) color = [245, 247, 250];
      if (color) {
        const offset = row + 1 + x * 4;
        pixels[offset] = color[0];
        pixels[offset + 1] = color[1];
        pixels[offset + 2] = color[2];
        pixels[offset + 3] = 255;
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", zlib.deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function createTray() {
  const image = nativeImage.createFromBuffer(makeTrayPng());
  tray = new Tray(image);
  tray.setToolTip(APP_NAME);
  const menu = () => Menu.buildFromTemplate([
    { label: "Open Orbit Panic", click: showMainWindow },
    { label: preferences.enabled ? "Pause reminders" : "Resume reminders", click: () => {
      preferences.enabled = !preferences.enabled;
      persistPreferences();
      tray.setContextMenu(menu());
    } },
    { type: "separator" },
    { label: "Quit", click: () => { quitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu());
  tray.on("double-click", showMainWindow);
  tray.on("click", showMainWindow);
}

function showMainWindow() {
  if (!mainWindow) createMainWindow(true);
  else {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function markReminder(action) {
  const now = Date.now();
  preferences.snoozeUntil = 0;
  if (action === "snooze") preferences.snoozeUntil = now + 15 * 60 * 1000;
  else if (action === "skip") {
    preferences.lastDailyDate = localDateKey();
    preferences.lastReminderAt = now;
    if (preferences.cadence === "interval") {
      const tomorrow = new Date();
      tomorrow.setHours(24, 0, 0, 0);
      preferences.snoozeUntil = tomorrow.getTime();
    }
  } else if (action === "play") {
    preferences.lastDailyDate = localDateKey();
    preferences.lastReminderAt = now;
  } else if (action === "dismiss") {
    preferences.snoozeUntil = now + 15 * 60 * 1000;
  }
  persistPreferences();
}

function closeReminder(action) {
  reminderWasHandled = true;
  markReminder(action);
  if (reminderWindow && !reminderWindow.isDestroyed()) reminderWindow.close();
  if (action === "play") {
    showMainWindow();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("game:auto-start");
  }
}

function showReminder() {
  if (reminderWindow && !reminderWindow.isDestroyed()) return;
  reminderWasHandled = false;
  reminderWindow = new BrowserWindow({
    width: 510,
    height: 310,
    minWidth: 510,
    maxWidth: 510,
    minHeight: 310,
    maxHeight: 310,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    center: true,
    show: false,
    backgroundColor: "#090c12",
    title: "Orbit Panic · Daily run",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  reminderWindow.loadFile(path.join(__dirname, "reminder.html"));
  reminderWindow.once("ready-to-show", () => {
    reminderWindow.setAlwaysOnTop(true, "floating");
    reminderWindow.show();
    reminderWindow.focus();
    if (process.platform === "win32") reminderWindow.flashFrame(true);
  });
  reminderWindow.on("closed", () => {
    reminderWindow = null;
    if (!reminderWasHandled) markReminder("dismiss");
  });
}

function shouldRemind(now = new Date()) {
  if (!preferences.enabled || preferences.cadence === "off" || reminderWindow || Date.now() < preferences.snoozeUntil) return false;
  if (withinQuietHours(now) || powerMonitor.getSystemIdleTime() > 120) return false;
  if (preferences.cadence === "daily") {
    return now.getHours() * 60 + now.getMinutes() >= clockMinutes(preferences.dailyTime) && preferences.lastDailyDate !== localDateKey(now);
  }
  const last = preferences.lastReminderAt || Date.now();
  return Date.now() - last >= preferences.intervalMinutes * 60 * 1000;
}

function checkReminder() {
  if (shouldRemind()) showReminder();
}

function installIpc() {
  ipcMain.handle("preferences:get", () => preferences);
  ipcMain.handle("preferences:set", (_event, values) => {
    preferences = sanitizePreferences({ ...preferences, ...values });
    if (preferences.cadence === "interval" && !preferences.lastReminderAt) preferences.lastReminderAt = Date.now();
    persistPreferences();
    updateLoginSetting();
    if (tray) createTrayMenuRefresh();
    return preferences;
  });
  ipcMain.on("reminder:action", (_event, action) => {
    if (["play", "snooze", "skip"].includes(action)) closeReminder(action);
  });
  ipcMain.on("app:open", showMainWindow);
}

function createTrayMenuRefresh() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open Orbit Panic", click: showMainWindow },
    { label: preferences.enabled ? "Pause reminders" : "Resume reminders", click: () => {
      preferences.enabled = !preferences.enabled;
      persistPreferences();
      createTrayMenuRefresh();
    } },
    { type: "separator" },
    { label: "Quit", click: () => { quitting = true; app.quit(); } },
  ]));
}

app.whenReady().then(() => {
  app.setAppUserModelId("com.orbitpanic.desktop");
  preferencesFile = path.join(app.getPath("userData"), "preferences.json");
  loadPreferences();
  updateLoginSetting();
  installIpc();
  const hiddenLaunch = process.argv.includes("--hidden");
  createMainWindow(!hiddenLaunch);
  createTray();
  scheduleTimer = setInterval(checkReminder, 15_000);
  app.on("activate", showMainWindow);
});

app.on("second-instance", showMainWindow);
app.on("before-quit", () => {
  quitting = true;
  if (scheduleTimer) clearInterval(scheduleTimer);
});
app.on("window-all-closed", () => {});

