import { autoPunchOut } from '../attendance/auto-punch-out.js'
import { markNoShows } from '../attendance/mark-no-shows.js'
import { notifyFreeShifts } from '../notifications/notify-free-shifts.js'
import { expireSwaps } from '../swaps/expire-swaps.js'
import type { JobContext } from './context.js'
import type { Processors } from './run-job.js'

export const createProcessors = (context: JobContext): Processors => ({
  'mark-no-shows': () => markNoShows(context),
  'auto-punch-out': () => autoPunchOut(context),
  'expire-swaps': () => expireSwaps(context),
  'notify-free-shifts': () => notifyFreeShifts(context),
})
