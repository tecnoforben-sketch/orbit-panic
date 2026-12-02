"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("orbitDesktop", {
  getPreferences: () => ipcRenderer.invoke("preferences:get"),
  savePreferences: (preferences) => ipcRenderer.invoke("preferences:set", preferences),
  onAutoStartGame: (callback) => ipcRenderer.on("game:auto-start", callback),
  reminderAction: (action) => ipcRenderer.send("reminder:action", action),
});

