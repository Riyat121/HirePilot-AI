// Select secure cookies and production routes before dotenv or the app is loaded.
process.env.NODE_ENV = 'production'
await import('./server.js')
