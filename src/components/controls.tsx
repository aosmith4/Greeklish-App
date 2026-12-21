import { useState, type ReactNode } from 'react'
import { useGreekVoice, useSpeech } from '../speech'

/** One choice out of a few, as native radios styled as a segmented control. `twoColumns` puts them in rows of two. An option can be turned off. */
export function Segmented<T extends string>({ legend, name, value, options, change, hideLegend = false, twoColumns = false }: {
  legend: string
  name: string
  value: T
  options: readonly { value: T; label: string; disabled?: boolean }[]
  change: (value: T) => void
  hideLegend?: boolean
  twoColumns?: boolean
}) {
  return (
    <fieldset className={twoColumns ? 'segmented two-columns' : 'segmented'}>
      <legend className={hideLegend ? 'visually-hidden' : 'field-caption'}>{legend}</legend>
      <div className="segments">
        {options.map(option => (
          <label className="segment" key={option.value}>
            <input type="radio" name={name} value={option.value} checked={value === option.value} disabled={option.disabled} onChange={() => change(option.value)} />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/**
 * One choice out of several, as native radios styled as tiles in two columns, each with a short example. A `wide`
 * tile takes a whole row. The example is decoration for sighted users; the label alone names the choice. A `note`
 * takes the example's place and is read with the choice: why a turned-off tile is off.
 */
export function Tiles<T extends string>({ legend, name, value, options, change }: {
  legend: string
  name: string
  value: T
  options: readonly { value: T; label: string; example: string; wide?: boolean; disabled?: boolean; note?: string }[]
  change: (value: T) => void
}) {
  return (
    <fieldset className="tiles">
      <legend className="visually-hidden">{legend}</legend>
      {options.map(option => (
        <label className={option.wide ? 'tile wide' : 'tile'} key={option.value}>
          <input type="radio" name={name} value={option.value} checked={value === option.value} disabled={option.disabled} onChange={() => change(option.value)} aria-describedby={option.note ? `${name}-${option.value}-note` : undefined} />
          <span className="tile-label">{option.label}</span>
          {option.note
            ? <span className="tile-example tile-note" id={`${name}-${option.value}-note`}>{option.note}</span>
            : <span className="tile-example" lang="el" aria-hidden="true">{option.example}</span>}
        </label>
      ))}
    </fieldset>
  )
}

/**
 * A grammar label such as "acc. pl.". A tap spells it out ("accusative plural") and back, since a phone shows no
 * tooltip; the title still shows it on hover. Give it a `key` per prompt so each prompt starts short.
 */
export function GrammarLabel({ short, long }: { short: string; long: string }) {
  const [spelledOut, setSpelledOut] = useState(false)
  return (
    <button type="button" className="grammar-label" onClick={() => setSpelledOut(open => !open)}>
      {spelledOut ? long : <abbr title={long}>{short}</abbr>}
    </button>
  )
}

/** Toggle chips with an "All" chip that is on when nothing is chosen. */
export function ChipGroup({ label, options, selected, toggle, clear, count, labelOf = value => value, lang }: {
  label: string
  options: readonly string[]
  selected: readonly string[]
  toggle: (value: string) => void
  clear: () => void
  count?: (value: string) => number | undefined
  labelOf?: (value: string) => ReactNode
  lang?: string
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      <button type="button" className="chip" aria-pressed={selected.length === 0} onClick={clear}>All</button>
      {options.map(option => {
        const n = count?.(option)
        return (
          <button type="button" className="chip" key={option} aria-pressed={selected.includes(option)} onClick={() => toggle(option)} lang={lang}>
            {labelOf(option)}
            {n !== undefined && <small>{n}</small>}
          </button>
        )
      })}
    </div>
  )
}

export function toggleValue(values: readonly string[], value: string) {
  return values.includes(value) ? values.filter(v => v !== value) : [...values, value]
}

/**
 * A speaker that reads Greek aloud with the device's Greek voice, on a tap only (L1). Without a Greek voice it is not
 * shown. A tap while it speaks starts again. Only ever give it Greek text.
 */
export function SpeakerButton({ text, label = 'Listen', large = false }: { text: string; label?: string; large?: boolean }) {
  const speech = useSpeech()
  const voice = useGreekVoice()
  if (!voice || !text.trim()) return null
  return (
    <button type="button" className={large ? 'speaker-button listen-button' : 'speaker-button'} lang="en" aria-label={label} title={label} onClick={() => speech.speak(text)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
        <path d="M15.5 9a4 4 0 0 1 0 6" />
        <path d="M18 6.5a7.5 7.5 0 0 1 0 11" />
      </svg>
    </button>
  )
}

/** A review prompt's heading with a speaker beside it when `speak` is given: the Greek to read aloud. */
export function PromptLine({ speak, children }: { speak?: string; children: ReactNode }) {
  return (
    <div className="prompt-line">
      {children}
      {speak && <SpeakerButton text={speak} />}
    </div>
  )
}
