// "Olá, Tiago" at the top of every panel, in the person's language.
const HELLO: Record<string, string> = { en: 'Hi', pt: 'Olá', es: 'Hola' }

export function helloName(locale: string | null | undefined, fullName: string | null | undefined): string {
  const first = (fullName ?? '').trim().split(/\s+/)[0] || ''
  const hi = HELLO[locale ?? 'en'] ?? HELLO.en
  return first ? `${hi}, ${first}` : hi
}
