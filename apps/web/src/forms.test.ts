import { describe, expect, it } from 'vitest'
import { enteredValues } from './form-state'
import { checkForm, isFormName, readFields } from './forms'

const data = (entries: Record<string, string>) => {
  const form = new FormData()
  for (const [name, value] of Object.entries(entries)) form.set(name, value)
  return form
}

describe('forms', () => {
  it('copies only the listed fields', () => {
    const body = readFields({ pin: 'text' }, data({ pin: '1234', __proto__x: '1', $ACTION_KEY: 'k' }))
    expect(body).toEqual({ pin: '1234' })
  })

  it('reads an empty optional field as nobody and refuses a vague boolean', () => {
    const fields = { to: 'optional', approve: 'boolean' } as const
    expect(readFields(fields, data({ to: '', approve: 'true' }))).toEqual({ to: null, approve: true })
    expect(readFields(fields, data({ approve: 'yes' }))).toEqual({ approve: 'yes' })
  })

  it('names the fields the contract refuses', () => {
    expect(checkForm('kioskPunch', data({ pin: '12', punch: 'in' }))).toEqual({
      ok: false,
      fields: ['pin'],
    })
    expect(checkForm('kioskPunch', data({ pin: '1234', punch: 'out' }))).toEqual({
      ok: true,
      body: { pin: '1234', punch: 'out' },
    })
  })

  it('knows its own forms only', () => {
    expect(isFormName('signIn')).toBe(true)
    expect(isFormName('toString')).toBe(false)
  })

  it('never keeps a PIN in the state of a form', () => {
    expect(enteredValues(['pin', 'punch'], data({ pin: '1234', punch: 'in' }))).toEqual({
      punch: 'in',
    })
  })
})
