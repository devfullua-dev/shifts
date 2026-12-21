import { runForm, type Target } from '../../app/actions'
import type { ReactNode } from 'react'
import { ActionForm } from './action-form'

interface Props {
  target: Target
  idempotent?: boolean
  className?: string
  children: ReactNode
}

/** A server-rendered form: every render carries a new idempotency key. */
export function Form({ target, idempotent = false, className, children }: Props) {
  return (
    <ActionForm
      action={runForm.bind(null, target)}
      form={target.form}
      {...(idempotent ? { idempotencyKey: crypto.randomUUID() } : {})}
      {...(className ? { className } : {})}
    >
      {children}
    </ActionForm>
  )
}
