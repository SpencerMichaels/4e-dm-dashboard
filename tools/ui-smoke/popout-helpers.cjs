// Helpers for a UI suite's popped-out panes (OS windows the DM window opens and draws into; shared/popout-window.ts):
// waiting for the window an action opens, running code in it, waiting on it, and a screenshot of it. The windows are
// hidden like the suite's own (FOUR_E_HIDDEN_WINDOWS), never shown on the desktop.
const { writeFileSync } = require('fs')
const { join } = require('path')

function popoutHelpers(BrowserWindow, sleep) {
  /** Runs `action` and returns the window it opened. */
  const popped = async action => {
    const before = new Set(BrowserWindow.getAllWindows())
    await action()
    let win
    for (let i = 0; i < 50 && !win; i++) { await sleep(100); win = BrowserWindow.getAllWindows().find(w => !before.has(w)) }
    if (!win) throw new Error('No popped-out window opened')
    return win
  }
  const pjs = (win, fn, ...args) => win.webContents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`)
  const puntil = async (win, fn, what, ...args) => {
    for (let i = 0; i < 80; i++) { if (await pjs(win, fn, ...args).catch(() => false)) return; await sleep(100) }
    throw new Error('Timed out waiting for ' + what + ' (popped-out window)\n' + (await pjs(win, () => document.body.innerText).catch(() => '')).slice(0, 1500))
  }
  /** A screenshot of the window at its own size, when it can be captured. */
  const pshot = async (win, path) => {
    await sleep(300)
    const img = await win.webContents.capturePage().catch(() => null)
    if (img && !img.isEmpty()) writeFileSync(join(process.cwd(), path), img.toPNG())
    else console.error('popped-out window not captured:', path)
  }
  return { popped, pjs, puntil, pshot }
}

module.exports = { popoutHelpers }
