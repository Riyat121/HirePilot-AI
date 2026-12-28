// Both the editor and the server evaluate the same verified job. The server
// always uses its own snapshot and repeats the check at dispatch.
const missing = new Set([
  'Unknown experience','Unknown location','Unknown work mode',
  'Employment type unknown','Skill coverage unknown',
  'Announcement posting date requires review (unknown).',
])
export function sendPolicy(job,contact,now=Date.now()) {
  const deny=reason=>({reason,details:[]})
  const reasons=job?.verificationReasons || []
  if (!job) return deny('The verified job is unavailable. Run research again.')
  const deadline=Date.parse(/^\d{4}-\d\d-\d\d$/.test(job.deadline)?job.deadline+'T23:59:59.999Z':job.deadline)
  if (job.verificationStatus==='expired' || ['closed','expired'].includes(job.availability) ||
      job.evidence?.closed || deadline<now) return deny('This vacancy is closed or its deadline has passed.')
  if (job.verificationStatus==='suspicious') return deny('Suspicious vacancy. '+reasons.join(' · '))
  if (job.evidence?.portal || contact?.status==='portal_only') return deny('The employer requires applications through its portal.')
  if (job.eligibilityStatus==='ineligible' || job.verificationStatus==='rejected')
    return deny('Ineligible vacancy. '+reasons.join(' · '))
  if (job.recruiterDecision?.eligible===false)
    return deny('Recruitment blocked. '+job.recruiterDecision.reasons.join(' · '))
  if (job.verificationStatus==='matched' && job.eligibilityStatus==='eligible') return {details:[]}
  if (job.verificationStatus!=='needs_review' || !['unknown','eligible'].includes(job.eligibilityStatus))
    return deny('Job eligibility has not been established.')
  if (job.missingSkills?.length) return deny('Required skills absent from resume: '+job.missingSkills.join(', '))
  const details=[...new Set(reasons.filter(reason=>missing.has(reason)))]
  const conflicts=reasons.filter(reason=>{
    if (missing.has(reason)) return false
    if (reason==='Role, experience, location and work preferences align') return false
    if (reason.startsWith('Below match threshold') && job.thresholdReachableWithMissingFields) return false
    return true
  })
  if (conflicts.length) return deny('Review cannot override: '+conflicts.join(' · '))
  if (!details.length) return deny('The review reason is not limited to missing information.')
  return {details}
}

export function addressWarning(draft,contact) {
  const uncertain=contact?.status==='needs_review' && !!contact.email &&
    contact.email.toLowerCase()===draft.recipientEmail?.toLowerCase()
  if (uncertain) return 'Unconfirmed recruitment address. Check it against the original posting before sharing your resume.'
  if (draft.recipientSource==='manual' && draft.recipientEmail)
    return 'Manually entered address. Verify the recipient before sharing your resume.'
  return ''
}
