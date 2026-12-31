/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, vi } from 'vitest'

// Mock Plex provider constructor with proper class stub
function makeStub(type: string) {
  return class { providerType = type }
}

vi.mock('../../src/main/providers/plex/PlexProvider', () => ({
  PlexProvider: makeStub('plex'),
}))

import {
  createProvider,
  isProviderSupported,
  getSupportedProviders,
} from '@main/providers/ProviderFactory'

const mockConfig = { sourceId: 'test-1', connectionConfig: {} } as any

describe('ProviderFactory', () => {
  describe('isProviderSupported', () => {
    it('returns true for plex', () => {
      expect(isProviderSupported('plex')).toBe(true)
    })

    it('returns false for unknown type', () => {
      expect(isProviderSupported('invalid' as any)).toBe(false)
    })

    it('returns false for removed providers', () => {
      expect(isProviderSupported('jellyfin' as any)).toBe(false)
      expect(isProviderSupported('emby' as any)).toBe(false)
      expect(isProviderSupported('kodi' as any)).toBe(false)
      expect(isProviderSupported('local' as any)).toBe(false)
      expect(isProviderSupported('mediamonkey' as any)).toBe(false)
    })
  })

  describe('getSupportedProviders', () => {
    it('returns only plex', () => {
      const providers = getSupportedProviders()
      expect(providers).toHaveLength(1)
      expect(providers).toContain('plex')
    })
  })

  describe('createProvider', () => {
    it('creates plex provider', () => {
      const provider = createProvider('plex', mockConfig)
      expect(provider.providerType).toBe('plex')
    })

    it('throws for unknown type', () => {
      expect(() => createProvider('invalid' as any, mockConfig)).toThrow('Unknown provider type')
    })
  })
})
