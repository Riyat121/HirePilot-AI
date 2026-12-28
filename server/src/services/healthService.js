import mongoose from 'mongoose'
import { getDatabaseStatus } from '../config/db.js'

export const getHealth = async () => {
  let database

  try {
    database = await getDatabaseStatus()
  } catch (error) {
    database = { connected: false, readyState: mongoose.connection.readyState, error: 'Database unavailable' }
  }

  return {
    success: database.connected,
    status: database.connected ? 'healthy' : 'unhealthy',
    server: 'up',
    database,
    timestamp: new Date().toISOString(),
  }
}
