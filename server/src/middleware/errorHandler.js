export const notFoundHandler = (req, res, next) => {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`)
  error.statusCode = 404
  next(error)
}

export const errorHandler = (error, req, res, next) => {
  const statusCode = error.statusCode || 500

  res.status(statusCode).json({
    success: false,
    message: error.isOperational || statusCode<500 ? error.message : 'Service unavailable. Please retry.',
  })
}
