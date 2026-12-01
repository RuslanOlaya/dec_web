const { app, BrowserWindow, Menu, ipcMain, shell } = require("electron");
const { autoUpdater } = require("electron-updater");
const { spawn } = require("child_process");
const http = require("http");
const path = require("path");

const isDev = !app.isPackaged;
let mainWindow = null;
let backendProcess = null;

// Si el updater falla en la comprobación automática de arranque (p. ej. sin
// configuración de publicación) no molestamos al usuario; solo se informa de
// errores cuando él mismo pulsa "Buscar actualizaciones".
let silentCheck = true;
let updaterState = {
  status: "idle",
  version: "",
  percent: 0,
  message: "",
  silent: false,
};

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

function getIconPath() {
  return path.join(__dirname, "assets", process.platform === "win32" ? "icon.ico" : "icon.png");
}

function getBackendExecutable() {
  if (isDev) {
    return path.join(__dirname, "..", "backend", "dist", "panel-dec-backend", "panel-dec-backend.exe");
  }
  return path.join(process.resourcesPath, "backend", "panel-dec-backend.exe");
}

function waitForBackend(timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      const req = http.get("http://127.0.0.1:8000/health", (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve(true);
        retry();
      });

      req.on("error", retry);
      req.setTimeout(800, () => {
        req.destroy();
        retry();
      });

      function retry() {
        if (Date.now() - start >= timeoutMs) return resolve(false);
        setTimeout(check, 250);
      }
    };
    check();
  });
}

function startBackend() {
  if (backendProcess) return;
  const exePath = getBackendExecutable();
  const exeDir = path.dirname(exePath);

  // Si quieres fijar la URL de tu base de datos en la nube directamente aquí,
  // reemplaza el fallback por tu cadena real o pásala desde el entorno del SO.
  const backendEnv = {
    ...process.env,
    PANEL_DEC_HOST: process.env.PANEL_DEC_HOST || "127.0.0.1",
    PANEL_DEC_PORT: process.env.PANEL_DEC_PORT || "8000",
    ...(process.env.DATABASE_URL ? { DATABASE_URL: process.env.DATABASE_URL } : {}),
  };

  backendProcess = spawn(exePath, [], {
    cwd: exeDir,
    env: backendEnv,
    windowsHide: true,
    stdio: "ignore",
  });

  backendProcess.on("exit", () => {
    backendProcess = null;
  });
}

function stopBackend() {
  if (!backendProcess) return;
  try {
    backendProcess.kill();
  } catch (_) { }
  backendProcess = null;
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

  mainWindow.loadFile(path.join(__dirname, "ui", "html", "index.html")).catch((err) => {
    console.error("Error al cargar ui/html/index.html:", err);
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
ipcMain.handle("upd-state", () => ({ ...updaterState }));

function publishUpdaterState(status, details = {}) {
  updaterState = {
    ...updaterState,
    ...details,
    status,
  };
  send("upd-status", { ...updaterState });
}

function setupAutoUpdater() {
  if (isDev) return;

  autoUpdater.on("checking-for-update", () => publishUpdaterState("checking"));
  autoUpdater.on("update-available", (info) =>
    publishUpdaterState("available", { version: info?.version || "", percent: 0 })
  );
  autoUpdater.on("update-not-available", (info) =>
    publishUpdaterState("not-available", { version: info?.version || "", percent: 0 })
  );
  autoUpdater.on("download-progress", (progress) =>
    publishUpdaterState("downloading", {
      percent: Math.max(0, Math.min(100, Math.round(progress?.percent || 0))),
    })
  );
  autoUpdater.on("update-downloaded", (info) =>
    publishUpdaterState("downloaded", { version: info?.version || "", percent: 100 })
  );
  autoUpdater.on("error", (err) => {
    console.error("Error en autoUpdater:", err);
    publishUpdaterState("error", {
      message: err?.message || "Error al buscar actualizaciones",
      silent: silentCheck,
    });
  });

  updaterState.silent = true;
  autoUpdater
    .checkForUpdates()
    .catch((err) => {
      console.error("Fallo al comprobar actualizaciones:", err);
      publishUpdaterState("error", {
        message: err?.message || "No se pudo comprobar si hay actualizaciones",
        silent: true,
      });
    })
    .finally(() => {
      silentCheck = false;
      updaterState.silent = false;
    });
}

ipcMain.handle("upd-check", async () => {
  if (isDev) return { ok: false, reason: "Las actualizaciones no funcionan en modo desarrollo" };
  silentCheck = false;
  publishUpdaterState("checking", { silent: false });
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
    publishUpdaterState("downloading", { percent: 0, silent: false });
    await autoUpdater.downloadUpdate();
    publishUpdaterState("installing", { percent: 100 });
    autoUpdater.quitAndInstall(false, true);
    return { ok: true };
  } catch (err) {
    publishUpdaterState("error", {
      message: err?.message || "No se pudo descargar o instalar la actualización",
      silent: false,
    });
    return { ok: false, reason: err?.message || "No se pudo descargar" };
  }
});

ipcMain.handle("upd-install", () => {
  if (isDev) return { ok: false, reason: "Las actualizaciones no funcionan en modo desarrollo" };
  publishUpdaterState("installing");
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

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null); // sin "File Edit View Window"
    startBackend();
    await waitForBackend();
    createMainWindow();
    setupAutoUpdater();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });
}

app.on("before-quit", () => {
  stopBackend();
});

app.on("will-quit", () => {
  stopBackend();
});

app.on("window-all-closed", () => {
  stopBackend();
  if (process.platform !== "darwin") app.quit();
});