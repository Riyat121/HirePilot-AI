import Resume from '../models/Resume.js'
import ResumeAnalysis from '../models/ResumeAnalysis.js'

// Explicit inclusion projections keep the original PDF, text and contact links out of the resume query.
export async function loadResume(resumeId,userId) {
  const resume = await Resume.findOne({_id:resumeId,...(userId && {userId})})
    .select('analysis roles employmentType experience locations workModes location workMode -_id').lean()
  if (!resume) return null
  const analysis = resume.analysis && await ResumeAnalysis.findById(resume.analysis)
    .select('profile -_id').lean()
  return {
    profile: analysis?.profile,
    preferences: {
      roles: resume.roles, employmentType: resume.employmentType, experience: resume.experience,
      location: resume.locations ?? resume.location,
      workMode: resume.workModes ?? resume.workMode,
    },
  }
}
