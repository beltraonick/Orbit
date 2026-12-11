// Where plan requests (upgrade / custom plan) and help emails go.
export const SUPPORT_EMAIL = 'we@novarks.com'

export function supportMailto(subject: string, body = ''): string {
  const q = `subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`
  return `mailto:${SUPPORT_EMAIL}?${q}`
}
