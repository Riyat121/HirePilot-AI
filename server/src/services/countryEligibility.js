// Normalize only whole country names. A city, region or partial list cannot
// establish that all other countries are excluded.
const names=new Map()
const display=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'})
const normalize=value=>value.trim().toLowerCase().replace(/^the /,'').replace(/&/g,'and').replace(/\s+/g,' ')
for (const a of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') for (const b of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  const code=a+b
  const name=display.of(code)
  if (!name || ['EU','UN','ZZ','XA','XB','EZ'].includes(code)) continue
  const canonical=new Intl.Locale('und-'+code).region
  names.set(normalize(name),canonical)
  names.set(code.toLowerCase(),canonical)
}
for (const [alias,code] of Object.entries({uk:'GB',usa:'US','united states of america':'US',ind:'IN',gbr:'GB',
  turkey:'TR','czech republic':'CZ','russian federation':'RU','republic of korea':'KR'})) names.set(alias,code)

function codes(value) {
  const text=normalize(value)
  if (names.has(text)) return [names.get(text)]
  // A final conjunction can follow a country that itself contains "and".
  const last=text.lastIndexOf(' and ')
  if (last>0 && names.has(text.slice(0,last)) && names.has(text.slice(last+5))) {
    return [names.get(text.slice(0,last)),names.get(text.slice(last+5))]
  }
  const parts=text.split(/\s*(?:[,;|•]|\n)\s*|\s+(?:or|and)\s+/).filter(Boolean)
  if (parts.length<2 || parts.length>250) return null
  const result=[]
  for (const part of parts) {
    const code=names.get(part.replace(/^(?:and|or) /,''))
    if (!code) return null
    result.push(code)
  }
  return result
}

export function countryList(values) {
  const result=new Set()
  for (const value of values) {
    if (typeof value!=='string') return null
    const parts=codes(value)
    if (!parts) return null
    for (const code of parts) result.add(code)
  }
  return result.size?[...result]:null
}

export function explicitCountries(text) {
  const match=text?.match(/\b(?:eligible countries|countries (?:you can work from|eligible for (?:this role|applications))|(?:work from|based in|reside in|open to applicants from) (?:any |one )?of (?:these|the following) (?:\d+ )?countries|(?:work from|based in|reside in|open to applicants from) (?:these|the following) (?:\d+ )?countries|(?:only open to (?:residents of )?|must (?:live|reside|be based) in))\s*[:\-]?\s*([^.!?]{2,4000})/i)
  if (!match) return null
  const list=match[1].replace(/^.*?(?:these|the following) (?:\d+ )?countries:\s*/is,'').trim()
  if (/\b(?:including|such as|for example|etc|preferred)\b/i.test(list)) return null
  const values=list.split(/\s*[,;•\n]\s*/).map(s=>s.replace(/^(?:and|or) /i,'')).filter(Boolean)
  const allowed=countryList(values)
  const count=match[0].match(/(\d+) countries/i)?.[1]
  return allowed && (!count || allowed.length===Number(count)) ? {allowed,excerpt:match[0]} : null
}

export function countryFit(job,locations) {
  const text=[job.location,job.description].filter(Boolean).join('\n')
  const requestedLocations=locations.filter(l=>l!=='Remote')
  const requested=requestedLocations.map(l=>names.get(normalize(l.split(',').at(-1))))
  const restrictions=[job.allowedCountries,explicitCountries(job.description)?.allowed,explicitCountries(job.location)?.allowed]
  const only=text.match(/\b(?:remote(?: work)?|work from|open to|based in|hiring in)\s*[:(-]?\s*([a-z ,&-]{2,80}?)\s+only\b/i)
    || job.location?.match(/^([a-z ,&-]{2,80}) only$/i)
  if (only) restrictions.push(countryList(only[1].split(',')))
  const exclusion=text.match(/\b(?:excluding|except|not (?:available|open) (?:in|to)|cannot hire (?:in|from))\s+(?:residents of |applicants from )?([^.!?\n]{2,200})/i)
  const denied=exclusion && countryList(exclusion[1].split(','))
  const lists=restrictions.filter(list=>list?.length)
  if (!lists.length && !denied) return undefined
  if (requested.some(code=>code && !denied?.includes(code) && lists.every(list=>list.includes(code)))) return true
  return requested.length && requested.every(Boolean)?false:null
}
