/** Money arrives in kopecks or groszy and is divided only as text. */
export function formatMoney(minor: number, currency: string): string {
  const digits = String(Math.abs(minor)).padStart(3, '0')
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return `${minor < 0 ? '−' : ''}${whole},${digits.slice(-2)} ${currency}`
}

export const formatMinutes = (minutes: number): string =>
  `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
