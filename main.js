const { app, BrowserWindow, shell, session, systemPreferences } = require('electron');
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

app.whenReady().then(async () => {
  // On macOS, explicitly ask the OS for camera & mic access
  if (process.platform === 'darwin') {
    await systemPreferences.askForMediaAccess('camera');
    await systemPreferences.askForMediaAccess('microphone');
  }

  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (permission === 'media' || permission === 'mediaKeySystemAccess' || permission === 'display-capture' || permission === 'notifications') {
      return callback(true);
    }
    return callback(false);
  });

  session.defaultSession.setPermissionCheckHandler((webContents, permission) => {
    if (permission === 'media' || permission === 'mediaKeySystemAccess' || permission === 'display-capture' || permission === 'notifications') {
      return true;
    }
    return false;
  });

  createWindow();
  autoUpdater.checkForUpdatesAndNotify();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
