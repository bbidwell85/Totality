// Shared audio tier scoring formula — single source of truth
// Used by QualityAnalyzer (main process) and MediaDetails (renderer)

export interface AudioTrackInput {
  codec: string
  channels: number
  bitrate: number
  hasObjectAudio?: boolean
}

export interface AudioThresholds {
  medium: number
  high: number
}

const LOSSLESS_CODECS = ['flac', 'alac', 'pcm', 'truehd', 'dts-hd ma', 'dts-hd', 'dtshd', 'mlp']

export function isLosslessAudioCodec(codec: string): boolean {
  const c = codec.toLowerCase()
  return LOSSLESS_CODECS.some(l => c.includes(l))
}

/**
 * Calculate audio tier score (0-100) from audio characteristics.
 * Normalizes bitrate per channel so stereo tracks aren't penalized
 * against thresholds designed for surround sound (6 channels).
 */
export function calculateAudioTierScore(
  track: AudioTrackInput,
  thresholds: AudioThresholds,
): number {
  if (track.hasObjectAudio) return 100
  if (isLosslessAudioCodec(track.codec)) return 100
  if (track.bitrate <= 0) return 0

  const channels = Math.max(track.channels || 2, 1)
  const effectiveBitrate = track.bitrate * (6 / channels)

  const { medium, high } = thresholds
  if (medium <= 0) return effectiveBitrate > 0 ? 50 : 0
  if (high <= medium) return effectiveBitrate >= medium ? 100 : Math.round((effectiveBitrate / medium) * 50)
  if (effectiveBitrate >= high) return 100
  if (effectiveBitrate < medium) {
    return Math.round((effectiveBitrate / medium) * 50)
  }
  return 50 + Math.round(((effectiveBitrate - medium) / (high - medium)) * 49)
}
