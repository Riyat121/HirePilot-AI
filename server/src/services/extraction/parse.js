import { countryList, explicitCountries } from '../countryEligibility.js'
import { getDomain } from 'tldts'
import { load } from 'cheerio'
import { PageError, webUrl } from './access.js'

export const fields = ['title','company','companyWebsite','location','workMode','experience','salary',
  'requiredSkills','description','responsibilities','employmentType','postedDate','deadline','applicationUrl','recruitmentEmail']

function clean(value) {
  if (Array.isArray(value)) return value.map(clean).filter(Boolean).join(', ') || null
  if (typeof value === 'object' && value) return clean(value.name ?? value.value ?? value['@value'])
  if (!['number','string'].includes(typeof value)) return null
  const text = String(value).replace(/\s+/g,' ').trim()
  return /^(?:null|undefined|n\/a|unknown|not specified|-)$/i.test(text) ? null : text || null
}

function plain(value) {
  const text = clean(value)
  if (!text || !/[<&]/.test(text)) return text
  const $ = load(text)
  $('script,style').remove()
  $('br,p,li').after(' ')
  return clean($.text())
}

function postings($) {
  const jobs = []
  $('script[type="application/ld+json"]').each((_, el) => {
    let data
    try { data = JSON.parse($(el).text().trim()) } catch { return }
    const stack = [data]
    while (stack.length && jobs.length < 50) {
      const node = stack.pop()
      if (!node || typeof node !== 'object') continue
      if ([node['@type']].flat().some(t => typeof t === 'string' && /(?:^|\/)JobPosting$/i.test(t))) jobs.push(node)
      else for (const child of Object.values(node)) if (child && typeof child === 'object') stack.push(child)
    }
  })
  return jobs
}

function money(base) {
  if (!base || typeof base !== 'object') return clean(base)
  const value = base.value ?? base
  const amount = value.minValue != null && value.maxValue != null ? value.minValue + ' - ' + value.maxValue
    : value.minValue != null ? 'from ' + value.minValue : value.maxValue != null ? 'up to ' + value.maxValue : clean(value)
  return amount ? [base.currency, amount, value.unitText].filter(Boolean).join(' ') : null
}

function address(place) {
  const a = place?.address ?? place
  return typeof a === 'string' ? a : [a?.addressLocality,a?.addressRegion,a?.addressCountry].map(clean).filter(Boolean).join(', ') || clean(place)
}

export function classify(url, text = '', count = 0) {
  if (count > 1) return 'job_listing_aggregator'
  if (count === 1) return 'individual_job_posting'
  if (/\/(?:careers|jobs)\/[^/]+/i.test(new URL(url).pathname) && /how to apply|application instructions/i.test(text)) return 'individual_job_posting'
  const { pathname, hostname } = new URL(url)
  if (/\/posts\/|\/status\/|\/feed\/update/i.test(pathname) || /we.re hiring|we are hiring|send (your )?(cv|resume)/i.test(text)) return 'public_hiring_announcement'
  if (/\/jobs?\/(?:view\/)?[^/]*\d{4}|\/job-detail|\/viewjob|\/job-posting|\/jobs\/view\/|\/[^/]+\/[a-f0-9-]{32,}/i.test(pathname) ||
    (/\b(apply now|apply for this job|submit application)\b/i.test(text) && /job description|responsibilities|qualifications/i.test(text))) return 'individual_job_posting'
  if (/indeed\.|linkedin\.|naukri\.|foundit\.|glassdoor\.|shine\.|internshala\.|wellfound\./i.test(hostname) || /\d+ (?:open )?jobs\b|jobs found|job alerts/i.test(text)) return 'job_listing_aggregator'
  if (/career|open positions|join our team|openings|jobs/i.test(hostname + pathname + ' ' + text)) return 'company_careers_page'
  return 'irrelevant_page'
}

function fieldCompanyConflict($, company) {
  const name = clean($('.company-name,[data-testid=company-name]').first().text())
  if (!name || !company) return null
  const a = name.toLowerCase()
  const b = company.toLowerCase()
  return a.includes(b) || b.includes(a) ? null : name.slice(0,160)
}

export function portalInstruction(text) {
  return text?.match(/[^.!?\n]{0,55}(?:apply (?:only (?:via|through|on|using)|(?:via|through|on) (?:our |the )?(?:[\w-]+ ){0,3}(?:portal|website|form) only)|(?:must|required to) apply (?:online|through|via|on)|(?:applications?|resumes?|cvs?) (?:must be|are only|will only be) (?:submitted|accepted|considered) (?:online|via|through|on)|(?:no|do not accept|cannot accept) (?:applications? (?:by|via) email|emailed (?:applications?|resumes?)|email applications?)|(?:portal|online applications?) only|do not (?:apply (?:by|via) email|email (?:your )?(?:resume|cv)))[^.!?\n]{0,85}/i)?.[0]?.trim() || null
}

export function parsePage(html, url, rendered = false, announcement = false) {
  const $ = load(html)
  const ld = postings($)
  const dynamic = !!$('script[src],#root,#__next,#app').length
  const heading = clean($('h1').first().text())
  const title = clean($('title').text()) || ''
  if ($('input[type=password],iframe[src*="captcha"],#challenge-form').length ||
    /just a moment|access denied|captcha|attention required|security check|verify you are human|^sign in|^log in/i.test(title + ' ' + (heading || ''))) throw new PageError('restricted', true)
  $('script,style,nav,footer,noscript,svg,iframe,template,[hidden],[aria-hidden=true],[style*="display:none"],[style*="display: none"]').remove()
  $('p,li,h1,h2,h3,h4,div,br,tr,section').after('\n')
  const root = $('main,article,[role=main]').first()
  const lines = (root.length ? root : $('body')).text().split(/\n/).map(clean).filter(Boolean)
  const text = lines.join('\n').slice(0,40000)
  if (/sign in to (?:continue|view)|log in to (?:continue|view)|verify (?:that )?you are human|unusual traffic|enable cookies to continue|checking your browser/i.test(text.slice(0,1500))) throw new PageError('restricted', true)
  const link = value => webUrl(value, url)?.href || null
  const anchors = $('a[href]').toArray().slice(0,1500).map(a => ({
    url: link($(a).attr('href')), label: clean($(a).text()) || '',
  })).filter(a => a.url)
  const links = anchors.filter(a => !/apply now|create alert|sign up/i.test(a.label) &&
    /\/(?:jobs?|positions?|openings?|careers?|vacancies|job-details?)\/[^/?#]+|[?&](?:jk|jobId|gh_jid)=|\/[a-f0-9-]{32,}|\/job-[^/]+/i.test(a.url))
  const classification = classify(url, title + "\n" + text.slice(0,3000), ld.length)
  const type = announcement && classification !== "individual_job_posting" && !ld.length && /(?:hiring|applications|resume|vacancy|apply|send your CV)/i.test(text) && !$('article').eq(1).length ? 'public_hiring_announcement' : classification
  const single = ['individual_job_posting','public_hiring_announcement'].includes(type)
  const items = ld.length ? ld : single ? [{}] : []
  const jobs = []
  for (const data of items) {
    const job = Object.fromEntries(fields.map(k => [k,null]))
    job.evidence = {}
    job.sourceUrl = url
    job.verified = false
    function put(key, value, method = 'json-ld') {
      if (job[key]) return
      const parsed = clean(value)
      if (!parsed) return
      if (key === 'companyWebsite' && ['linkedin.com','facebook.com','instagram.com','x.com','twitter.com','glassdoor.com','indeed.com','lever.co','greenhouse.io','ashbyhq.com'].includes(getDomain(new URL(parsed).hostname))) return
      if (['companyWebsite','applicationUrl'].includes(key) && parsed.length > 2048) return
      job[key] = parsed.slice(0,key === 'description' ? 6000 : ['companyWebsite','applicationUrl'].includes(key) ? 2048 : 1200)
      job.evidence[key] = { method, excerpt: job[key].slice(0,220) }
    }
    const company = [data.hiringOrganization].flat()[0]
    put('title',data.title)
    put('company',company)
    for (const value of [company?.url,company?.sameAs].flat()) put('companyWebsite',link(value))
    put('location',[data.jobLocation ?? data.applicantLocationRequirements].flat().map(address))
    const requirements=[data.applicantLocationRequirements ?? []].flat()
    const structured=countryList(requirements.map(value=>clean(value?.addressCountry ?? value)))
    const visible=single && explicitCountries(text)
    const restriction=visible || explicitCountries(plain(data.description))
    if (restriction || structured) {
      job.allowedCountries=restriction?.allowed || structured
      job.evidence.allowedCountries={method:visible?'html':'json-ld',
        excerpt:restriction?.excerpt || clean(requirements) || job.allowedCountries.join(', '),url}
    }
    put('workMode',data.jobLocationType)
    const months = data.experienceRequirements?.monthsOfExperience
    put('experience',months != null ? months + ' months' : data.experienceRequirements?.description || data.experienceRequirements)
    put('salary',money(data.baseSalary))
    put('requiredSkills',data.skills)
    put('description',plain(data.description))
    put('responsibilities',plain(data.responsibilities))
    put('employmentType',data.employmentType)
    put('postedDate',data.datePosted)
    put('deadline',data.validThrough)
    put('applicationUrl',link(data.applicationUrl || data.applicationContact?.url))
    const email = clean(data.applicationContact?.email)?.replace(/^mailto:/i,'')
    if (/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(email)) put('recruitmentEmail',email)
    if (single) {
      const htmlField = (k,v) => put(k,v,rendered ? 'playwright' : 'html')
      function field(selector) {
        const el = $(selector).first()
        return el.attr('content') || el.attr('datetime') || clean(el.text())
      }
      htmlField('title',field('[itemprop="title"],.job-title,.posting-headline h2') ||
        (type === 'individual_job_posting' && !/^(jobs?|careers?|job details|job description|apply now)$/i.test(heading) ? heading : null))
      htmlField('company',field('[itemprop=hiringOrganization] [itemprop=name],.company-name,[data-testid=company-name]'))
      htmlField('companyWebsite',link($('[itemprop=hiringOrganization] a[itemprop=url],a.company-website').first().attr('href')))
      const brand = $('a.main-header-logo img[alt],.main-header-logo img[alt]').first().attr('alt')
      if (brand && / logo$/i.test(brand)) htmlField('company',brand.replace(/ logo$/i,''))
      const home = $('a[href]').filter((_,el)=>/^(?:visit (?:our )?(?:website|homepage)|company website|company homepage)$/i.test($(el).text().trim())).first()
      htmlField('companyWebsite',link(home.attr('href')))
      htmlField('company',field('[itemprop=hiringOrganization],.posting-company,[data-testid=companyName]'))
      htmlField('description',field('[itemprop=description],.job-description,#job-description,#jobDescriptionText,[data-testid=job-description]'))
      htmlField('experience',field('[itemprop=experienceRequirements],[data-testid=experience],.job-experience'))
      htmlField('employmentType',field('[itemprop=employmentType],.posting-categories .commitment'))
      htmlField('postedDate',field('[itemprop=datePosted]'))
      htmlField('deadline',field('[itemprop=validThrough]'))
      htmlField('location',field('[itemprop=jobLocation],.job-location,.posting-categories .location'))
      htmlField('applicationUrl',anchors.find(a => /^apply(?: now| here| for this job| online)?$/i.test(a.label))?.url)
      const labels = { title:'job title|role|position', company:'company|employer', location:'location|job location',
        requiredSkills:'skills|required skills|key skills', salary:'salary|compensation|ctc', experience:'experience|required experience',
        employmentType:'employment type|job type', responsibilities:'responsibilities|key responsibilities',
        postedDate:'posted on|date posted', deadline:'apply by|deadline|last date', workMode:'work mode|workplace type' }
      for (const [key,label] of Object.entries(labels)) htmlField(key,text.match(new RegExp('^(?:'+label+')\\s*:\\s*([^\\n]{1,500})$', 'im'))?.[1])
      htmlField('workMode',text.match(/^(?:remote|hybrid|on[- ]site)$/im)?.[0])
      const applicationText=text.split(/how to apply|application instructions/i)[1]?.slice(0,1200) || ''
      const explicitEmail = [applicationText,text].map(section=>section.replace(/\s+/g,' ').match(/(?:send|submit|share|email|forward)[^@\n]{0,55}(?:resume|application|cv|portfolio)[^@\n]{0,30}?([\w.+-]+@[\w.-]+\.[a-z]{2,})|(?:apply|applications|recruitment|careers|hiring)\s*(?:at|via|to|email)?\s*:?\s*([\w.+-]+@[\w.-]+\.[a-z]{2,})/i)?.slice(1).find(Boolean)).find(Boolean)
      if (explicitEmail && (!job.recruitmentEmail || applicationText.includes(explicitEmail))) {
        job.recruitmentEmail=null
        htmlField('recruitmentEmail',explicitEmail)
        const index = text.indexOf(explicitEmail,applicationText.includes(explicitEmail)?text.lastIndexOf(applicationText):0)
        job.evidence.recruitmentEmail.excerpt = text.slice(Math.max(0,index-130),index+explicitEmail.length).replace(/\s+/g,' ')
      }
    }
    if (single) {
      if (!job.recruitmentEmail) {
        $('a[href^="mailto:" i]').each((_,el)=>{
          let address
          try { address=decodeURIComponent($(el).attr('href').slice(7).split('?')[0]).trim() } catch { return }
          const label=clean($(el).text())
          const context = label && /apply (?:now|for|via|by)|email (?:your|a) (?:resume|cv)/i.test(label) ? label : clean($(el).parent().text())
          if (!job.recruitmentEmail && context && context.length <= 300 && /(?:apply (?:now|for|by|via|at|to)|(?:send|submit|share|email|forward).{0,40}(resume|cv|application)|recruitment email)/i.test(context) &&
            /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(address)) {
            job.recruitmentEmail = address
            job.evidence.recruitmentEmail = {method:'mailto',excerpt:context.includes(address) ? context : context+' '+address}
          }
        })
      }
      const portal = portalInstruction(text)
      if (portal) job.evidence.portal = {method:'html',excerpt:portal}
      const closed = text.match(/(?:(?:job|position|vacancy) (?:is )?no longer available|no longer accepting applications|applications? (?:are |have )?closed|position (?:is |has been )?(?:filled|closed)|job (?:has )?expired)/i)
      if (closed) job.evidence.closed = { method:'html', excerpt:closed[0] }
      const mismatch = fieldCompanyConflict($,job.company)
      if (mismatch) job.evidence.companyConflict = { method:'html', excerpt:mismatch }
    }
    if (job.companyWebsite) {
      job.companyDomain = new URL(job.companyWebsite).hostname.replace(/^www\./,'')
      job.evidence.companyDomain = { ...job.evidence.companyWebsite }
    }
    jobs.push(job)
  }
  return { type, jobs, links, text, dynamic: dynamic && !ld.length && text.length < 350 }
}
