import type { PayslipView } from '@shifts/contracts'

/** A text cell that a spreadsheet would run as a formula is made plain text, then quoted. */
export function textCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

/** Kopecks or groszy written in the major unit, by integer arithmetic only. */
export function moneyCell(amount: number): string {
  const absolute = Math.abs(amount)
  const whole = Math.floor(absolute / 100)
  return `${amount < 0 ? '-' : ''}${whole}.${String(absolute % 100).padStart(2, '0')}`
}

export async function* payslipCsv(
  payslips: AsyncIterable<PayslipView>,
  currency: string,
): AsyncGenerator<string> {
  yield 'employee,category,minutes,amount,currency,correction\r\n'
  for await (const { employee, lines } of payslips) {
    for (const line of lines) {
      const cells = [
        textCell(employee.name),
        line.category,
        String(line.minutes),
        moneyCell(line.amount),
        currency,
        line.correctionId ?? '',
      ]
      yield `${cells.join(',')}\r\n`
    }
  }
}
