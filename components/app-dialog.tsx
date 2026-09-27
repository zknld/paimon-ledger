'use client'

import { useEffect, useRef, type ReactNode } from 'react'

type AppDialogProps = {
  ariaLabel: string
  onClose: () => void
  children: ReactNode
}

export function AppDialog({ ariaLabel, onClose, children }: AppDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || dialog.open) return

    dialog.showModal()
    return () => {
      if (dialog.open) dialog.close()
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
      className="fixed inset-0 z-20 m-auto flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-none justify-center overflow-y-auto border-0 bg-transparent p-0 text-foreground backdrop:bg-foreground/20 backdrop:backdrop-blur-sm"
    >
      {children}
    </dialog>
  )
}
