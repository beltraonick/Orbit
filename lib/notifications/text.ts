// Words for each kind of notice (the bell and the phone notification), in
// the reader's language. Shared by the server (push) and the bell (screen).

export type NoticeKind = 'clock_in_reminder' | 'clock_out_reminder' | 'missed_clock_in' | 'missed_before_close' | 'auto_closed' | 'pay_ready' | 'pay_changed' | 'doc_new' | 'doc_reminder'
type Lang = 'en' | 'pt' | 'es'
type Params = Record<string, unknown>

function md(iso: unknown, lang: Lang): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ''))
  if (!m) return ''
  return lang === 'en' ? `${m[2]}/${m[3]}` : `${m[3]}/${m[2]}`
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
    case 'pay_ready': {
      const range = `${md(params.start, lang)}–${md(params.end, lang)}`
      const again = params.reminder === true
      return {
        en: { title: again ? '⏳ Reminder: approve your pay' : '💵 Your pay is ready to approve', body: `Pay period ${range}. Tap to check your days and approve.` },
        pt: { title: again ? '⏳ Lembrete: aprove seu pagamento' : '💵 Seu pagamento está pronto para aprovar', body: `Período ${range}. Toque para conferir seus dias e aprovar.` },
        es: { title: again ? '⏳ Recordatorio: aprueba tu pago' : '💵 Tu pago está listo para aprobar', body: `Período ${range}. Toca para revisar tus días y aprobar.` },
      }[lang]
    }
    case 'pay_changed': {
      const range = `${md(params.start, lang)}–${md(params.end, lang)}`
      const again = params.approved === true
      return {
        en: { title: '✏️ Your pay was updated', body: again ? `Something changed in period ${range} after you approved. Tap to check and approve again.` : `Something changed in period ${range}. Tap to check.` },
        pt: { title: '✏️ Seu pagamento foi alterado', body: again ? `Algo mudou no período ${range} depois que você aprovou. Toque para conferir e aprovar de novo.` : `Algo mudou no período ${range}. Toque para conferir.` },
        es: { title: '✏️ Tu pago fue modificado', body: again ? `Algo cambió en el período ${range} después de que aprobaste. Toca para revisar y aprobar de nuevo.` : `Algo cambió en el período ${range}. Toca para revisar.` },
      }[lang]
    }
    case 'doc_new':
    case 'doc_reminder': {
      const title = String(params.title ?? '')
      const sign = params.docKind !== 'ack'
      const again = kind === 'doc_reminder'
      return {
        en: { title: again ? `⏳ Reminder: ${sign ? 'sign' : 'read'} “${title}”` : `${sign ? '✍️ Document to sign' : '📢 New notice'}: ${title}`, body: sign ? 'Tap to read and sign.' : 'Tap to read it.' },
        pt: { title: again ? `⏳ Lembrete: ${sign ? 'assine' : 'leia'} “${title}”` : `${sign ? '✍️ Documento para assinar' : '📢 Novo comunicado'}: ${title}`, body: sign ? 'Toque para ler e assinar.' : 'Toque para ler.' },
        es: { title: again ? `⏳ Recordatorio: ${sign ? 'firma' : 'lee'} “${title}”` : `${sign ? '✍️ Documento para firmar' : '📢 Nuevo comunicado'}: ${title}`, body: sign ? 'Toca para leer y firmar.' : 'Toca para leerlo.' },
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
