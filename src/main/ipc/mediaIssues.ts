import { ipcMain } from 'electron'
import { getDatabase } from '../database/getDatabase'
import { validateInput } from '../validation/schemas'
import { z } from 'zod'

export function registerMediaIssueHandlers(): void {
  ipcMain.handle('media:getIssues', async (_event, sourceId?: unknown) => {
    const db = getDatabase()
    if (sourceId !== undefined && sourceId !== null) {
      const validId = validateInput(z.string(), sourceId, 'media:getIssues')
      return db.getMediaIssues(validId)
    }
    return db.getMediaIssues()
  })

  ipcMain.handle('media:getIssueCount', async (_event, sourceId?: unknown) => {
    const db = getDatabase()
    if (sourceId !== undefined && sourceId !== null) {
      const validId = validateInput(z.string(), sourceId, 'media:getIssueCount')
      return db.getMediaIssueCount(validId)
    }
    return db.getMediaIssueCount()
  })
}
