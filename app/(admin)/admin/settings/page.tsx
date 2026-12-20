'use client'
import { askConfirm } from '@/lib/confirm'
import { copyText } from '@/lib/copy-text'
import Link from 'next/link'

import { actionFailed } from '@/lib/write-feedback'
import { T, Tr, useTx } from '@/lib/i18n/literal'
import { usePlan, PlanLockCard, openUpgrade } from '@/components/plans/PlanUpgrade'
import { useState, useEffect, useCallback } from 'react'
import { Card } from '@/components/ui/Card'
import { ReminderSettings } from '@/components/admin/ReminderSettings'
import { Input } from '@/components/ui/Input'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { getCompanyInviteCode, regenerateInviteCode } from '@/app/actions/invites'
import { PlanBillingSection } from '@/components/billing/PlanBillingSection'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { useCompanyId } from '@/lib/company-context'
import { createClient } from '@/lib/supabase/client'
import { DEFAULT_CLOCK_WINDOW, COMMON_TIMEZONES } from '@/lib/clock-window'
import { getPayPeriodRange, loadCompanyPeriodSettings, toDateStr } from '@/lib/employee-period'
import { useSalesChannel } from '@/lib/use-native-app'
import { AppleBillingSection } from '@/components/billing/AppleBillingSection'
import { LanguagePicker } from '@/components/LanguagePicker'



// ─── QuickBooks Integration ────────────────────────────────────────────────────

interface QBOStatus {
  connected: boolean
  realmId?: string
  connectedAt?: string
  stats?: { total: number; success: number; failed: number; lastSync: string | null; pending: number }
  recentLogs?: Array<{ status: string; attempted_at: string; error_message: string | null; synced_at: string | null }>
}

interface QBOEmployee { Id: string; DisplayName: string }
interface QBOProfile { id: string; full_name: string; email: string }
interface QBOMapping { profile_id: string; qbo_employee_id: string; qbo_employee_name: string | null }

function QBOIntegrationSection() {
  const tx = useTx()
  const { t } = useTranslation()
  const [status, setStatus] = useState<QBOStatus | null>(null)
  const [loadingStatus, setLoadingStatus] = useState(true)
  const [disconnecting, setDisconnecting] = useState(false)

  // Employee mapping state
  const [showMapping, setShowMapping] = useState(false)
  const [loadingMapping, setLoadingMapping] = useState(false)
  const [qboEmployees, setQboEmployees] = useState<QBOEmployee[]>([])
  const [profiles, setProfiles] = useState<QBOProfile[]>([])
  const [mappings, setMappings] = useState<QBOMapping[]>([])
  const [savingMap, setSavingMap] = useState<string | null>(null)

  // Pending sync
  const [syncing, setSyncing] = useState(false)

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true)
    try {
      const res = await fetch('/api/qbo/status')
      if (res.ok) setStatus(await res.json())
    } finally {
      setLoadingStatus(false)
    }
  }, [])

  useEffect(() => {
    // Show QBO result toast from OAuth redirect
    const params = new URLSearchParams(window.location.search)
    const qbo = params.get('qbo')
    if (qbo) {
      const url = new URL(window.location.href)
      url.searchParams.delete('qbo')
      url.searchParams.delete('reason')
      window.history.replaceState({}, '', url.toString())
    }
    fetchStatus()
  }, [fetchStatus])

  async function handleDisconnect() {
    if (!(await askConfirm(tx('Desconectar o QuickBooks? As entradas já sincronizadas permanecem no QBO.'), { danger: true }))) return
    setDisconnecting(true)
    try {
      await fetch('/api/qbo/disconnect', { method: 'POST' })
      await fetchStatus()
      setShowMapping(false)
    } finally {
      setDisconnecting(false)
    }
  }

  async function loadMapping() {
    setLoadingMapping(true)
    try {
      const res = await fetch('/api/qbo/employees')
      if (res.ok) {
        const data = await res.json()
        setQboEmployees(data.qboEmployees ?? [])
        setProfiles(data.profiles ?? [])
        setMappings(data.mappings ?? [])
      }
    } finally {
      setLoadingMapping(false)
    }
  }

  function toggleMapping() {
    if (!showMapping && profiles.length === 0) loadMapping()
    setShowMapping(v => !v)
  }

  function getMapped(profileId: string) {
    return mappings.find(m => m.profile_id === profileId)
  }

  async function handleMapChange(profileId: string, qboId: string, qboName: string) {
    setSavingMap(profileId)
    try {
      if (qboId === '') {
        await fetch('/api/qbo/employee-map', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profile_id: profileId }),
        })
        setMappings(prev => prev.filter(m => m.profile_id !== profileId))
      } else {
        await fetch('/api/qbo/employee-map', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profile_id: profileId, qbo_employee_id: qboId, qbo_employee_name: qboName }),
        })
        setMappings(prev => {
          const without = prev.filter(m => m.profile_id !== profileId)
          return [...without, { profile_id: profileId, qbo_employee_id: qboId, qbo_employee_name: qboName }]
        })
      }
    } finally {
      setSavingMap(null)
    }
  }

  async function handleSyncPending() {
    setSyncing(true)
    try {
      // Fetch all not_synced completed entries and sync them one by one
      const res = await fetch('/api/qbo/status')
      const statusData = await res.json()
      if (!statusData.stats?.pending) { setSyncing(false); return }

      // The sync endpoint handles individual entries; for bulk we call a simple loop
      // by fetching pending IDs from Supabase client-side. For simplicity, let the
      // admin trigger individual sync via a server action — or reload after a moment.
      // For V1, just POST to sync with no body to trigger a batch on the server.
      await fetch('/api/qbo/sync/batch', { method: 'POST' }).catch(() => {})
      await fetchStatus()
    } finally {
      setSyncing(false)
    }
  }

  if (loadingStatus) {
    return (
      <Card>
        <div className="h-14 bg-surface-elevated rounded-input animate-pulse" />
      </Card>
    )
  }

  return (
    <Card padding="none">
      {/* Header row */}
      <div className="px-5 py-4 flex items-center gap-3">
        {/* QuickBooks logo mark — green gradient Q */}
        <div className="w-10 h-10 rounded-[10px] flex items-center justify-center flex-shrink-0"
          style={{ background: 'linear-gradient(135deg, #2CA01C 0%, #1A7312 100%)' }}>
          <svg viewBox="0 0 24 24" className="w-6 h-6" fill="white">
            <path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2zm.5 14.5h-1v-2.09A4.502 4.502 0 0 1 7.5 10a4.5 4.5 0 0 1 4.5-4.5V7a3 3 0 1 0 0 6v-1.5h1v5z"/>
          </svg>
        </div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-primary"><T s={"QuickBooks Online"} /></p>
          <p className="text-xs text-secondary"><T s={"Sincronização de horas de trabalho"} /></p>
        </div>
        <Badge variant={status?.connected ? 'green' : 'gray'}>
          {status?.connected ? tx("Conectado") : tx("Desconectado")}
        </Badge>
      </div>

      <div className="border-t border-[var(--border)]" />

      {status?.connected ? (
        <div className="px-5 py-4 space-y-4">
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-surface-elevated rounded-input px-3 py-2.5 text-center">
              <p className="text-lg font-bold text-primary">{status.stats?.success ?? 0}</p>
              <p className="text-xs text-secondary mt-0.5">{t('admin.settings.qboSynced')}</p>
            </div>
            <div className="bg-surface-elevated rounded-input px-3 py-2.5 text-center">
              <p className="text-lg font-bold text-amber">{status.stats?.pending ?? 0}</p>
              <p className="text-xs text-secondary mt-0.5">{t('admin.settings.qboPending')}</p>
            </div>
            <div className="bg-surface-elevated rounded-input px-3 py-2.5 text-center">
              <p className="text-lg font-bold text-red">{status.stats?.failed ?? 0}</p>
              <p className="text-xs text-secondary mt-0.5">{t('admin.settings.qboFailed')}</p>
            </div>
          </div>

          {status.stats?.lastSync && (
            <p className="text-xs text-secondary">
              <Tr en="Last sync:" pt="Última sincronização:" es="Última sincronización:" /> {new Date(status.stats.lastSync).toLocaleString()}
            </p>
          )}

          {/* Recent log (last 5) */}
          {(status.recentLogs?.length ?? 0) > 0 && (
            <div className="space-y-1">
              <p className="text-xs font-medium text-secondary"><T s={"Últimas sincronizações"} /></p>
              <div className="divide-y divide-[var(--border)] rounded-input border border-[var(--border)] overflow-hidden">
                {status.recentLogs!.slice(0, 5).map((log, i) => (
                  <div key={i} className="px-3 py-2 flex items-center gap-2 bg-surface-elevated/50">
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${
                      log.status === 'success' ? 'bg-green' :
                      log.status === 'failed' ? 'bg-red' :
                      log.status === 'skipped' ? 'bg-amber' : 'bg-secondary'
                    }`} />
                    <span className="text-xs text-secondary flex-1 min-w-0 truncate">
                      {log.status === 'failed' && log.error_message
                        ? log.error_message
                        : log.status === 'success'
                        ? tx("Sincronizado com sucesso")
                        : log.status === 'skipped'
                        ? tx("Ignorado (funcionário não mapeado)")
                        : tx("Pendente")}
                    </span>
                    <span className="text-xs text-tertiary flex-shrink-0">
                      {new Date(log.attempted_at).toLocaleDateString('pt-BR', { month: 'short', day: 'numeric' })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2 flex-wrap">
            <Button
              variant="secondary"
              onClick={toggleMapping}
              className="flex-1"
            >
              {showMapping ? tx("Ocultar mapeamento") : tx("Mapear funcionários")}
            </Button>
            {(status.stats?.pending ?? 0) > 0 && (
              <Button
                variant="secondary"
                onClick={handleSyncPending}
                loading={syncing}
                className="flex-1"
              >
                <Tr en="Sync pending" pt="Sincronizar pendentes" es="Sincronizar pendientes" /> ({status.stats!.pending})
              </Button>
            )}
            <Button
              variant="ghost"
              onClick={handleDisconnect}
              loading={disconnecting}
              className="flex-1 text-red hover:bg-red/10"
            >
              <T s={"Desconectar"} />
            </Button>
          </div>

          {/* Employee mapping panel */}
          {showMapping && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-secondary">
                <Tr
                  en="Match each Orbit employee to the same Employee in QuickBooks. Employees without a match are skipped when syncing."
                  pt="Mapeie cada funcionário do Orbit para o Employee correspondente no QuickBooks. Funcionários sem mapeamento são ignorados no sync."
                  es="Relaciona cada empleado de Orbit con su Employee en QuickBooks. Los empleados sin relación se omiten al sincronizar."
                />
              </p>
              {loadingMapping ? (
                <div className="h-10 bg-surface-elevated rounded-input animate-pulse" />
              ) : (
                <div className="divide-y divide-[var(--border)] rounded-input border border-[var(--border)] overflow-hidden">
                  {profiles.map(profile => {
                    const mapped = getMapped(profile.id)
                    return (
                      <div key={profile.id} className="px-3 py-3 flex items-center gap-3 bg-surface-elevated/50">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-primary truncate">{profile.full_name}</p>
                          <p className="text-xs text-secondary truncate">{profile.email}</p>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          <select
                            className="text-xs bg-surface border border-[var(--border)] rounded-input px-2 py-1.5 text-primary max-w-[160px]"
                            value={mapped?.qbo_employee_id ?? ''}
                            disabled={savingMap === profile.id}
                            onChange={e => {
                              const sel = qboEmployees.find(emp => emp.Id === e.target.value)
                              handleMapChange(profile.id, e.target.value, sel?.DisplayName ?? '')
                            }}
                          >
                            <option value="">{tx('— Não mapeado —')}</option>
                            {qboEmployees.map(emp => (
                              <option key={emp.Id} value={emp.Id}>{emp.DisplayName}</option>
                            ))}
                          </select>
                          {savingMap === profile.id && (
                            <span className="w-4 h-4 rounded-full border-2 border-brand border-t-transparent animate-spin flex-shrink-0" />
                          )}
                        </div>
                      </div>
                    )
                  })}
                  {profiles.length === 0 && (
                    <div className="px-3 py-4 text-xs text-secondary text-center">
                      <T s={"Nenhum funcionário cadastrado no Orbit ainda."} />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="px-5 py-4 space-y-3">
          <p className="text-xs text-secondary">
            <Tr
              en="Connect your QuickBooks Online account to sync work hours automatically after each clock-in. Only time data is sent — no financial information is shared."
              pt="Conecte sua conta QuickBooks Online para sincronizar automaticamente as horas de trabalho após cada batida de ponto. Apenas dados de tempo são enviados — nenhuma informação financeira é compartilhada."
              es="Conecta tu cuenta de QuickBooks Online para sincronizar las horas de trabajo automáticamente después de cada entrada. Solo se envían datos de tiempo — no se comparte información financiera."
            />
          </p>
          {/* Full page navigation on purpose: this starts the QuickBooks sign-in. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/api/qbo/connect">
            <Button className="w-full" variant="primary">
              <T s={"Conectar QuickBooks Online"} />
            </Button>
          </a>
        </div>
      )}
    </Card>
  )
}


function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-6">
      <h2 className="text-sm font-semibold text-primary mb-3">{title}</h2>
      {children}
    </div>
  )
}

export default function SettingsPage() {
  const tx = useTx()
  const { can } = usePlan()
  const { t } = useTranslation()
  const companyId = useCompanyId()
  const [copied, setCopied] = useState('')
  const [inviteCode, setInviteCode] = useState<string | null>(null)
  const [inviteLoading, setInviteLoading] = useState(true)
  const [inviteRegenerating, setInviteRegenerating] = useState(false)
  const salesChannel = useSalesChannel()

  // Company settings state
  const [companyName, setCompanyName] = useState('')
  const [defaultHourlyRate, setDefaultHourlyRate] = useState('')
  const [companyLoading, setCompanyLoading] = useState(true)
  const [companySaving, setCompanySaving] = useState(false)
  const [companySaved, setCompanySaved] = useState(false)

  // Mileage rate state
  const [mileageRate, setMileageRate] = useState('')
  const [mileageRateLoading, setMileageRateLoading] = useState(true)
  const [mileageRateSaving, setMileageRateSaving] = useState(false)
  const [mileageRateSaved, setMileageRateSaved] = useState(false)

  // Clock-in/out window state
  const [clockWindow, setClockWindow] = useState({ ...DEFAULT_CLOCK_WINDOW })
  const [clockWindowLoading, setClockWindowLoading] = useState(true)
  const [clockWindowSaving, setClockWindowSaving] = useState(false)
  const [clockWindowSaved, setClockWindowSaved] = useState(false)

  // Geofencing state
  const [geofenceEnabled, setGeofenceEnabled] = useState(false)
  const [geofenceSaving, setGeofenceSaving] = useState(false)
  const [geofenceSaved, setGeofenceSaved] = useState(false)

  // Dashboard period state
  const [homePeriodType, setHomePeriodType] = useState<'weekly' | 'biweekly' | 'monthly'>('biweekly')
  const [homePeriodLoading, setHomePeriodLoading] = useState(true)
  const [homePeriodSaving, setHomePeriodSaving] = useState(false)
  const [homePeriodSaved, setHomePeriodSaved] = useState(false)
  const [periodAnchor, setPeriodAnchor] = useState('')
  const [paidPeriods, setPaidPeriods] = useState<{ start: string; end: string }[]>([])
  const [homePeriodError, setHomePeriodError] = useState('')

  // Pay System state
  const [paySystem, setPaySystem] = useState<'daily' | 'hourly' | null>(null)
  const [paySystemLoading, setPaySystemLoading] = useState(true)
  const [paySystemSaving, setPaySystemSaving] = useState(false)
  const [paySystemSaved, setPaySystemSaved] = useState(false)
  const [paySystemConflicts, setPaySystemConflicts] = useState<{ name: string; mode: 'daily' | 'hourly' }[]>([])
  const [conflictsLoading, setConflictsLoading] = useState(false)

  useEffect(() => {
    getCompanyInviteCode().then(res => {
      setInviteCode(res.code ?? null)
      setInviteLoading(false)
    })
  }, [])

  useEffect(() => {
    if (!companyId) return
    const supabase = createClient()
    supabase
      .from('companies')
      .select('name, default_hourly_rate')
      .eq('id', companyId)
      .single()
      .then(({ data }) => {
        if (data) {
          setCompanyName(data.name ?? '')
          setDefaultHourlyRate(data.default_hourly_rate != null ? String(data.default_hourly_rate) : '')
        }
        setCompanyLoading(false)
      })
    supabase
      .from('company_document_settings')
      .select('mileage_rate_per_mile')
      .eq('company_id', companyId)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.mileage_rate_per_mile != null) setMileageRate(String(data.mileage_rate_per_mile))
        else setMileageRate('0.6700')
        setMileageRateLoading(false)
      })
    supabase
      .from('company_document_settings')
      .select('timezone, enforce_clock_window, clock_in_window_start, clock_in_window_end, clock_out_deadline, normal_clock_out_time, home_period_type, pay_system, geofence_enabled')
      .eq('company_id', companyId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setClockWindow({
            timezone: data.timezone ?? DEFAULT_CLOCK_WINDOW.timezone,
            enforce_clock_window: data.enforce_clock_window ?? false,
            clock_in_window_start: data.clock_in_window_start ?? DEFAULT_CLOCK_WINDOW.clock_in_window_start,
            clock_in_window_end: data.clock_in_window_end ?? DEFAULT_CLOCK_WINDOW.clock_in_window_end,
            clock_out_deadline: data.clock_out_deadline ?? DEFAULT_CLOCK_WINDOW.clock_out_deadline,
            normal_clock_out_time: data.normal_clock_out_time ?? data.clock_out_deadline ?? DEFAULT_CLOCK_WINDOW.normal_clock_out_time,
          })
          setGeofenceEnabled(data.geofence_enabled ?? false)
          if (data.home_period_type) {
            setHomePeriodType(data.home_period_type as 'weekly' | 'biweekly' | 'monthly')
          }
          setPaySystem((data.pay_system as 'daily' | 'hourly' | null) ?? null)
        }
        setClockWindowLoading(false)
        setHomePeriodLoading(false)
        setPaySystemLoading(false)
      })
    loadCompanyPeriodSettings(supabase, companyId).then(p => {
      setPeriodAnchor(p.anchor ?? '')
      setPaidPeriods(p.paid)
    })
  }, [companyId])

  // Existing employees/workers keep whatever mode they were already saved
  // with (never silently reinterpreted) — this just reports who doesn't
  // match the company's Pay System, so the admin can review and manually
  // fix each one in Employees if they want everyone aligned.
  useEffect(() => {
    if (!companyId || !paySystem) { setPaySystemConflicts([]); return }
    setConflictsLoading(true)
    const supabase = createClient()
    Promise.all([
      supabase.from('profiles').select('full_name, daily_rate, hourly_rate').eq('company_id', companyId).eq('role', 'employee').eq('status', 'active'),
      supabase.from('workers').select('full_name, daily_rate, hourly_rate').eq('company_id', companyId).eq('status', 'active'),
    ]).then(([{ data: emps }, { data: wrks }]) => {
      const people = [...(emps ?? []), ...(wrks ?? [])]
      const conflicts = people
        .map(p => {
          const isDaily = p.daily_rate != null && Number(p.daily_rate) > 0
          const mode: 'daily' | 'hourly' = isDaily ? 'daily' : 'hourly'
          return { name: p.full_name as string, mode }
        })
        .filter(p => p.mode !== paySystem)
      setPaySystemConflicts(conflicts)
      setConflictsLoading(false)
    })
  }, [companyId, paySystem])

  // One place that writes company_document_settings and REPORTS failures, so
  // no section can show "Saved" when nothing was saved (which made settings
  // look like they "reverted" after leaving the page).
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({})
  async function saveDocSettings(section: string, values: Record<string, unknown>): Promise<boolean> {
    setSaveErrors(prev => ({ ...prev, [section]: '' }))
    if (!companyId) return false
    const supabase = createClient()
    const { data: existing, error: readErr } = await supabase
      .from('company_document_settings')
      .select('id')
      .eq('company_id', companyId)
      .maybeSingle()
    const { error } = readErr
      ? { error: readErr }
      : existing
        ? await supabase.from('company_document_settings').update(values).eq('company_id', companyId)
        : await supabase.from('company_document_settings').insert({ company_id: companyId, ...values })
    if (error) {
      setSaveErrors(prev => ({ ...prev, [section]: 'Could not save. Please try again.' }))
      return false
    }
    return true
  }

  async function handleSaveMileageRate(e: React.FormEvent) {
    e.preventDefault()
    if (!companyId) return
    setMileageRateSaving(true)
    const rate = parseFloat(mileageRate) || 0.67
    const ok = await saveDocSettings('mileage', { mileage_rate_per_mile: rate })
    setMileageRateSaving(false)
    if (!ok) return
    setMileageRateSaved(true)
    setTimeout(() => setMileageRateSaved(false), 2500)
  }

  async function handleSaveClockWindow(e: React.FormEvent) {
    e.preventDefault()
    if (!companyId) return
    setClockWindowSaving(true)
    const ok = await saveDocSettings('clockWindow', { ...clockWindow })
    setClockWindowSaving(false)
    if (!ok) return
    setClockWindowSaved(true)
    setTimeout(() => setClockWindowSaved(false), 2500)
  }

  async function handleSaveGeofence(e: React.FormEvent) {
    e.preventDefault()
    if (!companyId) return
    setGeofenceSaving(true)
    const ok = await saveDocSettings('geofence', { geofence_enabled: geofenceEnabled })
    setGeofenceSaving(false)
    if (!ok) return
    setGeofenceSaved(true)
    setTimeout(() => setGeofenceSaved(false), 2500)
  }

  async function handleSaveHomePeriod(e: React.FormEvent) {
    e.preventDefault()
    if (!companyId) return
    setHomePeriodSaving(true)
    setHomePeriodError('')
    const supabase = createClient()
    // Monthly ignores the start date; weekly/bi-weekly repeat from it.
    const values = {
      home_period_type: homePeriodType,
      pay_period_anchor: homePeriodType === 'monthly' ? null : (periodAnchor || null),
    }
    const { data: existing } = await supabase
      .from('company_document_settings')
      .select('id')
      .eq('company_id', companyId)
      .maybeSingle()
    const { error } = existing
      ? await supabase.from('company_document_settings').update(values).eq('company_id', companyId)
      : await supabase.from('company_document_settings').insert({ company_id: companyId, ...values })
    setHomePeriodSaving(false)
    if (error) {
      setHomePeriodError('Could not save the pay period. Please try again.')
      return
    }
    setHomePeriodSaved(true)
    setTimeout(() => setHomePeriodSaved(false), 2500)
  }

  async function handleChangePaySystem(next: 'daily' | 'hourly') {
    if (next === paySystem || !companyId) return

    const message = paySystem == null
      ? `Set this company's Pay System to ${next === 'daily' ? 'Daily' : 'Hourly'}? New employees and workers you add will default to this. Existing employee/worker rates are not changed, and past payroll is never recalculated.`
      : `Change this company's Pay System from ${paySystem === 'daily' ? 'Daily' : 'Hourly'} to ${next === 'daily' ? 'Daily' : 'Hourly'}?\n\nThis does NOT change any existing employee/worker rate, and it never recalculates past payroll. It only changes the default for new people you add and the terminology shown across the app going forward.\n\nIf you have employees paid the old way, make sure their individual rate still matches — otherwise their pay may show as $0 on future entries.`

    if (!(await askConfirm(message))) return

    setPaySystemSaving(true)
    const ok = await saveDocSettings('paySystem', { pay_system: next })
    if (!ok) { setPaySystemSaving(false); return }
    setPaySystem(next)
    setPaySystemSaving(false)
    setPaySystemSaved(true)
    setTimeout(() => setPaySystemSaved(false), 2500)
  }

  async function handleSaveCompany(e: React.FormEvent) {
    e.preventDefault()
    setCompanySaving(true)
    const supabase = createClient()
    const { error: companyErr } = await supabase
      .from('companies')
      .update({
        name: companyName,
        default_hourly_rate: defaultHourlyRate ? Number(defaultHourlyRate) : 0,
      })
      .eq('id', companyId)
    setCompanySaving(false)
    if (companyErr) {
      setSaveErrors(prev => ({ ...prev, company: 'Could not save. Please try again.' }))
      return
    }
    setSaveErrors(prev => ({ ...prev, company: '' }))
    setCompanySaved(true)
    setTimeout(() => setCompanySaved(false), 2500)
  }

  function copy(text: string, label: string) {
    void copyText(text).then(ok => {
      if (!ok) return
      setCopied(label)
      setTimeout(() => setCopied(''), 1500)
    })
  }

  async function handleRegenerate() {
    setInviteRegenerating(true)
    const res = await regenerateInviteCode()
    if (!actionFailed(res) && res.code) setInviteCode(res.code)
    setInviteRegenerating(false)
  }

  const orbitAiKey = process.env.NEXT_PUBLIC_HAS_AI === '1'

  return (
    <div className="p-4 md:p-8 max-w-2xl">
      <div className="mb-6 md:mb-8">
        <h1 className="text-xl md:text-2xl font-bold text-primary tracking-tight">{t('admin.settings.title')}</h1>
        <p className="text-sm text-secondary mt-1">{t('admin.settings.subtitle')}</p>
      </div>

      <Section title={tx('Language')}>
        <LanguagePicker />
      </Section>

      {/* Plan & Billing — website: Stripe. iOS builds with IAP: Apple In-App
          Purchase. iOS 1.0 (no IAP): not shown at all (App Store 3.1.1). */}
      {(salesChannel === 'web' || salesChannel === 'apple') && (
        <div id="plan">
          <Section title={t('admin.billing.title')}>
            {salesChannel === 'apple' ? <AppleBillingSection /> : <PlanBillingSection />}
          </Section>
        </div>
      )}
      {/* iPhone app until Apple approves in-app purchase: see the plans,
          choosing one says "coming soon". */}
      {salesChannel === 'none' && (
        <div id="plan">
          <Section title={t('admin.billing.title')}>
            <Card>
              <div className="space-y-3">
                <p className="text-xs text-secondary">{t('common.plans.comingSoonNote')}</p>
                <Button variant="secondary" onClick={() => openUpgrade('compare')}>{t('common.plans.compare')}</Button>
              </div>
            </Card>
          </Section>
        </div>
      )}

      {/* Employee Invite Code */}
      <Section title={t('admin.settings.sectionInviteCode')}>
        <Card>
          <div className="space-y-3">
            <p className="text-xs text-secondary">
              {t('admin.settings.inviteCodeHint')}
            </p>
            {inviteLoading ? (
              <div className="h-11 bg-surface-elevated rounded-input animate-pulse" />
            ) : (
              <div className="flex items-center gap-2">
                <div className="flex-1 h-11 flex items-center px-4 bg-surface-elevated rounded-input border border-[var(--border)]">
                  <span className="text-base font-mono font-semibold text-primary tracking-widest">
                    {inviteCode ?? '—'}
                  </span>
                </div>
                {inviteCode && (
                  <button
                    onClick={() => copy(inviteCode, 'invite')}
                    className="h-11 px-4 rounded-button bg-surface-elevated border border-[var(--border)] text-xs text-secondary hover:text-primary transition-colors flex-shrink-0"
                  >
                    {copied === 'invite' ? t('admin.settings.copied') : t('admin.settings.copy')}
                  </button>
                )}
              </div>
            )}
            <Button
              variant="secondary"
              onClick={handleRegenerate}
              loading={inviteRegenerating}
              disabled={inviteLoading || inviteRegenerating}
              className="w-full"
            >
              {t('admin.settings.regenerateCode')}
            </Button>
          </div>
        </Card>
      </Section>

      {/* Orbit AI setup */}
      <Section title="Orbit AI">
        <Card>
          <div className="flex items-start gap-3 mb-4">
            <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0"
              style={{ background: 'radial-gradient(circle at 35% 35%, #1c1c1e, #0a0a0a)', boxShadow: '0 0 12px rgba(193,18,31,0.3)' }}>
              <svg width="20" height="20" viewBox="0 0 28 28">
                <circle cx="14" cy="14" r="12.5" fill="none" stroke="rgba(193,18,31,0.5)" strokeWidth="1" />
                <circle cx="14" cy="14" r="8.5" fill="none" stroke="rgba(193,18,31,0.75)" strokeWidth="1.25" />
                <circle cx="14" cy="14" r="4.5" fill="none" stroke="rgba(193,18,31,1)" strokeWidth="1.5" />
                <circle cx="14" cy="14" r="1.5" fill="rgba(193,18,31,0.9)" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-semibold text-primary">Orbit AI Business Copilot</p>
              <p className="text-xs text-secondary mt-0.5">{t('admin.settings.aiDescription')}</p>
            </div>
          </div>
          {!orbitAiKey && (
          <div className="bg-surface-elevated rounded-input p-3 space-y-1">
            <p className="text-xs font-medium text-secondary">{t('admin.settings.enableAiTitle')}</p>
            <p className="text-xs text-secondary">1. {t('admin.settings.aiStep1')} <span className="text-brand">console.groq.com</span></p>
            <p className="text-xs text-secondary">2. {t('admin.settings.aiStep2Before')} <code className="text-amber">GROQ_API_KEY</code> {t('admin.settings.aiStep2After')}</p>
            <p className="text-xs text-secondary">3. {t('admin.settings.aiStep3')}</p>
          </div>
          )}
        </Card>
      </Section>

      {/* QuickBooks Integration */}
      <Section title={t('admin.settings.sectionIntegrations')}>
        {can('quickbooks') ? <QBOIntegrationSection /> : <PlanLockCard feature="quickbooks" />}
      </Section>

      {/* Mileage Reimbursement Rate */}
      <Section title={t('admin.settings.sectionMileageRate')}>
        <Card>
          <form onSubmit={handleSaveMileageRate} className="space-y-4">
            {mileageRateLoading ? (
              <div className="h-11 bg-surface-elevated rounded-input animate-pulse" />
            ) : (
              <>
                <p className="text-xs text-secondary">
                  {t('admin.settings.mileageRateHint')}
                </p>
                <Input
                  label={t('admin.settings.mileageRateLabel')}
                  type="number"
                  min="0"
                  step="0.0001"
                  value={mileageRate}
                  onChange={e => setMileageRate(e.target.value)}
                  placeholder="0.6700"
                />
              </>
            )}
            <div className="pt-1 flex items-center gap-3">
              <Button
                type="submit"
                variant="secondary"
                loading={mileageRateSaving}
                disabled={mileageRateLoading || mileageRateSaving}
              >
                {t('common.saveChanges')}
              </Button>
              {saveErrors.mileage && <span className="text-xs text-danger">{saveErrors.mileage}</span>}
              {mileageRateSaved && (
                <span className="text-xs text-green">✓ {t('admin.settings.settingsSaved')}</span>
              )}
            </div>
          </form>
        </Card>
      </Section>

      {/* Clock-in/out Window */}
      <Section title={tx("Clock-in/out Window")}>
        <Card>
          <form onSubmit={handleSaveClockWindow} className="space-y-4">
            {clockWindowLoading ? (
              <div className="h-11 bg-surface-elevated rounded-input animate-pulse" />
            ) : (
              <>
                <p className="text-xs text-secondary">
                  <Tr
                    en={<>Optional — off by default. When on, employees can only clock <em>themselves</em> in during the window below. Past &ldquo;Normal end of day&rdquo;, anyone still clocked in is asked &ldquo;still working?&rdquo; on their next app open — say no and they&apos;re clocked out, say yes and it keeps running. Past &ldquo;Auto clock-out at&rdquo; (set this later, e.g. a few hours after normal end), nobody is asked anymore — it just closes automatically, no exceptions. Keep these two different if anyone ever works real overtime, or the hard deadline will cut it off. Supervisors/admins clocking a team member in via the Team Clock tool are never restricted by this.</>}
                    pt={<>Opcional — vem desligado. Quando ligado, os funcionários só conseguem bater o <em>próprio</em> ponto dentro do horário abaixo. Depois do &ldquo;Fim normal do dia&rdquo;, quem ainda estiver no ponto recebe a pergunta &ldquo;ainda trabalhando?&rdquo; ao abrir o app — se disser não, o ponto é fechado; se disser sim, continua. Depois da &ldquo;Saída automática&rdquo; (coloque algumas horas depois do fim normal), ninguém é mais perguntado — o ponto fecha sozinho, sem exceção. Deixe os dois horários diferentes se alguém faz hora extra de verdade, senão o limite corta o ponto. Supervisores e admins que batem o ponto da equipe pelo Ponto da Equipe nunca são bloqueados por isso.</>}
                    es={<>Opcional — viene apagado. Cuando está activo, los empleados solo pueden marcar su <em>propia</em> entrada dentro del horario de abajo. Después del &ldquo;Fin normal del día&rdquo;, a quien siga marcado se le pregunta &ldquo;¿sigues trabajando?&rdquo; al abrir la app — si dice no, se cierra; si dice sí, sigue. Después de la &ldquo;Salida automática&rdquo; (ponla unas horas después del fin normal), ya no se pregunta — se cierra sola, sin excepción. Deja los dos horarios distintos si alguien hace horas extra de verdad, o el límite cortará el registro. Supervisores y admins que marcan al equipo con Ponto da Equipe nunca quedan limitados por esto.</>}
                  />
                </p>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clockWindow.enforce_clock_window}
                    onChange={e => setClockWindow(w => ({ ...w, enforce_clock_window: e.target.checked }))}
                    className="w-4 h-4 rounded accent-brand"
                  />
                  <span className="text-sm text-primary"><T s={"Enforce a clock-in/out window for this company"} /></span>
                </label>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-secondary"><T s={"Timezone"} /></label>
                  <select
                    value={clockWindow.timezone}
                    onChange={e => setClockWindow(w => ({ ...w, timezone: e.target.value }))}
                    className="h-11 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
                  >
                    {COMMON_TIMEZONES.map(tz => (
                      <option key={tz.value} value={tz.value}>{tz.label}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-secondary"><T s={"Clock-in opens"} /></label>
                    <input
                      type="time"
                      value={clockWindow.clock_in_window_start}
                      onChange={e => setClockWindow(w => ({ ...w, clock_in_window_start: e.target.value }))}
                      className="h-11 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-secondary"><T s={"Clock-in closes"} /></label>
                    <input
                      type="time"
                      value={clockWindow.clock_in_window_end}
                      onChange={e => setClockWindow(w => ({ ...w, clock_in_window_end: e.target.value }))}
                      className="h-11 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-secondary"><T s={"Normal end of day"} /></label>
                    <input
                      type="time"
                      value={clockWindow.normal_clock_out_time}
                      onChange={e => setClockWindow(w => ({ ...w, normal_clock_out_time: e.target.value }))}
                      className="h-11 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-secondary"><T s={"Auto clock-out at (hard ceiling)"} /></label>
                    <input
                      type="time"
                      value={clockWindow.clock_out_deadline}
                      onChange={e => setClockWindow(w => ({ ...w, clock_out_deadline: e.target.value }))}
                      className="h-11 w-full rounded-input bg-surface-elevated border border-[var(--border)] px-4 text-sm text-primary focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand/60 transition-colors"
                    />
                  </div>
                </div>
              </>
            )}
            <div className="pt-1 flex items-center gap-3">
              <Button
                type="submit"
                variant="secondary"
                loading={clockWindowSaving}
                disabled={clockWindowLoading || clockWindowSaving}
              >
                {t('common.saveChanges')}
              </Button>
              {saveErrors.clockWindow && <span className="text-xs text-danger">{saveErrors.clockWindow}</span>}
              {clockWindowSaved && (
                <span className="text-xs text-green">✓ {t('admin.settings.settingsSaved')}</span>
              )}
            </div>
          </form>
        </Card>
      </Section>

      {/* Clock reminders: turn each one on/off (shown only when the company has them) */}
      <ReminderSettings companyId={companyId} />

      {/* Geofencing */}
      <Section title={tx("Location Restriction (Geofencing)")}>
        <Card>
          <form onSubmit={handleSaveGeofence} className="space-y-4">
            <p className="text-xs text-secondary">
              <Tr
                en={<>Optional — off by default. When on, employees can only clock <em>themselves</em> in while their phone GPS is within range of a job site you have added. Supervisors/admins clocking a team member in via the Team Clock tool are never restricted by this.</>}
                pt={<>Opcional — vem desligado. Quando ligado, os funcionários só conseguem bater o <em>próprio</em> ponto se o GPS do celular estiver perto de um local de obra cadastrado. Supervisores e admins que batem o ponto da equipe pelo Ponto da Equipe nunca são bloqueados por isso.</>}
                es={<>Opcional — viene apagado. Cuando está activo, los empleados solo pueden marcar su <em>propia</em> entrada si el GPS del teléfono está cerca de un sitio de obra agregado. Supervisores y admins que marcan al equipo con Ponto da Equipe nunca quedan limitados por esto.</>}
              />
            </p>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={geofenceEnabled}
                onChange={e => setGeofenceEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span className="text-sm text-primary"><T s={"Restrict clock-in to authorized job sites"} /></span>
            </label>
            <div className="pt-1 flex items-center gap-3">
              <Button
                type="submit"
                variant="secondary"
                loading={geofenceSaving}
                disabled={geofenceSaving}
              >
                {t('common.saveChanges')}
              </Button>
              {saveErrors.geofence && <span className="text-xs text-danger">{saveErrors.geofence}</span>}
              {geofenceSaved && (
                <span className="text-xs text-green">✓ {t('admin.settings.settingsSaved')}</span>
              )}
            </div>
          </form>
          <div className="mt-4 pt-4 border-t border-[var(--border)]">
            <Link
              href="/admin/settings/job-sites"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"
            >
              <T s={"Manage Job Sites"} />
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
              </svg>
            </Link>
            <p className="text-xs text-secondary mt-1"><T s={"Add named locations with a GPS coordinate and radius."} /></p>
          </div>
        </Card>
      </Section>

      {/* Pay System */}
      <Section title={tx("Payroll & Compensation")}>
        <Card>
          <div className="space-y-4">
            <p className="text-xs text-secondary">
              <T s={"Choose how this company pays its normal employees and workers. This sets the default for new people you add and the terminology shown across Home, Time, Pay, and Reports. Each employee/worker still has their own individual rate — this only decides whether that rate is per day or per hour by default."} />
            </p>
            {paySystemLoading ? (
              <div className="h-16 bg-surface-elevated rounded-input animate-pulse" />
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={paySystemSaving}
                  onClick={() => handleChangePaySystem('daily')}
                  className={`flex-1 py-2.5 px-3 rounded-button border text-sm font-medium transition-colors text-left disabled:opacity-50 ${
                    paySystem === 'daily'
                      ? 'bg-brand/10 border-brand text-brand'
                      : 'border-[var(--border)] text-secondary hover:text-primary'
                  }`}
                >
                  <p><T s={"Daily Pay"} /></p>
                  <p className="text-xs font-normal text-tertiary mt-0.5"><T s={"Full Day / Half Day + individual Daily Rate"} /></p>
                </button>
                <button
                  type="button"
                  disabled={paySystemSaving}
                  onClick={() => handleChangePaySystem('hourly')}
                  className={`flex-1 py-2.5 px-3 rounded-button border text-sm font-medium transition-colors text-left disabled:opacity-50 ${
                    paySystem === 'hourly'
                      ? 'bg-brand/10 border-brand text-brand'
                      : 'border-[var(--border)] text-secondary hover:text-primary'
                  }`}
                >
                  <p><T s={"Hourly Pay"} /></p>
                  <p className="text-xs font-normal text-tertiary mt-0.5"><T s={"Worked hours + individual Hourly Rate"} /></p>
                </button>
              </div>
            )}
            {paySystem == null && !paySystemLoading && (
              <p className="text-xs text-amber"><T s={"No Pay System selected yet — employee/worker forms will keep showing a per-person Daily/Hourly choice until you set one."} /></p>
            )}
            {saveErrors.paySystem && <span className="text-xs text-danger">{saveErrors.paySystem}</span>}
              {paySystemSaved && (
              <span className="text-xs text-green">✓ {t('admin.settings.settingsSaved')}</span>
            )}
            {paySystem && !conflictsLoading && paySystemConflicts.length > 0 && (
              <div className="px-3 py-2.5 rounded-button bg-amber/10 border border-amber/20">
                <p className="text-xs font-medium text-amber mb-1">
                  <Tr
                    en={<>{paySystemConflicts.length} active {paySystemConflicts.length === 1 ? 'person doesn\'t' : 'people don\'t'} match your {paySystem === 'daily' ? tx("Daily") : tx("Hourly")} Pay System</>}
                    pt={<>{paySystemConflicts.length} {paySystemConflicts.length === 1 ? 'pessoa ativa não segue' : 'pessoas ativas não seguem'} o pagamento por {paySystem === 'daily' ? 'dia' : 'hora'} da empresa</>}
                    es={<>{paySystemConflicts.length} {paySystemConflicts.length === 1 ? 'persona activa no sigue' : 'personas activas no siguen'} el pago por {paySystem === 'daily' ? 'día' : 'hora'} de la empresa</>}
                  />
                </p>
                <p className="text-xs text-secondary mb-1.5">
                  <T s={"Their rate is unchanged and their pay still calculates correctly — this is just a heads-up in case you want everyone aligned with the company setting. Nothing here was changed automatically."} />
                </p>
                <ul className="text-xs text-secondary list-disc list-inside space-y-0.5">
                  {paySystemConflicts.slice(0, 8).map((c, i) => (
                    <li key={i}>{c.name} — <Tr en={<>currently {c.mode === 'daily' ? tx("Daily") : tx("Hourly")}</>} pt={<>hoje por {c.mode === 'daily' ? 'dia' : 'hora'}</>} es={<>ahora por {c.mode === 'daily' ? 'día' : 'hora'}</>} /></li>
                  ))}
                  {paySystemConflicts.length > 8 && <li>+ {paySystemConflicts.length - 8} <Tr en="more" pt="a mais" es="más" /></li>}
                </ul>
                <Link href="/admin/employees" className="text-xs font-medium text-brand hover:underline mt-1.5 inline-block">
                  <T s={"Review in Employees →"} />
                </Link>
              </div>
            )}
          </div>
        </Card>
      </Section>

      {/* Dashboard Period */}
      <Section title={tx("Pay Period")}>
        <Card>
          <form onSubmit={handleSaveHomePeriod} className="space-y-4">
            <p className="text-xs text-secondary">
              <T s={"Your payroll cycle. It sets Payroll → Last / Current Pay Period and the period employees see on Home, Days and Pay."} />
            </p>
            {homePeriodLoading ? (
              <div className="h-11 bg-surface-elevated rounded-input animate-pulse" />
            ) : (
              <div className="flex gap-2">
                {(['weekly', 'biweekly', 'monthly'] as const).map(opt => {
                  const labels = { weekly: tx("Weekly"), biweekly: 'Bi-weekly', monthly: tx("Monthly") }
                  const sublabels = periodAnchor
                    ? { weekly: tx("Every 7 days"), biweekly: tx("Every 14 days"), monthly: tx('1st – last day') }
                    : { weekly: tx("Sun – Sat"), biweekly: tx('1–15 / 16–end'), monthly: tx('1st – last day') }
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setHomePeriodType(opt)}
                      className={`flex-1 py-2.5 px-3 rounded-button border text-sm font-medium transition-colors text-left ${
                        homePeriodType === opt
                          ? 'bg-brand/10 border-brand text-brand'
                          : 'border-[var(--border)] text-secondary hover:text-primary'
                      }`}
                    >
                      <p>{labels[opt]}</p>
                      <p className="text-xs font-normal text-tertiary mt-0.5">{sublabels[opt]}</p>
                    </button>
                  )
                })}
              </div>
            )}
            {homePeriodType !== 'monthly' && (
              <div>
                <label className="block text-xs font-medium text-secondary mb-1">
                  <T s={"First day of a pay period (optional)"} />
                </label>
                <input
                  type="date"
                  value={periodAnchor}
                  onChange={ev => setPeriodAnchor(ev.target.value)}
                  className="text-sm rounded-button border border-[var(--border)] px-2.5 py-2 bg-surface text-primary"
                />
                <p className="text-xs text-tertiary mt-1">
                  {periodAnchor
                    ? (() => {
                        const r = getPayPeriodRange({ periodType: homePeriodType, anchor: periodAnchor, lag: 0, paid: paidPeriods })
                        return `Pay period to pay now: ${toDateStr(r.start)} → ${toDateStr(r.end)}`
                      })()
                    : tx("Leave empty to use ") + (homePeriodType === 'weekly' ? tx("Sunday – Saturday weeks.") : '1st–15th and 16th–end of month.')}
                </p>
              </div>
            )}
            <p className="text-xs text-tertiary">
              <Tr
                en={<>Employees&apos; Home, Hours and Pay (and Payroll&apos;s &quot;Pay Period (to pay)&quot;) show the oldest period that has ended and hasn&apos;t been marked as paid yet. After you tap <strong><T s={"Mark as Paid"} /></strong> in Payroll, everyone moves on to the next period automatically.</>}
                pt={<>Início, Horas e Pagamento dos funcionários (e o &quot;Período a Pagar&quot; da Folha) mostram o período mais antigo que já terminou e ainda não foi marcado como pago. Depois que você toca em <strong>Marcar como pago</strong> na Folha, todos passam para o próximo período automaticamente.</>}
                es={<>Inicio, Horas y Pago de los empleados (y el &quot;Período a pagar&quot; de Nómina) muestran el período más antiguo que ya terminó y aún no se marcó como pagado. Después de tocar <strong>Marcar como pagado</strong> en Nómina, todos pasan al siguiente período automáticamente.</>}
              />
            </p>
            {homePeriodError && <p className="text-xs text-danger">{homePeriodError}</p>}
            <div className="pt-1 flex items-center gap-3">
              <Button
                type="submit"
                variant="secondary"
                loading={homePeriodSaving}
                disabled={homePeriodLoading || homePeriodSaving}
              >
                {t('common.saveChanges')}
              </Button>
              {homePeriodSaved && (
                <span className="text-xs text-green">{t('admin.settings.settingsSaved')}</span>
              )}
            </div>
          </form>
        </Card>
      </Section>

      {/* Company settings */}
      <Section title={t('admin.settings.sectionCompanySettings')}>
        <Card>
          <form onSubmit={handleSaveCompany} className="space-y-4">
            {companyLoading ? (
              <div className="space-y-3">
                <div className="h-11 bg-surface-elevated rounded-input animate-pulse" />
                <div className="h-11 bg-surface-elevated rounded-input animate-pulse" />
              </div>
            ) : (
              <>
                <Input
                  label={t('admin.settings.companyName')}
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  required
                />
                <Input
                  label={t('admin.settings.defaultHourlyRate')}
                  type="number"
                  min="0"
                  step="0.01"
                  value={defaultHourlyRate}
                  onChange={e => setDefaultHourlyRate(e.target.value)}
                />
              </>
            )}
            <div className="pt-1 flex items-center gap-3">
              <Button
                type="submit"
                variant="secondary"
                loading={companySaving}
                disabled={companyLoading || companySaving}
              >
                {t('admin.settings.saveChanges')}
              </Button>
              {saveErrors.company && <span className="text-xs text-danger">{saveErrors.company}</span>}
              {companySaved && (
                <span className="text-xs text-green">{t('admin.settings.settingsSaved')}</span>
              )}
            </div>
          </form>
        </Card>
      </Section>
    </div>
  )
}
