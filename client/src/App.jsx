import { AccountGate,AccountMenu } from './Account.jsx'
import Research from './Research.jsx'
import { postStream } from './researchStream.js'
import { normalizeProfileUrl } from '../../shared/profileUrl.mjs'
import { useEffect, useRef, useState } from 'react'

const Icon = ({ name, size = 18, ...props }) => {
  const paths = {
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    upload: <><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></>,
    link: <><path d="M10 13a5 5 0 0 0 7.54.54l2-2a5 5 0 0 0-7.07-7.07l-1.15 1.15"/><path d="M14 11a5 5 0 0 0-7.54-.54l-2 2a5 5 0 0 0 7.07 7.07l1.15-1.15"/></>,
    chevron: <path d="m7 10 5 5 5-5"/>,
    close: <><path d="m8 8 8 8"/><path d="m16 8-8 8"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]}</svg>
}

const Logo = () => (
  <a className="flex items-center gap-2.5" href="#" aria-label="HirePilot home">
    <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-[#1d56d8] text-white shadow-[0_4px_12px_rgba(29,86,216,.22)]">
      <svg width="17" height="17" viewBox="0 0 20 20" fill="none"><path d="M5 15V5l10 5-10 5Z" fill="currentColor"/></svg>
    </span>
    <span className="text-[15px] font-semibold tracking-[-0.02em] text-[#202124]">HirePilot</span>
  </a>
)

const FieldLabel = ({ children, optional }) => (
  <label className="mb-2 flex items-center gap-1 text-[13px] font-medium text-[#34363a]">
    {children}{optional && <span className="font-normal text-[#989ba3]">(optional)</span>}
  </label>
)

const SelectField = ({ error, label, value, onChange, options, placeholder }) => (
  <div>
    <FieldLabel>{label}</FieldLabel>
    <div className="relative">
      <select aria-label={label} value={value} onChange={e => onChange(e.target.value)} className="field appearance-none pr-10">
        <option value="" disabled>{placeholder}</option>
        {options.map(option => <option key={option} value={option}>{option}</option>)}
      </select>
      <Icon name="chevron" size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[#7d8088]" />
    </div>
    {error && <p className="error">{error}</p>}
  </div>
)

function MultiSelect({ value, onChange, options, label, error, ...props }) {
  const selected = value.filter(Boolean)
  const add = value.length < options.length && value.every(Boolean)
  return (
    <div className="space-y-2">
      {value.map((item, i) => (
        <div key={i} className="flex items-end gap-1">
          <div className="min-w-0 flex-1">
            <SelectField {...props} label={i ? label + ' ' + (i + 1) : label}
              options={options.filter(option => item === option || !selected.includes(option))}
              value={item} onChange={next => onChange(value.map((current, index) => index === i ? next : current))} />
          </div>
          {value.length > 1 && <button type="button" className="mb-3 text-[#696c75]" aria-label={'Remove ' + label + ' ' + (i + 1)}
            onClick={() => onChange(value.filter((_, index) => index !== i))}><Icon name="close" size={16} /></button>}
        </div>
      ))}
      {add && <button type="button" className="text-xs text-[#315bb4]" onClick={() => onChange([...value, ''])}>+ Add {label.toLowerCase()}</button>}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

export default function App() {return <AccountGate><Workspace/></AccountGate>}

function Workspace() {
  const [roles, setRoles] = useState(['Product Designer'])
  const [roleInput, setRoleInput] = useState('')
  const [location, setLocation] = useState([''])
  const [employmentType, setEmploymentType] = useState('Any')
  const [experience, setExperience] = useState('')
  const [workMode, setWorkMode] = useState([''])
  const [resume, setResume] = useState(null)
  const [portfolio, setPortfolio] = useState('')
  const [github, setGithub] = useState('')
  const [dragging, setDragging] = useState(false)
  const [errors, setErrors] = useState({})
  const [search, setSearch] = useState(null)
  const [showResults, setShowResults] = useState(false)

  useEffect(() => {
    const onRoute = () => {
      if (window.location.hash !== '#jobs') active.current?.abort()
      setShowResults(window.location.hash === '#jobs')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onRoute)
    return () => window.removeEventListener('hashchange', onRoute)
  }, [])
  const active = useRef(null)
  const [run, setRun] = useState(null)
  const [uploadStep, setUploadStep] = useState('')
  const loading = !!uploadStep
  const cancel = () => active.current?.abort()
  useEffect(() => () => active.current?.abort(), [])

  async function startResearch(preferences, body) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    const timeout = new AbortController()
    const signal = AbortSignal.any([controller.signal, timeout.signal])
    let timer = setTimeout(()=>timeout.abort(),510000)
    let recruiting = false
    let id = preferences.id
    const events = []
    const update = patch => setRun({ events: [...events], ...patch })
    function progress(event) {
      signal.throwIfAborted()
      if (event.step === 'recruiting' && !recruiting) {
        recruiting = true
        clearTimeout(timer)
        timer = setTimeout(()=>timeout.abort(),event.recruiter.budgetMs + 30000)
      }
      if (event.step==='writing') {
        clearTimeout(timer)
        timer=setTimeout(()=>timeout.abort(),90000)
      }
      events.push(event)
      if (id) update({ pending: true })
      else if (event.step === 'analyzing') setUploadStep('Analyzing your resume...')
    }
    try {
      if (!id) {
        setUploadStep('Uploading resume...')
        const upload = await postStream('/api/resume/upload', body, signal, progress)
        signal.throwIfAborted()
        if (!upload.success || !upload.id) {
          setErrors({ submit: upload.message || 'Unable to save your resume.' })
          return
        }
        id = upload.id
        setUploadStep('')
        setSearch({ ...preferences, id, preview:resume.url })
        setShowResults(true)
        window.location.hash = 'jobs'
      }
      update({ pending: true })
      const result = await postStream('/api/agents/run', JSON.stringify({ resumeId: id }), signal, progress)
      signal.throwIfAborted()
      update({ result, error: result.success ? null : result.message || 'Research failed.' })
    } catch {
      const message = controller.signal.aborted ? (id ? 'Research canceled.' : 'Upload canceled.')
        : signal.aborted ? 'Request timed out. Please retry.' : 'Connection interrupted. Please retry.'
      if (id) update({ error: message })
      else setErrors({ submit: message })
    } finally {
      clearTimeout(timer)
      active.current = null
      setUploadStep('')
    }
  }
  const [preview, setPreview] = useState(false)
  const fileRef = useRef(null)

  useEffect(() => () => resume && URL.revokeObjectURL(resume.url), [resume])

  const addRole = value => {
    const role = value.trim().replace(/,$/, '')
    if (role && !roles.includes(role)) setRoles(prev => [...prev, role])
    setRoleInput('')
  }

  const acceptFile = file => {
    if (!file || loading) return
    fileRef.current.value = ''
    if (!file.size || file.size > 5 * 1024 * 1024) {
      setErrors(prev => ({ ...prev, resume: 'Choose a non-empty PDF up to 5 MB.' }))
      return
    }
    if (file.type !== 'application/pdf' || !file.name.toLowerCase().endsWith('.pdf')) {
      setErrors(prev => ({ ...prev, resume: 'Please upload a PDF file.' }))
      return
    }
    setErrors(prev => ({ ...prev, resume: undefined }))
    setPreview(false)
    setResume({ file, url: URL.createObjectURL(file) })
  }

  const removeResume = () => {
    setResume(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  const submit = async e => {
    e.preventDefault()
    if (loading) return
    const next = {}
    if (!roles.length) next.roles = 'Add at least one job role.'
    if (!location.every(Boolean)) next.location = 'Choose a preferred location.'
    if (!experience) next.experience = 'Choose experience level.'
    if (!workMode.every(Boolean)) next.workMode = 'Choose a work mode.'
    if (!resume) next.resume = 'Upload your resume.'
    if (location.includes('Remote') && !workMode.some(mode => ['Flexible', 'Remote'].includes(mode))) {
      next.workMode = 'Choose Remote or Flexible for a remote location.'
    }
    const portfolioUrl = normalizeProfileUrl(portfolio)
    const githubUrl = normalizeProfileUrl(github, true)
    if (!portfolioUrl) next.portfolio = 'Enter a valid portfolio URL.'
    if (githubUrl === null) next.github = 'Enter a valid GitHub URL.'
    setErrors(next)
    if (Object.keys(next).length) return

    const body = new FormData()
    body.append('resume', resume.file)
    body.append('roles', JSON.stringify(roles))
    location.forEach(place => body.append('location', place))
    body.append('experience', experience)
    body.append('employmentType', employmentType)
    workMode.forEach(mode => body.append('workMode', mode))
    setPortfolio(portfolioUrl)
    setGithub(githubUrl ?? '')
    body.append('portfolio', portfolioUrl)
    if (githubUrl) body.append('github', githubUrl)
    await startResearch({ roles, employmentType, location: location.join(' / '), experience, workMode: workMode.join(' / ') }, body)
  }

  return (
    <div className="min-h-screen bg-[#fafafa] text-[#202124]">
      <nav className="border-b border-[#ececef] bg-white">
        <div className="mx-auto flex min-h-[64px] flex-wrap gap-3 py-3 max-w-[1120px] items-center justify-between px-5 sm:px-8">
          <Logo />
          <AccountMenu/>
        </div>
      </nav>

      {showResults && search ? <Research preview={search.preview} search={search} run={run} cancel={cancel} retry={() => startResearch(search)} /> : <main className="mx-auto max-w-[1120px] px-5 pb-20 pt-14 sm:px-8 sm:pt-20">
        <header className="mx-auto max-w-[660px] text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#dde7ff] bg-[#f7f9ff] px-3 py-1 text-[11px] font-medium text-[#315bb4]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#4677dc]" />
            AI-powered job search
          </div>
          <h1 className="text-[40px] font-semibold leading-[1.08] tracking-[-0.045em] text-[#18191c] sm:text-[56px]">Your next job starts here.</h1>
          <p className="mx-auto mt-5 max-w-[520px] text-[15px] leading-6 text-[#74777f] sm:text-[16px]">Tell us what you're looking for and we'll find opportunities that actually fit your experience and goals.</p>
        </header>


        <form onSubmit={submit} noValidate className="mx-auto mt-10 max-w-[720px] overflow-hidden rounded-[18px] border border-[#e5e6e9] bg-white shadow-[0_12px_40px_rgba(22,25,35,.045)]">
          <fieldset disabled={loading} className="grid min-w-0 gap-7 p-5 sm:p-8">
            <section>
              <FieldLabel>Job roles</FieldLabel>
              <div className={`field flex min-h-[46px] flex-wrap items-center gap-2 py-2 ${errors.roles ? 'border-[#dc6868]' : ''}`}>
                {roles.map(role => (
                  <span key={role} className="inline-flex items-center gap-1.5 rounded-md border border-[#dfe5f2] bg-[#f6f8fc] px-2 py-1 text-[12px] font-medium text-[#3d4e70]">
                    {role}<button type="button" onClick={() => { setRoles(prev => prev.filter(r => r !== role)) }} className="text-[#8990a0] hover:text-[#333]" aria-label={`Remove ${role}`}><Icon name="close" size={13}/></button>
                  </span>
                ))}
                <input value={roleInput} onChange={e => setRoleInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addRole(roleInput) } }} onBlur={() => roleInput && addRole(roleInput)} placeholder={roles.length ? 'Add another role' : 'e.g. Product Designer'} className="min-w-[140px] flex-1 bg-transparent text-[14px] outline-none placeholder:text-[#aaaeb7]" />
              </div>
              {errors.roles && <p className="error">{errors.roles}</p>}
            </section>

            <div className="grid gap-5 sm:grid-cols-2">
              <MultiSelect error={errors.location} label="Preferred location" value={location} onChange={setLocation} placeholder="Select location" options={['Remote', 'India', 'Bangalore, India', 'Hyderabad, India', 'Pune, India', 'Mumbai, India', 'Delhi, India', 'Chennai, India', 'New York, USA', 'London, UK', 'San Francisco, USA']} />
              <SelectField error={errors.experience} label="Experience" value={experience} onChange={setExperience} placeholder="Select level" options={['Entry level', 'Mid level', 'Senior level', 'Lead / Principal']} />
              <MultiSelect error={errors.workMode} label="Work mode" value={workMode} onChange={setWorkMode} placeholder="Select mode" options={['Remote', 'Hybrid', 'On-site', 'Flexible']} />
              <SelectField label="Employment type" value={employmentType} onChange={setEmploymentType} options={["Any", "Full-time", "Internship", "Part-time", "Contract"]} />
            </div>

            <section>
              <FieldLabel>Resume</FieldLabel>
              {!resume ? (
                <button type="button" onClick={() => fileRef.current?.click()} onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); acceptFile(e.dataTransfer.files[0]) }} className={`group flex h-[132px] w-full flex-col items-center justify-center rounded-xl border border-dashed transition ${dragging ? 'border-[#537dd7] bg-[#f5f8ff]' : errors.resume ? 'border-[#dc6868] bg-[#fffafa]' : 'border-[#d9dbe1] bg-[#fcfcfd] hover:border-[#aebbd7] hover:bg-[#f9faff]'}`}>
                  <span className="mb-3 grid h-9 w-9 place-items-center rounded-lg border border-[#e4e5e9] bg-white text-[#686c76] shadow-sm"><Icon name="upload" size={17}/></span>
                  <span className="text-[13px] text-[#696c75]"><span className="font-medium text-[#315fb7]">Click to upload</span> or drag and drop</span>
                  <span className="mt-1 text-[11px] text-[#a0a3ab]">PDF only, up to 5 MB</span>
                </button>
              ) : (
                <div className="overflow-hidden rounded-xl border border-[#e1e3e8]">
                  <div className="flex items-center gap-3 border-b border-[#ececef] p-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#f1f4fa] text-[#4e67a1]"><Icon name="file" size={18}/></span>
                    <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium">{resume.file.name}</p><p className="text-[11px] text-[#9699a1]">{(resume.file.size / 1024).toFixed(0)} KB · PDF</p></div>
                    <button type="button" aria-expanded={preview} onClick={() => setPreview(!preview)} className="text-xs text-[#315fb7]">{preview ? 'Hide preview' : 'Preview'}</button>
                    <button type="button" onClick={removeResume} className="rounded-md p-2 text-[#858893] hover:bg-[#f3f3f5] hover:text-[#333]" aria-label="Remove resume"><Icon name="close" size={16}/></button>
                  </div>
                  {preview && <iframe title="Resume preview" src={`${resume.url}#toolbar=0&navpanes=0`} className="h-[220px] w-full bg-[#f7f7f8]" />}
                </div>
              )}
              <input ref={fileRef} type="file" accept=".pdf,application/pdf" onChange={e => acceptFile(e.target.files[0])} className="hidden" />
              {errors.resume && <p className="error">{errors.resume}</p>}
            </section>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <FieldLabel>Portfolio URL</FieldLabel>
                <div className="relative"><Icon name="link" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#92959d]"/><input type="url" value={portfolio} onBlur={() => setPortfolio(normalizeProfileUrl(portfolio) ?? portfolio)} onChange={e => setPortfolio(e.target.value)} placeholder="https://yourportfolio.com" className="field" /></div>
                {errors.portfolio && <p className="error">{errors.portfolio}</p>}
              </div>
              <div>
                <FieldLabel optional>GitHub URL</FieldLabel>
                <div className="relative"><Icon name="link" size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#92959d]"/><input type="url" value={github} onBlur={() => setGithub(normalizeProfileUrl(github, true) ?? github)} onChange={e => setGithub(e.target.value)} placeholder="https://github.com/username" className="field" /></div>
                {errors.github && <p className="error">{errors.github}</p>}
              </div>
            </div>
          </fieldset>
          {errors.submit && <p role="alert" className="px-5 pb-4 text-sm text-red-700 sm:px-8">{errors.submit}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#ececef] bg-[#fcfcfd] px-5 py-4 sm:px-8">
            <span className="mr-auto self-center text-xs text-[#696c75]">Resume text goes to Gemini for analysis. Groq uses skills, experience and projects to plan drafts.</span>
            {loading && <button type="button" className="text-sm text-blue-700" onClick={cancel}>Cancel</button>}
            <button type="submit" disabled={loading} className="disabled:opacity-60 disabled:cursor-wait inline-flex h-[44px] items-center gap-2 rounded-lg bg-[#245ed0] px-5 text-[13px] font-medium text-white shadow-[0_3px_10px_rgba(36,94,208,.25)] transition hover:-translate-y-0.5 hover:bg-[#1d53ba] active:translate-y-0">
              <Icon name="search" size={16}/> {uploadStep || 'Find Jobs'}
            </button>
          </div>
        </form>
      </main>}
    </div>
  )
}
