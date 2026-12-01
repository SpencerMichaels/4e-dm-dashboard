import { BrowserWindow, shell, screen } from 'electron'
import { join } from 'path'
import { isDarkTheme } from './data/app-settings-store'
import { SYNC } from '@common/ipc-channels'
const isDev = process.env.NODE_ENV !== 'production'

// Shown before the page paints; matches --background in vendor/4e-kit/styles/tokens.css
export function windowBackground(): string {
  return isDarkTheme() ? '#111727' : '#eef2f6'
}

let dmWindow: BrowserWindow | null = null
let playerWindow: BrowserWindow | null = null

export function getDmWindow(): BrowserWindow | null {
  return dmWindow
}

export function getPlayerWindow(): BrowserWindow | null {
  return playerWindow
}

// Automated UI tests set this so their windows never appear on (or take focus from) the desktop.
const hiddenWindows = process.env.FOUR_E_HIDDEN_WINDOWS === '1'

/** A link the system browser may open: a web page (http or https), never mail, file: or javascript:. */
const isWebLink = (url: string) => /^https?:\/\//i.test(url)
const sameOrigin = (a: string, b: string) => {
  try { return new URL(a).origin === new URL(b).origin } catch { return false }
}

export function createDmWindow(): BrowserWindow {
  dmWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    show: !hiddenWindows,
    title: '4e DM Dashboard — DM',
    backgroundColor: windowBackground(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      // Hidden test windows would otherwise get throttled timers and no animation frames.
      backgroundThrottling: !hiddenWindows,
      // Offscreen rendering keeps painting without a window, so tests can still take screenshots.
      offscreen: hiddenWindows,
    },
  })

  dmWindow.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // Popped-out panels: a blank child window the DM renderer draws into (shared/popout-window.ts).
    if (url === 'about:blank' && frameName.startsWith('popout:')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          show: !hiddenWindows,
          autoHideMenuBar: true,
          backgroundColor: windowBackground(),
          webPreferences: { backgroundThrottling: !hiddenWindows },
        },
      }
    }
    // A web link (a note's link to the 4e wiki): the system browser, never a window of the app's.
    if (isWebLink(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  // A link followed in place would replace the app with the page: open web links in the browser instead.
  dmWindow.webContents.on('will-navigate', (event, url) => {
    if (sameOrigin(url, dmWindow!.webContents.getURL())) return
    event.preventDefault()
    if (isWebLink(url)) void shell.openExternal(url)
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    dmWindow.loadURL(process.env['ELECTRON_RENDERER_URL'] + '/renderer/index.html')
  } else {
    dmWindow.loadFile(join(__dirname, '../renderer/renderer/index.html'))
  }

  dmWindow.on('closed', () => {
    dmWindow = null
  })

  return dmWindow
}

export function createPlayerWindow(): BrowserWindow {
  const displays = screen.getAllDisplays()
  const externalDisplay = displays.find(d => d.bounds.x !== 0 || d.bounds.y !== 0)

  const bounds = externalDisplay
    ? { x: externalDisplay.bounds.x, y: externalDisplay.bounds.y }
    : {}

  playerWindow = new BrowserWindow({
    width: 1920,
    height: 1080,
    ...bounds,
    show: !hiddenWindows,
    title: '4e DM Dashboard — Player',
    backgroundColor: windowBackground(),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/player.js'),
      backgroundThrottling: !hiddenWindows,
      // Offscreen rendering keeps painting without a window, so tests can still take screenshots.
      offscreen: hiddenWindows,
      sandbox: false,
    },
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    playerWindow.loadURL(process.env['ELECTRON_RENDERER_URL'] + '/player/index.html')
  } else {
    playerWindow.loadFile(join(__dirname, '../renderer/player/index.html'))
  }

  // The dashboard's miniature of it (play/PlayerMiniature.tsx) takes its size.
  const sendSize = () => broadcastToDm(SYNC.PLAYER_WINDOW_SIZE, playerWindowSize())
  playerWindow.on('resize', sendSize)
  playerWindow.webContents.on('did-finish-load', sendSize)
  sendSize()
  playerWindow.on('closed', () => {
    playerWindow = null
    sendSize()
  })

  return playerWindow
}

export function broadcastToDm(channel: string, ...args: unknown[]): void {
  dmWindow?.webContents.send(channel, ...args)
}

export function broadcastToPlayer(channel: string, ...args: unknown[]): void {
  playerWindow?.webContents.send(channel, ...args)
}

export function broadcastToAll(channel: string, ...args: unknown[]): void {
  broadcastToDm(channel, ...args)
  broadcastToPlayer(channel, ...args)
}

/** The Player window's size in CSS pixels (its content), or null while it is closed. */
export function playerWindowSize(): { width: number; height: number } | null {
  if (!playerWindow || playerWindow.isDestroyed()) return null
  const [width, height] = playerWindow.getContentSize()
  const zoom = playerWindow.webContents.getZoomFactor() || 1
  return width > 0 && height > 0 ? { width: Math.round(width / zoom), height: Math.round(height / zoom) } : null
}
