import { normalizeProfileUrl } from '../../../shared/profileUrl.mjs'
import { getAnalysisId } from './analysisService.js'
import { PDFParse } from 'pdf-parse'
import Resume, { choices, jobSelections } from '../models/Resume.js'
import { AppError } from '../utils/AppError.js'

function validateUrl(value, github = false) {
  const url = normalizeProfileUrl(value, github)
  if (url === null) {
    throw new AppError(github ? 'Enter a valid GitHub URL.' : 'Enter a valid portfolio URL.', 400)
  }
  return url
}

function preferences(body) {
  let roles
  try {
    roles = JSON.parse(typeof body.roles === 'string' ? body.roles : 'null')
  } catch {
    throw new AppError('Invalid job roles.', 400)
  }
  if (!Array.isArray(roles) || !roles.length || roles.length > 20 ||
      roles.some(role => typeof role !== 'string' || !role.trim() || role.length > 100)) {
    throw new AppError('Provide 1–20 job roles of up to 100 characters each.', 400)
  }
  const employmentType = body.employmentType ?? 'Any'
  if (!choices.employmentType.includes(employmentType)) throw new AppError('Choose a valid employment type.', 400)
  const selections = jobSelections.safeParse(body)
  if (!selections.success || !choices.experience.includes(body.experience)) {
    throw new AppError('Choose valid locations, experience and compatible work modes.', 400)
  }
  const { locations, workModes } = selections.data
  return {
    roles: [...new Set(roles.map(role => role.trim()))],
    employmentType, locations, workModes, location: locations[0], experience: body.experience, workMode: workModes[0],
    portfolio: validateUrl(body.portfolio),
    github: validateUrl(body.github, true),
  }
}

async function extractText(buffer) {
  if (!buffer.subarray(0, 5).equals(Buffer.from('%PDF-')) || !buffer.subarray(-1024).includes('%%EOF')) {
    throw new AppError('Invalid PDF file.', 400)
  }
  // PDF.js can transfer ownership of its input. Keep the attachment intact.
  const parser = new PDFParse({ data: new Uint8Array(buffer), stopAtErrors: true })
  let result
  try {
    result = await parser.getText()
  } catch {
    throw new AppError('Upload a readable, unprotected PDF.', 422)
  } finally {
    await parser.destroy()
  }
  const text = result.pages.map(page => page.text.trim()).join('\n').trim()
  console.info('[Resume] PDF extraction', { pages: result.pages.length, characters: text.length })
  if (!text) throw new AppError('No text found. Upload a PDF with selectable text.', 422)
  if (Buffer.byteLength(text) > 8 * 1024 * 1024) throw new AppError('Too much resume text.', 413)
  return text
}

export async function saveResume(body, file, { progress, signal, userId } = {}) {
  const fields = preferences(body)
  const text = await extractText(file.buffer)
  try {
    signal?.throwIfAborted()
    progress?.('analyzing')
    const analysis = await getAnalysisId(text,userId)
    signal?.throwIfAborted()
    return await Resume.create({
      ...fields, userId, text, analysis,
      file: { name: file.originalname, mimeType: file.mimetype, size: file.size, data: file.buffer },
    })
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('Could not save your resume. Please try again later.', 503)
  }
}
