// Second check before Orbit AI opens the project builder: the admin's own
// words must ask to CREATE something big (a project/job, or many tasks /
// units). The model decides first; this only blocks false alarms such as a
// single word ("pintura"), a question or one task.

const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// "create / set up / build / I need…" in EN, PT, ES
const VERB = /\b(cri(a|ar|e|em|ando)|mont(a|ar|e|em)|ger(a|ar|e)|fa(z|zer|ca|zendo)|prepar(a|ar|e)|organiz(a|ar|e)|cadastr(a|ar|e)|lanc(a|ar|e)|abr(e|ir|a)|quero|queria|preciso|precisava|bota|botar|coloca|colocar|poe|por|create|set ?up|setup|build|make|generate|add|start|open|need|want|crea(r)?|armar|arma|genera(r)?|haz|hacer|necesito|quiero|agrega(r)?|abre|abrir|empieza|empezar)\b/

// something big: a project/job, many tasks, or repeated units
const BIG = /\b(projeto|projetos|obra|obras|reforma|empreitada|servico completo|tarefas|tasks|todas as|todos os|all the|all of the|whole|entire|project|projects|job|renovation|proyecto|proyectos|tareas|todas las|todos los|remodelacion|quartos|rooms|apartamentos|apartments|apartamento|unidades|units|casas|houses|andares|floors|suites|habitaciones|departamentos|pisos|hotel|predio|building|edificio|condominio)\b/

const NUMBER = /\b\d{1,4}\b/

export function wantsProjectBuilder(message: string): boolean {
  const t = strip(message)
  const words = t.split(/\s+/).filter(Boolean)
  if (words.length < 3) return false
  // A question about something ("como esta o projeto?") is not a request.
  const isQuestion = /\?\s*$/.test(t) && !/\b(pode|consegue|da pra|can you|could you|puedes|podes|voce cria|tem como)\b/.test(t)
  if (isQuestion) return false
  if (!VERB.test(t)) return false
  if (!BIG.test(t)) return false
  // "cria uma tarefa…" (one task) is not a whole project.
  if (/\b(uma|a|one|una|1)\s+(tarefa|task|tarea)\b/.test(t) && !NUMBER.test(t.replace(/\b1\b/, ''))) return false
  return true
}

// Stronger check: the admin clearly asks to START a NEW project / job, even
// with no details yet ("vamos criar um projeto", "quero montar uma obra",
// "let's set up a new job"). Then the builder opens straight away — it asks
// the rest itself — instead of Orbit AI asking the same questions in text.
const NEW_VERB = /\b(cri(a|ar|e|em|ando)|mont(a|ar|e|em)|comec(a|ar|e)|inici(a|ar|e)|cadastr(a|ar|e)|lanc(a|ar|e)|fazer um|faz um|quero um|quero uma|preciso de um|preciso de uma|novo|nova|create|set ?up|setup|build|start|new|make a|crea(r)?|armar|arma|empez(a|ar)|nuevo|nueva)\b/
const PROJECT_WORD = /\b(projeto|obra|empreitada|project|job|proyecto)\b/

export function wantsNewProject(message: string): boolean {
  const t = strip(message)
  if (t.split(/\s+/).filter(Boolean).length < 2) return false
  if (/\?\s*$/.test(t) && !/\b(pode|consegue|da pra|can you|could you|puedes|podes|tem como|vamos)\b/.test(t)) return false
  if (!NEW_VERB.test(t) || !PROJECT_WORD.test(t)) return false
  // A task, change order or report inside an existing project is not a new project.
  if (/\b(tarefa|task|tarea|pedido de mudanca|change order|relatorio|report|informe|fotos?|photos?)\b/.test(t)) return false
  return true
}
