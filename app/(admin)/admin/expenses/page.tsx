'use client'

import { confirmDelete } from '@/lib/confirm'
import { usePersistentState, oneOf } from '@/lib/use-persistent-state'
import { T, useTx } from '@/lib/i18n/literal'
import { SkeletonRows } from '@/components/ui/Skeleton'
import { actionFailed } from '@/lib/write-feedback'
import { useState, useEffect, useCallback } from 'react'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Badge } from '@/components/ui/Badge'
import { useTranslation } from '@/lib/i18n/LocaleContext'
import {
  getExpenses,
  getExpenseCategories,
  createExpense,
  updateExpense,
  adminDeleteExpense,
  submitExpense,
  approveExpense,
  rejectExpense,
  createReceipt,
} from '@/app/actions/expenseActions'
import { createClient } from '@/lib/supabase/client'
import { useCompanyId } from '@/lib/company-context'
import { ReceiptScanner } from '@/components/ReceiptScanner'
import { PhotoLightbox } from '@/components/ui/PhotoLightbox'

const RECEIPT_BUCKET = 'receipts'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Category { id: string; name: string; color: string | null }
interface Project { id: string; name: string }
interface Employee { id: string; full_name: string }
interface Expense {
  id: string
  description: string
  amount: number
  expense_date: string
  expense_type: 'company' | 'reimbursement'
  approval_status: string
  category: Category | null
  project: { id: string; name: string } | null
  submitted_by: { id: string; full_name: string } | null
  receipt: { id: string; file_url: string; merchant_name: string | null; last_four_digits: string | null } | null
  reviewer_notes: string | null
  created_at: string
}

type Filter = 'all' | 'pending' | 'approved' | 'rejected'

const BLANK_FORM = {
  description: '',
  amount: '',
  expense_date: new Date().toISOString().slice(0, 10),
  expense_type: 'reimbursement' as 'company' | 'reimbursement',
  category_id: '',
  project_id: '',
  for_profile_id: '',
}

const fmt$ = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })

function statusBadge(status: string) {
  if (status === 'approved') return <Badge variant="green"><T s={"Approved"} /></Badge>
  if (status === 'rejected') return <Badge variant="red"><T s={"Rejected"} /></Badge>
  if (status === 'needs_review') return <Badge variant="amber"><T s={"Needs Review"} /></Badge>
  if (status === 'submitted') return <Badge variant="blue"><T s={"Submitted"} /></Badge>
  if (status === 'paid') return <Badge variant="green"><T s={"Paid"} /></Badge>
  if (status === 'draft') return <Badge variant="default"><T s={"Draft"} /></Badge>
  return <Badge variant="default">{status || 'Unknown'}</Badge>
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function ExpensesPage() {
  const tx = useTx()
  const { t } = useTranslation()
  const companyId = useCompanyId()
  const e = (k: string) => t(`admin.expenses.${k}`)

  const [expenses, setExpenses] = useState<Expense[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [filter, setFilter] = usePersistentState<Filter>('expenses.filter', 'all', oneOf(['all', 'pending', 'approved', 'rejected'] as const))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showModal, setShowModal] = useState(false)
  const [viewingReceiptUrl, setViewingReceiptUrl] = useState<string | null>(null)
  const [editing, setEditing] = useState<Expense | null>(null)
  const [reviewingId, setReviewingId] = useState<string | null>(null)
  const [reviewNotes, setReviewNotes] = useState('')
  const [form, setForm] = useState({ ...BLANK_FORM })
  const [err, setErr] = useState('')
  const [uploading, setUploading] = useState(false)
  const [receiptId, setReceiptId] = useState<string | null>(null)
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null)
  const [showScanner, setShowScanner] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const res = await getExpenses(filter === 'all' ? undefined : filter)
    if (res.ok) setExpenses((res.expenses ?? []) as unknown as Expense[])
    setLoading(false)
  }, [filter])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    getExpenseCategories().then(r => { if (r.ok) setCategories((r.categories ?? []) as Category[]) })

    if (!companyId) return
    const supabase = createClient()
    supabase
      .from('projects')
      .select('id, name')
      .eq('company_id', companyId)
      .order('name')
      .then(({ data }) => setProjects(data ?? []))
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('company_id', companyId)
      .eq('status', 'active')
      .order('full_name')
      .then(({ data }) => setEmployees(data ?? []))
  }, [companyId])

  function openAdd() {
    setEditing(null)
    setForm({ ...BLANK_FORM })
    setErr('')
    setReceiptId(null)
    setReceiptPreviewUrl(null)
    setShowModal(true)
  }

  function openEdit(exp: Expense) {
    setEditing(exp)
    setForm({
      description: exp.description,
      amount: String(exp.amount),
      expense_date: exp.expense_date,
      expense_type: exp.expense_type,
      category_id: exp.category?.id ?? '',
      project_id: exp.project?.id ?? '',
      for_profile_id: exp.submitted_by?.id ?? '',
    })
    setErr('')
    setReceiptId(exp.receipt?.id ?? null)
    setReceiptPreviewUrl(exp.receipt?.file_url ?? null)
    setShowModal(true)
  }

  async function handleSave() {
    if (!form.description.trim()) return setErr('Description required')
    const amt = parseFloat(form.amount)
    if (!amt || amt <= 0) return setErr('Valid amount required')

    setSaving(true)
    setErr('')
    const payload = {
      description: form.description,
      amount: amt,
      expense_date: form.expense_date,
      expense_type: form.expense_type,
      category_id: form.category_id || undefined,
      project_id: form.project_id || undefined,
      receipt_id: receiptId ?? undefined,
      for_profile_id: form.for_profile_id || undefined,
    }

    const res = editing
      ? await updateExpense(editing.id, payload)
      : await createExpense(payload)

    if (res.error) { setErr(res.error); setSaving(false); return }
    setSaving(false)
    setShowModal(false)
    load()
  }

  async function handleScanCapture(base64: string, mediaType: string) {
    setShowScanner(false)
    setUploading(true)
    setReceiptId(null)
    setReceiptPreviewUrl(null)

    if (!companyId) {
      setUploading(false)
      setErr('Company not found. Please refresh and try again.')
      return
    }

    try {
      const bytes = atob(base64)
      const ab = new ArrayBuffer(bytes.length)
      const ia = new Uint8Array(ab)
      for (let i = 0; i < bytes.length; i++) ia[i] = bytes.charCodeAt(i)
      const blob = new Blob([ab], { type: mediaType })
      const path = `${companyId}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
      const supabase = createClient()

      const { error: uploadErr } = await supabase.storage.from(RECEIPT_BUCKET).upload(path, blob)
      if (uploadErr) {
        setErr(`Image upload failed: ${uploadErr.message}`)
        setUploading(false)
        return
      }

      const { data: urlData } = supabase.storage.from(RECEIPT_BUCKET).getPublicUrl(path)
      const receiptRes = await createReceipt({ file_path: path, file_url: urlData.publicUrl })
      if (receiptRes.ok && receiptRes.id) {
        setReceiptId(receiptRes.id)
        setReceiptPreviewUrl(urlData.publicUrl)
      } else if (receiptRes.error) {
        setErr(`Could not save receipt: ${receiptRes.error}`)
        setUploading(false)
        return
      }
    } catch (e) {
      setErr(`Unexpected error: ${e instanceof Error ? e.message : 'Unknown error'}`)
      setUploading(false)
      return
    }

    setUploading(false)
    setEditing(null)
    setForm({ ...BLANK_FORM })
    setErr('')
    setShowModal(true)
  }

  async function handleDelete(id: string) {
    if (!(await confirmDelete(tx("Delete this expense?")))) return
    const res = await adminDeleteExpense(id)
    if (res && 'error' in res && res.error) { alert(res.error); return }
    load()
  }

  async function handleSubmit(id: string) {
    actionFailed(await submitExpense(id))
    load()
  }

  async function handleApprove(id: string) {
    actionFailed(await approveExpense(id, reviewNotes || undefined))
    setReviewingId(null)
    setReviewNotes('')
    load()
  }

  async function handleReject(id: string) {
    actionFailed(await rejectExpense(id, reviewNotes || undefined))
    setReviewingId(null)
    setReviewNotes('')
    load()
  }

  // ─── Summary stats ─────────────────────────────────────────────────────────
  const total = expenses.reduce((s, e) => s + e.amount, 0)
  const pending = expenses.filter(e => ['submitted', 'needs_review'].includes(e.approval_status)).reduce((s, e) => s + e.amount, 0)
  const approved = expenses.filter(e => e.approval_status === 'approved').reduce((s, e) => s + e.amount, 0)

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: e('filterAll') },
    { key: 'pending', label: e('filterPending') },
    { key: 'approved', label: e('filterApproved') },
    { key: 'rejected', label: e('filterRejected') },
  ]

  return (
    <div className="p-4 md:p-6 space-y-4 pb-24">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{e('title')}</h1>
          <p className="text-sm text-gray-500 mt-0.5">{e('subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={() => setShowScanner(true)}
            className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-sm font-semibold transition-all border active:scale-[.98] whitespace-nowrap"
            style={uploading
              ? { backgroundColor: '#f3f4f6', color: '#9ca3af', borderColor: '#e5e7eb', cursor: 'not-allowed' }
              : { backgroundColor: '#3b82f6', color: '#ffffff', borderColor: '#3b82f6', cursor: 'pointer', boxShadow: '0 1px 3px rgba(0,0,0,0.12)' }
            }
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
              <circle cx="12" cy="13" r="4"/>
            </svg>
            {uploading ? tx("Uploading…") : tx("Scan")}
          </button>
          <Button onClick={openAdd} className="whitespace-nowrap">{e('addExpense')}</Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-3 text-center">
          <div className="text-xs text-gray-500">{e('summaryTotal')}</div>
          <div className="text-lg font-bold mt-1">{fmt$(total)}</div>
        </Card>
        <Card className="p-3 text-center">
          <div className="text-xs text-gray-500">{e('summaryPending')}</div>
          <div className="text-lg font-bold mt-1 text-amber">{fmt$(pending)}</div>
        </Card>
        <Card className="p-3 text-center">
          <div className="text-xs text-gray-500">{e('summaryApproved')}</div>
          <div className="text-lg font-bold mt-1 text-green">{fmt$(approved)}</div>
        </Card>
      </div>

      {/* Filter chips */}
      <div className="flex gap-2 flex-wrap">
        {filters.map(f => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
              filter === f.key
                ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* List */}
      {loading ? (
        <div className="rounded-card bg-surface border border-[var(--border)]"><SkeletonRows /></div>
      ) : expenses.length === 0 ? (
        <p className="text-gray-400 text-sm py-8 text-center">{filter === 'all' ? e('noExpenses') : e('noExpensesFiltered')}</p>
      ) : (
        <div className="space-y-3">
          {expenses.map(exp => (
            <Card key={exp.id} className="p-4">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium truncate">{exp.description}</span>
                    {statusBadge(exp.approval_status)}
                    <Badge variant="default">{exp.expense_type === 'company' ? e('typeCompany') : e('typeReimbursement')}</Badge>
                  </div>
                  <div className="text-sm text-gray-500 mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                    <span>{e('date')}: {exp.expense_date}</span>
                    {exp.submitted_by && <span>{e('submittedBy')}: {exp.submitted_by.full_name}</span>}
                    {exp.category && <span>{exp.category.name}</span>}
                    {exp.project && <span>{exp.project.name}</span>}
                  </div>
                  {exp.reviewer_notes && (
                    <p className="text-xs text-gray-400 mt-1 italic">{exp.reviewer_notes}</p>
                  )}
                  {exp.receipt?.file_url && (
                    <button
                      type="button"
                      onClick={() => setViewingReceiptUrl(exp.receipt!.file_url)}
                      className="text-xs text-blue hover:opacity-80 mt-1 inline-block"
                    >
                      View receipt{exp.receipt.last_four_digits ? ` · Card •••• ${exp.receipt.last_four_digits}` : ''}
                    </button>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className="font-bold text-lg">{fmt$(exp.amount)}</div>
                  <div className="flex gap-1 mt-2 flex-wrap justify-end">
                    {exp.approval_status === 'draft' && (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => openEdit(exp)}>{e('editExpense')}</Button>
                        <Button size="sm" variant="ghost" onClick={() => handleSubmit(exp.id)}>{e('submitForReview')}</Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(exp.id)} aria-label={tx("Delete expense")} title={tx("Delete expense")}>
                      <T s={"Delete"} />
                    </Button>
                    {['submitted', 'needs_review'].includes(exp.approval_status) && (
                      <>
                        {reviewingId === exp.id ? (
                          <div className="flex flex-col gap-1 w-48">
                            <Input
                              value={reviewNotes}
                              onChange={e => setReviewNotes(e.target.value)}
                              placeholder={e('notesPlaceholder')}
                            />
                            <div className="flex gap-1">
                              <Button size="sm" onClick={() => handleApprove(exp.id)}>{e('approve')}</Button>
                              <Button size="sm" variant="ghost" onClick={() => handleReject(exp.id)}>{e('reject')}</Button>
                              <Button size="sm" variant="ghost" onClick={() => setReviewingId(null)}>✕</Button>
                            </div>
                          </div>
                        ) : (
                          <Button size="sm" onClick={() => { setReviewingId(exp.id); setReviewNotes('') }}><T s={"Review"} /></Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-3 sm:p-6">
          <Card padding="none" className="w-full max-w-md overflow-hidden max-h-[92vh] rounded-3xl flex flex-col">
            {/* Modal header */}
            <div className="flex items-center justify-between px-5 pt-5 pb-1">
              <h2 className="font-semibold text-[17px] tracking-tight">{editing ? e('editExpense') : e('addExpenseTitle')}</h2>
              <button
                onClick={() => setShowModal(false)}
                className="w-7 h-7 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors text-sm"
              >✕</button>
            </div>

            <div className="px-5 pb-5 space-y-3 mt-3 overflow-y-auto">
              {/* Receipt preview or attach button */}
              {receiptPreviewUrl ? (
                <div className="rounded-xl overflow-hidden border border-gray-100 dark:border-gray-800">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={receiptPreviewUrl} alt="Receipt" className="w-full object-cover max-h-40" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => { setShowModal(false); setShowScanner(true) }}
                  className="flex items-center justify-center gap-2 w-full py-3 rounded-xl border-2 border-dashed border-gray-200 dark:border-gray-700 text-sm text-gray-400 hover:border-blue/60 hover:text-blue transition-colors"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                    <circle cx="12" cy="13" r="4"/>
                  </svg>
                  <T s={"Attach a receipt photo"} />
                </button>
              )}

              <Input
                label={e('description')}
                value={form.description}
                onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                placeholder={e('descriptionPlaceholder')}
              />

              <Input
                label={e('amount')}
                type="number"
                value={form.amount}
                onChange={ev => setForm(f => ({ ...f, amount: ev.target.value }))}
                placeholder="0.00"
              />
              <Input
                label={e('date')}
                type="date"
                value={form.expense_date}
                onChange={ev => setForm(f => ({ ...f, expense_date: ev.target.value }))}
              />

              {/* Expense type — segmented control */}
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{e('expenseType')}</label>
                <div className="flex rounded-xl bg-gray-100 dark:bg-gray-800 p-1 gap-1">
                  {(['reimbursement', 'company'] as const).map(type => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setForm(f => ({ ...f, expense_type: type }))}
                      className={`flex-1 py-1.5 rounded-lg text-sm font-medium transition-all ${
                        form.expense_type === type
                          ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
                          : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'
                      }`}
                    >
                      {type === 'company' ? e('typeCompany') : e('typeReimbursement')}
                    </button>
                  ))}
                </div>
              </div>

              {form.expense_type === 'reimbursement' && employees.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300"><T s={"Employee"} /></label>
                  <select
                    value={form.for_profile_id}
                    onChange={ev => setForm(f => ({ ...f, for_profile_id: ev.target.value }))}
                    className="w-full border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                  >
                    <option value="">{tx("— Select employee —")}</option>
                    {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.full_name}</option>)}
                  </select>
                </div>
              )}

              {categories.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{e('category')}</label>
                  <select
                    value={form.category_id}
                    onChange={ev => setForm(f => ({ ...f, category_id: ev.target.value }))}
                    className="w-full border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                  >
                    <option value="">{tx("— Select —")}</option>
                    {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              )}

              {projects.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{e('project')}</label>
                  <select
                    value={form.project_id}
                    onChange={ev => setForm(f => ({ ...f, project_id: ev.target.value }))}
                    className="w-full border border-gray-200 dark:border-gray-700 rounded-xl px-3 py-2.5 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100"
                  >
                    <option value="">{tx("— None —")}</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </div>
              )}

              {err && <p className="text-red-500 text-sm">{err}</p>}

              <div className="flex gap-2 pt-1">
                <Button onClick={handleSave} disabled={saving} className="flex-1">
                  {saving ? tx("Saving…") : editing ? t('common.saveChanges') : e('saveDraft')}
                </Button>
                <Button variant="ghost" onClick={() => setShowModal(false)} className="flex-1">{t('common.cancel')}</Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {showScanner && (
        <ReceiptScanner
          onCapture={handleScanCapture}
          onClose={() => setShowScanner(false)}
        />
      )}

      {viewingReceiptUrl && (
        <PhotoLightbox
          photos={[{ url: viewingReceiptUrl }]}
          onClose={() => setViewingReceiptUrl(null)}
        />
      )}
    </div>
  )
}
