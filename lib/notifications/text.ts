// Words for each kind of notice (the bell and the phone notification), in
// the reader's language. Shared by the server (push) and the bell (screen).

export type NoticeKind = 'clock_in_reminder' | 'clock_out_reminder' | 'missed_clock_in' | 'missed_before_close' | 'auto_closed'
type Lang = 'en' | 'pt' | 'es'
type Params = Record<string, unknown>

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
    case 'missed_clock_in':
    case 'missed_before_close': {
      // Short, as the company asked: "X people haven't clocked in yet" — a tap
      // opens the Team Clock with who. The names stay in params (bell list).
      const n = Number(params.count ?? 0)
      return {
        en: { title: n === 1 ? '1 person hasn’t clocked in yet' : `${n} people haven’t clocked in yet`, body: 'Tap to see who.' },
        pt: { title: n === 1 ? '1 pessoa não bateu o ponto ainda' : `${n} pessoas não bateram o ponto ainda`, body: 'Toque para ver quem foi.' },
        es: { title: n === 1 ? '1 persona no ha marcado todavía' : `${n} personas no han marcado todavía`, body: 'Toca para ver quién.' },
      }[lang]
    }
    case 'auto_closed': {
      const n = Number(params.count ?? 0)
      return {
        en: { title: n === 1 ? `1 time entry closed automatically at ${time}` : `${n} time entries closed automatically at ${time}`, body: 'Tap to see who.' },
        pt: { title: n === 1 ? `1 ponto foi fechado automaticamente às ${time}` : `${n} pontos foram fechados automaticamente às ${time}`, body: 'Toque para ver quem foi.' },
        es: { title: n === 1 ? `1 registro se cerró automáticamente a las ${time}` : `${n} registros se cerraron automáticamente a las ${time}`, body: 'Toca para ver quién.' },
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
