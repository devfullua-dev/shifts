import { describe, expect, it } from 'vitest'
import { shift } from '../test-data.js'
import { openPlaces } from './demand.js'

const point = { id: 'podil', country: 'UA', zone: 'Europe/Kyiv' } as const
const template = {
  pointId: 'podil',
  weekday: 2,
  fromMinute: 420,
  toMinute: 900,
  position: 'barista',
  count: 2,
} as const

describe('demand', () => {
  it('builds the missing places on the weekday of the template', () => {
    const places = openPlaces(point, '2027-01-04', [template], [])
    expect(places[0]).toEqual({
      ...shift('2027-01-05', '07:00', '15:00'),
      id: 'podil 2027-01-05 420-900 barista 0',
    })
    expect(places).toHaveLength(2)
  })

  it.each([
    ['another point', { pointId: 'pechersk' }, '07:00', '15:00'],
    ['another position', { position: 'cashier' as const }, '07:00', '15:00'],
    ['another start', {}, '08:00', '15:00'],
    ['another end', {}, '07:00', '14:00'],
  ])('is not covered by a shift of %s', (_, patch, from, to) => {
    const existing = [shift('2027-01-05', from, to, patch)]
    expect(openPlaces(point, '2027-01-04', [template], existing)).toHaveLength(2)
  })

  it('ignores templates of other points and never returns a negative number of places', () => {
    const foreign = { ...template, pointId: 'pechersk' }
    expect(openPlaces(point, '2027-01-04', [foreign], [])).toEqual([])
    const crowd = ['a', 'b', 'c'].map((id) => shift('2027-01-05', '07:00', '15:00', { id }))
    expect(openPlaces(point, '2027-01-04', [template], crowd)).toEqual([])
  })
})
