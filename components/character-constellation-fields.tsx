'use client'

import { useLanguage } from '@/lib/i18n/context'

type CharacterConstellationFieldsProps = {
  currentValue: string
  targetValue: string
  onCurrentChange: (value: string) => void
  onTargetChange: (value: string) => void
  compact?: boolean
}

export function CharacterConstellationFields({
  currentValue,
  targetValue,
  onCurrentChange,
  onTargetChange,
  compact = false,
}: CharacterConstellationFieldsProps) {
  const { t } = useLanguage()
  const hasCurrent = currentValue !== ''
  const currentNum = hasCurrent ? Number(currentValue) : -1

  function handleCurrentChange(nextCurrent: string) {
    onCurrentChange(nextCurrent)
    if (nextCurrent !== '') {
      const nextCurrentNum = Number(nextCurrent)
      const currentTargetNum = Number(targetValue)
      if (Number.isInteger(nextCurrentNum) && nextCurrentNum < 6 && currentTargetNum <= nextCurrentNum) {
        onTargetChange(String(nextCurrentNum + 1))
      }
    }
  }

  return (
    <div className={`grid gap-3 ${compact ? 'grid-cols-2' : 'sm:grid-cols-2'}`}>
      <label className="field min-w-0">
        <span>{t.characterFields.currentOwnership}</span>
        <select
          name="currentConstellations"
          value={currentValue}
          onChange={(event) => handleCurrentChange(event.target.value)}
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="">{t.characterFields.notOwnedYet}</option>
          {Array.from({ length: 7 }, (_, value) => (
            <option key={value} value={value}>
              C{value}
            </option>
          ))}
        </select>
      </label>
      <label className="field min-w-0">
        <span>{t.characterFields.targetConstellation}</span>
        <select
          name="constellations"
          value={targetValue}
          onChange={(event) => onTargetChange(event.target.value)}
          className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          {Array.from({ length: 7 }, (_, value) => {
            const isInvalid = hasCurrent && value <= currentNum
            return (
              <option key={value} value={value} disabled={isInvalid}>
                C{value}
                {isInvalid ? t.characterFields.alreadyOwned : ''}
              </option>
            )
          })}
        </select>
      </label>
      {hasCurrent && currentNum === 6 && (
        <p className="col-span-2 text-[11px] font-medium text-amber-300">
          {t.characterFields.atC6}
        </p>
      )}
    </div>
  )
}
