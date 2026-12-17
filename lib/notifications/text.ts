// Words for each kind of notice (the bell and the phone notification), in
// the reader's language. Shared by the server (push) and the bell (screen).

export type NoticeKind = 'clock_in_reminder' | 'clock_out_reminder' | 'missed_clock_in'
type Lang = 'en' | 'pt' | 'es'
type Params = Record<string, unknown>

function names(list: unknown, lang: Lang): string {
  const arr = Array.isArray(list) ? list.map(String) : []
  if (arr.length <= 3) return arr.join(', ')
  const more = arr.length - 3
  const and = lang === 'pt' ? `e mais ${more}` : lang === 'es' ? `y ${more} más` : `and ${more} more`
  return `${arr.slice(0, 3).join(', ')} ${and}`
}

export function noticeText(kind: string, params: Params, lang: Lang): { title: string; body: string } {
  const time = String(params.time ?? '')
  switch (kind) {
    case 'clock_in_reminder':
      return {
        en: { title: '⏰ Time to clock in', body: `Your day starts at ${time}. Tap to clock in now.` },
        pt: { title: '⏰ Hora de bater o ponto', body: `Seu dia começa às ${time}. Toque para bater a entrada agora.` },
        es: { title: '⏰ Hora de marcar entrada', body: `Tu día empieza a las ${time}. Toca para marcar la entrada.` },
      }[lang]
    case 'clock_out_reminder':
      return {
        en: { title: '🏁 Don’t forget to clock out', body: `The day ends at ${time}. Tap to clock out when you leave.` },
        pt: { title: '🏁 Não esqueça de bater a saída', body: `O dia termina às ${time}. Toque para bater a saída quando sair.` },
        es: { title: '🏁 No olvides marcar la salida', body: `El día termina a las ${time}. Toca para marcar la salida al irte.` },
      }[lang]
    case 'missed_clock_in': {
      const n = Number(params.count ?? 0)
      const who = names(params.names, lang)
      return {
        en: { title: n === 1 ? '1 person didn’t clock in' : `${n} people didn’t clock in`, body: `Not clocked in by ${time}: ${who}. Tap to see the Team Clock.` },
        pt: { title: n === 1 ? '1 pessoa não bateu o ponto' : `${n} pessoas não bateram o ponto`, body: `Sem ponto até ${time}: ${who}. Toque para ver o Ponto da Equipe.` },
        es: { title: n === 1 ? '1 persona no marcó entrada' : `${n} personas no marcaron entrada`, body: `Sin marcar hasta las ${time}: ${who}. Toca para ver el Reloj del Equipo.` },
      }[lang]
    }
    default:
      return { en: { title: 'Orbit', body: '' }, pt: { title: 'Orbit', body: '' }, es: { title: 'Orbit', body: '' } }[lang]
  }
}

export const BELL_WORDS = {
  en: { title: 'Notifications', empty: 'Nothing new here.', markAll: 'Mark all as read', open: 'Open notifications', now: 'now' },
  pt: { title: 'Notificações', empty: 'Nada de novo por aqui.', markAll: 'Marcar tudo como lido', open: 'Abrir notificações', now: 'agora' },
  es: { title: 'Notificaciones', empty: 'Nada nuevo por aquí.', markAll: 'Marcar todo como leído', open: 'Abrir notificaciones', now: 'ahora' },
}
