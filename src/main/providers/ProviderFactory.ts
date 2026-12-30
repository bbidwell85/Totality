/**
 * ProviderFactory
 *
 * Factory for creating MediaProvider instances based on provider type.
 */

import type { MediaProvider, ProviderType, SourceConfig } from './base/MediaProvider'
import { PlexProvider } from './plex/PlexProvider'

/**
 * Create a MediaProvider instance based on the provider type
 */
export function createProvider(type: ProviderType, config: SourceConfig): MediaProvider {
  switch (type) {
    case 'plex':
      return new PlexProvider(config)

    default:
      throw new Error(`Unknown provider type: ${type}`)
  }
}

/**
 * Check if a provider type is supported
 */
export function isProviderSupported(type: ProviderType): boolean {
  return type === 'plex'
}

/**
 * Get list of all supported provider types
 */
export function getSupportedProviders(): ProviderType[] {
  return ['plex']
}

export { PlexProvider }
