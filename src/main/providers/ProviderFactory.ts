/**
 * ProviderFactory
 *
 * Factory for creating MediaProvider instances based on provider type.
 */

import type { MediaProvider, ProviderType, SourceConfig } from './base/MediaProvider'
import { PlexProvider } from './plex/PlexProvider'
import { JellyfinProvider } from './jellyfin-emby/JellyfinProvider'
import { EmbyProvider } from './jellyfin-emby/EmbyProvider'
import { KodiProvider } from './kodi/KodiProvider'
import { KodiLocalProvider } from './kodi/KodiLocalProvider'
import { KodiMySQLProvider } from './kodi/KodiMySQLProvider'
import { LocalFolderProvider } from './local/LocalFolderProvider'
import { MediaMonkeyProvider } from './mediamonkey/MediaMonkeyProvider'

/**
 * Create a MediaProvider instance based on the provider type
 */
export function createProvider(type: ProviderType, config: SourceConfig): MediaProvider {
  switch (type) {
    case 'plex':
      return new PlexProvider(config)

    case 'jellyfin':
      return new JellyfinProvider(config)

    case 'emby':
      return new EmbyProvider(config)

    case 'kodi':
      return new KodiProvider(config)

    case 'kodi-local':
      return new KodiLocalProvider(config)

    case 'kodi-mysql':
      return new KodiMySQLProvider(config)

    case 'local':
      return new LocalFolderProvider(config)

    case 'mediamonkey':
      return new MediaMonkeyProvider(config)

    default:
      throw new Error(`Unknown provider type: ${type}`)
  }
}

/**
 * Check if a provider type is supported
 */
export function isProviderSupported(type: ProviderType): boolean {
  const supportedProviders: ProviderType[] = ['plex', 'jellyfin', 'emby', 'kodi', 'kodi-local', 'kodi-mysql', 'local', 'mediamonkey']
  return supportedProviders.includes(type)
}

/**
 * Get list of all supported provider types
 */
export function getSupportedProviders(): ProviderType[] {
  return ['plex', 'jellyfin', 'emby', 'kodi', 'kodi-local', 'kodi-mysql', 'local', 'mediamonkey']
}

export { PlexProvider }
