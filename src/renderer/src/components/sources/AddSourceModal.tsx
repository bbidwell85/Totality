/**
 * AddSourceModal Component
 *
 * Modal for adding a new media source with provider-specific auth flows.
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { Server } from 'lucide-react'
import { useSources, type ProviderType } from '../../contexts/SourceContext'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { PlexAuthFlow } from './PlexAuthFlow'

interface AddSourceModalProps {
  onClose: () => void
  onSuccess: () => void
}

// Provider info for selection
const providers: Array<{
  type: ProviderType
  name: string
  description: string
  color: string
}> = [
  {
    type: 'plex',
    name: 'Plex',
    description: 'Connect to your Plex Media Server',
    color: 'bg-[#e5a00d]',
  },
]

export function AddSourceModal({ onClose, onSuccess }: AddSourceModalProps) {
  const { supportedProviders } = useSources()
  const [selectedProvider, setSelectedProvider] = useState<ProviderType | null>(null)
  const [focusedIndex, setFocusedIndex] = useState(0)
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([])
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)

  // Focus trap and modal registration
  useFocusTrap(true, modalRef, false) // Don't auto-focus, we handle it manually

  // Filter to only show supported providers
  const availableProviders = providers.filter(p => supportedProviders.includes(p.type))

  // Auto-focus first button when modal opens
  useEffect(() => {
    if (!selectedProvider && buttonRefs.current[0]) {
      buttonRefs.current[0]?.focus()
    }
  }, [selectedProvider])

  // Handle keyboard navigation in provider list
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (selectedProvider) return // Let sub-flow handle its own navigation

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setFocusedIndex(prev => {
          const next = Math.min(prev + 1, availableProviders.length - 1)
          buttonRefs.current[next]?.focus()
          return next
        })
        break
      case 'ArrowUp':
        e.preventDefault()
        setFocusedIndex(prev => {
          const next = Math.max(prev - 1, 0)
          buttonRefs.current[next]?.focus()
          return next
        })
        break
      case 'Escape':
        e.preventDefault()
        onClose()
        break
    }
  }, [selectedProvider, availableProviders.length, onClose])

  // Handle backdrop click
  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose()
    }
  }

  // Handle successful connection
  const handleSuccess = () => {
    onSuccess()
  }

  // Render provider-specific auth flow
  const renderAuthFlow = () => {
    switch (selectedProvider) {
      case 'plex':
        return <PlexAuthFlow onSuccess={handleSuccess} onBack={() => setSelectedProvider(null)} />
      default:
        return null
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-source-modal-title"
      onClick={handleBackdropClick}
      onKeyDown={handleKeyDown}
    >
      <div ref={modalRef} className="bg-card rounded-xl shadow-xl w-full max-w-xs mx-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-border/30 bg-card rounded-t-xl">
          <h2 id="add-source-modal-title" className="text-label font-semibold">
            {selectedProvider
              ? `Add ${providers.find(p => p.type === selectedProvider)?.name}`
              : 'Add Source'}
          </h2>
          <button
            ref={closeButtonRef}
            onClick={onClose}
            className="w-6 h-6 rounded-full hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className={selectedProvider ? 'p-4' : 'p-2'}>
          {selectedProvider ? (
            renderAuthFlow()
          ) : (
            <div className="space-y-1">
              {availableProviders.map((provider, index) => (
                <button
                  key={provider.type}
                  ref={el => buttonRefs.current[index] = el}
                  onClick={() => setSelectedProvider(provider.type)}
                  onFocus={() => setFocusedIndex(index)}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted transition-colors text-left outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background ${focusedIndex === index ? 'bg-muted' : ''}`}
                >
                  <div className={`w-6 h-6 ${provider.color} rounded flex items-center justify-center text-white`}>
                    <Server className="w-3.5 h-3.5" />
                  </div>
                  <span className="text-label">{provider.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
