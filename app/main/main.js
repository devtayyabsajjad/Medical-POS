// app/main/main.js
const { app, BrowserWindow, shell } = require('electron');
const path = require('path');

// Initialize DB & IPC early
const { getDb } = require('./db');
require('./ipc');

const isDev = !app.isPackaged || process.env.NODE_ENV === 'development';
let mainWindow;

/** Single-instance lock (prevents opening the app twice) */
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      // Force focus the webContents to ensure input fields work properly
      mainWindow.webContents.focus();
    }
  });
}

/** Windows 10+ notifications + taskbar grouping */
if (process.platform === 'win32') {
  app.setAppUserModelId('com.alsadiqmedical.medicalstorepos');
}

/** Create BrowserWindow with secure defaults */
function createWindow() {
  const preload = path.join(__dirname, 'preload.js');
  const indexHtml = path.join(__dirname, '..', 'renderer', 'index.html');

  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 1000,
    minHeight: 700,
    show: false, // show when ready-to-show for smoother UX
    webPreferences: {
      preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      enableRemoteModule: false,
      webSecurity: true,
      spellcheck: false
    }
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  // In dev, support Vite dev server if provided; otherwise fallback to file
  const DEV_SERVER = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(DEV_SERVER);
  } else if (isDev) {
    // If you are not running a dev server, still load the file
    mainWindow.loadFile(indexHtml);
  } else {
    mainWindow.loadFile(indexHtml);
  }

  // Open external links in the default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  // Block in-app navigations to external URLs
  mainWindow.webContents.on('will-navigate', (e, url) => {
    const isLocal = url.startsWith('file://');
    if (!isLocal) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  if (isDev) {
    mainWindow.webContents.on('did-fail-load', () => {
      // Fallback to index.html if dev server isn’t up yet
      try { mainWindow.loadFile(indexHtml); } catch {}
    });
    mainWindow.webContents.on('did-frame-finish-load', () => {
      // Uncomment if you want devtools automatically:
      // mainWindow.webContents.openDevTools({ mode: 'detach' });
    });
  }

  mainWindow.on('closed', () => { mainWindow = null; });

  // Handle window focus events to fix input cursor issues
  mainWindow.on('focus', () => {
    // Send focus event to renderer to handle input field cursors
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.executeJavaScript(`
        // Trigger focus handling in renderer
        window.dispatchEvent(new Event('focus'));
      `).catch(() => {}); // Ignore errors if window is closing
    }
  });

  mainWindow.on('restore', () => {
    // When window is restored from minimized state
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.executeJavaScript(`
        // Re-trigger focus for active input elements
        if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
          const el = document.activeElement;
          el.blur();
          setTimeout(() => el.focus(), 50);
        }
      `).catch(() => {});
    }
  });
}

/** App lifecycle */
app.whenReady().then(() => {
  // Initialize DB (creates/updates schema)
  getDb();

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else if (mainWindow) {
      // Ensure proper focus when activating
      mainWindow.show();
      mainWindow.focus();
      mainWindow.webContents.focus();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/** Basic safety nets */
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});