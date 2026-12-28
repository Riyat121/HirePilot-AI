// Only queryPlanning and jobResearch have executable handlers.
export const agentContracts = Object.freeze({
  queryPlanning: { reads: ['resumeAnalysis', 'jobPreferences'], writes: 'searchQueries' },
  jobResearch: { reads: ['searchQueries', 'jobPreferences'], writes: 'searchResults' },
  verification: { reads: ['searchResults', 'jobPreferences'], writes: 'verifiedJobs' },
  recruiterResearch: { reads: ['verifiedJobs'], writes: 'recruiterContacts' },
  emailWriting: { reads: ['resumeAnalysis', 'verifiedJobs', 'recruiterContacts'], writes: 'emailDrafts' },
})
