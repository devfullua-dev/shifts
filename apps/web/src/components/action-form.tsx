'use client'

import { useTranslations } from 'next-intl'
import { createContext, useActionState, useState, type FormEvent, type ReactNode } from 'react'
import { emptyState, type FormState } from '../form-state'
import { checkForm, type FormName } from '../forms'
import type { Messages } from '../i18n'

export const FormContext = createContext<FormState>(emptyState)

interface Props {
  /** `runForm` bound to its target on the server. */
  action: (previous: FormState, data: FormData) => Promise<FormState>
  form: FormName
  /** Makes a repeat of the same submission return the first answer. */
  idempotencyKey?: string
  className?: string
  children: ReactNode
}

/** Works as a plain form without JavaScript; with it, checks the fields before sending. */
export function ActionForm({ action, form, idempotencyKey, className, children }: Props) {
  const [state, run, pending] = useActionState(action, emptyState)
  const [invalid, setInvalid] = useState<string[]>([])
  const t = useTranslations<never>()
  const text = t as unknown as (key: LeafKey) => string

  const check = (event: FormEvent<HTMLFormElement>) => {
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const checked = checkForm(form, new FormData(event.currentTarget, submitter))
    setInvalid(checked.ok ? [] : checked.fields)
    if (!checked.ok) event.preventDefault()
  }
  const shown = invalid.length > 0 ? { ...emptyState, values: state.values, invalid } : state

  return (
    <form action={run} onSubmit={check} className={className} noValidate aria-busy={pending}>
      {idempotencyKey && <input type="hidden" name="idempotencyKey" value={idempotencyKey} />}
      <FormContext value={shown}>{children}</FormContext>
      {shown.refusal && (
        <div role="alert" className="error">
          <p>{text(`problem.${shown.refusal.code}`)}</p>
          {shown.refusal.violations.length > 0 && (
            <ul>
              {shown.refusal.violations.map((violation, index) => (
                <li key={index}>
                  {violation.shift} {text(`violation.${violation.code}`)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {shown.invalid.includes('') && (
        <p role="alert" className="error">
          {text('problem.validation')}
        </p>
      )}
      {shown.done && (
        <p role="status" className="done">
          {shown.done}
        </p>
      )}
    </form>
  )
}

type LeafKey =
  | `problem.${keyof Messages['problem']}`
  | `violation.${keyof Messages['violation']}`
