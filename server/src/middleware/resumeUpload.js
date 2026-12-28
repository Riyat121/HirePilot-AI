import multer from 'multer'
import { AppError } from '../utils/AppError.js'

const maxSize = 5 * 1024 * 1024
const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxSize + 1, files: 1, fields: 24, fieldSize: 8192 },
  fileFilter(req, file, done) {
    if (file.mimetype !== 'application/pdf' || !/\.pdf$/i.test(file.originalname)) {
      return done(new AppError('Upload a PDF file.', 415))
    }
    done(null, true)
  },
}).single('resume')

export function resumeUpload(req, res, next) {
  receive(req, res, error => {
    if (error?.code === 'LIMIT_FILE_SIZE' || req.file?.size > maxSize) {
      return next(new AppError('Resume must be 5 MB or smaller.', 413))
    }
    if (error instanceof AppError) return next(error)
    if (error || !req.file) return next(new AppError('Submit one resume and valid form fields.', 400))
    next()
  })
}
