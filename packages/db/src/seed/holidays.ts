import type { Country } from '@shifts/contracts'

/**
 * Ukraine: article 73 of the Labour Code (Easter and Trinity by the Orthodox calendar).
 * Poland: the act on non-working days, with 24 December from 2025 (Western calendar).
 */
const dates: Record<Country, Record<string, string>> = {
  UA: {
    '01-01': 'Новий рік',
    '03-08': 'Міжнародний жіночий день',
    '05-01': 'День праці',
    '05-08': 'День памʼяті та перемоги',
    '06-28': 'День Конституції України',
    '07-15': 'День Української Державності',
    '08-24': 'День Незалежності України',
    '10-01': 'День захисників і захисниць України',
    '12-25': 'Різдво Христове',
  },
  PL: {
    '01-01': 'Nowy Rok',
    '01-06': 'Święto Trzech Króli',
    '05-01': 'Święto Pracy',
    '05-03': 'Święto Konstytucji 3 Maja',
    '08-15': 'Wniebowzięcie NMP',
    '11-01': 'Wszystkich Świętych',
    '11-11': 'Święto Niepodległości',
    '12-24': 'Wigilia',
    '12-25': 'Boże Narodzenie',
    '12-26': 'Drugi dzień świąt',
  },
}

const movable: { country: Country; date: string; name: string }[] = [
  { country: 'UA', date: '2026-04-12', name: 'Великдень' },
  { country: 'UA', date: '2026-05-31', name: 'Трійця' },
  { country: 'UA', date: '2027-05-02', name: 'Великдень' },
  { country: 'UA', date: '2027-06-20', name: 'Трійця' },
  { country: 'PL', date: '2026-04-05', name: 'Wielkanoc' },
  { country: 'PL', date: '2026-04-06', name: 'Poniedziałek Wielkanocny' },
  { country: 'PL', date: '2026-05-24', name: 'Zielone Świątki' },
  { country: 'PL', date: '2026-06-04', name: 'Boże Ciało' },
  { country: 'PL', date: '2027-03-28', name: 'Wielkanoc' },
  { country: 'PL', date: '2027-03-29', name: 'Poniedziałek Wielkanocny' },
  { country: 'PL', date: '2027-05-16', name: 'Zielone Świątki' },
  { country: 'PL', date: '2027-05-27', name: 'Boże Ciało' },
]

export const seedHolidays = [
  ...(['UA', 'PL'] as const).flatMap((country) =>
    ['2026', '2027'].flatMap((year) =>
      Object.entries(dates[country]).map(([day, name]) => ({
        country,
        date: `${year}-${day}`,
        name,
      })),
    ),
  ),
  ...movable,
]
