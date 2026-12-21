import { apiRoutes } from '@shifts/contracts'

/**
 * `optional`: an empty value means "nobody". `boolean`: only `true` or `false`, anything else
 * stays text so that the schema refuses it.
 */
type Kind = 'text' | 'optional' | 'boolean'

interface FormSpec {
  route: keyof typeof apiRoutes
  fields: Record<string, Kind>
}

/** Creating and editing a shift send the same fields. */
const shiftFields = {
  position: 'text',
  date: 'text',
  startTime: 'text',
  endTime: 'text',
  employeeId: 'optional',
} satisfies Record<string, Kind>

/** Every form of the site: the API route it calls and the fields it may send. */
export const forms = {
  signIn: { route: 'signIn', fields: { userId: 'text' } },
  signOut: { route: 'signOut', fields: {} },
  setLocale: { route: 'setLocale', fields: { locale: 'text' } },
  kioskPunch: { route: 'kioskPunch', fields: { pin: 'text', punch: 'text' } },
  claimShift: { route: 'claimShift', fields: {} },
  offerSwap: { route: 'offerSwap', fields: { shiftId: 'text', toEmployeeId: 'optional' } },
  acceptSwap: { route: 'acceptSwap', fields: { returnShiftId: 'optional' } },
  cancelSwap: { route: 'cancelSwap', fields: {} },
  requestTimeOff: { route: 'requestTimeOff', fields: { from: 'text', to: 'text' } },
  createShift: { route: 'createShift', fields: shiftFields },
  updateShift: { route: 'updateShift', fields: shiftFields },
  deleteShift: { route: 'deleteShift', fields: {} },
  fillWeek: { route: 'fillWeek', fields: {} },
  publishWeek: { route: 'publishWeek', fields: {} },
  confirmOvertime: { route: 'confirmOvertime', fields: { employeeId: 'text', confirmed: 'boolean' } },
  decideSwap: { route: 'decideSwap', fields: { approve: 'boolean' } },
  decideTimeOff: { route: 'decideTimeOff', fields: { approve: 'boolean' } },
  correctAttendance: {
    route: 'correctAttendance',
    fields: {
      kind: 'text',
      shiftId: 'text',
      employeeId: 'text',
      reason: 'text',
      punch: 'text',
      date: 'text',
      time: 'text',
    },
  },
  closePeriod: { route: 'closePeriod', fields: {} },
} satisfies Record<string, FormSpec>

export type FormName = keyof typeof forms

export const isFormName = (value: unknown): value is FormName =>
  typeof value === 'string' && Object.hasOwn(forms, value)

/** Copies only the listed fields, so a crafted field name never becomes an object key. */
export function readFields(fields: Record<string, Kind>, data: FormData): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  for (const [name, kind] of Object.entries(fields)) {
    const value = data.get(name)
    if (typeof value !== 'string') continue
    if (kind === 'optional') body[name] = value === '' ? null : value
    else if (kind === 'boolean') body[name] = value === 'true' ? true : value === 'false' ? false : value
    else body[name] = value
  }
  return body
}

export type Checked =
  | { ok: true; body: Record<string, unknown> | undefined }
  | { ok: false; fields: string[] }

/** The same check in the browser and on the web server, with the schema the API uses. */
export function checkForm(name: FormName, data: FormData): Checked {
  const spec: FormSpec = forms[name]
  const route = apiRoutes[spec.route]
  if (!('body' in route)) return { ok: true, body: undefined }
  const body = readFields(spec.fields, data)
  const result = route.body.safeParse(body)
  if (result.success) return { ok: true, body }
  const fields = result.error.issues.map((issue) => String(issue.path[0] ?? ''))
  return { ok: false, fields: [...new Set(fields)] }
}
