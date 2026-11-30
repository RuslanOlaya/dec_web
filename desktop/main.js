const { app, BrowserWindow, Menu, ipcMain, shell } = require("electron");
const { autoUpdater } = require("electron-updater");
const path = require("path");

const isDev = !app.isPackaged;
let mainWindow = null;

// Si el updater falla en la comprobación automática de arranque (p. ej. sin
// configuración de publicación) no molestamos al usuario; solo se informa de
// errores cuando él mismo pulsa "Buscar actualizaciones".
let silentCheck = true;

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

function getIconPath() {
  return path.join(__dirname, "assets", process.platform === "win32" ? "icon.ico" : "icon.png");
}

function send(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    show: false,
    frame: false, // la barra de título la dibuja .win-bar (index.html)
    backgroundColor: "#1a1b1e",
    title: "Panel DEC",
    icon: getIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  // La app solo debe mostrar su propio index.html
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) {
      event.preventDefault();
    }
  });

  mainWindow.once("ready-to-show", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    if (isDev) {
      mainWindow.webContents.openDevTools({ mode: "detach" });
    }
  });

  mainWindow.on("maximize", () => send("win-max-state", { maximized: true }));
  mainWindow.on("unmaximize", () => send("win-max-state", { maximized: false }));
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.loadFile(path.join(__dirname, "ui", "index.html")).catch((err) => {
    console.error("Error al cargar ui/index.html:", err);
  });
}

/* ---------- Ventana (nombres de canal = preload.js) ---------- */

const fromMain = (event) =>
  mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents
    ? mainWindow
    : null;

ipcMain.handle("win-min", (event) => {
  fromMain(event)?.minimize();
});

ipcMain.handle("win-max", (event) => {
  const win = fromMain(event);
  if (!win) return false;
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
  return win.isMaximized();
});

ipcMain.handle("win-close", (event) => {
  fromMain(event)?.close();
});

ipcMain.handle("win-is-max", (event) => Boolean(fromMain(event)?.isMaximized()));

/* ---------- App / Updater ---------- */

ipcMain.handle("app-get-version", () => app.getVersion());

function setupAutoUpdater() {
  if (isDev) return;

  autoUpdater.on("checking-for-update", () => send("upd-status", { status: "checking" }));
  autoUpdater.on("update-available", (info) =>
    send("upd-status", { status: "available", version: info?.version || "" })
  );
  autoUpdater.on("update-not-available", (info) =>
    send("upd-status", { status: "not-available", version: info?.version || "" })
  );
  autoUpdater.on("download-progress", (progress) =>
    send("upd-status", { status: "downloading", percent: Math.round(progress?.percent || 0) })
  );
  autoUpdater.on("update-downloaded", (info) =>
    send("upd-status", { status: "downloaded", version: info?.version || "" })
  );
  autoUpdater.on("error", (err) => {
    console.error("Error en autoUpdater:", err);
    if (silentCheck) return;
    send("upd-status", {
      status: "error",
      message: err?.message || "Error al buscar actualizaciones",
    });
  });

  autoUpdater
    .checkForUpdates()
    .catch((err) => console.error("Fallo al comprobar actualizaciones:", err))
    .finally(() => {
      silentCheck = false;
    });
}

ipcMain.handle("upd-check", async () => {
  if (isDev) return { ok: false, reason: "Las actualizaciones no funcionan en modo desarrollo" };
  silentCheck = false;
  try {
    await autoUpdater.checkForUpdates();
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err?.message || "No se pudo comprobar" };
  }
});

ipcMain.handle("upd-download", async () => {
  if (isDev) return { ok: false, reason: "Las actualizaciones no funcionan en modo desarrollo" };
  try {
    await autoUpdater.downloadUpdate();
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err?.message || "No se pudo descargar" };
  }
});

ipcMain.handle("upd-install", () => {
  if (isDev) return { ok: false, reason: "Las actualizaciones no funcionan en modo desarrollo" };
  autoUpdater.quitAndInstall(false, true);
  return { ok: true };
});

/* ---------- Ciclo de vida ---------- */

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // sin "File Edit View Window"
    createMainWindow();
    setupAutoUpdater();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});