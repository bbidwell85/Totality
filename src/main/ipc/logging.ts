/**
 * Logging IPC Handlers
 *
 * Provides IPC communication for log viewing and export functionality.
 */

import { ipcMain, dialog, BrowserWindow, shell, app } from 'electron'
import { getLoggingService } from '../services/LoggingService'
import type { SourceInfo, DiagnosticInfo } from '../services/LoggingService'
import { getSourceManager } from '../services/SourceManager'
import { getMediaFileAnalyzer } from '../services/MediaFileAnalyzer'
import { getLiveMonitoringService } from '../services/LiveMonitoringService'
import { getDatabase } from '../database/getDatabase'
import { getErrorMessage } from './utils'
import { validateInput, BooleanSchema } from '../validation/schemas'
import { SETTING_KEYS } from '../../shared/settingKeys'
import type { LogLevel } from '../services/LoggingService'
import { z } from 'zod'

const FileLoggingSettingsSchema = z.object({
  enabled: z.boolean().optional(),
  minLevel: z.enum(['verbose', 'debug', 'info', 'warn', 'error']).optional(),
  retentionDays: z.number().int().min(1).max(365).optional(),
})
import * as fs from 'fs'
import * as path from 'path'

async function getSourceInfo(): Promise<SourceInfo[]> {
  try {
    const manager = getSourceManager()
    const sources = await manager.getSources()

    const results = await Promise.all(
      sources.map(async (source) => {
        let serverVersion: string | null = null
        const provider = manager.getProvider(source.source_id)
        if (provider) {
          try {
            const test = await Promise.race([
              provider.testConnection(),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
            ])
            if (test && test.success) {
              serverVersion = test.serverVersion || null
            }
          } catch {
            // Source unreachable — leave version as null
          }
        }
        return {
          displayName: source.display_name,
          sourceType: source.source_type,
          serverVersion,
        }
      })
    )

    return results
  } catch {
    return []
  }
}

async function getDiagnosticInfo(): Promise<DiagnosticInfo> {
  try {
    const analyzer = getMediaFileAnalyzer()
    const db = getDatabase()
    const monitoring = getLiveMonitoringService()
    const manager = getSourceManager()

    const [ffAvailable, ffVersion, ffBundled] = await Promise.all([
      analyzer.isAvailable(),
      analyzer.getVersion().catch(() => null),
      analyzer.isBundledVersion().catch(() => false),
    ])

    const dbPath = db.getDbPath()
    let dbSizeMB = 0
    try {
      const stats = fs.statSync(dbPath)
      dbSizeMB = Math.round((stats.size / 1024 / 1024) * 10) / 10
    } catch {
      // DB file may not exist yet
    }

    const sources = await manager.getSources()
    const libraries = sources.map((s) => ({
      sourceName: s.display_name,
      sourceType: s.source_type,
      itemCount: db.getMediaItemsCountBySource(s.source_id),
    }))

    return {
      ffprobe: { available: ffAvailable, version: ffVersion, bundled: ffBundled },
      database: { path: path.basename(dbPath), sizeMB: dbSizeMB },
      libraries,
      monitoring: { enabled: monitoring.isMonitoringActive() },
    }
  } catch {
    return {
      ffprobe: { available: false, version: null, bundled: false },
      database: { path: 'unknown', sizeMB: 0 },
      libraries: [],
      monitoring: { enabled: false },
    }
  }
}

export function registerLoggingHandlers(): void {
  ipcMain.handle('logs:getAll', async (_event, limit?: unknown) => {
    try {
      const validLimit = limit !== undefined ? validateInput(z.number().int().positive().max(100000), limit, 'logs:getAll') : undefined
      return getLoggingService().getLogs(validLimit)
    } catch (error) {
      console.error('[IPC logs:getAll] Error:', error)
      throw error
    }
  })

  ipcMain.handle('logs:clear', async () => {
    try {
      getLoggingService().clearLogs()
    } catch (error) {
      console.error('[IPC logs:clear] Error:', error)
      throw error
    }
  })

  ipcMain.handle('logs:setVerbose', async (_event, enabled: unknown) => {
    try {
      const validEnabled = validateInput(BooleanSchema, enabled, 'logs:setVerbose')
      getLoggingService().setVerboseLogging(validEnabled)
      return { success: true }
    } catch (error) {
      console.error('[IPC logs:setVerbose] Error:', error)
      throw error
    }
  })

  ipcMain.handle('logs:isVerbose', async () => {
    try {
      return getLoggingService().isVerboseEnabled()
    } catch (error) {
      console.error('[IPC logs:isVerbose] Error:', error)
      throw error
    }
  })

  ipcMain.handle('logs:getFileLoggingSettings', async () => {
    try {
      const db = getDatabase()
      return {
        enabled: db.getSetting(SETTING_KEYS.file_logging_enabled) !== 'false',
        minLevel: (db.getSetting(SETTING_KEYS.file_logging_min_level) || 'info') as LogLevel,
        retentionDays: parseInt(db.getSetting(SETTING_KEYS.log_retention_days) || '7', 10),
      }
    } catch (error) {
      console.error('[IPC logs:getFileLoggingSettings] Error:', error)
      throw error
    }
  })

  ipcMain.handle('logs:setFileLoggingSettings', async (_event, settings: unknown) => {
    try {
      const valid = validateInput(FileLoggingSettingsSchema, settings, 'logs:setFileLoggingSettings')
      const db = getDatabase()
      if (valid.enabled !== undefined) db.setSetting(SETTING_KEYS.file_logging_enabled, String(valid.enabled))
      if (valid.minLevel !== undefined) db.setSetting(SETTING_KEYS.file_logging_min_level, valid.minLevel)
      if (valid.retentionDays !== undefined) db.setSetting(SETTING_KEYS.log_retention_days, String(valid.retentionDays))
      getLoggingService().updateFileLoggingSettings(valid)
      return { success: true }
    } catch (error) {
      console.error('[IPC logs:setFileLoggingSettings] Error:', error)
      throw error
    }
  })

  ipcMain.handle('logs:export', async () => {
    const win = BrowserWindow.getFocusedWindow()
    if (!win) return { success: false, error: 'No window' }

    const result = await dialog.showSaveDialog(win, {
      title: 'Export Logs',
      defaultPath: `totality-logs-${new Date().toISOString().split('T')[0]}.txt`,
      filters: [
        { name: 'Text Files', extensions: ['txt'] },
        { name: 'JSON Files', extensions: ['json'] },
      ],
    })

    if (result.canceled || !result.filePath) {
      return { success: false, canceled: true }
    }

    try {
      // Gather connected source info and diagnostics
      const [sourceInfo, diagnostics] = await Promise.all([
        getSourceInfo(),
        getDiagnosticInfo(),
      ])

      const isJson = result.filePath.endsWith('.json')
      if (isJson) {
        await getLoggingService().exportLogs(result.filePath, sourceInfo, diagnostics)
      } else {
        await getLoggingService().exportLogsAsText(result.filePath, sourceInfo, diagnostics)
      }
      return { success: true, filePath: result.filePath }
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) }
    }
  })

  ipcMain.handle('logs:openLogFolder', async () => {
    const logDir = path.join(app.getPath('userData'), 'logs')
    try {
      await fs.promises.mkdir(logDir, { recursive: true })
      await shell.openPath(logDir)
      return { success: true }
    } catch (error: unknown) {
      return { success: false, error: getErrorMessage(error) }
    }
  })

  // Client-side log forwarding — renderer/mobile sends errors to main process log
  // Accepts both: object { level, source, message } (from preload) or positional args (from web proxy)
  ipcMain.handle('logs:clientLog', async (_event, data: unknown, sourceArg?: unknown, messageArg?: unknown) => {
    try {
      let level: string, source: string, message: string
      if (typeof data === 'object' && data !== null) {
        const entry = data as { level?: string; source?: string; message?: string }
        level = entry?.level || 'error'
        source = entry?.source || 'WebClient'
        message = entry?.message || 'Unknown error'
      } else {
        // Positional args from web proxy: clientLog(level, source, message)
        level = String(data || 'error')
        source = String(sourceArg || 'WebClient')
        message = String(messageArg || 'Unknown error')
      }
      const prefix = `[${source}]`

      if (level === 'error') console.error(prefix, message)
      else if (level === 'warn') console.warn(prefix, message)
      else console.log(prefix, message)
    } catch {
      // Don't let logging errors crash anything
    }
  })
}
