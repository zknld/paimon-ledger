'use client'

import { useEffect, useRef, type ReactNode } from 'react'

type AppDialogProps = {
  ariaLabel: string
  onClose: () => void
  children: ReactNode
}

export function AppDialog({ ariaLabel, onClose, children }: AppDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const hasMountedRef = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || dialog.open) return

    const mountFrame = window.requestAnimationFrame(() => {
      hasMountedRef.current = true
    })
    dialog.showModal()
    return () => {
      window.cancelAnimationFrame(mountFrame)
      const surface = dialog.firstElementChild?.cloneNode(true)
      if (dialog.open) dialog.close()
      if (!surface || !hasMountedRef.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

      const exitLayer = document.createElement('div')
      exitLayer.className = 'app-dialog-exit is-exiting'
      exitLayer.setAttribute('aria-hidden', 'true')
      exitLayer.append(surface)
      document.body.append(exitLayer)

      const removeExitLayer = () => exitLayer.remove()
      const fallbackTimeout = window.setTimeout(removeExitLayer, 620)
      surface.addEventListener('animationend', () => {
        window.clearTimeout(fallbackTimeout)
        removeExitLayer()
      }, { once: true })
    }
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-label={ariaLabel}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="app-dialog"
    >
      {children}
    </dialog>
  )
}
