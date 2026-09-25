type PrimogemAmountProps = {
  value: number | string
  className?: string
  iconClassName?: string
  gapClassName?: string
  label?: string
}

export function PrimogemAmount({ value, className = '', iconClassName = 'size-5', gapClassName = 'gap-1.5', label = 'Primogems' }: PrimogemAmountProps) {
  return <span className={`inline-flex items-center ${gapClassName} ${className}`}>
    <span>{typeof value === 'number' ? new Intl.NumberFormat('en-US').format(value) : value}</span>
    <img src="/assets/primogem.png" alt="" aria-hidden="true" className={`block object-contain ${iconClassName}`} />
    <span className="sr-only">{label}</span>
  </span>
}
