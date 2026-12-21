'use client'

import { use, useId, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { FormContext } from './action-form'

interface Props {
  name: string
  label: string
  type?: 'text' | 'date' | 'time' | 'password'
  defaultValue?: string
  inputMode?: 'numeric'
  autoComplete?: string
  maxLength?: number
  /** Hides the typed value while the field keeps the role of a text box. */
  masked?: boolean
  /** `<option>` elements turn the field into a select. */
  children?: ReactNode
}

/** A labelled input with its error beside it. */
export function Field({ name, label, type = 'text', defaultValue, children, masked, ...rest }: Props) {
  const state = use(FormContext)
  const t = useTranslations('form')
  const id = useId()
  const invalid = state.invalid.includes(name) || (name === 'pin' && state.refusal?.code === 'invalid_pin')
  const value = state.values[name] ?? defaultValue ?? ''
  const common = {
    id,
    name,
    'aria-invalid': invalid,
    'aria-describedby': invalid ? `${id}-error` : undefined,
    defaultValue: value,
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children ? (
        <select key={value} {...common}>
          {children}
        </select>
      ) : (
        <input type={type} {...common} {...rest} {...(masked ? { className: 'masked' } : {})} />
      )}
      {invalid && (
        <span id={`${id}-error`} className="error">
          {t('invalid')}
        </span>
      )}
    </div>
  )
}
