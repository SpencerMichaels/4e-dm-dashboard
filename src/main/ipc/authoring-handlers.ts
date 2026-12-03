import { contentDir } from '../content/store'
import { app, ipcMain } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { agentHome, AuthoringService } from '../authoring/service'
import { startBridge } from '../authoring/bridge'
import { mcpSetupCommand, type McpServer } from '../authoring/connection'
import { getDmWindow, broadcastToDm } from '../windows'
import * as store from '../data/adventure-store'
import { getActiveAdventureId } from '../data/adventure-store'
import { adventureCall, isAdventureMethod, type AdventureDeps } from '../authoring/adventure-tools'
import { generateId } from '../../common/utils/id'
import { getAppSettings } from '../data/app-settings-store'
import { broadcastEntityUpdate, broadcastLibraryUpdate, createAdventure, deleteRecord, openAdventure, saveRecord, updateAdventure } from './adventure-handlers'
import { arcDelete, partAdd, partDelete, partMove } from './story-handlers'
import { invalidateCreatureIndex } from './compendium-handlers'
import { CMD, SYNC } from '../../common/ipc-channels'
import { entityTypeForKind, isLibrary, recordTypeFor } from '../../common/adventure-records'

/** Adventure entries changed or deleted outside the authoring service: their working copies follow (set once the service starts). */
export let authoringEntryChanged: (adventureId: string, entityId: string) => void = () => {}
export let authoringEntryDeleted: (adventureId: string, entityId: string) => void = () => {}
/** An entry moved between an adventure and the Library: its working copy moves with it. */
export let authoringEntryMoved: (from: string, to: string, entityId: string) => Promise<void> = async () => {}
/** An adventure was opened: working copies bound to it but never written (old Workshop drafts) become its entries. */
export let authoringAdventureOpened: (adventureId: string) => void = () => {}
/** An adventure was deleted: its working copies are archived. */
export let authoringAdventureDeleted: (adventureId: string) => Promise<void> = async () => {}
/** The agent's adventure tools act on the open adventure through main's own commands (authoring/adventure-tools.ts). */
const adventureDeps: AdventureDeps = {
  active: () => store.getActiveAdventure(),
  list: type => store.listEntities(type),
  get: (type, id) => store.getEntity(type, id),
  save: (type, record) => saveRecord(type, record as { id: string }),
  remove: (type, id) => deleteRecord(type, id),
  update: patch => updateAdventure(patch),
  create: createAdventure,
  open: openAdventure,
  importImage: path => {
    const id = getActiveAdventureId()
    if (!id) throw new Error('No adventure is open')
    return store.importImage(id, path)
  },
  partAdd, partMove, partDelete, arcDelete,
  newId: generateId,
  now: () => new Date().toISOString(),
}

/** Opens or closes the local agent connection (set once the service starts). */
export let setAgentConnection: (on: boolean) => Promise<void> = async () => {}

export async function registerAuthoringHandlers() {
  const connectionFile = join(app.getPath('userData'), 'authoring', 'connection.json')
  const service = new AuthoringService(app.getPath('userData'), contentDir(),
    d => broadcastToDm(SYNC.AUTHORING, { draft: d }),
    (home, kind) => {
      invalidateCreatureIndex()
      if (isLibrary(home)) void broadcastLibraryUpdate(recordTypeFor(kind))
      else if (home === getActiveAdventureId()) void broadcastEntityUpdate(entityTypeForKind(kind))
    })
  authoringEntryChanged = (adventureId, entityId) => void service.drafts.entryChanged(adventureId, entityId).catch(() => {})
  authoringEntryDeleted = (adventureId, entityId) => void service.drafts.entryDeleted(adventureId, entityId).catch(() => {})
  authoringEntryMoved = (from, to, entityId) => service.drafts.rehome(from, to, entityId)
  authoringAdventureOpened = adventureId => void service.drafts.writeUnwritten(adventureId).catch(() => {})
  authoringAdventureDeleted = adventureId => service.drafts.adventureDeleted(adventureId).catch(() => {})
  // Working copies whose adventure or entry is gone (deleted before this check existed, or outside the app).
  void service.drafts.archiveOrphans().catch(() => {})
  const open = (id?: string) => {
    getDmWindow()?.show(); getDmWindow()?.focus()
    broadcastToDm(SYNC.AUTHORING, { open: id ?? '' })
    return { opened: true }
  }
  // An agent's new content goes into the open adventure, or the Library (agentHome).
  const withAdventure = (method: string, args: any) => agentHome(method, args, getActiveAdventureId())
  // The local agent connection: a socket and connection.json, only while the setting is on (off by default).
  let bridge: Awaited<ReturnType<typeof startBridge>> | null = null
  setAgentConnection = async on => {
    if (on && !bridge) bridge = await startBridge(connectionFile, async (method, args: any) => method === 'open_review' ? open(args?.id)
      : isAdventureMethod(method) ? adventureCall(adventureDeps, method, args ?? {})
        : service.call(method, withAdventure(method, args), 'agent'))
    else if (!on && bridge) { const b = bridge; bridge = null; await b.close() }
  }
  await setAgentConnection(getAppSettings().agentConnection)
  app.once('before-quit', () => { void bridge?.close() })
  ipcMain.handle(CMD.AUTHORING_CALL, async (event, method: string, args: any) => {
    if (event.sender !== getDmWindow()?.webContents || event.senderFrame !== event.sender.mainFrame) throw new Error('DM window required')
    if (method === 'connection') {
      // From a source checkout (dev), the MCP server runs from source in the Nix shell; an electron-builder build
      // is its own server (`--mcp`, src/main/index.ts), started from the AppImage or portable exe when it is one;
      // the Nix package has 4e-dm-dashboard-mcp.
      const server: McpServer = existsSync(join(app.getAppPath(), 'tools', 'authoring', 'cli.ts')) ? { sourceRoot: app.getAppPath() }
        : app.isPackaged ? { launcher: process.env.APPIMAGE || process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, platform: process.platform }
        : null
      return { connectionFile, mcpSetup: mcpSetupCommand(server, connectionFile) }
    }
    // What the DM has open, for the agent's current_entry (only the dashboard sets it).
    if (method === 'focus') { service.focus = args.kind ? args : null; return null }
    // Replacing an out-of-date AI session (Edit with AI after the entry changed elsewhere) is the DM's alone.
    if (method === 'archive') return service.drafts.archive(args.id)
    return service.call(method, args, 'dm')
  })
}
