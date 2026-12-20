// Words for Documents (admin + employee), in the reader's language.

export type DocLang = 'en' | 'pt' | 'es'

export const DW = {
  en: {
    title: 'Documents', subtitle: 'Send documents to sign or notices to read — to everyone or chosen people.',
    new: 'New document', newShort: 'New', certificate: 'Signature certificate', empty: 'Nothing sent yet. Tap “New document” to send the first one.',
    kindSign: 'To sign', kindAck: 'Notice (read only)',
    kindSignHint: 'Each person reads it and signs by typing their full name. Use it for contracts and policies.',
    kindAckHint: 'Each person reads it and taps “I read it”. Use it for general notices.',
    fTitle: 'Title', fTitlePh: 'e.g. Work contract 2027', fMessage: 'Message (optional if you attach a file)',
    fMessagePh: 'Write the text or a short note…', fFile: 'File (optional)', fFilePick: 'Attach a PDF or photo', remove: 'Remove',
    fTo: 'Send to', toAll: (n: number) => `Everyone (${n})`, toPick: 'Choose people', search: 'Search name…',
    contractTip: 'Contracts are different for each person: send one document per person.',
    send: (n: number) => (n === 1 ? 'Send to 1 person' : `Send to ${n} people`), cancel: 'Cancel', close: 'Close', open: 'Open',
    signedOf: (d: number, t: number) => `${d} of ${t} signed`, readOf: (d: number, t: number) => `${d} of ${t} read`,
    signed: 'Signed', read: 'Read', viewed: 'Opened', pending: 'Pending', hash: 'File fingerprint (SHA-256)',
    remind: (n: number) => `Remind who is missing (${n})`, reminded: (n: number) => (n ? `Reminder sent to ${n}.` : 'Already reminded today.'),
    archive: 'Archive document', archiveQ: 'Archive this document?', archiveHint: 'It disappears for everyone. Signatures stay saved.',
    errTitle: 'Write a title.', errEmpty: 'Attach a file or write a message.', errPeople: 'Choose at least one person.',
    errSize: 'File too big (4 MB max).', errType: 'Use a PDF, JPG or PNG.', errUpload: 'Could not upload the file. Try again.', errSave: 'Could not save. Try again.',
    // employee
    myTitle: 'My documents', mySubtitle: 'Documents from the company to sign or read.', myEmpty: 'No documents for you right now.',
    toDo: 'To do', done: 'Done', tapToSign: 'Tap to read and sign', tapToRead: 'Tap to read',
    typeName: 'Type your full name', agreeSign: 'I read this document and agree to sign it electronically.',
    agreeRead: 'I read this notice.', signBtn: 'Sign', readBtn: 'I read it', youSigned: (n: string, d: string) => `You signed as ${n} on ${d}.`,
    youRead: (d: string) => `You marked as read on ${d}.`, nameRequired: 'Type your full name.', mustAgree: 'Check the box to confirm.',
    homeCard: (n: number) => (n === 1 ? 'You have 1 document to sign' : `You have ${n} documents to sign`), homeCardBtn: 'Open',
  },
  pt: {
    title: 'Documentos', subtitle: 'Envie documentos para assinar ou comunicados para ler — para todos ou para quem escolher.',
    new: 'Novo documento', newShort: 'Novo', certificate: 'Comprovante de assinatura', empty: 'Nada enviado ainda. Toque em “Novo documento” para enviar o primeiro.',
    kindSign: 'Para assinar', kindAck: 'Comunicado (só ler)',
    kindSignHint: 'Cada pessoa lê e assina digitando o nome completo. Use para contratos e regras.',
    kindAckHint: 'Cada pessoa lê e toca em “Li”. Use para avisos gerais.',
    fTitle: 'Título', fTitlePh: 'Ex.: Contrato de trabalho 2027', fMessage: 'Mensagem (opcional se anexar arquivo)',
    fMessagePh: 'Escreva o texto ou um recado curto…', fFile: 'Arquivo (opcional)', fFilePick: 'Anexar PDF ou foto', remove: 'Tirar',
    fTo: 'Enviar para', toAll: (n: number) => `Todos (${n})`, toPick: 'Escolher pessoas', search: 'Buscar nome…',
    contractTip: 'Contrato é diferente para cada pessoa: envie um documento por pessoa.',
    send: (n: number) => (n === 1 ? 'Enviar para 1 pessoa' : `Enviar para ${n} pessoas`), cancel: 'Cancelar', close: 'Fechar', open: 'Abrir',
    signedOf: (d: number, t: number) => `${d} de ${t} assinaram`, readOf: (d: number, t: number) => `${d} de ${t} leram`,
    signed: 'Assinou', read: 'Leu', viewed: 'Abriu', pending: 'Pendente', hash: 'Impressão digital do arquivo (SHA-256)',
    remind: (n: number) => `Lembrar quem falta (${n})`, reminded: (n: number) => (n ? `Lembrete enviado para ${n}.` : 'Já foi lembrado hoje.'),
    archive: 'Arquivar documento', archiveQ: 'Arquivar este documento?', archiveHint: 'Ele some para todos. As assinaturas continuam guardadas.',
    errTitle: 'Escreva um título.', errEmpty: 'Anexe um arquivo ou escreva uma mensagem.', errPeople: 'Escolha pelo menos uma pessoa.',
    errSize: 'Arquivo muito grande (máx. 4 MB).', errType: 'Use PDF, JPG ou PNG.', errUpload: 'Não foi possível enviar o arquivo. Tente de novo.', errSave: 'Não foi possível salvar. Tente de novo.',
    myTitle: 'Meus documentos', mySubtitle: 'Documentos da empresa para assinar ou ler.', myEmpty: 'Nenhum documento para você agora.',
    toDo: 'Para fazer', done: 'Feitos', tapToSign: 'Toque para ler e assinar', tapToRead: 'Toque para ler',
    typeName: 'Digite seu nome completo', agreeSign: 'Li este documento e concordo em assiná-lo eletronicamente.',
    agreeRead: 'Li este comunicado.', signBtn: 'Assinar', readBtn: 'Li', youSigned: (n: string, d: string) => `Você assinou como ${n} em ${d}.`,
    youRead: (d: string) => `Você marcou como lido em ${d}.`, nameRequired: 'Digite seu nome completo.', mustAgree: 'Marque a caixa para confirmar.',
    homeCard: (n: number) => (n === 1 ? 'Você tem 1 documento para assinar' : `Você tem ${n} documentos para assinar`), homeCardBtn: 'Abrir',
  },
  es: {
    title: 'Documentos', subtitle: 'Envía documentos para firmar o comunicados para leer — a todos o a quien elijas.',
    new: 'Nuevo documento', newShort: 'Nuevo', certificate: 'Comprobante de firma', empty: 'Nada enviado todavía. Toca “Nuevo documento” para enviar el primero.',
    kindSign: 'Para firmar', kindAck: 'Comunicado (solo leer)',
    kindSignHint: 'Cada persona lo lee y firma escribiendo su nombre completo. Úsalo para contratos y reglas.',
    kindAckHint: 'Cada persona lo lee y toca “Leído”. Úsalo para avisos generales.',
    fTitle: 'Título', fTitlePh: 'Ej.: Contrato de trabajo 2027', fMessage: 'Mensaje (opcional si adjuntas archivo)',
    fMessagePh: 'Escribe el texto o una nota corta…', fFile: 'Archivo (opcional)', fFilePick: 'Adjuntar PDF o foto', remove: 'Quitar',
    fTo: 'Enviar a', toAll: (n: number) => `Todos (${n})`, toPick: 'Elegir personas', search: 'Buscar nombre…',
    contractTip: 'Cada contrato es distinto: envía un documento por persona.',
    send: (n: number) => (n === 1 ? 'Enviar a 1 persona' : `Enviar a ${n} personas`), cancel: 'Cancelar', close: 'Cerrar', open: 'Abrir',
    signedOf: (d: number, t: number) => `${d} de ${t} firmaron`, readOf: (d: number, t: number) => `${d} de ${t} leyeron`,
    signed: 'Firmó', read: 'Leyó', viewed: 'Abrió', pending: 'Pendiente', hash: 'Huella del archivo (SHA-256)',
    remind: (n: number) => `Recordar a quien falta (${n})`, reminded: (n: number) => (n ? `Recordatorio enviado a ${n}.` : 'Ya se recordó hoy.'),
    archive: 'Archivar documento', archiveQ: '¿Archivar este documento?', archiveHint: 'Desaparece para todos. Las firmas quedan guardadas.',
    errTitle: 'Escribe un título.', errEmpty: 'Adjunta un archivo o escribe un mensaje.', errPeople: 'Elige al menos una persona.',
    errSize: 'Archivo muy grande (máx. 4 MB).', errType: 'Usa PDF, JPG o PNG.', errUpload: 'No se pudo subir el archivo. Inténtalo de nuevo.', errSave: 'No se pudo guardar. Inténtalo de nuevo.',
    myTitle: 'Mis documentos', mySubtitle: 'Documentos de la empresa para firmar o leer.', myEmpty: 'No tienes documentos por ahora.',
    toDo: 'Pendientes', done: 'Hechos', tapToSign: 'Toca para leer y firmar', tapToRead: 'Toca para leer',
    typeName: 'Escribe tu nombre completo', agreeSign: 'Leí este documento y acepto firmarlo electrónicamente.',
    agreeRead: 'Leí este comunicado.', signBtn: 'Firmar', readBtn: 'Leído', youSigned: (n: string, d: string) => `Firmaste como ${n} el ${d}.`,
    youRead: (d: string) => `Marcaste como leído el ${d}.`, nameRequired: 'Escribe tu nombre completo.', mustAgree: 'Marca la casilla para confirmar.',
    homeCard: (n: number) => (n === 1 ? 'Tienes 1 documento para firmar' : `Tienes ${n} documentos para firmar`), homeCardBtn: 'Abrir',
  },
}

export function fmtDateTime(iso: string, L: DocLang): string {
  try {
    return new Date(iso).toLocaleString(L === 'pt' ? 'pt-BR' : L === 'es' ? 'es-ES' : 'en-US', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
  } catch {
    return iso.slice(0, 16)
  }
}

/** Phone photos are often 3–8 MB: re-save at 2000 px / JPEG so they fit the 4 MB limit. */
export async function shrinkImage(file: File): Promise<File> {
  if (file.size < 1.5 * 1024 * 1024) return file
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas')
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const blob: Blob | null = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85))
    if (!blob) return file
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return file
  }
}
