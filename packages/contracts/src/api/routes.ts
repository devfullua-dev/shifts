import { attendanceRoutes } from './attendance.js'
import { authRoutes } from './auth.js'
import { managerRoutes } from './manager.js'
import { notificationRoutes } from './notifications.js'
import { payrollRoutes } from './payroll.js'
import { scheduleRoutes } from './schedule.js'

/** Every route of the API. OpenAPI, the server and the web client are derived from it. */
export const apiRoutes = {
  ...authRoutes,
  ...scheduleRoutes,
  ...managerRoutes,
  ...attendanceRoutes,
  ...payrollRoutes,
  ...notificationRoutes,
}

export type RouteName = keyof typeof apiRoutes
