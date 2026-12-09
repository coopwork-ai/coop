// Coop — where things live. Everything can be changed with environment variables (see .env.example).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
// Data folder: database, projects and settings.
export const DATOS = path.resolve(process.env.COOP_DATA || path.join(AQUI, 'data'));
// Public address of this Coop (what people open and what their AI connects to), without a trailing slash.
export const SITIO = String(process.env.COOP_URL || `http://localhost:${process.env.PORT || 8080}`).replace(/\/+$/, '');
// Previews of each project's web are served from a different origin so they can never read Coop's cookies.
export const VISTAS = String(process.env.COOP_PREVIEW_URL || `http://localhost:${process.env.PREVIEW_PORT || 8081}`).replace(/\/+$/, '');
// Helper scripts that run inside a project's folder (screenshots, reading PDFs and Word files).
export const HERRAMIENTAS = path.join(AQUI, 'tools');
