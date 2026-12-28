const { app, BrowserWindow, shell, session } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

function createWindow() {
  const win = new BrowserWindow({
    width: 440,
    height: 740,
    minWidth: 360,
    minHeight: 650,
    backgroundColor: '#160029',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'logo.png'), // use logo.ico if it's a .ico file
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.loadFile(path.join(__dirname, 'www', 'hub.html'));

  // Open external http/https links in the system default browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (permission === 'media' || permission === 'display-capture' || permission === 'notifications') {
      return callback(true);
    }
    return callback(false);
  });

  // Also allow permission checks (prevents silent denials in iframes)
  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    if (permission === 'media' || permission === 'display-capture' || permission === 'notifications') {
      return true;
    }
    return false;
  });

  createWindow();
  autoUpdater.checkForUpdatesAndNotify();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
