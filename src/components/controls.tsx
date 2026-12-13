export function Group({ title, options, selected, toggle, label = value => value }: { title: string; options: readonly string[]; selected: readonly string[]; toggle: (value: string) => void; label?: (value: string) => string }) {
  return (
    <fieldset className="option-group">
      <legend>{title}</legend>
      <div className="option-list">
        {options.map(option => (
          <label className="check-option" key={option}>
            <input type="checkbox" checked={selected.includes(option)} onChange={() => toggle(option)} />
            {label(option)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Select({ label, value, options, change }: { label: string; value: string; options: readonly { value: string; label: string }[]; change: (value: string) => void }) {
  return (
    <label className="field-label">
      {label}
      <select aria-label={label} value={value} onChange={e => change(e.target.value)}>
        {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  )
}

export function toggleValue(values: readonly string[], value: string) {
  return values.includes(value) ? values.filter(v => v !== value) : [...values, value]
}
