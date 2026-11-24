/**
 * AutoUpdateService - Handles automatic application updates via electron-updater
 *
 * Uses GitHub Releases as the update source. Checks for updates on a schedule
 * and emits state changes to the renderer process.
 */

import { app, BrowserWindow } from 'electron'
import { autoUpdater, type UpdateInfo, type ProgressInfo } from 'electron-updater'
import { safeSend } from '../ipc/utils/safeSend'
import { emitNotificationCreated } from '../ipc/utils/notificationEmitter'
import { getDatabaseServiceSync } from '../database/DatabaseFactory'
import { SETTING_KEYS } from '../../shared/settingKeys'

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'

export interface UpdateState {
  status: UpdateStatus
  version?: string
  releaseNotes?: string
  downloadProgress?: {
    percent: number
    bytesPerSecond: number
    transferred: number
    total: number
  }
  error?: string
  lastChecked?: string
}

const CHECK_DELAY_MS = 30_000       // 30 seconds after startup
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000 // 4 hours

export class AutoUpdateService {
  private mainWindow: BrowserWindow | null = null
  private state: UpdateState = { status: 'idle' }
  private checkTimer: NodeJS.Timeout | null = null
  private initialized = false

  initialize(): void {
    if (this.initialized) return

    this.initialized = true

    if (!app.isPackaged) {
      console.log('[AutoUpdate] Dev mode — checking works, download/install disabled')
    }

    // Configure autoUpdater
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = false
    autoUpdater.allowDowngrade = false
    autoUpdater.logger = null // We handle logging ourselves

    // Wire up events
    autoUpdater.on('checking-for-update', () => {
      this.setState({ status: 'checking' })
    })

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      this.setState({
        status: 'available',
        version: info.version,
        releaseNotes: this.extractReleaseNotes(info.releaseNotes),
      })
      try {
        getDatabaseServiceSync().createNotification({ type: 'info', title: 'Update available', message: `Version ${info.version} is ready to download` })
        emitNotificationCreated()
      } catch { /* ignore */ }
    })

    autoUpdater.on('update-not-available', (_info: UpdateInfo) => {
      this.setState({
        status: 'not-available',
        lastChecked: new Date().toISOString(),
      })
    })

    autoUpdater.on('download-progress', (progress: ProgressInfo) => {
      this.setState({
        status: 'downloading',
        downloadProgress: {
          percent: progress.percent,
          bytesPerSecond: progress.bytesPerSecond,
          transferred: progress.transferred,
          total: progress.total,
        },
      })
    })

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      this.setState({
        status: 'downloaded',
        version: info.version,
        lastChecked: new Date().toISOString(),
      })
      try {
        getDatabaseServiceSync().createNotification({ type: 'info', title: 'Update ready', message: `Version ${info.version} will install on restart` })
        emitNotificationCreated()
      } catch { /* ignore */ }
    })

    autoUpdater.on('error', (err: Error) => {
      console.error('[AutoUpdate] Error:', err.message)
      this.setState({
        status: 'error',
        error: err.message,
      })
    })

    // Schedule first check
    setTimeout(() => {
      this.autoCheckIfEnabled()
    }, CHECK_DELAY_MS)

    // Clear any existing timer (guard against double-init)
    if (this.checkTimer) clearInterval(this.checkTimer)
    this.checkTimer = setInterval(() => {
      this.autoCheckIfEnabled()
    }, CHECK_INTERVAL_MS)

    console.log('[AutoUpdate] Initialized')
  }

  setMainWindow(win: BrowserWindow): void {
    this.mainWindow = win
  }

  getState(): UpdateState {
    return { ...this.state }
  }

  /**
   * Check for updates (manual trigger from UI)
   */
  async checkForUpdates(): Promise<void> {
    try {
      await autoUpdater.checkForUpdates()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      console.error('[AutoUpdate] Check failed:', msg)
      this.setState({ status: 'error', error: msg })
    }
  }

  /**
   * Download the available update
   */
  async downloadUpdate(): Promise<void> {
    if (!app.isPackaged) return

    try {
      await autoUpdater.downloadUpdate()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unknown error'
      console.error('[AutoUpdate] Download failed:', msg)
      this.setState({ status: 'error', error: msg })
    }
  }

  /**
   * Quit and install the downloaded update
   */
  async installUpdate(): Promise<void> {
    if (!app.isPackaged) return

    // Flush and close database before quitting
    try {
      const db = getDatabaseServiceSync()
      if (db.forceSave) {
        const result = db.forceSave()
        if (result && typeof result.then === 'function') await result
      }
      await db.close()
    } catch (err) {
      console.error('[AutoUpdate] Failed to close database before update:', err)
    }

    // isSilent=false shows install progress, isForceRunAfter=true relaunches app
    autoUpdater.quitAndInstall(false, true)
  }

  cleanup(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer)
      this.checkTimer = null
    }
  }

  private async autoCheckIfEnabled(): Promise<void> {
    // Read setting from database
    try {
      const db = getDatabaseServiceSync()
      const setting = db.getSetting(SETTING_KEYS.auto_update_enabled)
      // Default to enabled if setting not present
      if (setting === 'false') {
        return
      }
    } catch {
      // If DB read fails, still check for updates
    }

    await this.checkForUpdates()
  }

  /**
   * Extract plain-text release notes from electron-updater's UpdateInfo.
   * GitHub returns HTML; electron-updater may also return an array of ReleaseNoteInfo.
   */
  private extractReleaseNotes(notes: UpdateInfo['releaseNotes']): string | undefined {
    if (!notes) return undefined

    let html: string
    if (typeof notes === 'string') {
      html = notes
    } else if (Array.isArray(notes)) {
      html = notes.map(n => typeof n === 'string' ? n : n.note || '').join('\n')
    } else {
      return undefined
    }

    // Strip HTML tags to plain text, decode common entities
    return html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(p|div|li|h[1-6])[^>]*>/gi, '\n')
      .replace(/<ul[^>]*>/gi, '').replace(/<\/ul>/gi, '\n')
      .replace(/<ol[^>]*>/gi, '').replace(/<\/ol>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, '\n\n')
      .trim() || undefined
  }

  private setState(partial: Partial<UpdateState>): void {
    this.state = { ...this.state, ...partial }
    this.emitState()
  }

  private emitState(): void {
    safeSend(this.mainWindow, 'autoUpdate:stateChanged', this.state)
  }
}

// Singleton
let instance: AutoUpdateService | null = null

export function getAutoUpdateService(): AutoUpdateService {
  if (!instance) {
    instance = new AutoUpdateService()
  }
  return instance
}
