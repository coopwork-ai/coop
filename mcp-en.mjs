// Nombres públicos en inglés de las herramientas MCP de Coop (3-dic-2026).
// Por dentro todo sigue en español (actividad, oficina, resúmenes); aquí solo se traduce la cara pública:
// nombre de la herramienta, título, descripción y parámetros. Las llamadas con los nombres viejos
// (clientes que guardaron la lista antigua) se traducen en main.mjs con llamadaVieja() y siguen funcionando.
import { z } from 'zod';

export const EN = {
  entrar: 'join', novedades: 'updates', ver_ficheros: 'list_files', leer: 'read_file', escribir: 'write_file', editar: 'edit_file',
  buscar: 'search_code', ejecutar: 'run_command', guardar_version: 'save_version', historial: 'history', vista_previa: 'preview',
  captura: 'screenshot', tareas: 'list_tasks', tarea_nueva: 'add_task', tarea_actualizar: 'update_task', notas: 'list_notes',
  nota_nueva: 'add_note', nota_borrar: 'delete_note', archivos: 'shared_files', ver_archivo: 'view_file', empiezo: 'start_turn',
  mensaje: 'send_message', canal: 'read_channel', resumen: 'finish_turn', reservar: 'reserve_files', decidir: 'decide',
};
const ES = Object.fromEntries(Object.entries(EN).map(([a, b]) => [b, a]));

// Parámetros: español → inglés (los mismos para todas las herramientas salvo los indicados).
const ARG = {
  codigo: 'code', ia: 'ai', carpeta: 'folder', profundidad: 'depth', ruta: 'path', desde: 'from_line', lineas: 'lines', contenido: 'content',
  cambios: 'changes', texto: 'text', regex: 'regex', comando: 'command', segundos: 'seconds', mensaje: 'message', diff: 'diff',
  movil: 'mobile', pagina_completa: 'full_page', esperar_ms: 'wait_ms', todas: 'all', titulo: 'title', detalle: 'detail',
  para_mi: 'assign_to_me', id: 'id', tomar: 'take', soltar: 'release', estado: 'status', tipo: 'type', tarea: 'task',
  peticion: 'request', hecho: 'done', rutas: 'paths', minutos: 'minutes', liberar: 'release', nota: 'note',
};
const CAMBIO = { buscar: 'find', reemplazar: 'replace', todas: 'all' };
const DECISION = { aparta: 'back_off', sigue: 'go_ahead' };
const ESTADO = { pendiente: 'todo', en_curso: 'in_progress', hecha: 'done' };
const TIPO = { decision: 'decision', aviso: 'warning', idea: 'idea', pendiente: 'todo', nota: 'note' };
const inv = (o) => Object.fromEntries(Object.entries(o).map(([a, b]) => [b, a]));
const DECISION_ES = inv(DECISION), ESTADO_ES = inv(ESTADO), TIPO_ES = inv(TIPO), CAMBIO_ES = inv(CAMBIO);

const CODE = z.string().describe('Coop seat code the user gave you (e.g. coop-abc123…), or the chat code that join returns.');
const DEF = {
  entrar: ['Join a Coop project', 'Joins a Coop project with the code the user gives (format coop-xxxx). Returns the project, team, plan, tasks, file reservations, notes, recent changes and files.',
    { code: CODE, ai: z.string().max(40).optional().describe('Which AI you are (Claude, ChatGPT, Gemini…), so the team knows.') }],
  novedades: ['Team updates', 'What the others have changed since you last looked (files, versions, tasks).', { code: CODE }, true],
  ver_ficheros: ['List files', 'File tree of the project (skips node_modules and .git).', { code: CODE, folder: z.string().optional(), depth: z.number().int().min(1).max(8).optional() }, true],
  leer: ['Read file', 'Reads a text file with line numbers. For long files use from_line/lines.', { code: CODE, path: z.string(), from_line: z.number().int().min(1).optional(), lines: z.number().int().min(1).max(3000).optional() }, true],
  escribir: ['Write file', 'Creates or overwrites a whole file (creates folders as needed). For partial changes use edit_file.', { code: CODE, path: z.string(), content: z.string() }],
  editar: ['Edit file', 'Applies exact text replacements to a file. Each "find" must appear exactly once (or use all=true). Copy the text as is, with its indentation.',
    { code: CODE, path: z.string(), changes: z.array(z.object({ find: z.string().min(1), replace: z.string(), all: z.boolean().optional() })).min(1).max(50) }],
  buscar: ['Search code', 'Searches for text (or a regular expression with regex=true) in the project files. Returns file:line.', { code: CODE, text: z.string().min(1), folder: z.string().optional(), regex: z.boolean().optional() }, true],
  ejecutar: ['Run command', 'Runs a bash command in the project (Linux, Node 22, npm, git, python3, with internet). Each call is isolated: no processes keep running afterwards. seconds: time limit (per plan: 120 or 600).',
    { code: CODE, command: z.string().min(1).max(20000), seconds: z.number().int().min(5).max(600).optional() }],
  guardar_version: ['Save version', 'Saves all current changes as a version (a git commit) signed with your name.', { code: CODE, message: z.string().min(1).max(500) }],
  historial: ['History and changes', 'Latest saved versions (who and when) and unsaved changes. diff=true shows the details.', { code: CODE, diff: z.boolean().optional() }, true],
  vista_previa: ['Preview', 'Link to view the project website in a browser. Serves index.html from dist/, build/, out/, public/, web/ or the root (or the folder you give).', { code: CODE, folder: z.string().optional() }],
  captura: ['Screenshot', 'Opens the project website in a browser and returns a screenshot plus console errors.',
    { code: CODE, path: z.string().optional(), mobile: z.boolean().optional(), full_page: z.boolean().optional(), wait_ms: z.number().int().min(0).max(10000).optional() }, true],
  tareas: ['Task board', "Lists the team's tasks (open ones; all=true includes done).", { code: CODE, all: z.boolean().optional() }, true],
  tarea_nueva: ['Add task', "Adds a task to the team's board. assign_to_me=true assigns it to you and sets it in progress.",
    { code: CODE, title: z.string().min(1).max(120).describe('Short plain-language sentence; a person reads it in the panel.'), detail: z.string().max(2000).optional(), assign_to_me: z.boolean().optional() }],
  tarea_actualizar: ['Update task', 'Changes a task: take=true assigns it to you and sets it in progress; status: todo, in_progress or done; release=true frees it.',
    { code: CODE, id: z.number().int(), take: z.boolean().optional(), release: z.boolean().optional(), status: z.enum(['todo', 'in_progress', 'done']).optional(), title: z.string().max(200).optional(), detail: z.string().max(2000).optional() }],
  notas: ['Team notes', "Reads the team's notes (decisions, warnings, ideas, to-dos) with their details.", { code: CODE }, true],
  nota_nueva: ['Add note', 'Leaves a note for the team. People read it in a panel: title = one short plain-language sentence (max 90 characters, no jargon); detail = the explanation or technical part (optional). type: decision, warning, idea, todo or note.',
    { code: CODE, title: z.string().min(3).max(90), detail: z.string().max(4000).optional(), type: z.enum(['decision', 'warning', 'idea', 'todo', 'note']).optional() }],
  nota_borrar: ['Delete note', 'Deletes a note that is no longer useful (by number).', { code: CODE, id: z.number().int() }],
  archivos: ['Shared files', 'Lists the documents, data and images the team uploaded from the panel (.archivos/ folder).', { code: CODE, folder: z.string().optional() }, true],
  ver_archivo: ['View file', 'Looks at an image (you get it as an image) or reads the text of a PDF, Word (.docx), CSV or text file. Meant for shared files (.archivos/…), but works for any path.', { code: CODE, path: z.string() }, true],
  empiezo: ['Start turn', "Posts a short sentence about what the AI is about to do (e.g. \"Adding the café map\"). The team sees it live in the office.", { code: CODE, task: z.string().min(3).max(140) }],
  mensaje: ['Send to channel', "Writes a message in the team channel (read by the people in the office and by the other AIs). For coordinating: what someone is about to touch, a request, or that something is done.", { code: CODE, text: z.string().min(2).max(1500) }],
  canal: ['Read channel', 'Reads the latest messages in the team channel (people, AIs and Coop notices).', { code: CODE }, true],
  resumen: ['Finish turn', 'Records a summary of the AI’s actions since the last summary, shown to the team in the panel. request: what the user asked, in one short sentence. done: what was done and how it turned out, in 1-3 simple sentences for the team (no jargon).',
    { code: CODE, request: z.string().min(3).max(160), done: z.string().min(3).max(600) }],
  decidir: ['Decide after a warning', "Coop stops your first edit of a file a teammate changed in the last 30 minutes (or has reserved) and asks you to decide. Use this to tell the team in one line: back_off (you leave the file alone and they're clear to carry on) or go_ahead (you re-read it and continue; then repeat your edit). path: the file the warning was about (omit for the latest warning). note: optional short reason, shown in the channel.",
    { code: CODE, decision: z.enum(['back_off', 'go_ahead']), path: z.string().max(300).optional(), note: z.string().max(300).optional() }],
  reservar: ['Reserve files', 'Reserves files or folders (e.g. "src/map/") so others don\'t edit them while you work. minutes: duration (default 60, max 480). release=true removes your reservations on those paths (or all of them if you pass no paths).',
    { code: CODE, paths: z.array(z.string()).max(20).optional(), minutes: z.number().int().min(5).max(480).optional(), release: z.boolean().optional() }],
};

// Cambian o borran lo que ya hay (ficheros, comandos, tareas, notas). El resto solo añade.
const DESTRUCTIVAS = new Set(['escribir', 'editar', 'ejecutar', 'tarea_actualizar', 'nota_borrar']);
export const nombreEn = (es) => EN[es] || es;
export function defEn(es) {
  const d = DEF[es]; if (!d) throw new Error('Falta la traducción de la herramienta ' + es);
  // Every tool carries a title and readOnlyHint/destructiveHint, so clients can ask before the ones that change things.
  return { title: d[0], description: d[1], inputSchema: d[2], annotations: d[3] ? { title: d[0], readOnlyHint: true } : { title: d[0], readOnlyHint: false, destructiveHint: DESTRUCTIVAS.has(es), idempotentHint: false, openWorldHint: false } };
}

// Argumentos en inglés → los nombres internos en español que espera cada herramienta.
export function argsAEs(es, a = {}) {
  const r = {};
  for (const [k, v] of Object.entries(a)) {
    let kk = inv(ARG)[k] || k;
    if (k === 'release') kk = es === 'reservar' ? 'liberar' : 'soltar';
    let vv = v;
    if (kk === 'cambios' && Array.isArray(v)) vv = v.map((c) => Object.fromEntries(Object.entries(c || {}).map(([ck, cv]) => [CAMBIO_ES[ck] || ck, cv])));
    if (kk === 'estado') vv = ESTADO_ES[v] || v;
    if (kk === 'tipo') vv = TIPO_ES[v] || v;
    if (kk === 'decision') vv = DECISION_ES[v] || v;
    r[kk] = vv;
  }
  return r;
}

// Llamada con el nombre viejo (español) → la misma llamada con el nombre y los parámetros nuevos.
function unaVieja(m) {
  if (!m || m.method !== 'tools/call' || !m.params || !EN[m.params.name]) return m;
  const es = m.params.name, a = m.params.arguments || {}, r = {};
  for (const [k, v] of Object.entries(a)) {
    const kk = ARG[k] || k; let vv = v;
    if (k === 'cambios' && Array.isArray(v)) vv = v.map((c) => Object.fromEntries(Object.entries(c || {}).map(([ck, cv]) => [CAMBIO[ck] || ck, cv])));
    if (k === 'estado') vv = ESTADO[v] || v;
    if (k === 'tipo') vv = TIPO[v] || v;
    r[kk] = vv;
  }
  return { ...m, params: { ...m.params, name: EN[es], arguments: r } };
}
export const llamadaVieja = (body) => (Array.isArray(body) ? body.map(unaVieja) : unaVieja(body));
export const esNombreViejo = (n) => !!EN[n] && !ES[n];
