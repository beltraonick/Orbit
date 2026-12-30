'use client'

import { useEffect, useState } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Tr } from '@/lib/i18n/literal'
import { createClient } from '@/lib/supabase/client'
import { remindersAvailableForMe } from '@/app/actions/notifications'

// Settings › Clock reminders: the company turns each reminder on or off.
// Shown only when the company has reminders (ORBIT_CLOCK_REMINDERS) and the
// columns exist (migration 068). All on by default.

type Key = 'reminder_clock_in' | 'reminder_clock_out' | 'reminder_missed' | 'reminder_before_close' | 'reminder_auto_closed' | 'notify_pay_ready' | 'notify_pay_changed'
const KEYS: Key[] = ['reminder_clock_in', 'reminder_clock_out', 'reminder_missed', 'reminder_before_close', 'reminder_auto_closed', 'notify_pay_ready', 'notify_pay_changed']

const ROWS: Record<Key, { title: [string, string, string]; hint: [string, string, string] }> = {
  reminder_clock_in: {
    title: ['Clock-in reminder (employees)', 'Lembrete de entrada (funcionários)', 'Recordatorio de entrada (empleados)'],
    hint: [
      'At “Clock-in opens”, whoever works today and hasn’t clocked in gets a reminder. One more 15 minutes later if they still haven’t.',
      'No horário em que a entrada abre, quem trabalha hoje e ainda não bateu recebe um lembrete. Mais um 15 minutos depois, se continuar sem bater.',
      'A la hora en que abre la entrada, quien trabaja hoy y no marcó recibe un recordatorio. Uno más 15 minutos después, si sigue sin marcar.',
    ],
  },
  reminder_clock_out: {
    title: ['Clock-out reminder (employees)', 'Lembrete de saída (funcionários)', 'Recordatorio de salida (empleados)'],
    hint: [
      '15 minutes before the end of the day and 15 minutes after, for whoever is still clocked in. After 45 minutes, admins and supervisors are told who. Turn off if your clock-out closes automatically.',
      '15 minutos antes do fim do dia e 15 minutos depois, para quem ainda está com o ponto aberto. Depois de 45 minutos, admin e supervisores ficam sabendo quem é. Desligue se o ponto da sua empresa fecha sozinho.',
      '15 minutos antes del fin del día y 15 minutos después, para quien sigue marcado. A los 45 minutos, admins y supervisores saben quién es. Apágalo si la salida de tu empresa se cierra sola.',
    ],
  },
  reminder_missed: {
    title: ['“Didn’t clock in” alert (admins and supervisors)', 'Aviso “não bateram o ponto” (admin e supervisores)', 'Aviso “no marcaron” (admins y supervisores)'],
    hint: [
      'At “Clock-in closes”, you get the list of who hasn’t clocked in yet.',
      'No horário em que a entrada fecha, você recebe a lista de quem ainda não bateu.',
      'A la hora en que cierra la entrada, recibes la lista de quién aún no marcó.',
    ],
  },
  reminder_before_close: {
    title: ['Alert before the day closes (admins and supervisors)', 'Aviso antes de fechar o dia (admin e supervisores)', 'Aviso antes de cerrar el día (admins y supervisores)'],
    hint: [
      '30 minutes before the end of the day: who still has no clock-in today, so you can check if they forgot or are off.',
      '30 minutos antes do fim do dia: quem ainda está sem ponto hoje, para você conferir se esqueceu ou se é folga.',
      '30 minutos antes del fin del día: quién sigue sin marcar hoy, para revisar si olvidó o tiene día libre.',
    ],
  },
  reminder_auto_closed: {
    title: ['“Closed automatically” alert (admins and supervisors)', 'Aviso “pontos fechados automaticamente” (admin e supervisores)', 'Aviso “cerrados automáticamente” (admins y supervisores)'],
    hint: [
      'When your auto clock-out closes entries, you get one alert a day saying how many. Only for companies that use auto clock-out.',
      'Quando a saída automática fecha os pontos, você recebe um aviso por dia dizendo quantos foram. Só para empresas que usam a saída automática.',
      'Cuando la salida automática cierra registros, recibes un aviso al día con cuántos. Solo para empresas que usan la salida automática.',
    ],
  },
  notify_pay_ready: {
    title: ['“Pay ready to approve” (employees)', '“Pagamento pronto para aprovar” (funcionários)', '“Pago listo para aprobar” (empleados)'],
    hint: [
      'When the pay period ends, whoever worked gets a notice to approve — and a daily reminder (up to 4 days) until they do.',
      'Quando o período termina, quem trabalhou recebe aviso para aprovar — e um lembrete por dia (até 4 dias) enquanto não aprovar.',
      'Cuando termina el período, quien trabajó recibe un aviso para aprobar — y un recordatorio diario (hasta 4 días) mientras no apruebe.',
    ],
  },
  notify_pay_changed: {
    title: ['“Your pay was updated” (employees)', '“Seu pagamento foi alterado” (funcionários)', '“Tu pago fue modificado” (empleados)'],
    hint: [
      'When you add or remove a day, an amount or a reimbursement in the period being approved, the person is told — and asked to approve again if they already had.',
      'Quando você adiciona ou tira um dia, um valor ou um reembolso no período em aprovação, a pessoa é avisada — e, se já tinha aprovado, é pedido para aprovar de novo.',
      'Cuando agregas o quitas un día, un monto o un reembolso en el período en aprobación, la persona recibe aviso — y si ya había aprobado, se le pide aprobar de nuevo.',
    ],
  },
}

export function ReminderSettings({ companyId }: { companyId: string | null }) {
  const [show, setShow] = useState(false)
  const [vals, setVals] = useState<Record<Key, boolean>>({ reminder_clock_in: true, reminder_clock_out: true, reminder_missed: true, reminder_before_close: true, reminder_auto_closed: true, notify_pay_ready: true, notify_pay_changed: true })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!companyId) return
    let alive = true
    ;(async () => {
      if (!(await remindersAvailableForMe())) return
      const { data, error } = await createClient()
        .from('company_document_settings').select(KEYS.join(', ')).eq('company_id', companyId).maybeSingle()
      if (!alive || error) return // columns missing before migration 068: keep it hidden
      const row = (data ?? {}) as unknown as Partial<Record<Key, boolean | null>>
      setVals({
        reminder_clock_in: row.reminder_clock_in !== false,
        reminder_clock_out: row.reminder_clock_out !== false,
        reminder_missed: row.reminder_missed !== false,
        reminder_before_close: row.reminder_before_close !== false,
        reminder_auto_closed: row.reminder_auto_closed !== false,
        notify_pay_ready: row.notify_pay_ready !== false,
        notify_pay_changed: row.notify_pay_changed !== false,
      })
      setShow(true)
    })()
    return () => { alive = false }
  }, [companyId])

  if (!show || !companyId) return null

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true); setError(false)
    const supabase = createClient()
    const { data: existing } = await supabase.from('company_document_settings').select('id').eq('company_id', companyId).maybeSingle()
    const { error } = existing
      ? await supabase.from('company_document_settings').update(vals).eq('company_id', companyId)
      : await supabase.from('company_document_settings').insert({ company_id: companyId, ...vals })
    setSaving(false)
    if (error) { setError(true); return }
    setSaved(true); setTimeout(() => setSaved(false), 2500)
  }

  return (
    <div className="mb-6" id="clock-reminders">
      <h2 className="text-sm font-semibold text-primary mb-3">
        🔔 <Tr en="Reminders and notices" pt="Lembretes e avisos" es="Recordatorios y avisos" />
      </h2>
      <Card>
        <form onSubmit={save} className="space-y-1">
          <p className="text-xs text-secondary pb-2">
            <Tr
              en="Turn each notice on or off for your whole company. Clock reminders use the times in “Clock-in/out Window” above; days off never get them."
              pt="Ligue ou desligue cada aviso para toda a empresa. Os lembretes de ponto usam os horários do “Horário de entrada e saída” acima; quem está de folga nunca recebe."
              es="Activa o apaga cada aviso para toda la empresa. Los recordatorios de marcación usan los horarios de “Horario de entrada y salida” de arriba; los días libres nunca los reciben."
            />
          </p>
          {KEYS.map(k => (
            <label key={k} className="flex items-start justify-between gap-4 py-3 border-t border-[var(--border)] cursor-pointer" data-testid={`rem-${k}`}>
              <span>
                <span className="block text-sm font-medium text-primary"><Tr en={ROWS[k].title[0]} pt={ROWS[k].title[1]} es={ROWS[k].title[2]} /></span>
                <span className="block text-xs text-secondary mt-0.5"><Tr en={ROWS[k].hint[0]} pt={ROWS[k].hint[1]} es={ROWS[k].hint[2]} /></span>
              </span>
              <span className="relative inline-flex shrink-0 mt-0.5">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={vals[k]}
                  onChange={e => setVals(v => ({ ...v, [k]: e.target.checked }))}
                />
                <span className="w-11 h-6 rounded-full bg-neutral-300 dark:bg-neutral-700 peer-checked:bg-[#34C759] transition-colors" />
                <span className="absolute left-0.5 top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
              </span>
            </label>
          ))}
          <div className="pt-3 flex items-center gap-3">
            <Button type="submit" variant="secondary" loading={saving} disabled={saving} data-testid="rem-save">
              <Tr en="Save changes" pt="Salvar alterações" es="Guardar cambios" />
            </Button>
            {error && <span className="text-xs text-danger"><Tr en="Could not save. Please try again." pt="Não foi possível salvar. Tente de novo." es="No se pudo guardar. Inténtalo de nuevo." /></span>}
            {saved && <span className="text-xs text-green">✓ <Tr en="Saved" pt="Salvo" es="Guardado" /></span>}
          </div>
        </form>
      </Card>
    </div>
  )
}
