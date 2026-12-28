// A blank optional field is omitted. Null means the supplied value is invalid.
export function normalizeProfileUrl(value, github = false) {
  if (github && value === undefined) return undefined
  if (typeof value !== 'string') return null
  const input = value.trim()
  if (!input) return github ? undefined : null

  const normalized = /^https?:\/\//i.test(input) ? input : 'https://' + input
  // Reject malformed input that the URL parser silently repairs.
  if (normalized.length > 2048 || /[\s\\\x00-\x1f\x7f]|%(?![\da-f]{2})/i.test(normalized)) return null
  const authority = normalized.split('/')[2].split(/[?#]/)[0]
  if (!/^[^@:%]+(?::\d+)?$/.test(authority)) return null

  let url
  try {
    url = new URL(normalized)
  } catch {
    return null
  }
  const labels = url.hostname.split('.')
  if (url.hostname.length > 253 || labels.length < 2 || !/^[a-z]{2,}$|^xn--/i.test(labels.at(-1))) return null
  if (!labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return null
  if (github && !['github.com', 'www.github.com'].includes(url.hostname)) return null
  return normalized
}
