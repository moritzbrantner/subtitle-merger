export function NumberField({
  label,
  value,
  min = 0,
  max,
  step = 1,
  onCommit,
}: {
  label: string
  value: number
  min?: number
  max: number
  step?: number
  onCommit: (value: number) => void
}) {
  return (
    <input
      key={value}
      aria-label={label}
      type="number"
      defaultValue={value}
      min={min}
      max={max}
      step={step}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.currentTarget.value = String(value)
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
      }}
      onBlur={(e) => {
        const field = e.currentTarget
        if (!field.value || !field.validity.valid) field.value = String(value)
        else if (value !== field.valueAsNumber) onCommit(field.valueAsNumber)
      }}
    />
  )
}
