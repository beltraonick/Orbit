'use client'

import { writeFailed } from '@/lib/write-feedback'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { updateProfile, changeMyPassword, deleteMyAccount, changeMyEmail, setMyLanguage } from '@/app/actions/profile'
import { closeMyCompany } from '@/app/actions/company-close'
import { clearRememberToken, getRememberToken, saveRememberToken } from '@/lib/auth/remember'
import { getSavedAccounts, saveAccount } from '@/lib/auth/saved-accounts'
import { Avatar } from '@/components/ui/Avatar'
import { Badge } from '@/components/ui/Badge'
import { PLANS, type BillingInterval, type PlanKey } from '@/lib/plans'
import { useSalesChannel } from '@/lib/use-native-app'
import { AvatarCropper } from '@/components/AvatarCropper'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import { useTx } from '@/lib/i18n/literal'
import type { Language } from '@/lib/auth/types'
import { openBugReport } from '@/components/BugReporter'
import { pushState, turnPushOn, turnPushOff, type PushState } from '@/lib/push-client'

interface Profile {
  id: string
  full_name: string
  email: string
  phone: string | null
  avatar_url: string | null
  language: Language
  email_notifications: boolean
  role: string
}

export interface ProfilePlan {
  planKey: PlanKey
  interval: BillingInterval | null
  pastDue: boolean
}

// ── iOS-style building blocks ────────────────────────────────────────────────
function Group({ title, footer, children }: { title?: string; footer?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      {title && <p className="px-4 mb-1.5 text-[12px] font-medium uppercase tracking-wide text-tertiary">{title}</p>}
      <div className="rounded-2xl bg-surface border border-[var(--border)] overflow-hidden divide-y divide-[var(--border)]">{children}</div>
      {footer && <p className="px-4 mt-1.5 text-[12px] text-tertiary leading-snug">{footer}</p>}
    </section>
  )
}

function Row({ label, children, onClick, danger }: { label: string; children?: React.ReactNode; onClick?: () => void; danger?: boolean }) {
  const inner = (
    <>
      <span className={['text-[15px] flex-shrink-0', danger ? 'text-danger font-medium' : 'text-primary'].join(' ')}>{label}</span>
      <span className="flex-1 min-w-0 flex items-center justify-end gap-2 text-[15px] text-secondary">{children}</span>
      {onClick && (
        <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-tertiary flex-shrink-0"><path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" /></svg>
      )}
    </>
  )
  return onClick ? (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-4 min-h-[50px] text-left active:bg-surface-elevated transition-colors">{inner}</button>
  ) : (
    <div className="flex items-center gap-3 px-4 min-h-[50px]">{inner}</div>
  )
}

function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button" role="switch" aria-checked={checked} disabled={disabled}
      onClick={() => onChange(!checked)}
      className={['relative w-[51px] h-[31px] rounded-full transition-colors flex-shrink-0 disabled:opacity-50', checked ? 'bg-green' : 'bg-[var(--border-strong,#d1d1d6)]'].join(' ')}
    >
      <span className={['absolute top-[2px] w-[27px] h-[27px] rounded-full bg-white shadow transition-all', checked ? 'left-[22px]' : 'left-[2px]'].join(' ')} />
    </button>
  )
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md bg-surface rounded-t-3xl sm:rounded-3xl p-5 pb-8 space-y-4 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex justify-center -mt-2 sm:hidden"><div className="w-10 h-1 rounded-full bg-[var(--border)]" /></div>
        <p className="text-[17px] font-semibold text-primary text-center">{title}</p>
        {children}
      </div>
    </div>
  )
}

const inputCls = 'w-full h-12 rounded-xl bg-surface-elevated border border-[var(--border)] px-4 text-[15px] text-primary placeholder:text-tertiary focus:outline-none focus:ring-2 focus:ring-brand/40'

// ── Page ─────────────────────────────────────────────────────────────────────
export function ProfileForm({ initialProfile, plan = null }: { initialProfile: Profile; plan?: ProfilePlan | null }) {
  const router = useRouter()
  const channel = useSalesChannel()
  const { t, locale } = useTranslation()
  const tx = useTx()
  const [form, setForm] = useState({
    full_name: initialProfile.full_name,
    phone: initialProfile.phone ?? '',
    language: initialProfile.language,
    email_notifications: initialProfile.email_notifications,
  })
  const [email, setEmail] = useState(initialProfile.email)
  const [avatarUrl, setAvatarUrl] = useState(initialProfile.avatar_url)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const [sheet, setSheet] = useState<null | 'info' | 'email' | 'password' | 'delete' | 'company'>(null)
  const [langBusy, setLangBusy] = useState(false)
  const [push, setPush] = useState<PushState | 'busy'>('off')

  useEffect(() => { pushState().then(setPush) }, [])

  async function save(next = form, avatar = avatarUrl) {
    setError(''); setSaving(true)
    // Language is changed by its own picker; send the current one.
    const result = await updateProfile({ ...next, language: locale as Language, avatar_url: avatar })
    setSaving(false)
    if (result.error) { setError(result.error); return }
    router.refresh()
  }

  async function uploadCropped(blob: Blob) {
    setCropFile(null)
    setUploadingAvatar(true)
    const supabase = createClient()
    const path = `avatars/${initialProfile.id}/${Date.now()}.jpg`
    const { error: uploadErr } = await supabase.storage.from('project-photos').upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
    if (!uploadErr) {
      const { data } = supabase.storage.from('project-photos').getPublicUrl(path)
      setAvatarUrl(data.publicUrl)
      await save(form, data.publicUrl) // the photo is saved right away
    } else writeFailed(uploadErr, 'upload your photo')
    setUploadingAvatar(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function togglePush(on: boolean) {
    setPush('busy')
    setPush(on ? await turnPushOn().catch(() => 'off' as PushState) : await turnPushOff())
  }

  const roleLabel = initialProfile.role === 'admin' ? tx('Company admin') : initialProfile.role === 'employee' ? tx('Employee') : initialProfile.role === 'client' ? tx('Client') : tx('Platform owner')

  return (
    <div className="pb-10">
      {/* Photo + name */}
      <div className="flex flex-col items-center text-center pt-8 pb-7">
        <button type="button" onClick={() => fileRef.current?.click()} className="relative active:scale-95 transition" aria-label={avatarUrl ? t('profile.changePhoto') : t('profile.uploadPhoto')}>
          <div className={uploadingAvatar ? 'opacity-50' : ''}><Avatar src={avatarUrl} name={form.full_name} size="xl" className="!w-24 !h-24 !text-2xl" /></div>
          <span className="absolute -bottom-0.5 -right-0.5 w-8 h-8 rounded-full bg-brand text-white flex items-center justify-center border-[3px] border-[var(--background)]">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-4 h-4"><path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.3l1.4-2h7.6l1.4 2h2.3A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-9Z" /><circle cx="12" cy="13" r="3.5" /></svg>
          </span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) setCropFile(f) }} />
        <p className="mt-3 text-2xl font-bold tracking-tight name-gradient">{form.full_name || '—'}</p>
        <p className="text-sm text-secondary">{email}</p>
        <span className="mt-2 text-[11px] font-medium px-2.5 py-1 rounded-full bg-surface-elevated text-secondary border border-[var(--border)]">{roleLabel}</span>
      </div>

      {cropFile && <AvatarCropper file={cropFile} onCancel={() => { setCropFile(null); if (fileRef.current) fileRef.current.value = '' }} onDone={uploadCropped} />}

      {/* App versions without in-app purchase never show plans (App Store 3.1.1). */}
      {plan && (channel === 'web' || channel === 'apple') && (
        <Group title={t('admin.billing.title')}>
          <Row label={PLANS[plan.planKey].name} onClick={() => router.push('/admin/settings#plan')}>
            {plan.interval && <span>{t(`admin.billing.${plan.interval === 'year' ? 'annual' : 'monthly'}`)}</span>}
            <Badge variant={plan.pastDue ? 'amber' : 'green'}>{t(`admin.billing.${plan.pastDue ? 'statusPastDue' : 'statusActive'}`)}</Badge>
          </Row>
        </Group>
      )}

      <Group title={tx('Personal information')}>
        <button type="button" onClick={() => setSheet('info')} className="w-full flex items-center gap-3 px-4 py-3 text-left active:bg-surface-elevated transition-colors">
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-medium text-primary truncate">{form.full_name}</span>
            <span className="block text-[13px] text-secondary truncate">{form.phone || tx('Add phone')}</span>
          </span>
          <span className="text-[15px] text-brand font-medium">{tx('Edit')}</span>
        </button>
        <Row label={t('profile.email')} onClick={() => setSheet('email')}>
          <span className="truncate">{email}</span>
        </Row>
      </Group>

      <Group title={tx('Language')}>
        <Row label={t('profile.appLanguage')}>
          <select
            value={locale}
            disabled={langBusy}
            onChange={async e => { setLangBusy(true); const r = await setMyLanguage(e.target.value as Language); if (r.token) { try { const old = getRememberToken(); if (old) saveRememberToken(r.token) } catch { /* ignore */ } } router.refresh(); setLangBusy(false) }}
            className="bg-transparent text-right text-[15px] text-secondary focus:outline-none appearance-none pr-1"
          >
            <option value="en">English</option>
            <option value="pt">Português</option>
            <option value="es">Español</option>
          </select>
        </Row>
      </Group>

      <Group
        title={t('profile.notifications')}
        footer={push === 'unsupported' ? tx('Phone notifications: on iPhone, open Orbit in Safari › Share › Add to Home Screen and turn them on from there. In the App Store app they come with the next version.') : push === 'denied' ? tx('Notifications are blocked for this app. Allow them in the device Settings.') : undefined}
      >
        <Row label={tx('Phone notifications')}>
          <Switch checked={push === 'on'} disabled={push === 'unsupported' || push === 'denied' || push === 'busy'} onChange={togglePush} />
        </Row>
        <Row label={t('profile.emailNotifications')}>
          <Switch checked={form.email_notifications} onChange={v => { const next = { ...form, email_notifications: v }; setForm(next); save(next) }} />
        </Row>
      </Group>

      <Group title={tx('Security')}>
        <Row label={t('profile.changePassword')} onClick={() => setSheet('password')} />
      </Group>

      <Group title={tx('Help')}>
        <Row label={t('common.report.button')} onClick={openBugReport} />
      </Group>

      {initialProfile.role !== 'owner' && (
        <Group footer={t('profile.deleteAccountDesc')}>
          <Row label={t('profile.deleteAccount')} onClick={() => setSheet('delete')} danger />
          {initialProfile.role === 'admin' && <Row label={tx('Close company account')} onClick={() => setSheet('company')} danger />}
        </Group>
      )}

      {sheet === 'info' && (
        <Sheet title={tx('Edit profile')} onClose={() => setSheet(null)}>
          <input className={inputCls} value={form.full_name} onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} placeholder={t('profile.fullName')} autoComplete="name" />
          <input className={inputCls} type="tel" inputMode="tel" value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder={t('profile.phone')} autoComplete="tel" />
          {error && <p className="text-sm text-danger">{error}</p>}
          <button type="button" disabled={saving || !form.full_name.trim()} onClick={async () => { await save(); setSheet(null) }} className="w-full h-12 rounded-2xl bg-brand text-white font-semibold disabled:opacity-60">{saving ? '…' : tx('Save')}</button>
        </Sheet>
      )}
      {sheet === 'email' && <EmailSheet current={email} onClose={() => setSheet(null)} onDone={e => { setEmail(e); setSheet(null); router.refresh() }} />}
      {sheet === 'password' && <PasswordSheet onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <DeleteSheet isAdmin={initialProfile.role === 'admin'} onClose={() => setSheet(null)} />}
      {sheet === 'company' && <CloseCompanySheet onClose={() => setSheet(null)} />}
    </div>
  )
}

function EmailSheet({ current, onClose, onDone }: { current: string; onClose: () => void; onDone: (email: string) => void }) {
  const tx = useTx()
  const { t } = useTranslation()
  const [email, setEmail] = useState(current)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    const r = await changeMyEmail(email, pw)
    setBusy(false)
    if (r.error) {
      setErr(r.error === 'wrongPassword' ? t('profile.deleteAccountWrongPassword') : r.error === 'emailTaken' ? tx('This email is already used by another account.') : r.error === 'invalidEmail' ? tx('Type a valid email.') : t('profile.deleteAccountFailed'))
      return
    }
    if (r.token) {
      try {
        const old = getRememberToken()
        if (old) {
          saveRememberToken(r.token)
          const mine = getSavedAccounts().find(a => a.token === old)
          if (mine) saveAccount({ email: email.trim().toLowerCase(), name: mine.name, role: mine.role, token: r.token })
        }
      } catch { /* ignore */ }
    }
    onDone(email.trim().toLowerCase())
  }
  return (
    <Sheet title={tx('Change email')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <input className={inputCls} type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder={tx('New email')} required />
        <input className={inputCls} type="password" autoComplete="current-password" value={pw} onChange={e => setPw(e.target.value)} placeholder={t('profile.currentPassword')} required />
        <p className="text-[12px] text-tertiary">{tx('You will sign in with the new email from now on.')}</p>
        {err && <p className="text-sm text-danger">{err}</p>}
        <button type="submit" disabled={busy} className="w-full h-12 rounded-2xl bg-brand text-white font-semibold disabled:opacity-60">{busy ? '…' : tx('Save')}</button>
      </form>
    </Sheet>
  )
}

function PasswordSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm_password: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    const r = await changeMyPassword(pw)
    setBusy(false)
    if (r.error) { setErr(r.error); return }
    setOk(true)
    setTimeout(onClose, 1200)
  }
  return (
    <Sheet title={t('profile.changePassword')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <input className={inputCls} type="password" autoComplete="current-password" placeholder={t('profile.currentPassword')} value={pw.current_password} onChange={e => setPw(f => ({ ...f, current_password: e.target.value }))} required />
        <input className={inputCls} type="password" autoComplete="new-password" placeholder={t('profile.newPassword')} value={pw.new_password} onChange={e => setPw(f => ({ ...f, new_password: e.target.value }))} required />
        <input className={inputCls} type="password" autoComplete="new-password" placeholder={t('profile.confirmNewPassword')} value={pw.confirm_password} onChange={e => setPw(f => ({ ...f, confirm_password: e.target.value }))} required />
        <p className="text-[12px] text-tertiary">{t('profile.newPasswordHint')}</p>
        {err && <p className="text-sm text-danger">{err}</p>}
        <button type="submit" disabled={busy || ok} className="w-full h-12 rounded-2xl bg-brand text-white font-semibold disabled:opacity-60">{ok ? '✓ ' + t('profile.passwordChanged') : busy ? '…' : t('profile.changePassword')}</button>
      </form>
    </Sheet>
  )
}

function DeleteSheet({ isAdmin, onClose }: { isAdmin: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const tx = useTx()
  const [word, setWord] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    const r = await deleteMyAccount(password)
    if (r.error) { setErr(r.error === 'wrongPassword' ? t('profile.deleteAccountWrongPassword') : t('profile.deleteAccountFailed')); setBusy(false); return }
    clearRememberToken()
    window.location.href = '/login'
  }
  return (
    <Sheet title={t('profile.deleteAccount')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-secondary">{t('profile.deleteAccountDesc')}</p>
        {isAdmin && <p className="text-sm text-danger">{t('profile.deleteAccountAdminWarning')}</p>}
        <p className="text-sm text-primary">{tx('To confirm, type DELETE below.')}</p>
        <input className={inputCls} value={word} onChange={e => setWord(e.target.value)} placeholder="DELETE" autoCapitalize="characters" autoCorrect="off" />
        <input className={inputCls} type="password" autoComplete="current-password" placeholder={t('profile.deleteAccountConfirmPassword')} value={password} onChange={e => setPassword(e.target.value)} required />
        {err && <p className="text-sm text-danger">{err}</p>}
        <button type="submit" disabled={busy || word.trim().toUpperCase() !== 'DELETE'} className="w-full h-12 rounded-2xl bg-danger text-white font-semibold disabled:opacity-40">{busy ? '…' : t('profile.deleteAccountConfirm')}</button>
        <button type="button" onClick={onClose} className="w-full h-11 text-[15px] text-secondary">{t('profile.deleteAccountCancel')}</button>
      </form>
    </Sheet>
  )
}

function CloseCompanySheet({ onClose }: { onClose: () => void }) {
  const tx = useTx()
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setErr('')
    const r = await closeMyCompany(password, name)
    if (r.error) {
      setErr(r.error === 'wrongPassword' ? t('profile.deleteAccountWrongPassword') : r.error === 'wrongName' ? tx('Type the company name exactly as it is.') : t('profile.deleteAccountFailed'))
      setBusy(false)
      return
    }
    clearRememberToken()
    window.location.href = '/login'
  }
  return (
    <Sheet title={tx('Close company account')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-secondary">{tx('Everyone in the company loses access. No record is erased: hours, pay, projects and photos stay saved, and Orbit Constructions support can reopen the account.')}</p>
        <input className={inputCls} value={name} onChange={e => setName(e.target.value)} placeholder={tx('Company name')} required />
        <input className={inputCls} type="password" autoComplete="current-password" placeholder={t('profile.deleteAccountConfirmPassword')} value={password} onChange={e => setPassword(e.target.value)} required />
        {err && <p className="text-sm text-danger">{err}</p>}
        <button type="submit" disabled={busy} className="w-full h-12 rounded-2xl bg-danger text-white font-semibold disabled:opacity-60">{busy ? '…' : tx('Close company account')}</button>
        <button type="button" onClick={onClose} className="w-full h-11 text-[15px] text-secondary">{t('profile.deleteAccountCancel')}</button>
      </form>
    </Sheet>
  )
}
