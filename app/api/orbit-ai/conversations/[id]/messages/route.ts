import { getCurrentUser } from '@/lib/auth/session'
import { createClient } from '@/lib/supabase/server'
import { buildCompanyContext, buildSystemPrompt, chatWithTools, AI_UNAVAILABLE_MESSAGE } from '@/lib/orbit-ai'
import { ORBIT_AI_TOOLS, READ_TOOL_NAMES, executeReadTool, buildActionSummary } from '@/lib/orbit-ai-tools'
import { wantsProjectBuilder, wantsNewProject } from '@/lib/ai-intent'
import { featureLockedResponse } from '@/lib/billing'

async function loadConversation(companyId: string, conversationId: string) {
  const supabase = createClient()
  const { data } = await supabase
    .from('ai_conversations')
    .select('id, title')
    .eq('id', conversationId)
    .eq('company_id', companyId)
    .maybeSingle()
  return data
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const user = getCurrentUser()
  if (!user || user.role !== 'admin') {
    return new Response('Unauthorized', { status: 401 })
  }

  const conversation = await loadConversation(user.company_id as string, params.id)
  if (!conversation) return new Response('Not found', { status: 404 })

  const supabase = createClient()
  const { data, error } = await supabase
    .from('ai_messages')
    .select('id, role, content, action, created_at')
    .eq('conversation_id', params.id)
    .order('created_at', { ascending: true })

  if (error) return Response.json({ error: error.message }, { status: 500 })
  return Response.json({ messages: data ?? [] })
}

const MAX_TOOL_ROUNDS = 4

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const user = getCurrentUser()
  if (!user || user.role !== 'admin') {
    return new Response('Unauthorized', { status: 401 })
  }

  const companyId = user.company_id as string
  const conversation = await loadConversation(companyId, params.id)
  if (!conversation) return new Response('Not found', { status: 404 })

  const locked = await featureLockedResponse(createClient(), companyId, 'ai')
  if (locked) return locked

  if (!process.env.GROQ_API_KEY) {
    return new Response(
      AI_UNAVAILABLE_MESSAGE,
      { status: 200 }
    )
  }

  const body: { content?: string } = await req.json().catch(() => ({}))
  const content = (body.content ?? '').slice(0, 4000)
  if (!content.trim()) return new Response('Message is required.', { status: 400 })

  const supabase = createClient()

  // Abuse/cost guard: at most 80 questions per company per hour.
  try {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    const { count } = await supabase
      .from('ai_messages')
      .select('id, ai_conversations!inner(company_id)', { count: 'exact', head: true })
      .eq('role', 'user')
      .eq('ai_conversations.company_id', companyId)
      .gte('created_at', since)
    if ((count ?? 0) >= 80) {
      return Response.json({ error: 'Too many questions in the last hour. Please wait a bit and try again.' }, { status: 429 })
    }
  } catch { /* never block on the counter itself */ }

  const { data: history } = await supabase
    .from('ai_messages')
    .select('role, content')
    .eq('conversation_id', params.id)
    .order('created_at', { ascending: true })

  await supabase.from('ai_messages').insert({ conversation_id: params.id, role: 'user', content: content.trim() })

  await supabase
    .from('ai_conversations')
    .update({ updated_at: new Date().toISOString(), ...(!conversation.title ? { title: content.trim().slice(0, 60) } : {}) })
    .eq('id', params.id)

  const context = await buildCompanyContext(companyId)
  const systemPrompt = buildSystemPrompt(context)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const loopMessages: any[] = [...(history ?? []), { role: 'user', content: content.trim() }]

  // Whether the admin's words (this message, or the one before it when this is
  // an answer to Orbit AI's question) ask to create a whole project.
  const prevUser = [...(history ?? [])].reverse().find(m => m.role === 'user')?.content ?? ''
  const asksForBuilder = wantsProjectBuilder(content) || wantsNewProject(content) || wantsProjectBuilder(prevUser) || wantsNewProject(prevUser)
  // The admin's previous message asked for a new project and Orbit AI replied
  // with a question (no card): this message is the answer.
  const lastTwo = (history ?? []).slice(-2) as { role: string; content: string; action?: unknown }[]
  const answersNewProjectQuestion = lastTwo.length === 2 && lastTwo[0].role === 'user' && wantsNewProject(lastTwo[0].content)
    && lastTwo[1].role === 'assistant' && /\?/.test(lastTwo[1].content) && !wantsNewProject(content)
    // A question back ("por que?") is not an answer.
    && !/\?\s*$/.test(content.trim())
    // "deixa pra lá", "cancel", "não"… is not an answer.
    && !/^\s*(nao|não|no|nope|cancel|cancela|cancelar|deixa|esquece|forget|never ?mind|olvida|dejalo|déjalo)\b/i.test(content)

  // Opens the tap-to-answer project builder card (no further AI needed).
  async function saveBuilderCard(args: Record<string, unknown>) {
    const { summary } = await buildActionSummary('build_project', args, companyId)
    const action = { tool: 'build_project', args, summary, status: 'proposed' as const }
    const { data: row } = await supabase
      .from('ai_messages')
      .insert({ conversation_id: params.id, role: 'assistant', content: summary, action })
      .select('id, role, content, action, created_at')
      .single()
    return Response.json({ messages: row ? [row] : [] })
  }

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const result = await chatWithTools(systemPrompt, loopMessages, ORBIT_AI_TOOLS)

    if (result.type === 'error') {
      return Response.json({ error: result.error }, { status: result.status })
    }

    // Safety net: the admin clearly asked to start a new project but the model
    // answered with questions in text — open the builder, which asks them.
    if (result.type === 'text' && wantsNewProject(content)) {
      return saveBuilderCard({})
    }
    // Same when this message answers Orbit AI's question about a new project
    // ("North Fork"): open the builder with that as the project name.
    if (result.type === 'text' && answersNewProjectQuestion) {
      // "Hotel Hampton, 100 quartos" → name "Hotel Hampton", 100 units.
      const text = content.trim()
      const name = text.split(/[,;\n]| - | – /)[0].trim()
      const looksLikeName = name.length > 0 && name.length <= 60 && name.split(/\s+/).length <= 8
      const units = Number(text.match(/\b(\d{1,4})\b/)?.[1] ?? 0)
      return saveBuilderCard({
        ...(looksLikeName ? { project_name: name } : {}),
        ...(units >= 2 && units <= 1000 ? { unit_count: units } : {}),
      })
    }

    if (result.type === 'text') {
      const { data: saved } = await supabase
        .from('ai_messages')
        .insert({ conversation_id: params.id, role: 'assistant', content: result.content })
        .select('id, role, content, action, created_at')
        .single()
      return Response.json({ messages: saved ? [saved] : [] })
    }

    // Tool call(s) — any write tools take priority and pause for confirmation.
    // The model may propose several (e.g. 2-3 distinct create_task ideas in
    // one turn) — each becomes its own message with its own confirm/cancel.
    let writeCalls = result.calls.filter(c => !READ_TOOL_NAMES.includes(c.name as (typeof READ_TOOL_NAMES)[number]))
    // The project builder only opens when the admin's own words ask to create
    // a whole project / many tasks (lib/ai-intent.ts) — never for a single
    // word, a question or one task.
    const blockedBuild = writeCalls.filter(c => c.name === 'build_project' && !asksForBuilder)
    if (blockedBuild.length > 0) {
      writeCalls = writeCalls.filter(c => !blockedBuild.includes(c))
      if (writeCalls.length === 0) {
        loopMessages.push(result.assistantMessage)
        for (const call of result.calls) {
          const toolResult = call.name === 'build_project'
            ? 'Not opened: the admin did not ask to create a whole project. Answer their message normally (or ask one short question), without opening the builder.'
            : await executeReadTool(call.name, call.args, companyId)
          loopMessages.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: toolResult })
        }
        continue
      }
    }
    if (writeCalls.length > 0) {
      const saved = []
      for (const call of writeCalls) {
        const { summary } = await buildActionSummary(call.name, call.args, companyId)
        const action = { tool: call.name, args: call.args, summary, status: 'proposed' as const }
        const { data: row } = await supabase
          .from('ai_messages')
          .insert({ conversation_id: params.id, role: 'assistant', content: summary, action })
          .select('id, role, content, action, created_at')
          .single()
        if (row) saved.push(row)
      }
      return Response.json({ messages: saved })
    }

    // All read tools — execute and loop back with the results.
    loopMessages.push(result.assistantMessage)
    for (const call of result.calls) {
      const toolResult = await executeReadTool(call.name, call.args, companyId)
      loopMessages.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: toolResult })
    }
  }

  return Response.json({ error: 'Took too many steps to answer that. Try rephrasing your question.' }, { status: 500 })
}
