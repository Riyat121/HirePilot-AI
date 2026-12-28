import { Resolver } from 'node:dns/promises'
import { getDomain } from 'tldts'
import { z } from 'zod'
import { load } from 'cheerio'
import { parsePage, portalInstruction } from './extraction/parse.js'

const address = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi
const forbidden = /^(?:support|help|sales|customerservice|privacy|legal|noreply|donotreply|abuse|press|media|billing|marketing|security|dpo|compliance|unsubscribe)/i
const restrictedPurpose = /accommodations?\b|disabilit(?:y|ies)|accessibility (?:assistance|requests?)|fraud (?:report|alert)|report (?:a )?(?:scam|fraud)|not for (?:applications?|resumes?)|do not send|privacy (?:requests?|concerns?)/i
const recruitment = /\b(?:hiring|careers?|talent acquisition|recruit(?:ment|ing|er)?|job applications?|human resources|vacancies)\b/i
const instructions = /\b(?:apply (?:via|to|at|by email)|(?:send|submit|email|share|forward).{0,65}\b(?:cv|resume|application|portfolio)\b|applications? (?:to|at))\b/i
const thirdParty = new Set(('indeed.com linkedin.com greenhouse.io lever.co ashbyhq.com glassdoor.com glassdoor.co.in naukri.com wellfound.com ' +
  'workable.com workdayjobs.com myworkdayjobs.com smartrecruiters.com bamboohr.com jobvite.com jobs.com foundit.in internshala.com ' +
  'weekday.works nextknock.in remote.co upwork.com rezifi.com onlyfrontendjobs.com simplyhired.co.in cutshort.io ' +
  'gmail.com outlook.com yahoo.com facebook.com twitter.com x.com instagram.com youtube.com medium.com reddit.com').split(' '))

export const domainOf = value => getDomain(value || '',{allowPrivateDomains:true})
export const canonical = value => (value || '').toLowerCase().replace(/[^a-z0-9]/g,'')
export function employerDomain(company,url,published=false) {
  const host = URL.parse(url || '')?.hostname
  const domain = domainOf(host)
  if (!domain || thirdParty.has(domain) || thirdParty.has(getDomain(host))) return null
  const name = canonical(company?.replace(/\b(?:limited|ltd|inc|llc|pvt|private|corporation|corp|plc|gmbh)\b\.?/gi,''))
  const brand = canonical(domain.split('.')[0])
  // Consider marketing prefixes only when the posting explicitly links the site.
  if (published && name.length>=4 && ['get','go','try','use'].some(prefix=>brand===prefix+name)) return domain
  return brand.length >= 3 && (brand === name || (brand.length >= 5 && name.startsWith(brand))) ? domain : null
}

export { portalInstruction }

export function classifyEmail(email, context) {
  const local = email.split('@')[0].toLowerCase().replace(/[._+-]/g,'')
  if (forbidden.test(local) || restrictedPurpose.test(context)) return 'irrelevant'
  if (instructions.test(context)) return 'direct_application'
  if (/^(careers?|jobs?|recruit(?:ment|ing|er)?|hiring|talent|apply|resumes?|joinus)(?:team|india|s)?$/.test(local)) return 'recruitment_team'
  if (/^(hr|hrteam|humanresources|peopleops)$/.test(local)) return 'hr_department'
  return 'general_contact'
}

export function emailEvidence(text,sourceUrl) {
  const results = []
  for (const m of (text || '').matchAll(address)) {
    const email = m[0]
    if (!z.email().safeParse(email).success || email.length > 254) continue
    if (restrictedPurpose.test(text.slice(Math.max(0,m.index-240),m.index+email.length+100))) continue
    const before = text.slice(Math.max(0,m.index-200),m.index).split(/@|\n\n|[.!?]\s/).at(-1)
    const after = text.slice(m.index+email.length,m.index+email.length+65).split(/@|\n|[.!?]\s/)[0]
    const evidence = (before+email+after).replace(/\s+/g,' ').trim()
    const contactType = classifyEmail(email,evidence)
    if (contactType === 'irrelevant') continue
    results.push({email,sourceUrl,evidence,contactType,ambiguous:contactType==='general_contact' && recruitment.test(evidence)})
    if (results.length===12) break
  }
  return results
}

export function inspectContactPage(html, url, parsed = parsePage(html,url)) { // includes the existing challenge and login checks
  const $ = load(html)
  $('script,style,noscript,iframe,template,svg,[hidden],[aria-hidden=true],[style*="display:none"],[style*="display: none"]').remove()
  const heading = $('title,h1').text().replace(/\s+/g,' ').slice(0,300)
  const restricted = new Set()
  const visible = $('body').text().replace(/\s+/g,' ')
  for (const match of visible.matchAll(address)) {
    if (restrictedPurpose.test(visible.slice(Math.max(0,match.index-240),match.index+match[0].length+100))) restricted.add(match[0].toLowerCase())
  }
  const contacts = emailEvidence(parsed.text,url)
  $('footer').each((_,el)=>{
    const text = $(el).text().trim()
    if (recruitment.test(text)) contacts.push(...emailEvidence(text,url))
  })
  $('a[href^="mailto:"]').slice(0,30).each((_,el)=>{
    const email = $(el).attr('href').slice(7).split('?')[0]
    if (!z.email().safeParse(email).success) return
    const context = $(el).parent().text().replace(/\s+/g,' ').trim()
    if (restrictedPurpose.test(context)) {
      restricted.add(email.toLowerCase())
      return
    }
    const label = context.length<250 ? context : $(el).text()
    contacts.push(...emailEvidence(label.includes(email) ? label : label+' '+email,url))
  })
  const related = []
  $('a[href]').slice(0,300).each((_,el)=>{
    const label = $(el).text().trim()
    if (!/^(?:our )?(?:careers?|join (?:us|our team)|jobs|talent acquisition|recruitment|contact(?: us)?|hiring)$/i.test(label)) return
    const link = URL.parse($(el).attr('href'),url)
    if (link && domainOf(link.hostname) === domainOf(new URL(url).hostname)) related.push({url:link.href,label})
  })
  return { heading, contacts:contacts.filter(c=>!restricted.has(c.email.toLowerCase())), related, dynamic:parsed.dynamic, portal:portalInstruction(parsed.text), type:parsed.type }
}

export async function mxStatus(domain,signal) {
  if (!domainOf(domain) || /\.(?:local|internal|localhost|test|invalid|example)$/i.test(domain)) return 'dns_unknown'
  const resolver = new Resolver({timeout:2000,tries:2})
  const stop = ()=>resolver.cancel()
  signal.throwIfAborted()
  signal.addEventListener('abort',stop,{once:true})
  try {
    const records = await resolver.resolveMx(domain)
    if (!records.length) return 'no_mx'
    return records.some(r=>r.exchange && r.exchange!=='.') ? 'mx_present' : 'null_mx'
  } catch (error) {
    signal.throwIfAborted()
    return ['ENODATA','ENOTFOUND'].includes(error.code) ? 'no_mx' : 'dns_unknown'
  } finally { signal.removeEventListener('abort',stop) }
}
