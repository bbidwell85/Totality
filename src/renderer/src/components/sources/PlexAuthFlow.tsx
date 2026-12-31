/**
 * PlexAuthFlow Component
 *
 * Handles the Plex OAuth authentication flow and server selection.
 */

import { useState, useEffect, useRef } from 'react'
import { Film, Tv, Music, Folder, Server, Check, Loader2 } from 'lucide-react'
import { useSources } from '../../contexts/SourceContext'
import { Button } from '../ui/Button'
import type { ServerInstanceResponse, MediaLibraryResponse } from '../../../../preload/index'

interface PlexAuthFlowProps {
  onSuccess: () => void
  onBack: () => void
}

type Step = 'start' | 'authenticating' | 'servers' | 'libraries' | 'done'

const POLL_INTERVAL_MS = 2000

export function PlexAuthFlow({ onSuccess, onBack }: PlexAuthFlowProps) {
  const {
    plexStartAuth,
    plexCheckAuth,
    plexAuthenticateAndDiscover,
    plexSelectServer,
    refreshSources,
  } = useSources()

  const [step, setStep] = useState<Step>('start')
  const [authUrl, setAuthUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [servers, setServers] = useState<ServerInstanceResponse[]>([])
  const [selectedServerId, setSelectedServerId] = useState<string | null>(null)
  const [libraries, setLibraries] = useState<MediaLibraryResponse[]>([])
  const [selectedLibraries, setSelectedLibraries] = useState<Set<string>>(new Set())
  const [sourceId, setSourceId] = useState<string | null>(null)

  const pollIntervalRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current)
      }
    }
  }, [])

  const handleStartAuth = async () => {
    setError(null)
    setStep('authenticating')

    try {
      const { pinId, authUrl: url } = await plexStartAuth()
      setAuthUrl(url)
      window.electronAPI.openExternal(url)

      pollIntervalRef.current = setInterval(async () => {
        try {
          const token = await plexCheckAuth(pinId)
          if (token) {
            if (pollIntervalRef.current) {
              clearInterval(pollIntervalRef.current)
              pollIntervalRef.current = null
            }
            const result = await plexAuthenticateAndDiscover(token, 'Plex Server')
            setServers(result.servers)
            setSourceId(result.source.source_id)
            setStep('servers')
          }
        } catch (err) {
          console.error('Error checking auth:', err)
        }
      }, POLL_INTERVAL_MS)

    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to start authentication')
      setStep('start')
    }
  }

  const handleCancelAuth = () => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current)
      pollIntervalRef.current = null
    }
    setStep('start')
  }

  const handleSelectServer = async (serverId: string) => {
    if (!sourceId) return

    setError(null)
    setSelectedServerId(serverId)

    try {
      const result = await plexSelectServer(sourceId, serverId)
      if (result.success) {
        const libs = result.libraries || []
        setLibraries(libs)
        setSelectedLibraries(new Set(libs.map(lib => lib.id)))
        setStep('libraries')
      } else {
        setError('Could not reach server. Make sure it is running and accessible on your network.')
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : ''
      if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|timed?\s*out|not reachable/i.test(msg)) {
        setError('Could not reach server. Make sure it is running and accessible on your network.')
      } else {
        setError(msg || 'Failed to connect to server')
      }
    }
  }

  const handleToggleLibrary = (libraryId: string) => {
    setSelectedLibraries(prev => {
      const next = new Set(prev)
      if (next.has(libraryId)) {
        next.delete(libraryId)
      } else {
        next.add(libraryId)
      }
      return next
    })
  }

  const handleSelectAll = () => {
    setSelectedLibraries(new Set(libraries.map(lib => lib.id)))
  }

  const handleDeselectAll = () => {
    setSelectedLibraries(new Set())
  }

  const handleComplete = async () => {
    if (!sourceId) return

    try {
      await window.electronAPI.sourcesSetLibrariesEnabled(
        sourceId,
        libraries.map(lib => ({
          id: lib.id,
          name: lib.name,
          type: lib.type,
          enabled: selectedLibraries.has(lib.id)
        }))
      )
    } catch (err) {
      console.error('Failed to save library selection:', err)
    }

    await refreshSources()

    const serverName = servers.find(s => s.id === selectedServerId)?.name || 'Plex'

    for (const lib of libraries.filter(l => selectedLibraries.has(l.id))) {
      try {
        const taskType = lib.type === 'music' ? 'music-scan' : 'library-scan'
        await window.electronAPI.taskQueueAddTask({
          type: taskType,
          label: `Scan ${lib.name} (${serverName})`,
          sourceId,
          libraryId: lib.id,
        })
      } catch (err) {
        console.error('Failed to queue library scan:', err)
      }
    }

    setStep('done')
    onSuccess()
  }

  const libIcon = (type: string) => {
    switch (type) {
      case 'movie': return <Film className="w-4 h-4" />
      case 'show': return <Tv className="w-4 h-4" />
      case 'music': return <Music className="w-4 h-4" />
      default: return <Folder className="w-4 h-4" />
    }
  }

  return (
    <div className="space-y-4">
      {/* Step: Start */}
      {step === 'start' && (
        <>
          <ol className="space-y-2 text-label text-muted-foreground">
            <li className="flex gap-3">
              <span className="text-foreground font-medium shrink-0">1.</span>
              Click "Sign in" below
            </li>
            <li className="flex gap-3">
              <span className="text-foreground font-medium shrink-0">2.</span>
              A browser window will open to plex.tv
            </li>
            <li className="flex gap-3">
              <span className="text-foreground font-medium shrink-0">3.</span>
              Sign in with your Plex account
            </li>
            <li className="flex gap-3">
              <span className="text-foreground font-medium shrink-0">4.</span>
              Return here to select your server
            </li>
          </ol>

          {error && (
            <div className="p-3 rounded-lg bg-destructive/10 text-destructive text-label">
              {error}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <Button onClick={onBack} variant="secondary" className="flex-1">
              Back
            </Button>
            <Button onClick={handleStartAuth} variant="primary" className="flex-1">
              Sign in
            </Button>
          </div>
        </>
      )}

      {/* Step: Authenticating */}
      {step === 'authenticating' && (
        <>
          <div className="text-center py-8">
            <Loader2 className="w-8 h-8 text-muted-foreground animate-spin mx-auto mb-4" />
            <p className="text-label font-medium">Waiting for Plex sign in...</p>
            <p className="text-caption text-muted-foreground mt-1">
              Complete the sign-in process in your browser
            </p>
          </div>

          {authUrl && (
            <div className="text-center">
              <button
                onClick={() => window.electronAPI.openExternal(authUrl)}
                className="text-caption text-muted-foreground hover:text-foreground hover:underline transition-colors"
              >
                Click here if the browser didn't open
              </button>
            </div>
          )}

          <Button onClick={handleCancelAuth} variant="secondary" className="w-full">
            Cancel
          </Button>
        </>
      )}

      {/* Step: Server Selection */}
      {step === 'servers' && (
        <>
          <p className="text-label text-muted-foreground">
            Select a Plex server to connect:
          </p>

          {(() => {
            const ownedServers = servers.filter(s => s.isOwned)

            return ownedServers.length === 0 ? (
              <div className="py-6 text-center text-muted-foreground text-label">
                No owned servers found on your Plex account
              </div>
            ) : (
              <div className="space-y-2">
                {ownedServers.map(server => (
                  <button
                    key={server.id}
                    onClick={() => handleSelectServer(server.id)}
                    className={`w-full flex items-center gap-3 p-3 rounded-lg transition-colors text-left ${
                      selectedServerId === server.id
                        ? 'bg-foreground text-background'
                        : 'bg-muted hover:bg-muted/80'
                    }`}
                  >
                    <Server className="w-5 h-5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-label font-medium truncate">{server.name}</div>
                      <div className={`text-caption ${selectedServerId === server.id ? 'opacity-60' : 'text-muted-foreground'}`}>
                        {server.address}:{server.port}
                        {server.isLocal && ' · Local'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )
          })()}

          {error && (
            <div className="p-3 rounded-lg bg-destructive/10 text-destructive text-label">
              {error}
            </div>
          )}

          <Button onClick={onBack} variant="secondary" className="w-full">
            Back
          </Button>
        </>
      )}

      {/* Step: Libraries */}
      {step === 'libraries' && (
        <>
          <div className="flex items-center gap-3 py-2">
            <div className="w-8 h-8 bg-foreground text-background rounded-full flex items-center justify-center shrink-0">
              <Check className="w-4 h-4" />
            </div>
            <div>
              <p className="text-label font-medium">Connected</p>
              <p className="text-caption text-muted-foreground">
                {servers.find(s => s.id === selectedServerId)?.name}
              </p>
            </div>
          </div>

          {libraries.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-label font-medium">Libraries</p>
                <div className="flex gap-2 text-caption">
                  <Button variant="tertiary" size="sm" onClick={handleSelectAll}>
                    All
                  </Button>
                  <Button variant="tertiary" size="sm" onClick={handleDeselectAll}>
                    None
                  </Button>
                </div>
              </div>
              <div className="space-y-1">
                {libraries.map(lib => {
                  const selected = selectedLibraries.has(lib.id)
                  return (
                    <button
                      key={lib.id}
                      onClick={() => handleToggleLibrary(lib.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg transition-colors text-left ${
                        selected
                          ? 'bg-foreground text-background'
                          : 'hover:bg-muted/50'
                      }`}
                    >
                      <span className={selected ? '' : 'text-muted-foreground'}>{libIcon(lib.type)}</span>
                      <span className="text-label flex-1">{lib.name}</span>
                      {lib.itemCount !== undefined && (
                        <span className={`text-caption ${selected ? 'opacity-60' : 'text-muted-foreground'}`}>
                          {lib.itemCount.toLocaleString()}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <p className="text-caption text-muted-foreground">
                Only selected libraries will appear in your media browser. You can change this later in the source settings.
              </p>
            </div>
          )}

          <Button
            onClick={handleComplete}
            disabled={selectedLibraries.size === 0}
            variant="primary"
            className="w-full"
          >
            {selectedLibraries.size === 0 ? 'Select at least one library' : 'Done'}
          </Button>
        </>
      )}
    </div>
  )
}
