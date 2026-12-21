import type { Position } from '@shifts/contracts'
import { seedId } from './ids.js'

export const seedPoints = [
  { code: 'podil', name: 'Київ-Поділ', country: 'UA', timeZone: 'Europe/Kyiv', currency: 'UAH' },
  { code: 'pechersk', name: 'Київ-Печерськ', country: 'UA', timeZone: 'Europe/Kyiv', currency: 'UAH' },
  {
    code: 'mokotow',
    name: 'Warszawa-Mokotów',
    country: 'PL',
    timeZone: 'Europe/Warsaw',
    currency: 'PLN',
  },
] as const

export type PointCode = (typeof seedPoints)[number]['code']

export const pointId = (code: PointCode): string => seedId(`point:${code}`)

export const seedStaff = [
  { name: 'Ірина Мельник', role: 'manager', locale: 'uk', point: 'podil' },
  { name: 'Тарас Бондаренко', role: 'manager', locale: 'uk', point: 'pechersk' },
  { name: 'Agnieszka Kowalska', role: 'manager', locale: 'pl', point: 'mokotow' },
  { name: 'Оксана Ткаченко', role: 'accountant', locale: 'uk', point: null },
] as const

/** b — barista, s — senior barista, c — cashier. */
type Letters = 'b' | 'bs' | 'bc' | 'bsc'
type Person = [name: string, points: PointCode[], positions: Letters, contractHours: number, born: string]

const kyiv: PointCode[] = ['podil', 'pechersk']
const adult = '1998-04-17'

/** Three work at both Kyiv points; two are seventeen on the anchor date. */
const people: Person[] = [
  ['Андрій Шевченко', kyiv, 'bs', 40, adult],
  ['Марія Коваленко', kyiv, 'bsc', 40, '1995-09-02'],
  ['Дмитро Савченко', kyiv, 'bc', 32, '2001-01-23'],
  ['Олена Кравчук', ['podil'], 'bs', 40, '1990-06-11'],
  ['Богдан Поліщук', ['podil'], 'bc', 32, adult],
  ['Софія Лисенко', ['podil'], 'b', 24, '2009-03-14'],
  ['Юлія Марченко', ['podil'], 'bsc', 32, '1999-12-05'],
  ['Максим Руденко', ['pechersk'], 'bs', 40, '1993-07-30'],
  ['Катерина Петренко', ['pechersk'], 'bc', 32, adult],
  ['Назар Гончаренко', ['pechersk'], 'b', 32, '2003-02-19'],
  ['Вікторія Мороз', ['pechersk'], 'bsc', 32, '1996-11-08'],
  ['Piotr Nowak', ['mokotow'], 'bs', 40, '1992-05-21'],
  ['Katarzyna Wiśniewska', ['mokotow'], 'bsc', 40, '1997-08-15'],
  ['Tomasz Wójcik', ['mokotow'], 'bs', 32, adult],
  ['Magdalena Kamińska', ['mokotow'], 'bc', 32, '2000-10-03'],
  ['Michał Lewandowski', ['mokotow'], 'bc', 32, '2002-03-27'],
  ['Zofia Zielińska', ['mokotow'], 'b', 24, '2009-09-09'],
  ['Jakub Szymański', ['mokotow'], 'bc', 32, '1994-01-12'],
]

const positionsOf: Record<string, Position> = { b: 'barista', s: 'senior_barista', c: 'cashier' }

/** Kopecks and groszy per hour, before and after the raise of 1 December. */
const pay: Record<'UA' | 'PL', Record<Position, [number, number]>> = {
  UA: { barista: [11000, 12000], senior_barista: [14000, 15500], cashier: [10500, 11500] },
  PL: { barista: [3100, 3300], senior_barista: [3800, 4050], cashier: [3000, 3200] },
}

export const seedEmployees = people.map(([name, points, letters, hours, birthDate], index) => {
  const id = seedId(`employee:${name}`)
  const polish = points[0] === 'mokotow'
  const positions = [...letters].map((letter) => positionsOf[letter]!)
  return {
    id,
    name,
    locale: polish ? ('pl' as const) : ('uk' as const),
    /** Demo PINs: 1001 to 1018 in the order of this list. */
    pin: String(1001 + index),
    birthDate,
    contractMinutes: hours * 60,
    positions,
    points,
    rates: positions.flatMap((position) => {
      const [first, raised] = pay[polish ? 'PL' : 'UA'][position]
      return [
        { employeeId: id, position, validFrom: '2026-01-01', perHour: first },
        { employeeId: id, position, validFrom: '2026-12-01', perHour: raised },
      ]
    }),
  }
})

export const employeeIdOf = (name: string): string => seedId(`employee:${name}`)
