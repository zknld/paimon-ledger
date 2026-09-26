'use client'

type CharacterConstellationFieldsProps = {
  currentValue: string
  targetValue: string
  onCurrentChange: (value: string) => void
  onTargetChange: (value: string) => void
  compact?: boolean
}

export function CharacterConstellationFields({ currentValue, targetValue, onCurrentChange, onTargetChange, compact = false }: CharacterConstellationFieldsProps) {
  return (
    <div className={`grid gap-3 ${compact ? 'grid-cols-2' : 'sm:grid-cols-2'}`}>
      <label className="field min-w-0">
        <span>Current constellation</span>
        <select name="currentConstellations" value={currentValue} onChange={(event) => onCurrentChange(event.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
          <option value="">Not owned</option>
          {Array.from({ length: 7 }, (_, value) => <option key={value} value={value}>C{value}</option>)}
        </select>
      </label>
      <label className="field min-w-0">
        <span>Target constellation</span>
        <select name="constellations" value={targetValue} onChange={(event) => onTargetChange(event.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring">
          {Array.from({ length: 7 }, (_, value) => <option key={value} value={value}>C{value}</option>)}
        </select>
      </label>
    </div>
  )
}
