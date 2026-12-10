const { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, shell } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const http = require('node:http')
const { autoUpdater } = require('electron-updater')

const url = 'http://127.0.0.1:8780/'
app.setAppUserModelId('local.luocuiyu.modelgateway')
let window
let serverProcess
let ownsServer = false
let tray
let isQuitting = false
let hideNoticeShown = false

function showWindow() {
  if (!window || window.isDestroyed()) createWindow()
  window.show()
  if (window.isMinimized()) window.restore()
  window.focus()
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'tray.png')).resize({ width: 16, height: 16 })
  if (icon.isEmpty()) throw new Error('系统托盘图标无法加载。')
  tray = new Tray(icon)
  tray.setToolTip('PrivateServe · 本机 API 运行中')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '打开主界面', click: showWindow },
    { type: 'separator' },
    { label: ownsServer ? '退出并停止服务' : '退出应用', click: () => app.quit() }
  ]))
  tray.on('double-click', showWindow)
}

function ready() {
  return new Promise(resolve => {
    const req = http.get(`${url}healthz`, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString()).service === 'local-model-gateway') }
        catch { resolve(false) }
      })
    })
    req.on('error', () => resolve(false))
    req.setTimeout(1000, () => { req.destroy(); resolve(false) })
  })
}

async function startServer() {
  if (await ready()) return
  const script = app.isPackaged ? path.join(process.resourcesPath, 'gateway', 'server.mjs') : path.join(__dirname, 'server.mjs')
  let spawnError
  serverProcess = spawn(process.execPath, [script], {
    cwd: path.dirname(script),
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    windowsHide: true,
    stdio: 'ignore'
  })
  serverProcess.on('error', error => { spawnError = error })
  ownsServer = true
  for (let i = 0; i < 40; i++) {
    if (spawnError) throw new Error(`本机 API 服务启动失败：${spawnError.message}`)
    if (await ready()) return
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  throw new Error('本机 API 服务未能启动。请检查 8780 端口是否被占用。')
}

function createWindow() {
  window = new BrowserWindow({ width: 1160, height: 800, minWidth: 860, minHeight: 620, backgroundColor: '#FBF7F9', autoHideMenuBar: true, icon: app.isPackaged ? path.join(process.resourcesPath, 'icon.ico') : path.join(__dirname, 'icon.ico'), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false } })
  window.setMenu(null)
  window.loadURL(url)
  window.webContents.once('did-finish-load', () => {
    if (app.isPackaged) setTimeout(() => { checkForUpdates() }, 2000)
  })
  window.on('close', event => {
    if (isQuitting || !tray) return
    event.preventDefault()
    window.hide()
    if (!hideNoticeShown) {
      hideNoticeShown = true
      try { tray.displayBalloon({ title: 'PrivateServe', content: '本机 API 正在后台运行。双击托盘图标可重新打开。' }) } catch { /* notifications may be disabled */ }
    }
  })
  window.webContents.setWindowOpenHandler(({ url: target }) => {
    if (target.startsWith('https://') || /^http:\/\/127\.0\.0\.1:\d+\/$/.test(target)) shell.openExternal(target)
    return { action: 'deny' }
  })
}

let updateState = { status: 'idle' }
let checkPromise
function emitUpdate(state) {
  updateState = state
  window?.webContents.send('update-status', state)
}
function checkForUpdates() {
  if (!app.isPackaged) return Promise.resolve({ status: 'development' })
  if (checkPromise) return checkPromise
  checkPromise = autoUpdater.checkForUpdates()
    .then(() => updateState)
    .catch(error => { emitUpdate({ status: 'error', message: error.message }); return updateState })
    .finally(() => { checkPromise = undefined })
  return checkPromise
}
autoUpdater.autoDownload = false
autoUpdater.on('checking-for-update', () => emitUpdate({ status: 'checking' }))
autoUpdater.on('update-available', info => emitUpdate({ status: 'available', version: info.version }))
autoUpdater.on('update-not-available', () => emitUpdate({ status: 'latest' }))
autoUpdater.on('download-progress', progress => emitUpdate({ status: 'downloading', percent: progress.percent, speed: progress.bytesPerSecond, transferred: progress.transferred, total: progress.total }))
autoUpdater.on('update-downloaded', info => emitUpdate({ status: 'downloaded', version: info.version }))
autoUpdater.on('error', error => emitUpdate({ status: 'error', message: error.message }))

ipcMain.handle('update:check', checkForUpdates)
ipcMain.handle('update:state', () => updateState)
ipcMain.handle('update:download', async () => { try { await autoUpdater.downloadUpdate(); return updateState } catch (error) { return { status: 'error', message: error.message } } })
ipcMain.handle('update:install', () => { autoUpdater.quitAndInstall() })
ipcMain.handle('app:version', () => app.getVersion())

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', showWindow)
  app.whenReady().then(async () => {
    try { await startServer(); createTray(); createWindow() }
    catch (error) { require('electron').dialog.showErrorBox('启动失败', error.message); app.quit() }
  })
  app.on('activate', showWindow)
}
app.on('before-quit', () => {
  isQuitting = true
  if (ownsServer && serverProcess) serverProcess.kill()
  tray?.destroy()
})
