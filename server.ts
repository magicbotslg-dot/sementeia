import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  REFERENCE_SPECIES_PROFILES,
  type ReferencePlate,
  type ReferenceSpeciesProfile,
} from './data/speciesReferenceProfiles.ts';
import {
  findDirectReferencePlateMatch,
  invalidatePlateMatcherCache,
} from './data/visualPlateMatcher.ts';
import {
  analyzeUploadedImageLocally,
  buildFabaceaeFallbackInfo,
  buildLocalObservedSeedTable,
  fetchCompactSpecimenImageBase64,
  fetchRefloraFabaceaeTaxon,
  initJabotFabaceaeSession,
  queryJabotFabaceae,
} from './data/fabaceaePortalFallback.ts';
import type {
  CandidateSpeciesComparison,
  PortalComparisonResult,
  PortalMatchedHypothesis,
} from './src/types/species.ts';
import {
  addPlateToDatabaseSpecies,
  addSpeciesToDatabase,
  getDatabaseProfiles,
  getExistingSourceUrlsForSpecies,
  removePlateFromDatabaseSpecies,
  removeSpeciesFromDatabase,
  restoreBuiltInDatabaseDefaults,
  updateSpeciesInDatabase,
  type AddSpeciesPayload,
} from './data/databaseRepository.ts';
import {
  SAFE_ACCOUNT_ID_RE,
  addPersonalSpecies,
  addPersonalSpeciesPlate,
  authenticateAccount,
  claimOwnerAccount,
  deletePersonalGalleryEntry,
  deletePersonalSpecies,
  deletePersonalSpeciesPlate,
  getAccountWorkspace,
  getConfiguredOwnerEmail,
  isOwnerConfigured,
  isOwnerEnvPasswordConfigured,
  registerStandardAccount,
  revokeSessionToken,
  runAccountMutation,
  runIndexMutation,
  savePersonalGalleryEntry,
  updatePersonalSettings,
  updatePersonalSpecies,
  verifySessionToken,
  type PersonalPlateRecord,
  type PersonalSpeciesPayload,
  type PersonalSpeciesRecord,
  type PublicAccountInfo,
} from './data/accountRepository.ts';
import {
  downloadAndOptimizeTrustedImage,
  fetchTrustedImagesForMainSpecies,
} from './data/trustedImageFeeder.ts';

// Keep libvips memory and CPU bounded so container startup and concurrent requests stay fast
sharp.cache(false);
sharp.concurrency(2);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseCliArg(flag: string, shortFlag?: string): string | undefined {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === flag || (shortFlag && arg === shortFlag)) {
      return argv[i + 1];
    }
    if (arg.startsWith(`${flag}=`)) {
      return arg.slice(flag.length + 1);
    }
  }
  return undefined;
}

const isDevCommand =
  process.env.npm_lifecycle_event === 'dev' ||
  process.execArgv.some((arg) => arg.includes('tsx')) ||
  process.argv.some((arg) => arg.includes('tsx'));

const cliPortRaw = parseCliArg('--port', '-p');
const cliPort = cliPortRaw ? Number(cliPortRaw) : NaN;
const envPort = Number(process.env.PORT);
const PORT =
  Number.isFinite(cliPort) && cliPort > 0
    ? cliPort
    : isDevCommand && process.env.NODE_ENV !== 'production'
      ? Number.isFinite(envPort) && envPort > 0 && envPort !== 8080
        ? envPort
        : 3000
      : Number.isFinite(envPort) && envPort > 0
        ? envPort
        : 3000;

const HOST = parseCliArg('--host', '-H') || '0.0.0.0';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

const REFERENCE_PDF_DIR = path.resolve(__dirname, 'data', 'reference_pdfs');
if (!fs.existsSync(REFERENCE_PDF_DIR)) {
  fs.mkdirSync(REFERENCE_PDF_DIR, { recursive: true });
}

// Iframe/mobile-preview friendly headers and strict origin-checked API CORS (no wildcard on authenticated routes)
app.use((req, res, next) => {
  res.removeHeader('X-Frame-Options');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  if (req.path.startsWith('/api/')) {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
          .split(',')[0]
          .trim()
          .toLowerCase();
        const configuredAppOrigin = (() => {
          try {
            return process.env.APP_URL ? new URL(process.env.APP_URL).origin : '';
          } catch {
            return '';
          }
        })();
        const isSameHost =
          Boolean(forwardedHost) && parsedOrigin.host.toLowerCase() === forwardedHost;
        const isConfiguredOrigin =
          Boolean(configuredAppOrigin) && parsedOrigin.origin === configuredAppOrigin;
        if (isSameHost || isConfiguredOrigin) {
          res.setHeader('Access-Control-Allow-Origin', origin);
          res.setHeader('Vary', 'Origin');
        }
      } catch {
        // Ignore malformed origin header
      }
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

app.get('/healthz', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'sementia' });
});

app.use(express.json({ limit: '20mb' }));

// Serve newly added custom reference plates directly so Banco de Dados uploads appear immediately
app.use(
  '/assets/reference/custom',
  express.static(path.resolve(__dirname, 'public', 'assets', 'reference', 'custom'))
);

// Short in-memory cooldowns when free-tier 429 quota is reached so Stage 2 live portal search fires immediately
let primaryModelCooldownUntil = 0;
let allModelsQuotaCooldownUntil = 0;

interface CatalogSummaryItem {
  id: string;
  scientificName: string;
  popularName: string;
  family: string;
  sourceName?: string;
}

interface IdentifyRequestBody {
  imageBase64?: string;
  mimeType?: string;
  requestId?: string;
  userId?: string;
  arboretumCatalog?: CatalogSummaryItem[];
  enabledDatabases?: string[];
}

// Bounded concurrency limiter for simultaneous /api/identify AI requests so peaks
// queue gracefully with a controlled timeout instead of overloading the server.
const MAX_CONCURRENT_IDENTIFY = 6;
const MAX_QUEUED_IDENTIFY = 24;
const IDENTIFY_QUEUE_TIMEOUT_MS = 45_000;
let activeIdentifyCount = 0;
const identifyWaitQueue: Array<{
  grant: () => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}> = [];

async function withIdentifyConcurrencySlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeIdentifyCount >= MAX_CONCURRENT_IDENTIFY) {
    if (identifyWaitQueue.length >= MAX_QUEUED_IDENTIFY) {
      throw new Error('503 OVERLOADED: pico de análises simultâneas no momento.');
    }
    await new Promise<void>((resolve, reject) => {
      const entry = {
        grant: () => {
          clearTimeout(entry.timer);
          resolve();
        },
        reject,
        timer: setTimeout(() => {
          const idx = identifyWaitQueue.indexOf(entry);
          if (idx !== -1) identifyWaitQueue.splice(idx, 1);
          reject(new Error('504 TIMEOUT: fila de análises simultâneas excedeu o tempo limite.'));
        }, IDENTIFY_QUEUE_TIMEOUT_MS),
      };
      identifyWaitQueue.push(entry);
    });
  }

  activeIdentifyCount += 1;
  try {
    return await task();
  } finally {
    activeIdentifyCount = Math.max(0, activeIdentifyCount - 1);
    const next = identifyWaitQueue.shift();
    if (next) {
      next.grant();
    }
  }
}

function sanitizeRequestId(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^[A-Za-z0-9_-]{4,80}$/.test(trimmed)) {
      return trimmed;
    }
  }
  return `req_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
}

function getReferencePdfFiles(): string[] {
  if (!fs.existsSync(REFERENCE_PDF_DIR)) {
    return [];
  }
  return fs
    .readdirSync(REFERENCE_PDF_DIR)
    .filter((name) => name.toLowerCase().endsWith('.pdf'))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function hasExtractedPlatesOnDisk(profile: ReferenceSpeciesProfile): boolean {
  return profile.plates.some((plate) => {
    const publicPath = path.resolve(__dirname, plate.filePath);
    const distPath = path.resolve(__dirname, 'dist', plate.url.replace(/^\/+/, ''));
    return fs.existsSync(publicPath) || fs.existsSync(distPath);
  });
}

function getActiveReferenceProfiles(pdfFiles: string[]): ReferenceSpeciesProfile[] {
  const fileSet = new Set(pdfFiles.map((f) => f.toLowerCase()));
  return getDatabaseProfiles(__dirname).filter((profile) => {
    const extraPdfs = profile.additionalPdfFiles || [];
    const hasPdfMatch =
      fileSet.has(profile.pdfFile.toLowerCase()) ||
      extraPdfs.some((f) => fileSet.has(f.toLowerCase()));
    return hasPdfMatch || hasExtractedPlatesOnDisk(profile);
  });
}

function getMainBankProfiles(): ReferenceSpeciesProfile[] {
  return getDatabaseProfiles(__dirname);
}

function getPartMorphologyText(profile: ReferenceSpeciesProfile, part: string): string {
  const lower = part.toLowerCase();
  if (lower.includes('flor')) return profile.flowers;
  if (lower.includes('casca') || lower.includes('tronco')) return profile.bark;
  if (lower.includes('ramo') || lower.includes('folha')) return profile.leaves;
  if (lower.includes('fruto') || lower.includes('vagem')) {
    return lower.includes('semente')
      ? `${profile.fruits} Sementes associadas: ${profile.seeds}`
      : profile.fruits;
  }
  return profile.seeds;
}

function buildDirectPlateEvidence(
  profile: ReferenceSpeciesProfile,
  plate: ReferencePlate
): string {
  const traits = getPartMorphologyText(profile, plate.part);
  const driedNote = plate.part.toLowerCase().includes('ressecada')
    ? ' Variação de semente ressecada/escura (marrom-escura/enegrecida) mantendo contorno oval-suborbicular achatado, bordas suaves e pequeno bico de inserção.'
    : '';
  const isPauBrasilCatalog =
    plate.caption.includes('L.4463') || plate.caption.includes('L.4336');
  const isGlazioviiCatalog =
    plate.caption.includes('L.4341') || plate.caption.includes('L.4760');
  const isMacrolobiumCatalog =
    profile.id === 'macrolobium-latifolium' || plate.caption.includes('L.4149');
  const isDalbergiaCatalog = profile.id === 'dalbergia-nigra';
  const sampleNote = isPauBrasilCatalog
    ? ' Evidência vinculada ao Catálogo de Imagens — Amostras L.4463 e L.4336 (sementes em papel quadriculado, fundo preto e registros complementares de pau-brasil).'
    : isGlazioviiCatalog
      ? ' Evidência vinculada ao Registro Fotográfico de Amostras — Enterolobium glaziovii (Amostras L.4341 e L.4760 em papel quadriculado, fundo preto e registros complementares de fruto/ramo foliar).'
      : isMacrolobiumCatalog
        ? ' Evidência vinculada ao Registro Fotográfico de Sementes e Frutos — Macrolobium latifolium (Lote 4149 / Matriz 03-058 / 03-171 em malha quadriculada azul, fundo preto e fundo claro/branco A4).'
        : isDalbergiaCatalog
          ? ' Evidência vinculada ao Registro Fotográfico Oficial — Dalbergia nigra (Jacarandá-da-Bahia: sementes pequenas achatadas reniformes em malha azul, fundo preto e fundo branco/claro, frutos/vagens alongados achatados, folhas compostas de folíolos oblongos/elípticos e flores pequenas brancas/creme).'
          : '';
  const sourcePdf = isPauBrasilCatalog
    ? 'Catálogo de Imagens — Amostras L.4463 e L.4336'
    : isGlazioviiCatalog
      ? 'Registro Fotográfico de Amostras — Enterolobium glaziovii (Amostras L.4341 e L.4760)'
      : isMacrolobiumCatalog
        ? 'Registro Fotográfico de Sementes e Frutos — Macrolobium latifolium'
        : isDalbergiaCatalog
          ? 'Registro Fotográfico Oficial — Dalbergia nigra (Jacarandá-da-Bahia)'
          : profile.pdfFile;
  return `Correspondência visual direta confirmada com a referência oficial "${plate.caption}" (${sourcePdf}). Parte(s) analisada(s): ${plate.part}.${driedNote}${sampleNote} Traços morfológicos comparados: ${traits}`;
}

function buildDirectPlateObservations(
  profile: ReferenceSpeciesProfile,
  plate: ReferencePlate
): string {
  const isDried = plate.part.toLowerCase().includes('ressecada');
  const isPauBrasilA4Pdf = plate.caption.includes('Paubrasilia enchinata — pau-brasil.pdf');
  const isPauBrasilCatalog =
    plate.caption.includes('L.4463') || plate.caption.includes('L.4336');
  const isGlazioviiNewPdf = plate.caption.includes('Orelha_de_macaco_Enterolobium_glaziovii.pdf');
  const isGlazioviiA4Pdf = plate.caption.includes('Enterolobium glaziovii — Orelha de macaco.pdf');
  const isGlazioviiCatalog =
    plate.caption.includes('L.4341') || plate.caption.includes('L.4760');
  const isMacrolobiumA4Pdf = plate.caption.includes('Macrolobrum talifolium — Óleo de comerenbá.pdf');
  const isMacrolobiumCatalog =
    profile.id === 'macrolobium-latifolium' || plate.caption.includes('L.4149');
  const isDalbergiaNewPdf = plate.caption.includes('Jacaranda_da_bahia_Dalbergia_nigra.pdf');
  const isDalbergiaA4Pdf = plate.caption.includes('Dalbergia nigra — jacarandá da bahia.pdf');
  const isDalbergiaCatalog = profile.id === 'dalbergia-nigra';
  const prefix = isDried
    ? 'Variação ressecada/escurecida de semente confirmada no banco do aplicativo.'
    : isPauBrasilA4Pdf
      ? 'Amostra confirmada diretamente no PDF oficial "Paubrasilia enchinata — pau-brasil.pdf" (vista superior sobre folha A4 branca) vinculado a Paubrasilia echinata.'
      : isPauBrasilCatalog
        ? 'Amostra confirmada diretamente no Catálogo de Imagens — Amostras L.4463 e L.4336 de Paubrasilia echinata.'
        : isGlazioviiNewPdf
          ? 'Amostra confirmada diretamente no PDF oficial "Orelha_de_macaco_Enterolobium_glaziovii.pdf" (sementes ovaladas/elípticas marrom-castanhas/ferrugíneas sobre folha branca) vinculado a Enterolobium glaziovii.'
          : isGlazioviiA4Pdf
            ? 'Amostra confirmada diretamente no PDF oficial "Enterolobium glaziovii — Orelha de macaco.pdf" (sementes em vista superior sobre fundo claro/folha branca).'
            : isGlazioviiCatalog
              ? 'Amostra confirmada diretamente no Registro Fotográfico de Amostras — Enterolobium glaziovii (Amostras L.4341 e L.4760).'
              : isMacrolobiumA4Pdf
                ? 'Amostra confirmada diretamente no PDF oficial "Macrolobrum talifolium — Óleo de comerenbá.pdf" (sementes escuras rugosas sobre fundo branco/claro) vinculado a Macrolobium latifolium.'
                : isMacrolobiumCatalog
                  ? 'Amostra confirmada diretamente no Registro Fotográfico de Sementes e Frutos de Macrolobium latifolium (Óleo-comumbá / Comumbá / Óleo de comerenbá).'
                  : isDalbergiaNewPdf
                    ? 'Amostra confirmada diretamente no PDF oficial "Jacaranda_da_bahia_Dalbergia_nigra.pdf" (sementes achatadas nitidamente reniformes marrom-escuras a quase pretas/arroxeadas sobre folha branca) vinculado a Dalbergia nigra.'
                    : isDalbergiaA4Pdf
                      ? 'Amostra confirmada diretamente no PDF oficial "Dalbergia nigra — jacarandá da bahia.pdf" (sementes escuras reniformes em vista superior sobre fundo claro/folha branca).'
                      : isDalbergiaCatalog
                        ? 'Amostra confirmada diretamente no Registro Fotográfico Oficial de Dalbergia nigra (Jacarandá-da-Bahia).'
                        : 'Correspondência visual direta confirmada no banco de referências do aplicativo.';
  const extraPdfLabel = profile.additionalPdfFiles?.length
    ? `, ${profile.additionalPdfFiles.join(', ')}`
    : '';
  return `${prefix} Fontes autorizadas (FABACEAE): ${profile.pdfFile}${extraPdfLabel}, Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO), speciesLink (https://specieslink.net/search/) e Reflora (https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do).`;
}

// Priority key species that receive first-order visual comparison attention
// (while still checking ALL other official species and the authenticated user's personal database).
const PRIORITY_KEY_SPECIES_ORDER: string[] = [
  'paubrasilia-echinata',
  'enterolobium-glaziovii',
  'macrolobium-latifolium',
  'dalbergia-nigra',
];

function getPrioritySpeciesRank(profileId: string): number {
  const idx = PRIORITY_KEY_SPECIES_ORDER.indexOf(profileId);
  return idx === -1 ? PRIORITY_KEY_SPECIES_ORDER.length : idx;
}

// Curated set of sharp, high-resolution, maximally distinct official reference plates per species
// covering seed grids (1cm blue scale), white A4 / light backgrounds, dark-background lots, close-ups,
// dry/desiccated variants, and diagnostic seed-vs-wing/fruit views across ALL official species,
// with comprehensive coverage of the specific visual records of the 4 key priority species.
// NOTE: All 100+ official plates remain 100% displayed in Banco de Dados and 100% indexed in visualPlateMatcher.
const CURATED_VISION_PLATE_URLS: Record<string, Set<string>> = {
  'paubrasilia-echinata': new Set([
    '/assets/reference/paubrasilia_echinata/semente_grade.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_01_sementes_grade_L4463_L4336.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_05_sementes_grade_castanho_escuro.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_06_sementes_grade_claras_mistas.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_03_lote_sementes_fundo_preto_a.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_02_valvas_aculeos_sementes_fundo_preto.jpg',
    '/assets/reference/paubrasilia_echinata/semente_lote.jpg',
    '/assets/reference/paubrasilia_echinata/a4_enchinata_02.jpg',
    '/assets/reference/paubrasilia_echinata/a4_enchinata_05.jpg',
    '/assets/reference/paubrasilia_echinata/semente_ressecada_02.jpg',
    '/assets/reference/paubrasilia_echinata/semente_ressecada_07.jpg',
  ]),
  'melanoxylon-brauna': new Set([
    '/assets/reference/melanoxylon_brauna/semente_grade.jpg',
    '/assets/reference/melanoxylon_brauna/semente_macro.jpg',
    '/assets/reference/melanoxylon_brauna/semente_e_asas.jpg',
    '/assets/reference/melanoxylon_brauna/fruto_aberto.jpg',
  ]),
  'enterolobium-contortisiliquum': new Set([
    '/assets/reference/enterolobium_contortisiliquum/semente_grade.jpg',
    '/assets/reference/enterolobium_contortisiliquum/semente_lote.jpg',
    '/assets/reference/enterolobium_contortisiliquum/frutos_e_sementes.jpg',
  ]),
  'enterolobium-glaziovii': new Set([
    '/assets/reference/enterolobium_glaziovii/catalogo_01_L4341_sementes_papel_quad.jpg',
    '/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_01.jpg',
    '/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_02.jpg',
    '/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_04.jpg',
    '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_01.jpg',
    '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_02.jpg',
    '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_05.jpg',
    '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_08.jpg',
    '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_10.jpg',
    '/assets/reference/enterolobium_glaziovii/catalogo_02_L4760_sementes_papel_quad.jpg',
    '/assets/reference/enterolobium_glaziovii/catalogo_03_L4760_sementes_fundo_preto.jpg',
    '/assets/reference/enterolobium_glaziovii/semente_grade.jpg',
    '/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_03.jpg',
    '/assets/reference/enterolobium_glaziovii/fruto_e_sementes.jpg',
  ]),
  'macrolobium-latifolium': new Set([
    '/assets/reference/macrolobium_latifolium/01_sementes_grade_perfil.jpg',
    '/assets/reference/macrolobium_latifolium/12_sementes_grade_2x4.jpg',
    '/assets/reference/macrolobium_latifolium/11_lote_sementes_etiqueta_L4149_fundo_preto.jpg',
    '/assets/reference/macrolobium_latifolium/16_sementes_cotiledones_amarelos_macro_a.jpg',
    '/assets/reference/macrolobium_latifolium/19_semente_partida_cotiledones_amarelos_grade.jpg',
    '/assets/reference/macrolobium_latifolium/zenital_fundo_branco_02.jpg',
    '/assets/reference/macrolobium_latifolium/zenital_fundo_branco_04.jpg',
    '/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_02.jpg',
    '/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_03.jpg',
    '/assets/reference/macrolobium_latifolium/22_sementes_escuras_fundo_branco_a.jpg',
    '/assets/reference/macrolobium_latifolium/02_sementes_frutos_valvas_fundo_preto.jpg',
  ]),
  'dalbergia-nigra': new Set([
    '/assets/reference/dalbergia_nigra/01_sementes_grade_5x5_azul_a.jpg',
    '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_01.jpg',
    '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_02.jpg',
    '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_04.jpg',
    '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_05.jpg',
    '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_08.jpg',
    '/assets/reference/dalbergia_nigra/03_sementes_grade_6x5_azul.jpg',
    '/assets/reference/dalbergia_nigra/11_sementes_grade_4x4_vertical_azul.jpg',
    '/assets/reference/dalbergia_nigra/02_sementes_lote_fundo_preto_a.jpg',
    '/assets/reference/dalbergia_nigra/fundo_branco_01.jpg',
    '/assets/reference/dalbergia_nigra/fundo_branco_03.jpg',
    '/assets/reference/dalbergia_nigra/04_frutos_e_sementes_grade_azul.jpg',
    '/assets/reference/dalbergia_nigra/08_ramo_foliar_frutos_maduros_fundo_preto.jpg',
  ]),
};

type GeminiReferencePart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

let cachedVisionPartsKey = '';
let cachedVisionParts: GeminiReferencePart[] = [];
let inFlightVisionPartsBuild: { key: string; promise: Promise<GeminiReferencePart[]> } | null = null;

const VISION_REF_MAX_DIM = 1024;
const VISION_REF_JPEG_QUALITY = 82;
const VISION_REF_MIN_SHARP_DIM = 320;

function invalidateVerificationCaches(): void {
  invalidatePlateMatcherCache();
  cachedVisionPartsKey = '';
  cachedVisionParts = [];
  inFlightVisionPartsBuild = null;
}

function selectDiagnosticVisionPlates(profile: ReferenceSpeciesProfile): ReferencePlate[] {
  const curated = CURATED_VISION_PLATE_URLS[profile.id];
  if (!curated) {
    const visionCandidates = profile.plates.filter((p) => p.sendToVision);
    return visionCandidates.length > 0 ? visionCandidates : profile.plates.slice(0, 8);
  }
  const filtered = profile.plates.filter(
    (p) =>
      curated.has(p.url) ||
      p.url.includes('/custom') ||
      Boolean((p as ReferencePlate & { isCustom?: boolean }).isCustom)
  );
  // Safety guarantee: never return 0 plates when a species has plates available
  if (filtered.length > 0) {
    return filtered;
  }
  const visionCandidates = profile.plates.filter((p) => p.sendToVision);
  return visionCandidates.length > 0 ? visionCandidates : profile.plates.slice(0, 6);
}

function resolveBestSharpPlatePath(plate: ReferencePlate): string | null {
  // Prefer crisp high-resolution original (plate.filePath) over downscaled vision_*.jpg
  const originalPublicPath = path.resolve(__dirname, plate.filePath);
  const originalDistPath = path.resolve(__dirname, 'dist', plate.url.replace(/^\/+/, ''));
  const visionPublicPath = plate.visionFilePath
    ? path.resolve(__dirname, plate.visionFilePath)
    : null;
  const visionDistPath = plate.visionFilePath
    ? path.resolve(__dirname, 'dist', plate.visionFilePath.replace(/^public\/+/, ''))
    : null;

  const candidates = [
    originalPublicPath,
    originalDistPath,
    visionPublicPath,
    visionDistPath,
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function encodeSharpReferencePlate(
  absPlatePath: string,
  allowSmallFallback: boolean
): Promise<{ mimeType: string; data: string } | null> {
  try {
    const image = sharp(absPlatePath).rotate();
    const meta = await image.metadata();
    const width = meta.width || 0;
    const height = meta.height || 0;
    const maxDim = Math.max(width, height);
    if (!allowSmallFallback && maxDim > 0 && maxDim < VISION_REF_MIN_SHARP_DIM) {
      return null;
    }
    const normalizedBuffer = await image
      .resize({
        width: VISION_REF_MAX_DIM,
        height: VISION_REF_MAX_DIM,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: VISION_REF_JPEG_QUALITY, mozjpeg: true })
      .toBuffer();
    return {
      mimeType: 'image/jpeg',
      data: normalizedBuffer.toString('base64'),
    };
  } catch {
    try {
      const fallbackBase64 = fs.readFileSync(absPlatePath).toString('base64');
      const fallbackMime = absPlatePath.toLowerCase().endsWith('.png')
        ? 'image/png'
        : 'image/jpeg';
      return { mimeType: fallbackMime, data: fallbackBase64 };
    } catch {
      return null;
    }
  }
}

async function getCachedVisionReferenceParts(
  mainBankProfiles: ReferenceSpeciesProfile[],
  pdfFiles: string[],
  profiledPdfNames: Set<string>
): Promise<GeminiReferencePart[]> {
  const key =
    mainBankProfiles
      .map((p) => `${p.id}:${p.plates.map((pl) => pl.url).join(',')}`)
      .join('|') +
    '||' +
    pdfFiles.join(',');
  if (key === cachedVisionPartsKey && cachedVisionParts.length > 0) {
    return cachedVisionParts;
  }
  if (inFlightVisionPartsBuild && inFlightVisionPartsBuild.key === key) {
    return inFlightVisionPartsBuild.promise;
  }

  const buildPromise = (async (): Promise<GeminiReferencePart[]> => {
    const parts: GeminiReferencePart[] = [];
    const orderedProfiles = [...mainBankProfiles].sort(
      (a, b) => getPrioritySpeciesRank(a.id) - getPrioritySpeciesRank(b.id)
    );

    for (const profile of orderedProfiles) {
      const selectedPlates = selectDiagnosticVisionPlates(profile);
      const allowSmallFallback = selectedPlates.length <= 4;
      const isPrioritySpecies = PRIORITY_KEY_SPECIES_ORDER.includes(profile.id);
      const encodedPlates: Array<{ plate: ReferencePlate; inlineData: { mimeType: string; data: string } }> = [];

      for (const plate of selectedPlates) {
        const absPlatePath = resolveBestSharpPlatePath(plate);
        if (!absPlatePath) continue;
        const encoded = await encodeSharpReferencePlate(absPlatePath, allowSmallFallback);
        if (encoded) {
          encodedPlates.push({ plate, inlineData: encoded });
        }
      }

      if (encodedPlates.length > 0) {
        parts.push({
          text: isPrioritySpecies
            ? `[ESPÉCIE-CHAVE PRIORITÁRIA — BANCO OFICIAL: ${profile.scientificName} (${profile.popularName}) | ${encodedPlates.length} registro(s) visual(is) de referência]`
            : `[DEMAIS ESPÉCIES — BANCO OFICIAL: ${profile.scientificName} (${profile.popularName}) | ${encodedPlates.length} registro(s) visual(is) de referência]`,
        });

        for (const { plate, inlineData } of encodedPlates) {
          const shortCaption = plate.caption ? ` — ${plate.caption.slice(0, 120)}` : '';
          parts.push({
            text: `[REF ${isPrioritySpecies ? 'PRIORITÁRIA' : 'OFICIAL'}: ${profile.scientificName} (${profile.popularName}) | ${plate.part}${shortCaption}]`,
          });
          parts.push({ inlineData });
        }
      }
    }

    // Include any additional raw PDFs not yet extracted into profiles (if size permits)
    for (const fileName of pdfFiles) {
      if (profiledPdfNames.has(fileName.toLowerCase())) continue;
      const fullPath = path.join(REFERENCE_PDF_DIR, fileName);
      if (!fs.existsSync(fullPath)) continue;
      const stat = fs.statSync(fullPath);
      if (stat.size <= 10 * 1024 * 1024) {
        const pdfBase64 = fs.readFileSync(fullPath).toString('base64');
        parts.push({
          text: `[PDF EXCLUSIVO]: ${fileName}`,
        });
        parts.push({
          inlineData: {
            mimeType: 'application/pdf',
            data: pdfBase64,
          },
        });
      }
    }

    cachedVisionPartsKey = key;
    cachedVisionParts = parts;
    return parts;
  })();

  inFlightVisionPartsBuild = { key, promise: buildPromise };
  try {
    return await buildPromise;
  } finally {
    if (inFlightVisionPartsBuild?.key === key) {
      inFlightVisionPartsBuild = null;
    }
  }
}

interface PreparedUserVisualInput {
  primaryMime: string;
  primaryBase64: string;
  shadowAidBase64: string | null;
  lightingSummary: string;
}

async function prepareUserImageForVisualComparison(
  uploadedBuffer: Buffer,
  fallbackMime: string,
  fallbackBase64: string
): Promise<PreparedUserVisualInput> {
  try {
    const oriented = sharp(uploadedBuffer).rotate();
    const [stats, primaryBuffer] = await Promise.all([
      oriented.clone().stats(),
      oriented
        .clone()
        .resize({
          width: 1400,
          height: 1400,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality: 90, mozjpeg: true })
        .toBuffer(),
    ]);

    const rgbChannels = stats.channels.slice(0, 3);
    const meanBrightness =
      rgbChannels.reduce((acc, ch) => acc + ch.mean, 0) / Math.max(1, rgbChannels.length);
    const meanStdDev =
      rgbChannels.reduce((acc, ch) => acc + ch.stdev, 0) / Math.max(1, rgbChannels.length);
    const darkestPixel = Math.min(...rgbChannels.map((ch) => ch.min));
    const brightestPixel = Math.max(...rgbChannels.map((ch) => ch.max));
    const dynamicSpread = brightestPixel - darkestPixel;

    // Detect mild shadows, underexposure, uneven lighting, or low local contrast
    const hasShadowOrUnevenLight =
      meanBrightness < 120 ||
      meanStdDev < 40 ||
      (darkestPixel < 18 && dynamicSpread > 195);

    if (!hasShadowOrUnevenLight) {
      return {
        primaryMime: 'image/jpeg',
        primaryBase64: primaryBuffer.toString('base64'),
        shadowAidBase64: null,
        lightingSummary: 'Iluminação equilibrada',
      };
    }

    const brightnessLift = meanBrightness < 75 ? 1.24 : meanBrightness < 105 ? 1.14 : 1.06;
    const shadowAidBuffer = await oriented
      .clone()
      .resize({
        width: 1200,
        height: 1200,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .gamma(1.3)
      .modulate({ brightness: brightnessLift })
      .normalise({ lower: 2, upper: 98 })
      .sharpen({ sigma: 0.7 })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();

    const lightingSummary =
      meanBrightness < 85
        ? 'Foto com sombra acentuada ou pouca luz (versão auxiliar de sombras anexada para revelar contorno e marcas)'
        : meanStdDev < 40
          ? 'Foto com baixo contraste/luz suave (versão auxiliar de contraste anexada para destacar relevo e marcas)'
          : 'Foto com sombra parcial ou iluminação irregular (versão auxiliar de sombras anexada)';

    return {
      primaryMime: 'image/jpeg',
      primaryBase64: primaryBuffer.toString('base64'),
      shadowAidBase64: shadowAidBuffer.toString('base64'),
      lightingSummary,
    };
  } catch {
    return {
      primaryMime: fallbackMime,
      primaryBase64: fallbackBase64,
      shadowAidBase64: null,
      lightingSummary: 'Iluminação padrão',
    };
  }
}

function decodeDataUrlToBuffer(dataUrl: string): Buffer | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const raw = dataUrl.slice(commaIdx + 1).trim();
  if (!raw || raw.length > 4_000_000) return null;
  try {
    return Buffer.from(raw, 'base64');
  } catch {
    return null;
  }
}

function computeNormalizedRgbCorrelation(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  return denom > 1e-6 ? num / denom : 0;
}

// Stateless direct match check against the authenticated user's OWN Personal Database plates
// (never cached globally so personal images remain 100% isolated per userId).
async function findDirectPersonalPlateMatch(
  uploadedBuffer: Buffer,
  personalSpecies: PersonalSpeciesRecord[]
): Promise<{ species: PersonalSpeciesRecord; plate: PersonalPlateRecord } | null> {
  const withPlates = personalSpecies.filter((sp) => Array.isArray(sp.plates) && sp.plates.length > 0);
  if (withPlates.length === 0) return null;

  const uploadedHash = crypto.createHash('sha256').update(uploadedBuffer).digest('hex');
  let querySmallRgb: Uint8Array | null = null;
  try {
    const raw = await sharp(uploadedBuffer)
      .rotate()
      .resize(48, 48, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer();
    querySmallRgb = new Uint8Array(raw);
  } catch {
    querySmallRgb = null;
  }

  let bestScore = 0;
  let secondScore = 0;
  let bestMatch: { species: PersonalSpeciesRecord; plate: PersonalPlateRecord } | null = null;

  for (const sp of withPlates.slice(0, 40)) {
    for (const plate of sp.plates.slice(0, 8)) {
      const plateBuf = decodeDataUrlToBuffer(plate.url);
      if (!plateBuf) continue;

      const plateHash = crypto.createHash('sha256').update(plateBuf).digest('hex');
      if (plateHash === uploadedHash) {
        return { species: sp, plate };
      }

      if (!querySmallRgb) continue;
      try {
        const plateSmall = await sharp(plateBuf)
          .rotate()
          .resize(48, 48, { fit: 'fill' })
          .removeAlpha()
          .raw()
          .toBuffer();
        const score = computeNormalizedRgbCorrelation(querySmallRgb, new Uint8Array(plateSmall));
        if (score > bestScore) {
          if (bestMatch && bestMatch.species.id !== sp.id) {
            secondScore = bestScore;
          }
          bestScore = score;
          bestMatch = { species: sp, plate };
        } else if (score > secondScore && (!bestMatch || bestMatch.species.id !== sp.id)) {
          secondScore = score;
        }
      } catch {
        // Skip unreadable personal image safely
      }
    }
  }

  if (bestMatch && bestScore >= 0.94 && bestScore - secondScore >= 0.06) {
    return bestMatch;
  }
  return null;
}

// Stateless per-request builder for the authenticated user's OWN Personal Database visual plates
// (capped for performance and strictly scoped to the requesting userId).
async function buildPersonalVisionReferenceParts(
  personalSpecies: PersonalSpeciesRecord[]
): Promise<GeminiReferencePart[]> {
  if (personalSpecies.length === 0) return [];
  const parts: GeminiReferencePart[] = [];
  let totalEncodedPlates = 0;
  const MAX_PERSONAL_PLATES_TOTAL = 12;
  const MAX_PLATES_PER_PERSONAL_SPECIES = 4;

  for (const sp of personalSpecies) {
    if (totalEncodedPlates >= MAX_PERSONAL_PLATES_TOTAL) break;
    const spPlates = Array.isArray(sp.plates) ? sp.plates.slice(0, MAX_PLATES_PER_PERSONAL_SPECIES) : [];
    const encodedForSpecies: Array<{ plate: PersonalPlateRecord; data: string }> = [];

    for (const plate of spPlates) {
      if (totalEncodedPlates >= MAX_PERSONAL_PLATES_TOTAL) break;
      const buf = decodeDataUrlToBuffer(plate.url);
      if (!buf) continue;
      try {
        const normalized = await sharp(buf)
          .rotate()
          .resize({ width: 896, height: 896, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 80, mozjpeg: true })
          .toBuffer();
        encodedForSpecies.push({ plate, data: normalized.toString('base64') });
        totalEncodedPlates += 1;
      } catch {
        // Ignore malformed image
      }
    }

    if (encodedForSpecies.length > 0) {
      parts.push({
        text: `[BANCO DE DADOS PESSOAL DA CONTA: ${sp.scientificName} (${sp.popularName}) | ${encodedForSpecies.length} imagem(ns) armazenada(s)]`,
      });
      for (const { plate, data } of encodedForSpecies) {
        const shortCaption = plate.caption ? ` — ${plate.caption.slice(0, 120)}` : '';
        parts.push({
          text: `[REF PESSOAL: ${sp.scientificName} (${sp.popularName}) | ${plate.part}${shortCaption}]`,
        });
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data,
          },
        });
      }
    }
  }

  return parts;
}

function getGenAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'sementia-api' });
});

app.get('/api/reference-pdfs', (_req, res) => {
  const files = getReferencePdfFiles();
  const activeProfiles = getActiveReferenceProfiles(files);
  const allMainProfiles = getMainBankProfiles();
  const allFileNames = Array.from(
    new Set([...files, ...activeProfiles.map((p) => p.pdfFile)])
  ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  res.json({
    count: allFileNames.length,
    files: allFileNames,
    species: allMainProfiles.map((p) => ({
      scientificName: p.scientificName,
      popularName: p.popularName,
      family: p.family,
      pdfFile: p.pdfFile,
      hasPlatesOnDisk: hasExtractedPlatesOnDisk(p),
    })),
  });
});

// === SISTEMA DE CONTAS INDIVIDUAIS E PROTEÇÃO DO BANCO DE DADOS OFICIAL ===

interface AuthenticatedRequest extends express.Request {
  authAccount?: PublicAccountInfo;
  authToken?: string;
}

function extractBearerToken(req: express.Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const token = extractBearerToken(req);
  const account = verifySessionToken(__dirname, token);
  if (!account || !token) {
    res.status(401).json({
      error: 'Faça login na sua conta individual para acessar ou salvar seus dados.',
    });
    return;
  }
  (req as AuthenticatedRequest).authAccount = account;
  (req as AuthenticatedRequest).authToken = token;
  next();
}

function requireOwner(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): void {
  const token = extractBearerToken(req);
  const account = verifySessionToken(__dirname, token);
  if (!account || !token) {
    res.status(401).json({
      error: 'Autenticação necessária para esta operação.',
    });
    return;
  }
  if (account.role !== 'owner') {
    res.status(403).json({
      error:
        'Ação bloqueada: apenas a conta do dono pode adicionar, editar ou remover itens do Banco de Dados Oficial. Use o seu Banco de Dados Pessoal.',
    });
    return;
  }
  (req as AuthenticatedRequest).authAccount = account;
  (req as AuthenticatedRequest).authToken = token;
  next();
}

app.get('/api/auth/status', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const token = extractBearerToken(req);
  const account = verifySessionToken(__dirname, token);
  res.json({
    authenticated: Boolean(account),
    account,
    ownerEmail: getConfiguredOwnerEmail(),
    ownerConfigured: isOwnerConfigured(__dirname),
    ownerManagedByEnv: isOwnerEnvPasswordConfigured(),
  });
});

app.post('/api/auth/register', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName : username;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = await runIndexMutation(() =>
      registerStandardAccount(__dirname, {
        username,
        displayName,
        password,
      })
    );
    res.status(201).json(result);
  } catch (err: unknown) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Não foi possível criar a conta.',
    });
  }
});

app.post('/api/auth/login', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = authenticateAccount(__dirname, { username, password });
    res.json(result);
  } catch (err: unknown) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Credenciais inválidas.',
    });
  }
});

app.post('/api/auth/claim-owner', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    if (isOwnerConfigured(__dirname)) {
      res.status(409).json({
        error: 'A conta do dono já está configurada. Faça login em Acesso do Dono.',
      });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName : undefined;
    const result = await runIndexMutation(() =>
      claimOwnerAccount(__dirname, password, displayName)
    );
    res.status(201).json(result);
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível configurar a senha do dono.',
    });
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const token = extractBearerToken(req);
  if (token) {
    revokeSessionToken(token);
  }
  res.json({ ok: true });
});

// === CAIXA INDIVIDUAL DO USUÁRIO (100% ISOLADA POR ACCOUNT ID COM LOCK POR USUÁRIO) ===

app.get('/api/account/workspace', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const account = (req as AuthenticatedRequest).authAccount!;
  const workspace = getAccountWorkspace(__dirname, account.accountId);
  res.json({
    account,
    userId: account.accountId,
    personalSpecies: workspace.personalSpecies,
    gallery: workspace.gallery,
    arboretumWhatsApp: workspace.arboretumWhatsApp,
    databaseSources: workspace.databaseSources,
  });
});

app.post('/api/account/species', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const payload = req.body as PersonalSpeciesPayload;
    const species = await runAccountMutation(account.accountId, () =>
      addPersonalSpecies(__dirname, account.accountId, payload)
    );
    res.status(201).json({ ok: true, userId: account.accountId, species });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível adicionar a espécie ao seu Banco de Dados Pessoal.',
    });
  }
});

app.put('/api/account/species/:id', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const speciesId = String(req.params.id || '').trim();
    const payload = req.body as Partial<PersonalSpeciesPayload>;
    const species = await runAccountMutation(account.accountId, () =>
      updatePersonalSpecies(__dirname, account.accountId, speciesId, payload)
    );
    res.json({ ok: true, userId: account.accountId, species });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar a espécie pessoal.',
    });
  }
});

app.delete('/api/account/species/:id', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const account = (req as AuthenticatedRequest).authAccount!;
  const speciesId = String(req.params.id || '').trim();
  const removed = await runAccountMutation(account.accountId, () =>
    deletePersonalSpecies(__dirname, account.accountId, speciesId)
  );
  if (!removed) {
    res.status(404).json({ error: 'Espécie não encontrada no seu Banco Pessoal.' });
    return;
  }
  res.json({ ok: true, userId: account.accountId, removedId: speciesId });
});

app.post('/api/account/species/:id/plates', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const speciesId = String(req.params.id || '').trim();
    const { imageBase64, part, caption } = req.body as {
      imageBase64?: string;
      part?: string;
      caption?: string;
    };
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Envie uma imagem válida para sua espécie pessoal.' });
      return;
    }
    const plate = await runAccountMutation(account.accountId, () =>
      addPersonalSpeciesPlate(__dirname, account.accountId, speciesId, {
        imageBase64,
        part,
        caption,
      })
    );
    res.status(201).json({ ok: true, userId: account.accountId, plate });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error ? err.message : 'Não foi possível adicionar a imagem.',
    });
  }
});

app.delete('/api/account/species/:id/plates/:plateId', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const account = (req as AuthenticatedRequest).authAccount!;
  const speciesId = String(req.params.id || '').trim();
  const plateId = String(req.params.plateId || '').trim();
  const removed = await runAccountMutation(account.accountId, () =>
    deletePersonalSpeciesPlate(__dirname, account.accountId, speciesId, plateId)
  );
  if (!removed) {
    res.status(404).json({ error: 'Imagem não encontrada no seu Banco Pessoal.' });
    return;
  }
  res.json({ ok: true, userId: account.accountId, removedPlateId: plateId });
});

app.post('/api/account/gallery', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const { species, capturedImage, materialType, userId, requestId } = req.body as {
      species?: Record<string, unknown>;
      capturedImage?: string;
      materialType?: string;
      userId?: string;
      requestId?: string;
    };
    if (
      typeof userId === 'string' &&
      userId.trim() &&
      userId.trim() !== account.accountId
    ) {
      res.status(403).json({
        error:
          'Sessão alterada: este registro pertence a outra conta e não foi gravado para evitar mistura de dados.',
      });
      return;
    }
    if (!species || !capturedImage) {
      res.status(400).json({ error: 'Espécie e imagem são obrigatórias para a Minha Galeria.' });
      return;
    }
    const entry = await runAccountMutation(account.accountId, () =>
      savePersonalGalleryEntry(__dirname, account.accountId, {
        species,
        capturedImage,
        materialType,
      })
    );
    res.status(201).json({
      ok: true,
      userId: account.accountId,
      requestId: typeof requestId === 'string' ? requestId.trim() : undefined,
      entry,
    });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar o registro na sua Minha Galeria.',
    });
  }
});

app.delete('/api/account/gallery/:entryId', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const account = (req as AuthenticatedRequest).authAccount!;
  const entryId = String(req.params.entryId || '').trim();
  const removed = await runAccountMutation(account.accountId, () =>
    deletePersonalGalleryEntry(__dirname, account.accountId, entryId)
  );
  if (!removed) {
    res.status(404).json({ error: 'Registro não encontrado na sua Minha Galeria.' });
    return;
  }
  res.json({ ok: true, userId: account.accountId, removedEntryId: entryId });
});

app.put('/api/account/settings', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const workspace = await runAccountMutation(account.accountId, () =>
      updatePersonalSettings(__dirname, account.accountId, {
        arboretumWhatsApp: req.body?.arboretumWhatsApp,
        databaseSources: req.body?.databaseSources,
      })
    );
    res.json({
      ok: true,
      userId: account.accountId,
      arboretumWhatsApp: workspace.arboretumWhatsApp,
      databaseSources: workspace.databaseSources,
    });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar as preferências da conta.',
    });
  }
});

// === BANCO DE DADOS OFICIAL (Leitura para todos · Escrita/Edição/Exclusão APENAS para o Dono) ===
const BUILT_IN_IDS = new Set(REFERENCE_SPECIES_PROFILES.map((p) => p.id));

app.get('/api/database', (_req, res) => {
  const profiles = getDatabaseProfiles(__dirname);
  const removedBuiltInCount = REFERENCE_SPECIES_PROFILES.filter(
    (p) => !profiles.some((active) => active.id === p.id)
  ).length;

  res.json({
    species: profiles.map((p) => ({
      id: p.id,
      pdfFile: p.pdfFile,
      additionalPdfFiles: p.additionalPdfFiles || [],
      scientificName: p.scientificName,
      searchAliases: p.searchAliases || [],
      popularName: p.popularName,
      family: p.family,
      genus: p.genus,
      plantType: p.plantType,
      origin: p.origin,
      environment: p.environment,
      reproduction: p.reproduction,
      height: p.height,
      leaves: p.leaves,
      flowers: p.flowers,
      flowering: p.flowering,
      fruits: p.fruits,
      seeds: p.seeds,
      bark: p.bark,
      seedTable: p.seedTable,
      differentialDiagnosis: p.differentialDiagnosis,
      authorizedSources: p.authorizedSources,
      plates: p.plates.map((pl) => ({
        part: pl.part,
        caption: pl.caption,
        url: pl.url,
        sendToVision: pl.sendToVision,
      })),
      isBuiltIn: BUILT_IN_IDS.has(p.id),
      isOfficial: true,
    })),
    removedBuiltInCount,
  });
});

app.post('/api/database/species', requireOwner, (req, res) => {
  try {
    const payload = req.body as AddSpeciesPayload;
    const result = addSpeciesToDatabase(__dirname, payload);
    invalidateVerificationCaches();
    res.status(result.mergedIntoExisting ? 200 : 201).json({
      ok: true,
      mergedIntoExisting: result.mergedIntoExisting,
      species: result.species,
    });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível adicionar a espécie ao Banco de Dados Oficial.',
    });
  }
});

app.put('/api/database/species/:id', requireOwner, (req, res) => {
  try {
    const speciesId = String(req.params.id || '').trim();
    const payload = req.body as Partial<AddSpeciesPayload>;
    const updated = updateSpeciesInDatabase(__dirname, speciesId, payload);
    invalidateVerificationCaches();
    res.json({ ok: true, species: updated });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível editar a espécie no Banco de Dados Oficial.',
    });
  }
});

app.post('/api/database/species/:id/plates', requireOwner, (req, res) => {
  try {
    const speciesId = String(req.params.id || '').trim();
    const { imageBase64, part, caption } = req.body as {
      imageBase64?: string;
      part?: string;
      caption?: string;
    };
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({ error: 'Envie uma imagem válida para adicionar ao Banco de Dados Oficial.' });
      return;
    }
    const { plate, duplicate } = addPlateToDatabaseSpecies(__dirname, speciesId, {
      imageBase64,
      part,
      caption,
    });
    if (!duplicate) {
      invalidateVerificationCaches();
    }
    res.status(duplicate ? 200 : 201).json({ ok: true, plate, duplicate });
  } catch (err: unknown) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Não foi possível adicionar a imagem.',
    });
  }
});

// Owner-only: Fetch verified botanical IMAGES from trusted scientific sources for official species
app.get('/api/database/species/:id/trusted-images', requireOwner, async (req, res) => {
  try {
    const speciesId = String(req.params.id || '').trim();
    const existingUrls = getExistingSourceUrlsForSpecies(__dirname, speciesId);
    const { species, candidates } = await fetchTrustedImagesForMainSpecies(
      speciesId,
      existingUrls
    );
    res.json({
      speciesId: species.id,
      scientificName: species.scientificName,
      popularName: species.popularName,
      images: candidates,
    });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível buscar imagens confiáveis para esta espécie.',
    });
  }
});

// Owner-only: Import a verified botanical image into an official species
app.post('/api/database/species/:id/import-trusted-image', requireOwner, async (req, res) => {
  try {
    const speciesId = String(req.params.id || '').trim();
    const { imageUrl, part, sourceName } = req.body as {
      imageUrl?: string;
      part?: string;
      sourceName?: string;
    };
    if (!imageUrl || typeof imageUrl !== 'string') {
      res.status(400).json({ error: 'URL da imagem confiável não informada.' });
      return;
    }

    const { imageBase64, sha256, normalizedUrl } =
      await downloadAndOptimizeTrustedImage(imageUrl);

    const safePart = (part || 'Semente / Referência').trim();
    const safeSource = (sourceName || 'Fonte científica confiável').trim();
    const { plate, duplicate } = addPlateToDatabaseSpecies(__dirname, speciesId, {
      imageBase64,
      part: safePart,
      caption: `${safePart} (${safeSource})`,
      sourceUrl: normalizedUrl,
      contentHash: sha256,
    });

    if (!duplicate) {
      invalidateVerificationCaches();
    }

    res.status(duplicate ? 200 : 201).json({ ok: true, plate, duplicate });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível importar a imagem desta fonte confiável.',
    });
  }
});

app.delete('/api/database/species/:id', requireOwner, (req, res) => {
  const speciesId = String(req.params.id || '').trim();
  const removed = removeSpeciesFromDatabase(__dirname, speciesId);
  if (!removed) {
    res.status(404).json({ error: 'Espécie não encontrada no Banco de Dados Oficial.' });
    return;
  }
  invalidateVerificationCaches();
  res.json({ ok: true, removedId: speciesId });
});

app.delete('/api/database/species/:id/plates', requireOwner, (req, res) => {
  const speciesId = String(req.params.id || '').trim();
  const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (!url) {
    res.status(400).json({ error: 'URL da imagem não informada.' });
    return;
  }
  const removed = removePlateFromDatabaseSpecies(__dirname, speciesId, url);
  if (!removed) {
    res.status(404).json({ error: 'Imagem não encontrada no Banco de Dados Oficial.' });
    return;
  }
  invalidateVerificationCaches();
  res.json({ ok: true, removedUrl: url });
});

app.post('/api/database/restore-defaults', requireOwner, (_req, res) => {
  restoreBuiltInDatabaseDefaults(__dirname);
  invalidateVerificationCaches();
  res.json({ ok: true });
});

// Live search in official JBRJ / Reflora — Flora e Funga do Brasil strictly restricted to Fabaceae
app.get('/api/fabaceae-search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 3) {
    res.status(400).json({ error: 'Digite ao menos 3 caracteres do nome científico em FABACEAE.' });
    return;
  }
  const normalizedQuery = q
    .replace(/\benchinata\b/gi, 'echinata')
    .replace(/\bmacrolobrum\b/gi, 'Macrolobium')
    .replace(/\btalifolium\b/gi, 'latifolium');
  const record = await fetchRefloraFabaceaeTaxon(normalizedQuery);
  res.json({
    query: q,
    found: Boolean(record),
    record,
  });
});

// Live session initialization for Programa Arboretum / Jabot (arbo.jbrj.gov.br) FABACEAE search
app.post('/api/jabot-fabaceae/session', async (_req, res) => {
  try {
    const session = await initJabotFabaceaeSession();
    res.json(session);
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Não foi possível conectar ao portal Programa Arboretum / Jabot agora.';
    res.status(502).json({ error: msg });
  }
});

// Live authenticated query on Programa Arboretum / Jabot (Família = FABACEAE + user verification code)
app.post('/api/jabot-fabaceae/query', async (req, res) => {
  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
  const captchaCode = typeof req.body?.captchaCode === 'string' ? req.body.captchaCode.trim() : '';
  const genus = typeof req.body?.genus === 'string' ? req.body.genus.trim() : '';
  const species = typeof req.body?.species === 'string' ? req.body.species.trim() : '';
  const withImageOnly = req.body?.withImageOnly !== false;

  if (!captchaCode) {
    res.status(400).json({
      error: 'Digite o código de verificação exatamente como exibido na imagem do portal Jabot.',
    });
    return;
  }

  try {
    const result = await queryJabotFabaceae({
      sessionId,
      captchaCode,
      genus,
      species,
      withImageOnly,
    });

    // If a specific genus/species or first specimen was returned, also enrich with official Reflora live data
    const taxonForReflora =
      genus && species
        ? `${genus} ${species}`
        : result.specimens[0]?.scientificName
            ?.split(/\s+/)
            .slice(0, 2)
            .join(' ') || '';

    const refloraRecord = taxonForReflora
      ? await fetchRefloraFabaceaeTaxon(taxonForReflora)
      : null;

    res.json({
      ...result,
      refloraRecord,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Não foi possível consultar o portal Programa Arboretum / Jabot agora.';
    res.status(502).json({ error: msg });
  }
});

app.post('/api/identify', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const body = (req.body || {}) as IdentifyRequestBody;
  const requestId = sanitizeRequestId(body.requestId);

  // Bind every stateless analysis strictly to the authenticated session accountId when present
  const bearerToken = extractBearerToken(req);
  const verifiedAccount = verifySessionToken(__dirname, bearerToken);
  const rawBodyUserId = typeof body.userId === 'string' ? body.userId.trim() : '';

  if (verifiedAccount && rawBodyUserId && rawBodyUserId !== verifiedAccount.accountId) {
    res.status(403).json({
      requestId,
      userId: verifiedAccount.accountId,
      error:
        'Sessão alterada durante o envio. Envie a foto novamente na conta ativa para manter o isolamento dos seus dados.',
    });
    return;
  }

  const resolvedUserId =
    verifiedAccount?.accountId ||
    (SAFE_ACCOUNT_ID_RE.test(rawBodyUserId) ? rawBodyUserId : '');

  try {
    const { imageBase64, mimeType, arboretumCatalog = [] } = body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({
        requestId,
        userId: resolvedUserId,
        error:
          'Imagem não enviada. Nenhuma catalogação pode ser realizada sem o envio prévio de uma imagem.',
      });
      return;
    }

    const validMime =
      typeof mimeType === 'string' && mimeType.startsWith('image/')
        ? mimeType
        : 'image/jpeg';

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    if (cleanBase64.length > 14 * 1024 * 1024) {
      res.status(413).json({
        requestId,
        userId: resolvedUserId,
        error:
          'A imagem é muito grande. Tente capturar novamente ou escolher uma foto menor.',
      });
      return;
    }

    const pdfFiles = getReferencePdfFiles();
    const preloadedProfiles = getActiveReferenceProfiles(pdfFiles);

    if (pdfFiles.length === 0 && preloadedProfiles.length === 0) {
      res.json({
        requestId,
        userId: resolvedUserId,
        isMatchedSeed: false,
        isPlantMaterial: false,
        verificationResult: 'erro de verificação',
        catalogStatus: 'Não catalogado',
        analyzedPart: 'Amostra enviada aguardando PDFs de referência',
        confidence: 'Nenhuma',
        pdfEvidence:
          'Nenhum PDF de referência foi carregado no banco de dados exclusivo do aplicativo SementIA. Como é estritamente proibido utilizar conhecimento externo fora dos PDFs de referência, a verificação não pode ser concluída.',
        limitations:
          'O banco de dados exclusivo de PDFs de referência ainda não recebeu os documentos. Envie os PDFs para habilitar a comparação morfológica detalhe por detalhe.',
        foundInArboretum: false,
        expandedToHerbaria: false,
        matchedCatalogId: '',
        databaseSource: 'Banco de PDFs de Referência (aguardando envio)',
        materialType: 'Não verificado',
        scientificName: '',
        popularName: '',
        family: '',
        genus: '',
        plantType: '',
        origin: '',
        environment: '',
        reproduction: '',
        height: '',
        leaves: '',
        flowers: '',
        flowering: '',
        fruits: '',
        seeds: '',
        summary: '',
        referenceImages: [],
      });
      return;
    }

    const activeProfiles = getActiveReferenceProfiles(pdfFiles);
    const mainBankProfiles = getMainBankProfiles();
    const profiledPdfNames = new Set(
      mainBankProfiles.flatMap((p) => [
        p.pdfFile.toLowerCase(),
        ...(p.additionalPdfFiles || []).map((f) => f.toLowerCase()),
      ])
    );
    const uploadedBuffer = Buffer.from(cleanBase64, 'base64');

    // Helper: Execute Stage 2 live search on the authorized Fabaceae portals/links
    // when AI key is absent or in quota cooldown (without losing requestId/userId binding).
    const sendLiveAuthorizedPortalsFallback = async () => {
      const analyzedPartText =
        'Semente, folha ou flor enviada (sem correspondência direta no Banco de Dados principal)';
      const [localVisual, fabaceaeFallback] = await Promise.all([
        analyzeUploadedImageLocally(uploadedBuffer),
        buildFabaceaeFallbackInfo(
          analyzedPartText,
          '',
          mainBankProfiles.map((p) => p.scientificName).slice(0, 4)
        ),
      ]);
      const observedTable = buildLocalObservedSeedTable(localVisual, analyzedPartText);

      res.json({
        requestId,
        userId: resolvedUserId,
        isMatchedSeed: false,
        isPlantMaterial: true,
        verificationResult: 'erro de verificação',
        catalogStatus: 'Não catalogado',
        analyzedPart: analyzedPartText,
        confidence: 'Incerta — fora do banco principal (Etapa 2 disponível)',
        imageQuality: 'Verificação visual completa indisponível no momento — recomenda-se nova foto bem focada sobre folha A4 branca ou consulta direta nos portais FABACEAE.',
        morphologicalJustification:
          'Não foi possível confirmar com segurança alta compatibilidade morfológica com nenhuma das 7 espécies do Banco de Dados principal (Enterolobium contortisiliquum, Schizolobium parahyba, Enterolobium glaziovii, Paubrasilia echinata, Melanoxylon brauna, Macrolobium latifolium e Dalbergia nigra). Por critério rígido anti-falso positivo, nenhum resultado foi presumido.',
        differentialComparison:
          'Compare diretamente formato/contorno, presença de pleurograma, posição do hilo, textura do tegumento e proporção contra as pranchas oficiais da família FABACEAE nos portais autorizados abaixo.',
        pdfEvidence:
          'A semente, folha ou flor enviada não pôde ser confirmada com alta segurança em nenhuma das 7 espécies do Banco de Dados principal (Enterolobium contortisiliquum, Schizolobium parahyba, Enterolobium glaziovii, Paubrasilia echinata, Melanoxylon brauna, Macrolobium latifolium e Dalbergia nigra). Acione o botão "Consultar herbários digitais" para consultar ao vivo arbo.jbrj.gov.br (com Família = FABACEAE e código de verificação), specieslink.net / ++speciesLink network e reflora.jbrj.gov.br.',
        limitations:
          'Nenhuma catalogação foi adicionada à Minha Galeria. Utilize a consulta nos portais autorizados filtrada por FABACEAE ou envie uma nova foto sobre folha A4 branca limpa, tirada de cima (visão superior) e bem focada.',
        seedTable: observedTable,
        fabaceaeFallback,
        notPlantReason: '',
        foundInArboretum: false,
        expandedToHerbaria: true,
        matchedCatalogId: '',
        databaseSource: 'Banco de Dados SementIA -> Busca ao vivo nos Portais FABACEAE',
        materialType: analyzedPartText,
        scientificName: '',
        popularName: '',
        family: '',
        genus: '',
        plantType: '',
        origin: '',
        environment: '',
        reproduction: '',
        height: '',
        leaves: '',
        flowers: '',
        flowering: '',
        fruits: '',
        seeds: '',
        summary: '',
        referenceImages: [],
      });
    };

    // Priority Step 1: Direct visual comparison against ALL official plates extracted
    // from the active reference PDFs & custom plates added in Banco de Dados.
    try {
      const directMatch = await findDirectReferencePlateMatch(
        uploadedBuffer,
        __dirname,
        activeProfiles
      );

      if (directMatch) {
        const { profile, plate } = directMatch;
        const matchedLocal = arboretumCatalog.find(
          (item) =>
            item.scientificName.toLowerCase() === profile.scientificName.toLowerCase()
        );
        const evidence = buildDirectPlateEvidence(profile, plate);
        const observations = buildDirectPlateObservations(profile, plate);
        const directJustification = `Correspondência direta confirmada com a prancha oficial (${plate.caption}). Traços morfológicos diagnósticos verificados: Formato/contorno — ${profile.seedTable.shapeContour} Coloração — ${profile.seedTable.color} Tegumento/textura — ${profile.seedTable.glossTexture} Proporção — ${profile.seedTable.proportion}`;
        const directDifferential = profile.differentialDiagnosis;

        res.json({
          requestId,
          userId: resolvedUserId,
          isMatchedSeed: true,
          isPlantMaterial: true,
          verificationResult: profile.scientificName,
          catalogStatus: 'Catalogado',
          analyzedPart: plate.part,
          confidence: 'Alta',
          imageQuality: 'Adequada — correspondência direta com prancha oficial de referência.',
          morphologicalJustification: directJustification,
          differentialComparison: directDifferential,
          pdfEvidence: evidence,
          limitations: observations,
          foundInArboretum: true,
          expandedToHerbaria: false,
          matchedCatalogId: matchedLocal?.id || '',
          databaseSource: `${profile.pdfFile} · Banco SementIA / Fabaceae`,
          materialType: plate.part,
          scientificName: profile.scientificName,
          popularName: profile.popularName,
          family: profile.family,
          genus: profile.genus,
          plantType: profile.plantType,
          origin: profile.origin,
          environment: profile.environment,
          reproduction: profile.reproduction,
          height: profile.height,
          leaves: profile.leaves,
          flowers: profile.flowers,
          flowering: profile.flowering,
          fruits: profile.fruits,
          seeds: profile.seeds,
          seedTable: profile.seedTable,
          summary: evidence,
          referenceImages: profile.plates.map((pl) => pl.url),
        });
        return;
      }
    } catch (directErr: unknown) {
      console.warn(
        '[SementIA direct plate check skipped]:',
        directErr instanceof Error ? directErr.message : String(directErr)
      );
    }

    // Load the authenticated user's OWN Personal Database (strictly isolated by verifiedAccount.accountId)
    const personalSpecies: PersonalSpeciesRecord[] = verifiedAccount
      ? getAccountWorkspace(__dirname, verifiedAccount.accountId).personalSpecies || []
      : [];

    // Priority Step 1B: Direct visual match against the authenticated user's OWN Personal Database images
    if (personalSpecies.length > 0) {
      try {
        const directPersonalMatch = await findDirectPersonalPlateMatch(
          uploadedBuffer,
          personalSpecies
        );
        if (directPersonalMatch) {
          const { species: sp, plate } = directPersonalMatch;
          const directEvidence = `Correspondência visual direta confirmada no Banco de Dados Pessoal da conta para ${sp.scientificName} (${sp.popularName}) — imagem armazenada: ${plate.caption}.`;
          const directJustification = `Correspondência direta confirmada com a imagem armazenada no Banco de Dados Pessoal (${plate.caption}). Dados cadastrados no banco: Formato/contorno — ${sp.seedTable.shapeContour}; Coloração — ${sp.seedTable.color}; Textura/brilho — ${sp.seedTable.glossTexture}; Proporção — ${sp.seedTable.proportion}.`;
          res.json({
            requestId,
            userId: resolvedUserId,
            isMatchedSeed: true,
            isPlantMaterial: true,
            verificationResult: sp.scientificName,
            catalogStatus: 'Catalogado',
            analyzedPart: plate.part || 'Semente',
            confidence: 'Alta',
            imageQuality: 'Adequada — correspondência direta com imagem armazenada no Banco de Dados Pessoal.',
            morphologicalJustification: directJustification,
            differentialComparison: sp.notes || `Correspondência confirmada diretamente no Banco de Dados Pessoal da conta (${sp.scientificName}).`,
            pdfEvidence: directEvidence,
            limitations: 'Dados exibidos exatamente conforme armazenados no Banco de Dados Pessoal da sua conta.',
            foundInArboretum: true,
            expandedToHerbaria: false,
            matchedCatalogId: sp.id,
            databaseSource: 'Banco de Dados Pessoal da Conta · SementIA',
            materialType: plate.part || 'Semente',
            scientificName: sp.scientificName,
            popularName: sp.popularName,
            family: sp.family,
            genus: sp.genus,
            plantType: sp.plantType,
            origin: sp.origin,
            environment: sp.environment,
            reproduction: sp.reproduction,
            height: sp.height,
            leaves: sp.leaves,
            flowers: sp.flowers,
            flowering: sp.flowering,
            fruits: sp.fruits,
            seeds: sp.seeds,
            seedTable: sp.seedTable,
            summary: directEvidence,
            referenceImages: sp.plates.map((pl) => pl.url),
          });
          return;
        }
      } catch (personalDirectErr: unknown) {
        console.warn(
          '[SementIA direct personal plate check skipped]:',
          personalDirectErr instanceof Error ? personalDirectErr.message : String(personalDirectErr)
        );
      }
    }

    const ai = getGenAIClient();
    if (!ai || Date.now() < allModelsQuotaCooldownUntil) {
      await sendLiveAuthorizedPortalsFallback();
      return;
    }

    // Use in-memory cached high-resolution official visual references + stateless per-user personal references + shadow-aware user photo preparation
    const [officialReferenceParts, personalReferenceParts, preparedUserVisual] = await Promise.all([
      getCachedVisionReferenceParts(mainBankProfiles, pdfFiles, profiledPdfNames),
      buildPersonalVisionReferenceParts(personalSpecies),
      prepareUserImageForVisualComparison(uploadedBuffer, validMime, cleanBase64),
    ]);
    const referenceParts: GeminiReferencePart[] = [
      ...officialReferenceParts,
      ...personalReferenceParts,
    ];

    const catalogListText =
      arboretumCatalog.length > 0
        ? arboretumCatalog
            .slice(0, 120)
            .map((sp) => `${sp.id}: ${sp.scientificName} (${sp.popularName})`)
            .join(' | ')
        : 'Nenhum item catalogado manualmente.';

    const orderedMainProfiles = [...mainBankProfiles].sort(
      (a, b) => getPrioritySpeciesRank(a.id) - getPrioritySpeciesRank(b.id)
    );
    const officialSpeciesNamesList = orderedMainProfiles
      .map((p) => `${p.scientificName} (${p.popularName})`)
      .join(', ');
    const personalSpeciesNamesList = personalSpecies
      .map((p) => `${p.scientificName} (${p.popularName}) [Banco Pessoal]`)
      .join(', ');
    const speciesNamesList = personalSpeciesNamesList
      ? `${officialSpeciesNamesList} | Banco Pessoal: ${personalSpeciesNamesList}`
      : officialSpeciesNamesList;

    const BUILT_IN_PROMPT_IDS = new Set([
      'paubrasilia-echinata',
      'melanoxylon-brauna',
      'enterolobium-contortisiliquum',
      'enterolobium-glaziovii',
      'schizolobium-parahyba',
      'macrolobium-latifolium',
      'dalbergia-nigra',
    ]);
    const extraOfficialProfiles = mainBankProfiles.filter(
      (p) => !BUILT_IN_PROMPT_IDS.has(p.id)
    );
    const extraOfficialProfilesText =
      extraOfficialProfiles.length > 0
        ? `\nESPÉCIES OFICIAIS ADICIONAIS CADASTRADAS NO BANCO:\n${extraOfficialProfiles
            .map(
              (p, idx) =>
                `${idx + 8}. **${p.scientificName}** (${p.popularName} · ${p.family}):\n   - Sementes: ${p.seeds}\n   - Contorno/proporção: ${p.seedTable.shapeContour} | ${p.seedTable.proportion}\n   - Cor/textura: ${p.seedTable.color} | ${p.seedTable.glossTexture}\n   - Diferenciação: ${p.differentialDiagnosis}`
            )
            .join('\n')}\n`
        : '';

    const personalProfilesText =
      personalSpecies.length > 0
        ? `\nBANCO DE DADOS PESSOAL DA CONTA (${personalSpecies.length} espécie(s) armazenada(s) pelo usuário — use SOMENTE os dados reais abaixo sem inventar nada):\n${personalSpecies
            .slice(0, 30)
            .map(
              (p, idx) =>
                `P${idx + 1}. **${p.scientificName}** (${p.popularName} · ${p.family} · ${p.plates.length} imagem(ns) armazenada(s)):\n   - Sementes: ${p.seeds}\n   - Contorno/proporção: ${p.seedTable.shapeContour} | ${p.seedTable.proportion}\n   - Cor/textura: ${p.seedTable.color} | ${p.seedTable.glossTexture}${p.notes ? `\n   - Notas do banco pessoal: ${p.notes}` : ''}`
            )
            .join('\n')}\n`
        : '';

    const systemInstruction = `Você é o motor botânico de **ALTA PRECISÃO E COMPARAÇÃO VISUAL LADO A LADO** do aplicativo SementIA, especializado na busca completa em **TODOS os bancos de dados, arquivos PDF e galerias disponíveis dentro do aplicativo** (Banco de Dados Oficial do SementIA, PDFs e registros visuais específicos cadastrados, Banco de Dados Pessoal da conta ativa quando houver e catálogo interno) para identificação morfológica rigorosa de **sementes, ramos, folhas, flores e frutos/vagens** da família **FABACEAE**.

PRINCÍPIO INEGOCIÁVEL — USO OBRIGATÓRIO DAS IMAGENS DOS BANCOS, PDFs E GALERIAS COMO BASE VISUAL:
1. **NUNCA faça identificações apenas por suposição ou memória genérica!** Use OBRIGATORIAMENTE as imagens armazenadas nos bancos de dados, arquivos PDF e galerias do próprio aplicativo (anexadas nesta requisição) como padrão visual principal de comparação lado a lado, confrontando detalhadamente: **formato e contorno (incluindo curvaturas, cavas e pontas/saliências na base/hilo), coloração exata e marcas/manchas/faixas, textura e brilho, espessura e proporção relativa**.
2. **ATENÇÃO E FOCO PRIORITÁRIO NAS 4 ESPÉCIES-CHAVE DO BANCO DE DADOS** (cujas fotos dos bancos e PDFs estão em primeiro lugar no pacote visual):
   - **Pau-brasil** (*Paubrasilia echinata*)
   - **Orelha-de-macaco** (*Enterolobium glaziovii*)
   - **Óleo-de-comerenbá / Óleo-comumbá** (*Macrolobium latifolium*)
   - **Jacarandá-da-bahia** (*Dalbergia nigra*)
3. **SEM DEIXAR DE VERIFICAR TODAS AS DEMAIS ESPÉCIES DO APLICATIVO**: compare também cuidadosamente contra *Melanoxylon brauna* (Braúna), *Enterolobium contortisiliquum* (Tamboril), *Schizolobium parahyba* (Guapuruvu), quaisquer espécies oficiais adicionais e todas as espécies armazenadas no **Banco de Dados Pessoal da conta** (quando presentes).
4. **REGRA ANTI-CHUTE POR COR ESCURA GENÉRICA (CORREÇÃO OBRIGATÓRIA DE CONFUSÕES VISUAIS)**:
   - **JAMAIS classifique uma semente como *Macrolobium latifolium* apenas por ser escura ou achatada!**
   - Antes de confirmar qualquer resultado, confronte a foto enviada lado a lado com **TODAS** as imagens de referência cadastradas nos PDFs e bancos do aplicativo.
   - **Pau-brasil (*Paubrasilia echinata*) vs. Óleo-de-comerenbá / Óleo-comumbá (*Macrolobium latifolium*)**: SÓ identifique como *Macrolobium latifolium* se o formato, a grande proporção (~2,0–3,5 cm), a textura coriácea fortemente rugosa/profundamente sulcada com bordas lisas espessadas (ou cotilédones amarelo-vivos expostos) e o contorno forem REALMENTE iguais às fotos de referência de *Macrolobium latifolium* e diferentes das de *Paubrasilia echinata*. Se a foto corresponder às imagens de referência do Pau-brasil (inclusive sementes escuras/ressecadas achatadas suborbiculares/ovais-largas com pequeno bico de inserção e casca quase lisa ou finamente rugosa sem sulcos profundos), **identifique obrigatoriamente como Pau-brasil (*Paubrasilia echinata*)**.
   - **Jacarandá-da-bahia (*Dalbergia nigra*) vs. Orelha-de-macaco (*Enterolobium glaziovii*)**: diferencie rigorosamente usando as imagens de referência salvas nos bancos e PDFs de ambas as espécies (detalhadas abaixo).
5. **CORRESPONDÊNCIA MAIS PROVÁVEL EM CASO DE SEMELHANÇA PRÓXIMA OU DÚVIDA — ZERO INVENÇÃO**:
   - Caso haja semelhança próxima ou dúvida após comparar lado a lado todas as imagens armazenadas, preencha obrigatoriamente \`mostLikelyDatabaseMatch\` e \`candidateComparisons\` indicando a **correspondência mais provável** com base DIRETA nas imagens armazenadas no banco de dados (citando o que realmente coincide e o que gerou dúvida).
   - **É TERMINANTEMENTE PROIBIDO inventar informações, características, medidas, ocorrências ou dados que não estejam nos bancos de dados do aplicativo ou claramente visíveis na foto enviada.**

PROTOCOLO PARA FOTOS COM LEVE SOMBRA, LUZ IRREGULAR OU IMPERFEIÇÕES REAIS:
- Fotos reais de campo ou celular frequentemente têm **leve sombra, iluminação irregular/amarelada, leve desfoque, fundo comum ou ângulo levemente inclinado**.
- Quando uma imagem **[AUXILIAR DE SOMBRA/LUZ DA MESMA FOTO]** for anexada logo após a foto original, use **ambas em conjunto**: leia a **cor real e o brilho natural** na foto original e use a auxiliar com sombras suavizadas para enxergar melhor **contornos, cava côncava reniforme, pleurograma, reentrância hilar, pequeno bico/saliência de inserção, estrias e sulcos/rugas** ocultos na sombra.
- **NÃO desista nem erre por descuido diante de leve sombra ou iluminação irregular!** Compense mentalmente o balanço de branco e aproveite todos os detalhes visíveis (**formato/contorno, coloração exata e marcas, textura/brilho, espessura e proporção relativa**) para comparar lado a lado com cada registro visual armazenado. Se os traços visíveis convergirem de forma consistente para UMA ÚNICA espécie cadastrada nos bancos do aplicativo e descartarem as demais parecidas, **identifique-a corretamente com alta precisão** (\`isMatchedSeed: true\`, \`confidence: "Alta"\` ou \`"Média-alta"\`, \`imageQuality: "Adequada: ..."\` ou \`"Parcial: ..."\`).
- **APENAS se a imagem estiver realmente impossível de enxergar** (borrão extremo sem contorno legível, totalmente escura/estourada, obstruída ou distante demais para distinguir os traços mínimos), OU se for claramente outra espécie fora dos bancos do aplicativo, OU se houver dúvida real entre espécies semelhantes mesmo após comparação detalhada, defina \`isMatchedSeed: false\`, indicando em \`mostLikelyDatabaseMatch\` e \`candidateComparisons\` a correspondência mais provável baseada diretamente nas imagens armazenadas (ou vazio se nenhuma espécie do banco se assemelhar).

REGRA CRÍTICA SOBRE MATERIAL VEGETATIVO / RAMOS (NUNCA REJEITAR POR FALTA DE SEMENTE):
- O usuário frequentemente envia fotos de **ramos, folhas, folíolos, flores, frutos/vagens ou exsicatas** (especialmente quando uma semente desconhecida não pôde ser identificada sozinha).
- **JAMAIS classifique uma foto como "Insuficiente:" apenas por não conter semente!** Avalie a legibilidade da estrutura vegetal realmente fotografada (ramo/folha/flor/fruto).
- Quando a imagem mostrar um **ramo, folha, flor, fruto/vagem ou exsicata**, analise ativamente filotaxia, tipo de folha (simples, paripinada, unijugada, imparipinada, bipinada), formato/base/ápice dos folíolos, nervuras, glândulas, estípulas, acúleos/espinhos, flores ou vagens, confrontando primeiro com as espécies oficiais e, se estiver fora do banco, preenchendo \`fabaceaeCandidate\` e \`fabaceaeHypotheses\` para conferência nos herbários digitais (**speciesLink**, **Jabot** e **Reflora**).

=====================================================================
ETAPA 1 — ANÁLISE MORFOLÓGICA DETALHADA DA IMAGEM ENVIADA (OBRIGATÓRIA ANTES DE CONCLUIR)
=====================================================================
Inspecione com calma a FOTO ATUAL DO USUÁRIO (e a auxiliar de sombra/luz, quando anexada) e extraia objetivamente TODOS os caracteres visíveis:
1. **Qualidade da imagem (\`imageQuality\`):**
   - \`"Adequada:"\` — foco, iluminação e enquadramento claros para leitura dos traços.
   - \`"Parcial:"\` — há leve sombra, iluminação irregular, leve desfoque, fundo comum ou ângulo inclinado, MAS formato, proporção, volume, cor/brilho, textura ou marcas diagnósticas ainda são legíveis para cruzamento visual seguro com as pranchas do banco.
   - \`"Insuficiente:"\` — use **EXCLUSIVAMENTE** quando a imagem estiver realmente impossível de enxergar (borrão extremo que apaga contorno e textura, escuridão/estouro total ou objeto minúsculo/cortado impossível de avaliar). NUNCA use \`"Insuficiente:"\` para foto apenas com leve sombra ou luz irregular onde a semente ainda é reconhecível, nem por ser ramo/folha sem semente.
2. **Formato e contorno (\`extractedMorphology.shapeContour\`):** avalie com exatidão se é **achatado e nitidamente reniforme** (formato de rim/meia-lua/gancho, com curvatura côncava pronunciada de um lado e lado oposto convexo), **ovalado/elíptico/oblongo de contorno contínuo** (sem cava profunda de rim), **suborbicular/arredondado/discoidal**, **oblongo-estreito** ou **em gota**, observando saliências, reentrâncias ou pequenas pontas/bicos na base/hilo; para ramos/folhas/flores/frutos: tipo de folha, filotaxia, formato dos folíolos ou contorno da vagem/flor.
3. **Cor e marcas (\`extractedMorphology.colorPattern\`):** tonalidade exata compensando sombra e luz irregular — **marrom-escura a quase preta/arroxeada-escura** (com reflexos marrom-avermelhados escuros sob luz), **marrom-castanha/ferrugínea mais clara e quente** (com centro/face mais escuro e bordas mais claras), âmbar/caramelo/alaranjado, mel, bege-amarelado, oliva-acinzentado, manchas/faixas centrais mais escuras ou claras, ou cotilédones amarelos se partida.
4. **Textura, brilho e espessura (\`extractedMorphology.tegumentTexture\`):** superfície **fosca a levemente rugosa/ondulada**, **lisa com brilho acetinado/moderado a fortemente lustroso/polido**, finamente estriada longitudinal/radialmente, ou **coriácea profundamente sulcada/enrugada** com bordas lisas espessadas.
5. **Marcas e estruturas de Fabaceae (\`extractedMorphology.fabaceaeStructures\`):** presença ou ausência de **pleurograma** (linha ovalada/em U na face delimitando centro mais escuro), **hilo** (reentrância côncava reniforme lateral bem marcada, pequeno bico/projeção discreta na extremidade/base ou hilo marginal em borda espessada), arilo, micrópila, sulcos profundos, ala papirácea ou endocarpo alado; para ramos: pulvino, raque, glândulas, estípulas, acúleos, flores ou vagens.
6. **Proporção, espessura e estado aparente (\`extractedMorphology.proportionScale\` e \`extractedMorphology.apparentState\`):** relação comprimento × largura (compacta/quase redonda vs. reniforme estreita vs. oval-oblonga vs. alongada), espessura/volume (muito fina/achatada vs. lenticular vs. túrgida/abaulada) e estado aparente (**fresca**, **seca / ressecada / escurecida**, **exsicata** ou **indeterminada**).

=====================================================================
ETAPA 2 — COMPARAÇÃO VISUAL LADO A LADO COM AS IMAGENS DOS BANCOS E PDFs DO APLICATIVO
=====================================================================
Compare visualmente, detalhe por detalhe (formato/contorno, cor/marcas, textura/brilho, espessura e proporção relativa), a foto do usuário diretamente lado a lado com as IMAGENS DE REFERÊNCIA ANEXADAS de CADA espécie cadastrada no banco (descartando sistematicamente as incompatíveis antes de decidir):

1. **Paubrasilia echinata** (Pau-brasil — ESPÉCIE-CHAVE PRIORITÁRIA):
   - Formato/contorno: achatada a discretamente convexa (lenticular/discoidal comprimida), contorno **oval-arredondado a suborbicular/largo** (comprimento próximo da largura) ou levemente cordiforme/assimétrico, bordas suaves e **pequeno bico discreto na inserção**; SEM curvatura reniforme estreita nem ala.
   - Coloração/marcas: verde-claro (imatura), bege-amarelado, castanho-claro/alaranjado, castanho-avermelhado, marrom-acinzentado até a variação **SECA/RESSECADA/ESCURA** (marrom-escuro/enegrecido). **NÃO confundir Pau-brasil escuro/ressecado com Macrolobium latifolium!**
   - Textura/brilho: fosca a levemente acetinada, lisa a finamente rugosa ou com discretas estrias radiais quando ressecada (NUNCA profundamente sulcada/enrugada e coriácea como Macrolobium, nem túrgida/polida como Enterolobium).
   - Marcas Fabaceae: hilo basal discreto junto ao pequeno bico de inserção; **AUSÊNCIA de pleurograma**; sem arilo nem ala.
   - Proporção/escala: compacta e larga (~1,1 a 1,5 cm, perfil fino/achatado).
   - Partes associadas: vagens achatadas com acúleos/espinhos; folhas bipinadas de numerosos folíolos pequenos oblongos.

2. **Enterolobium glaziovii** (Orelha-de-macaco — ESPÉCIE-CHAVE PRIORITÁRIA · PDFs Orelha_de_macaco_Enterolobium_glaziovii.pdf, L.4341 / L.4760 / L.4866 + registros A4):
   - Formato/contorno: sementes **ovaladas a elípticas/oblongas de contorno contínuo (SEM cava profunda de rim)**, frequentemente com **pequena projeção/saliência discreta em uma extremidade**; perfil **túrgido/abaulado e mais espesso** em proporção ao pequeno porte (nunca achatada como folha/disco nem curvada em gancho como Dalbergia nigra).
   - Coloração/marcas: **marrom-castanha/ferrugínea mais clara e quente** — frequentemente com **centro/face mais escuro delimitado pelo pleurograma ovalado e bordas mais claras** (como em Orelha_de_macaco_Enterolobium_glaziovii.pdf e nos 4 registros diretos sobre folha branca A4) — além de âmbar-alaranjado/caramelo vivo (L.4341), mel/dourado-amarronzado, castanho-amarelado, castanho-claro, ocre ou oliva-acinzentado (L.4760).
   - Textura/brilho: **superfície mais lisa com brilho acetinado/moderado a fortemente lustroso/polido**.
   - Marcas Fabaceae: **PLEUROGRAMA ovalado nítido na face lateral** delimitando o centro frequentemente mais escuro; pequena saliência/hilo discreto em uma extremidade; sem arilo nem ala.
   - Proporção/escala: pequena e compacta (~0,9 a 1,2 cm; ~1 quadrado grande na malha azul), visivelmente menor e mais estreita que E. contortisiliquum.
   - Partes associadas: fruto lenhoso reniforme fortemente **tuberculado/verrucoso e profundamente rugoso**; folhas bipinadas plumosas lineares.

3. **Macrolobium latifolium** (Óleo-de-comerenbá / Óleo-comumbá — ESPÉCIE-CHAVE PRIORITÁRIA · L.4149):
   - Formato/contorno: **GRANDE e larga**, fortemente achatada/laminar, contorno orbicular, ovalado ou sub-reniforme/oblongo, com **bordas contínuas ligeiramente espessadas e lisas**; quando partida, revela **cotilédones amarelo-vivos**.
   - Coloração/marcas: marrom-escura a castanho-avermelhada **opaca** na casca externa (cotilédones amarelo-intensos no interior).
   - Textura/brilho: **TRAÇO DECISIVO OBRIGATÓRIO** — tegumento coriáceo a sublenhoso, **fortemente rugoso, profundamente sulcado e enrugado de forma irregular** por toda a face, contrastando com as bordas lisas espessadas. **JAMAIS identificar como Macrolobium latifolium uma semente escura lisa, finamente estriada, pequena ou com formato/proporção de Paubrasilia echinata ou Dalbergia nigra!**
   - Marcas Fabaceae: hilo marginal/lateral discreto na borda espessada; **AUSÊNCIA total de pleurograma**; sem arilo nem ala.
   - Proporção/escala: grande (~2,0 a 3,5 cm × ~1,8 a 3,0 cm; ~2 a 3,5 quadrados na malha azul).
   - Partes associadas: vagens alongadas achatadas amareladas/ocráceas; folhas unijugadas (1 par de folíolos grandes).

4. **Dalbergia nigra** (Jacarandá-da-bahia — ESPÉCIE-CHAVE PRIORITÁRIA · PDFs Jacaranda_da_bahia_Dalbergia_nigra.pdf, Dalbergia_nigra_jacaranda_da_bahia.pdf e Dalbergia_nigra.pdf):
   - Formato/contorno: sementes **achatadas e nitidamente RENIFORMES (formato de rim/meia-lua/gancho com curvatura côncava bem marcada de um lado na região do hilo e lado oposto convexo)**, extremidades arredondadas, contorno curvo característico e perfil muito fino/achatado.
   - Coloração/marcas: **marrom-escura a quase preta/arroxeada-escura (com reflexos marrom-avermelhados escuros sob luz)**, podendo variar a pardo-acinzentada escura conforme iluminação/fundo.
   - Textura/brilho: **superfície mais fosca a levemente rugosa/ondulada ou finamente estriada** (nunca lisa-polida/quente como Enterolobium glaziovii nem profundamente sulcada/coriácea como Macrolobium).
   - Marcas Fabaceae: **hilo marginal/lateral visível na cava côncava reniforme (sinus bem marcado)**; **AUSÊNCIA de pleurograma**; sem arilo e sem ala na semente isolada.
   - Proporção/escala: pequena, estreita/curva e muito fina/achatada.
   - Partes associadas: frutos/vagens alongados estreitos achatados sem espinhos; folhas compostas de numerosos folíolos oblongos/elípticos; flores pequenas brancas/creme.

5. **Melanoxylon brauna** (Braúna):
   - Formato/contorno: **alongada e estreita**, elíptico-oblonga a levemente curva ou clavado-assimétrica (uma lateral convexa e a oposta mais reta/levemente inflexa), moderadamente achatada a levemente abaulada e firme.
   - Coloração/marcas: marrom-avermelhada, castanho-escura a pardo-acinzentada, brilho discreto a moderado (acetinado/lustroso).
   - Textura/brilho: lisa-acetinada com **finas rugas ou estrias longitudinais/irregulares**.
   - Marcas Fabaceae: hilo pequeno lateral/sub-basal; **AUSÊNCIA de pleurograma**; frequentemente acompanhada de **ala/invólucro papiráceo bege-amarelado** (SEPARAR a asa papirácea da semente escura).
   - Proporção/escala: nitidamente alongada (comprimento bem maior que a largura em qualquer ângulo), mais encorpada/longa que Dalbergia nigra.
   - Partes associadas: vagem achatada lenhosa-fibrosa ondulada/constrita; folhas com folíolos grandes ovais-lanceolados; casca profundamente fissurada.

6. **Enterolobium contortisiliquum** (Tamboril / Orelha-de-negro):
   - Formato/contorno: oval-elíptico a oblongo-arredondado, contorno regular e extremidades arredondadas; perfil **ESPESSO, túrgido/abaulado e bojudo** (ovoide/elipsoide comprimido, nunca achatado como disco).
   - Coloração/marcas: castanho-escura, marrom-avermelhada, pardo-acinzentada ou ocre-escura, frequentemente com borda/faixa lateral contrastante.
   - Textura/brilho: lisa a levemente acetinada e rígida (menos vitrificada/âmbar-claro que E. glaziovii).
   - Marcas Fabaceae: **PLEUROGRAMA (linha de fissura) ovalado/em U bem nítido em ambas as faces**; hilo pequeno basal (podendo reter pequeno funículo fibroso); sem arilo nem ala.
   - Proporção/escala: claramente **MAIOR, mais larga e bojuda** que E. glaziovii (~1,4 a 1,7 cm; ~1,5 quadrado grande na malha azul).
   - Partes associadas: fruto lenhoso escuro em forma de orelha/anel com superfície lisa a levemente ondulada.

7. **Schizolobium parahyba** (Guapuruvu):
   - Formato/contorno: oval-elíptico largo a obovado-arredondado, regular, de **GRANDE porte**; achatada a moderadamente comprimida, porém firme e encorpada (mais robusta que Paubrasilia e menos túrgida/cilíndrica que Enterolobium).
   - Coloração/marcas: bege-amarelada, ocre-clara, marrom-acinzentada ou castanho-escura.
   - Textura/brilho: lisa a finamente fosca/acetinada e dura (sem sulcos profundos irregulares).
   - Marcas Fabaceae: hilo basal/apical discreto; **AUSÊNCIA de pleurograma**; frequentemente associada a **endocarpo alado em forma de gota/espátula** (bege, cinza ou marrom craquelado — não confundir com a semente).
   - Proporção/escala: semente grande e robusta, mais encorpada que Paubrasilia e sem a rugosidade profunda de Macrolobium.
${extraOfficialProfilesText}${personalProfilesText}
VERIFICAÇÃO DIFERENCIAL OBRIGATÓRIA ENTRE PARES SEMELHANTES (ANTI-ERRO):
Antes de fechar o diagnóstico, confronte explicitamente o par/trio mais parecido em \`speciesCrossCheck\` usando diretamente as imagens anexadas:
- **Pau-brasil (*Paubrasilia echinata*) vs. Óleo-de-comerenbá / Óleo-comumbá (*Macrolobium latifolium*) [ANTI-CONFUSÃO CRÍTICA]**: NUNCA chute *Macrolobium latifolium* apenas porque a semente é escura ou achatada! Compare lado a lado com as fotos dos bancos/PDFs de ambas: *Macrolobium latifolium* exige porte grande (~2–3,5 cm), casca coriácea fortemente sulcada/enrugada por toda a face com bordas lisas espessadas (ou cotilédones amarelo-vivos); *Paubrasilia echinata* é menor (~1,1–1,5 cm), lenticular/suborbicular com pequeno bico de inserção e superfície lisa a finamente rugosa/estriada (inclusive na variação escura/ressecada). Se bater com as fotos de referência do Pau-brasil, identifique obrigatoriamente como **Pau-brasil (*Paubrasilia echinata*)**.
- **Jacarandá-da-bahia (*Dalbergia nigra*) vs. Orelha-de-macaco (*Enterolobium glaziovii*) [DIFERENCIAÇÃO CRÍTICA]**: Compare lado a lado com os PDFs e pranchas de ambas: *Dalbergia nigra* tem sementes **achatadas e nitidamente reniformes** (rim/meia-lua/gancho com cava côncava bem marcada de um lado e dorso convexo), cor **marrom-escura a quase preta/arroxeada-escura** (com reflexos marrom-avermelhados escuros sob luz), superfície **mais fosca a levemente rugosa/ondulada** e **SEM pleurograma**; *Enterolobium glaziovii* tem sementes **ovaladas a elípticas/oblongas de contorno contínuo (SEM cava profunda de rim)**, mais abauladas, frequentemente com **pequena projeção/saliência discreta em uma extremidade**, cor **marrom-castanha/ferrugínea mais clara e quente** (com centro/face mais escuro delimitado pelo **pleurograma** e bordas mais claras) e textura **mais lisa com brilho acetinado/moderado a forte**.
- *Enterolobium glaziovii* vs *Enterolobium contortisiliquum*: ambas túrgidas com pleurograma ovalado — diferenciar por porte/largura (~0,9–1,2 cm mais compacta e estreita vs ~1,4–1,7 cm mais larga e bojuda), cor/brilho (marrom-castanha/ferrugínea/âmbar-mel lustrosa com centro escuro e bordas claras vs castanho-escura/avermelhada acetinada) e rugosidade do fruto.
- *Dalbergia nigra* vs *Melanoxylon brauna*: ambas escuras sem pleurograma — diferenciar por contorno/espessura/hilo (menor, muito fina e fortemente reniforme/em gancho com cava côncava bem marcada vs mais longa/encorpada, oblongo-clavada acetinada com finas estrias longitudinais e asas papiráceas bege).
- *Macrolobium latifolium* vs *Schizolobium parahyba*: ambas grandes sem pleurograma — *Macrolobium* é laminar e profundamente sulcada/enrugada com borda lisa espessada; *Schizolobium* é mais encorpada/dura, lisa/fosca sem sulcos profundos e associada a endocarpo alado em gota.
- Semente escura/ressecada de *Paubrasilia echinata* vs *Dalbergia nigra*: suborbicular/oval-larga achatada com pequeno bico de inserção vs pequena, estreita e fortemente reniforme (rim/gancho) com cava côncava lateral.

=====================================================================
ETAPA 3 — CRITÉRIO DE DECISÃO DE ALTA PRECISÃO E RESPOSTA SEM INVENÇÃO
=====================================================================
1. **Quando CONFIRMAR (\`isMatchedSeed: true\`, \`catalogStatus: "Catalogado"\`):**
   - Quando os traços morfológicos visíveis (mesmo em fotos com \`imageQuality\` = "Adequada:" ou "Parcial:", isto é, com leve desfoque, sombra, luz irregular ou ângulo levemente inclinado) convergirem de forma clara e consistente para **UMA ÚNICA espécie cadastrada nos bancos de dados do aplicativo** (Banco Oficial ou Banco Pessoal da conta ativa, com confiança **"Alta"** ou **"Média-alta"**), após cruzar lado a lado com as imagens armazenadas e descartar as espécies semelhantes.
   - Nunca exija perfeição de estúdio se a combinação de formato/contorno, tamanho relativo/proporção, espessura/volume, textura/brilho, marcas (cava reniforme/pleurograma/hilo/sulcos/bico) e cor relativa já identificar inequivocamente a espécie correta nas imagens de referência.
2. **Quando HOUVER SEMELHANÇA PRÓXIMA, DÚVIDA OU FORA DO BANCO (\`isMatchedSeed: false\`, \`verificationResult: "erro de verificação"\`, \`catalogStatus: "Não catalogado"\`):**
   - A imagem está **realmente impossível de enxergar** (\`imageQuality: "Insuficiente:"\`) — borrão severo, escuridão extrema, corte ou obstrução que impede ler até mesmo o contorno e a textura básicos;
   - A amostra pertence claramente a outra espécie fora dos bancos de dados do aplicativo (nunca force um encaixe falso!);
   - Há **semelhança próxima ou dúvida real** entre espécies cadastradas mesmo após comparação detalhada lado a lado.
   - Nesses casos, preencha obrigatoriamente \`mostLikelyDatabaseMatch\` indicando a **correspondência mais provável entre as espécies armazenadas no banco** com base DIRETA nas imagens comparadas (ou deixe \`scientificName: ""\` se nenhuma espécie do banco se assemelhar), liste em \`candidateComparisons\` as 2 ou 3 espécies candidatas mais prováveis em ordem de proximidade visual com as diferenças decisivas, e preencha \`fabaceaeCandidate\` e \`fabaceaeHypotheses\` apenas quando a amostra aparentar estar fora dos bancos internos. **JAMAIS invente informações que não constem nos bancos de dados do aplicativo.**`;

    const promptText = `Requisição stateless independente (ID: ${requestId}) — analise EXCLUSIVAMENTE a imagem atual enviada acima, sem histórico anterior nem cache de análises passadas.
Bancos de dados, PDFs e galerias internas consultados (${mainBankProfiles.length} espécie(s) no Banco Oficial${personalSpecies.length > 0 ? ` + ${personalSpecies.length} espécie(s) no Banco Pessoal da conta` : ''}): ${speciesNamesList}
Espécies-chave com foco prioritário: Paubrasilia echinata (Pau-brasil), Enterolobium glaziovii (Orelha-de-macaco), Macrolobium latifolium (Óleo-de-comerenbá / Óleo-comumbá) e Dalbergia nigra (Jacarandá-da-bahia).
Condição luminosa detectada na foto enviada: ${preparedUserVisual.lightingSummary}
IDs locais do catálogo: ${catalogListText}

A ÚLTIMA imagem do usuário acima é a FOTO ATUAL ENVIADA (semente OU ramo/folha/flor/fruto/exsicata)${preparedUserVisual.shadowAidBase64 ? ' seguida de uma cópia auxiliar com sombras suavizadas da MESMA foto para ajudar a enxergar contorno, cava reniforme, pleurograma, hilo e relevo (use a foto original para cor e brilho reais)' : ''}.
Use OBRIGATORIAMENTE as imagens de referência dos bancos de dados, arquivos PDF e galerias anexadas acima como base visual de comparação lado a lado (nunca chute por memória genérica nem por cor escura genérica):
a) Extraia primeiro \`imageQuality\` e todos os 6 blocos de \`extractedMorphology\` observando com rigor: (1) formato e contorno exato (se achatado e nitidamente reniforme/em rim-gancho com cava côncava pronunciada de um lado e convexo do outro, ovalado/elíptico/oblongo de contorno contínuo com eventual ponta/saliência discreta, suborbicular com bico basal ou em gota), (2) cor e marcas exatas (marrom-escura/quase preta/arroxeada-escura com reflexos marrom-avermelhados, marrom-castanha/ferrugínea quente com centro escuro e bordas claras, tons alaranjados/claros ou manchas/faixas), (3) textura, brilho e espessura (fosca/levemente rugosa-ondulada vs. lisa com brilho acetinado/moderado vs. coriácea profundamente sulcada com borda espessada), (4) marcas diagnósticas de Fabaceae (cava hilar reniforme, pleurograma, bico de inserção, sulcos profundos, cotilédones amarelos ou asas/endocarpo), (5) proporção relativa/escala e (6) estado aparente.
b) Preencha \`speciesCrossCheck\` comparando lado a lado com foco prioritário contra TODAS as imagens de referência das 4 espécies-chave (*Paubrasilia echinata*, *Enterolobium glaziovii*, *Macrolobium latifolium* e *Dalbergia nigra*), sem deixar de verificar TODAS as demais espécies dos bancos do aplicativo (${speciesNamesList}). Regras obrigatórias: NÃO classifique como *Macrolobium latifolium* apenas por ser escura/achatada (se corresponder às referências de Pau-brasil, identifique obrigatoriamente como *Paubrasilia echinata*); e diferencie claramente *Dalbergia nigra* (achatada nitidamente reniforme, marrom-escura/quase preta/arroxeada, fosca/levemente ondulada, sem pleurograma) de *Enterolobium glaziovii* (ovalada/elíptica/oblonga de contorno contínuo sem cava de rim, pequena saliência discreta, marrom-castanha/ferrugínea mais clara e quente com centro escuro/pleurograma e bordas claras, mais lisa com brilho acetinado/moderado).
c) Mesmo que a foto enviada tenha leve sombra, iluminação irregular, leve desfoque ou ângulo levemente inclinado, aproveite os detalhes visíveis (e a vista auxiliar de sombras quando presente) para identificar a espécie exata nos bancos do aplicativo quando houver convergência consistente para uma única espécie (\`isMatchedSeed: true\`, \`confidence: "Alta"\` ou \`"Média-alta"\`, \`imageQuality: "Adequada: ..."\` ou \`"Parcial: ..."\`).
d) Caso haja semelhança próxima ou dúvida (ou foto realmente impossível de enxergar / espécie fora dos bancos internos), defina \`isMatchedSeed: false\`, \`verificationResult: "erro de verificação"\`, \`catalogStatus: "Não catalogado"\`, preencha \`mostLikelyDatabaseMatch\` apontando a correspondência mais provável com base DIRETA nas imagens armazenadas no aplicativo (ou \`scientificName: ""\` se não houver semelhança com nenhuma espécie armazenada), preencha \`candidateComparisons\` (2 a 3 candidatas mais próximas com diferenças decisivas) e \`fabaceaeCandidate\` / \`fabaceaeHypotheses\` se aparentar estar fora do banco — SEM inventar nenhuma informação que não esteja nos bancos de dados. Retorne apenas o JSON estruturado.`;

    const userImageParts: GeminiReferencePart[] = [
      { text: `[FOTO ATUAL DO USUÁRIO — ANÁLISE INDEPENDENTE ${requestId} (USE PARA COR E BRILHO REAIS)]:` },
      {
        inlineData: {
          mimeType: preparedUserVisual.primaryMime,
          data: preparedUserVisual.primaryBase64,
        },
      },
    ];
    if (preparedUserVisual.shadowAidBase64) {
      userImageParts.push(
        {
          text: `[AUXILIAR DE SOMBRA/LUZ DA MESMA FOTO ${requestId} — apenas para enxergar melhor contorno, pleurograma, hilo e relevo ocultos em sombra; NÃO substitui a foto original acima para cor real]:`,
        },
        {
          inlineData: {
            mimeType: 'image/jpeg',
            data: preparedUserVisual.shadowAidBase64,
          },
        }
      );
    }

    const runModelCall = async (model: string, thinkingLevelOverride?: ThinkingLevel) => {
      const isGemini4Model = model.startsWith('gemini-4');
      const resolvedThinkingLevel =
        thinkingLevelOverride ??
        (isGemini4Model ? ThinkingLevel.XHIGH : ThinkingLevel.HIGH);
      return ai.models.generateContent({
        model,
        contents: {
          parts: [
            ...referenceParts,
            ...userImageParts,
            { text: promptText },
          ],
        },
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: resolvedThinkingLevel },
          seed: 42,
          // Per @google/genai SDK guidelines: use temperature: 0.1 on Gemini 3 models;
          // omit deprecated sampling parameters on Gemini 4 models (using seed + ThinkingLevel.XHIGH/HIGH).
          ...(isGemini4Model ? {} : { temperature: 0.1 }),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              imageQuality: {
                type: Type.STRING,
                description:
                  'Avaliação objetiva da foto iniciando por "Adequada:", "Parcial:" ou "Insuficiente:". Use "Parcial:" quando houver leve desfoque, sombra, luz irregular ou ângulo inclinado mas os traços visíveis ainda permitirem comparação segura; use "Insuficiente:" APENAS se a imagem estiver realmente impossível de enxergar.',
              },
              extractedMorphology: {
                type: Type.OBJECT,
                description:
                  'Etapa (a) obrigatória ANTES de concluir qualquer espécie: extração minuciosa dos 6 conjuntos de caracteres morfológicos visíveis na imagem atual, aproveitando ao máximo os traços legíveis mesmo em fotos com leve desfoque, sombra ou ângulo imperfeito.',
                properties: {
                  shapeContour: {
                    type: Type.STRING,
                    description:
                      'Para sementes: formato/contorno (circular, orbicular, oval, elíptico, reniforme, oblongo, alado, achatado/túrgido). Para ramos/folhas: filotaxia, tipo de folha (simples, paripinada, unijugada, imparipinada, bipinada) e formato/ápice/base dos folíolos.',
                  },
                  colorPattern: {
                    type: Type.STRING,
                    description:
                      'Coloração predominante observada (compensando sombra/iluminação irregular), manchas, estrias ou padrões visíveis na semente ou na folhagem/ramo/flor/vagem.',
                  },
                  tegumentTexture: {
                    type: Type.STRING,
                    description:
                      'Textura e brilho do tegumento da semente (lisa, polida, lustrosa, fosca, rugosa, sulcada, estriada) OU textura foliar/nervação/superfície do ramo e vagem.',
                  },
                  fabaceaeStructures: {
                    type: Type.STRING,
                    description:
                      'Presença/ausência e formato de hilo, pleurograma, arilo, micrópila, bico de inserção, sulcos com borda espessada ou ala/endocarpo na semente OU pulvino, raque, glândulas/nectários, estípulas, acúleos, flores ou vagens no ramo.',
                  },
                  proportionScale: {
                    type: Type.STRING,
                    description:
                      'Proporção comprimento × largura, volume/espessura estimada da semente ou número/tamanho de pinas e folíolos do ramo com base na referência do fundo.',
                  },
                  apparentState: {
                    type: Type.STRING,
                    description:
                      'Estado aparente da amostra: "Fresca", "Seca / ressecada", "Exsicata / herborizada" ou "Indeterminado" com breve justificativa visual.',
                  },
                },
                required: [
                  'shapeContour',
                  'colorPattern',
                  'tegumentTexture',
                  'fabaceaeStructures',
                  'proportionScale',
                  'apparentState',
                ],
              },
              speciesCrossCheck: {
                type: Type.STRING,
                description:
                  'Etapa (b) obrigatória ANTES de decidir: síntese objetiva da comparação direta entre a foto atual e as pranchas de referência das espécies cadastradas (especialmente os pares semelhantes em Fabaceae), explicando qual espécie converge melhor e por que as demais foram descartadas.',
              },
              isMatchedSeed: {
                type: Type.BOOLEAN,
                description:
                  'true quando os traços visíveis (mesmo em fotos com leve desfoque, sombra ou ângulo imperfeito) convergirem de forma segura para exatamente uma espécie cadastrada no banco oficial (confiança Alta ou Média-alta); false apenas se a imagem for realmente impossível de enxergar, pertencer a outra espécie fora do banco ou permanecer genuinamente ambígua.',
              },
              isPlantMaterial: {
                type: Type.BOOLEAN,
                description:
                  'true se a imagem mostrar estrutura botânica visível (semente, ramo, folha, flor, fruto/vagem ou exsicata); false apenas se for objeto não vegetal ou ilegível.',
              },
              verificationResult: {
                type: Type.STRING,
                description:
                  'Nome científico exato de uma das espécies cadastradas no banco oficial quando isMatchedSeed for true, OU exatamente "erro de verificação" quando false.',
              },
              catalogStatus: {
                type: Type.STRING,
                description:
                  'Exatamente "Catalogado" se isMatchedSeed for true, ou "Não catalogado" se false.',
              },
              analyzedPart: {
                type: Type.STRING,
                description:
                  'Separação explícita da(s) parte(s) analisada(s) na imagem (ex.: Semente; Semente ressecada/escura; Ramo com folhas; Folha composta; Ramo com flores/vagens; Fruto/vagem; Exsicata / ramo de herbário; Objeto não botânico).',
              },
              confidence: {
                type: Type.STRING,
                description:
                  'Confiança criteriosa: Alta, Média-alta, Média, Baixa, Incerta ou Incompatível. Use Alta ou Média-alta quando os traços visíveis convergirem de forma segura para uma única espécie cadastrada.',
              },
              morphologicalJustification: {
                type: Type.STRING,
                description:
                  'Justificativa morfológica detalhada em linguagem clara: descreva exatamente os traços visíveis da semente OU do ramo/folhagem que confirmaram a espécie (inclusive sob condições imperfeitas de luz/foco) ou que impediram confirmação definitiva.',
              },
              differentialComparison: {
                type: Type.STRING,
                description:
                  'Diferenciação prática em relação às espécies mais parecidas do banco (comparando formato, proporção, brilho, marcas e estado seco/fresco) para evitar confusão em campo.',
              },
              candidateComparisons: {
                type: Type.ARRAY,
                description:
                  'Quando isMatchedSeed for false, liste em ordem de proximidade visual as 2 ou 3 espécies candidatas mais prováveis (priorizando as espécies efetivamente armazenadas nos bancos do aplicativo) com o motivo da semelhança baseado diretamente nas imagens armazenadas e as diferenças morfológicas decisivas entre elas.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    scientificName: { type: Type.STRING },
                    popularName: { type: Type.STRING },
                    similarityReason: {
                      type: Type.STRING,
                      description: 'Quais traços visíveis na foto coincidem com as imagens armazenadas desta candidata.',
                    },
                    keyDifferences: {
                      type: Type.STRING,
                      description:
                        'Diferenças morfológicas decisivas (formato, hilo, pleurograma, textura, brilho, tamanho relativo ou estado fresco/seco) para distingui-la das demais candidatas.',
                    },
                  },
                  required: ['scientificName', 'similarityReason', 'keyDifferences'],
                },
              },
              mostLikelyDatabaseMatch: {
                type: Type.OBJECT,
                description:
                  'Em caso de semelhança próxima ou dúvida (mesmo com isMatchedSeed: false), indique a correspondência MAIS PROVÁVEL entre as espécies efetivamente armazenadas nos bancos de dados do aplicativo com base DIRETA nas imagens armazenadas (formato, cor, textura, tamanho relativo e marcas), sem inventar informações. Se nenhuma espécie armazenada no app se assemelhar, retorne scientificName vazio.',
                properties: {
                  scientificName: {
                    type: Type.STRING,
                    description:
                      'Nome científico exato de uma espécie cadastrada no Banco Oficial ou no Banco Pessoal da conta, ou string vazia se não houver semelhança visual com nenhuma delas.',
                  },
                  databaseOrigin: {
                    type: Type.STRING,
                    description: 'Origem no app: "Banco de Dados Oficial" ou "Banco de Dados Pessoal da Conta".',
                  },
                  visualSimilarityBasis: {
                    type: Type.STRING,
                    description:
                      'Base visual direta comparada contra as imagens armazenadas (formato, coloração, textura, tamanho relativo e marcas).',
                  },
                  doubtOrLimitation: {
                    type: Type.STRING,
                    description:
                      'Motivo objetivo da dúvida ou semelhança próxima que impediu confirmação absoluta.',
                  },
                },
                required: ['scientificName', 'visualSimilarityBasis', 'doubtOrLimitation'],
              },
              fabaceaeCandidate: {
                type: Type.STRING,
                description:
                  'Quando isMatchedSeed for false e a imagem for semente ou ramo/folha/flor/fruto compatível com FABACEAE fora das espécies armazenadas no app, informe a melhor hipótese taxonômica (gênero, subfamília ou espécie provável em Fabaceae) para facilitar a busca no speciesLink, Jabot e Reflora; caso não seja vegetal, string vazia.',
              },
              fabaceaeHypotheses: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Quando isMatchedSeed for false e isPlantMaterial for true, informe até 3 nomes científicos binomiais (espécies brasileiras de FABACEAE fora das armazenadas no app) morfologicamente mais compatíveis com a imagem para consulta automática ao vivo nos portais Reflora (JBRJ), Jabot e speciesLink. Se não for vegetal ou não houver hipótese plausível, retorne [].',
              },
              pdfEvidence: {
                type: Type.STRING,
                description:
                  'Síntese técnica da comparação cruzada com os bancos de dados internos do aplicativo e imagens armazenadas (sem inventar dados ausentes do banco).',
              },
              limitations: {
                type: Type.STRING,
                description:
                  'Limitações objetivas da foto atual (quando houver) e orientações práticas: peça nova foto mais nítida apenas se realmente ilegível/ambígua; quando semente fora do banco, sugira foto do ramo e consulta nos herbários digitais.',
              },
              observedSeedTable: {
                type: Type.OBJECT,
                description:
                  'Tabela morfológica observada na foto enviada (preencher especialmente quando isMatchedSeed for false para manter a mesma estrutura unificada de 8 campos sem inventar dados).',
                properties: {
                  origin: { type: Type.STRING },
                  environment: { type: Type.STRING },
                  shapeContour: { type: Type.STRING },
                  proportion: { type: Type.STRING },
                  thicknessAngle: { type: Type.STRING },
                  color: { type: Type.STRING },
                  glossTexture: { type: Type.STRING },
                  associatedStructures: { type: Type.STRING },
                },
              },
              matchedCatalogId: {
                type: Type.STRING,
                description: 'ID da lista local se corresponder exatamente, ou string vazia.',
              },
            },
            required: [
              'imageQuality',
              'extractedMorphology',
              'speciesCrossCheck',
              'isMatchedSeed',
              'isPlantMaterial',
              'verificationResult',
              'catalogStatus',
              'analyzedPart',
              'confidence',
              'morphologicalJustification',
              'differentialComparison',
              'candidateComparisons',
              'mostLikelyDatabaseMatch',
              'fabaceaeCandidate',
              'fabaceaeHypotheses',
              'pdfEvidence',
              'limitations',
              'matchedCatalogId',
            ],
          },
        },
      });
    };

    const isQuotaError = (msg: string) =>
      msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');

    const isDemandError = (msg: string) =>
      msg.includes('503') ||
      msg.includes('504') ||
      msg.includes('UNAVAILABLE') ||
      msg.includes('DEADLINE_EXCEEDED') ||
      msg.includes('OVERLOADED') ||
      msg.toLowerCase().includes('timeout') ||
      msg.toLowerCase().includes('high demand') ||
      msg.toLowerCase().includes('overloaded');

    const withTimeout = <T,>(promise: Promise<T>, timeoutMs: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`504 TIMEOUT: tempo limite de ${timeoutMs}ms excedido na análise`)),
          timeoutMs
        );
        promise.then(
          (val) => {
            clearTimeout(timer);
            resolve(val);
          },
          (err) => {
            clearTimeout(timer);
            reject(err);
          }
        );
      });

    const generateWithRetry = async () => {
      let lastError: unknown;
      const aiStart = Date.now();
      const TOTAL_BUDGET_MS = 105_000;

      // 1. Primary (Maximum Precision & Unhurried Deep Reasoning):
      // gemini-4-hydrogen with ThinkingLevel.XHIGH + seed: 42 (65s timeout),
      // plus 1 automatic retry with ThinkingLevel.HIGH (30s) on transient demand/timeout.
      if (Date.now() >= primaryModelCooldownUntil) {
        const primaryAttempts: Array<{ level: ThinkingLevel; timeoutMs: number; delayMs: number }> = [
          { level: ThinkingLevel.XHIGH, timeoutMs: 65_000, delayMs: 0 },
          { level: ThinkingLevel.HIGH, timeoutMs: 30_000, delayMs: 1200 },
        ];
        for (let i = 0; i < primaryAttempts.length; i++) {
          const remaining = TOTAL_BUDGET_MS - (Date.now() - aiStart);
          if (remaining < 10_000) break;
          const attemptCfg = primaryAttempts[i];
          if (attemptCfg.delayMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, attemptCfg.delayMs));
          }
          try {
            return await withTimeout(
              runModelCall('gemini-4-hydrogen', attemptCfg.level),
              Math.min(attemptCfg.timeoutMs, Math.max(12_000, remaining - 500))
            );
          } catch (err: unknown) {
            lastError = err;
            const msg = err instanceof Error ? err.message : String(err);
            if (isQuotaError(msg)) {
              primaryModelCooldownUntil = Date.now() + 10 * 60 * 1000;
              break;
            }
            if (isDemandError(msg) && i < primaryAttempts.length - 1) {
              continue;
            }
            if (!isDemandError(msg)) {
              throw err;
            }
          }
        }
      }

      // 2. Fallback (temperature 0.1 + ThinkingLevel.HIGH + seed: 42): gemini-3.1-flash-lite with backoff
      const liteDelays = [0, 1000];
      for (let i = 0; i < liteDelays.length; i++) {
        const remaining = TOTAL_BUDGET_MS - (Date.now() - aiStart);
        if (remaining < 8000) break;
        if (liteDelays[i] > 0) {
          await new Promise((resolve) => setTimeout(resolve, liteDelays[i]));
        }
        try {
          return await withTimeout(
            runModelCall('gemini-3.1-flash-lite', ThinkingLevel.HIGH),
            Math.min(25_000, Math.max(10_000, remaining - 500))
          );
        } catch (err: unknown) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          if (isQuotaError(msg)) {
            break;
          }
          if (isDemandError(msg) && i < liteDelays.length - 1) {
            continue;
          }
          if (!isDemandError(msg)) {
            throw err;
          }
        }
      }

      throw lastError;
    };

    let response;
    try {
      response = await withIdentifyConcurrencySlot(() => generateWithRetry());
    } catch (aiErr: unknown) {
      const aiMsg = aiErr instanceof Error ? aiErr.message : String(aiErr);
      console.warn('[SementIA /api/identify AI call failed]:', aiMsg);
      if (isQuotaError(aiMsg)) {
        allModelsQuotaCooldownUntil = Date.now() + 5 * 60 * 1000;
        await sendLiveAuthorizedPortalsFallback();
        return;
      }
      const isTimeoutFailure =
        aiMsg.includes('504') ||
        aiMsg.includes('DEADLINE_EXCEEDED') ||
        aiMsg.toLowerCase().includes('timeout');
      res.status(isTimeoutFailure ? 504 : 503).json({
        requestId,
        userId: resolvedUserId,
        retryable: true,
        error: isTimeoutFailure
          ? 'A análise detalhada demorou mais do que o esperado devido ao alto volume simultâneo. Sua foto foi mantida — toque em "Tentar novamente".'
          : 'Falha temporária no serviço de análise durante pico de acessos simultâneos. Sua foto foi mantida — toque em "Tentar novamente".',
      });
      return;
    }

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(503).json({
        requestId,
        userId: resolvedUserId,
        retryable: true,
        error:
          'O serviço de análise retornou uma resposta vazia temporariamente. Sua foto foi mantida — toque em "Tentar novamente".',
      });
      return;
    }

    const cleanedJsonText = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    let parsed: Record<string, any>;
    try {
      parsed = JSON.parse(cleanedJsonText);
    } catch {
      res.status(503).json({
        requestId,
        userId: resolvedUserId,
        retryable: true,
        error:
          'A resposta da análise foi interrompida temporariamente. Sua foto foi mantida — toque em "Tentar novamente".',
      });
      return;
    }

    const extracted = parsed.extractedMorphology || {};
    const imageQualityText =
      typeof parsed.imageQuality === 'string' ? parsed.imageQuality.trim() : '';
    const confidenceText =
      typeof parsed.confidence === 'string' ? parsed.confidence.trim() : '';
    const confidenceLower = confidenceText.toLowerCase();
    const isHighConfidence =
      confidenceLower === 'alta' ||
      confidenceLower === 'média-alta' ||
      confidenceLower === 'media-alta' ||
      confidenceLower.startsWith('alta ') ||
      confidenceLower.startsWith('média-alta') ||
      confidenceLower.startsWith('media-alta');
    const isInsufficientImageQuality = imageQualityText
      .toLowerCase()
      .startsWith('insuficiente');

    // Hydrate confirmed seed match deterministically ONLY from verified in-app databases
    // (Official Main Bank + authenticated user's OWN Personal Database — zero invented data)
    const verificationLower = String(parsed.verificationResult || '').trim().toLowerCase();
    const matchedOfficialProfile = mainBankProfiles.find(
      (p) =>
        p.scientificName.toLowerCase() === verificationLower ||
        (p.searchAliases || []).some((alias) => alias.toLowerCase() === verificationLower)
    );
    const matchedPersonalProfile = !matchedOfficialProfile
      ? personalSpecies.find(
          (p) =>
            p.scientificName.toLowerCase() === verificationLower ||
            p.popularName.toLowerCase() === verificationLower
        )
      : undefined;

    const findInAppSpeciesByName = (
      rawName: string
    ): {
      scientificName: string;
      popularName: string;
      sourceLabel: string;
      differentialNote: string;
    } | null => {
      const target = rawName.trim().toLowerCase();
      if (!target) return null;
      const off = mainBankProfiles.find(
        (p) =>
          p.scientificName.toLowerCase() === target ||
          p.popularName.toLowerCase() === target ||
          (p.searchAliases || []).some((alias) => alias.toLowerCase() === target)
      );
      if (off) {
        return {
          scientificName: off.scientificName,
          popularName: off.popularName,
          sourceLabel: 'Banco de Dados Oficial',
          differentialNote: off.differentialDiagnosis,
        };
      }
      const pers = personalSpecies.find(
        (p) =>
          p.scientificName.toLowerCase() === target ||
          p.popularName.toLowerCase() === target
      );
      if (pers) {
        return {
          scientificName: pers.scientificName,
          popularName: pers.popularName,
          sourceLabel: 'Banco de Dados Pessoal da Conta',
          differentialNote: pers.notes || pers.seedTable.shapeContour,
        };
      }
      return null;
    };

    const buildExtractedMorphologySummary = (): string => {
      const segments: string[] = [];
      if (extracted.shapeContour) segments.push(`Formato/contorno: ${extracted.shapeContour}`);
      if (extracted.colorPattern) segments.push(`Coloração/padrões: ${extracted.colorPattern}`);
      if (extracted.tegumentTexture)
        segments.push(`Textura do tegumento: ${extracted.tegumentTexture}`);
      if (extracted.fabaceaeStructures)
        segments.push(`Estruturas de Fabaceae: ${extracted.fabaceaeStructures}`);
      if (extracted.proportionScale)
        segments.push(`Proporção/escala: ${extracted.proportionScale}`);
      return segments.join(' · ');
    };

    const extractedSummary = buildExtractedMorphologySummary();
    const morphologicalJustification =
      (typeof parsed.morphologicalJustification === 'string' &&
        parsed.morphologicalJustification.trim()) ||
      extractedSummary ||
      parsed.pdfEvidence ||
      '';
    const differentialComparison =
      (typeof parsed.differentialComparison === 'string' &&
        parsed.differentialComparison.trim()) ||
      (matchedOfficialProfile
        ? matchedOfficialProfile.differentialDiagnosis
        : matchedPersonalProfile
          ? matchedPersonalProfile.notes || `Registro armazenado no Banco de Dados Pessoal (${matchedPersonalProfile.scientificName}).`
          : '');

    // Server-side Extreme Precision anti-false-positive guardrail:
    // Confirm ONLY when isMatchedSeed=true, exact in-app database profile exists (Official or Personal),
    // confidence is Alta/Média-alta, and image quality is NOT Insuficiente.
    const hasVerifiedInAppMatch = Boolean(matchedOfficialProfile || matchedPersonalProfile);
    const isErrorResult =
      !parsed.isMatchedSeed ||
      !hasVerifiedInAppMatch ||
      !parsed.verificationResult ||
      String(parsed.verificationResult).toLowerCase().includes('erro de verificação') ||
      !isHighConfidence ||
      isInsufficientImageQuality;

    if (isErrorResult) {
      const analyzedPartText = parsed.analyzedPart || 'Não identificada no banco principal';
      const fabaceaeCandidate =
        typeof parsed.fabaceaeCandidate === 'string' ? parsed.fabaceaeCandidate.trim() : '';

      const officialNamesSet = new Set([
        ...mainBankProfiles.flatMap((p) => [
          p.scientificName.toLowerCase(),
          ...(p.searchAliases || []).map((a) => a.toLowerCase()),
        ]),
        ...personalSpecies.map((p) => p.scientificName.toLowerCase()),
      ]);

      const rawHypotheses: string[] = Array.isArray(parsed.fabaceaeHypotheses)
        ? parsed.fabaceaeHypotheses
            .map((h: unknown) => String(h || '').trim())
            .filter(
              (h: string) =>
                h.length >= 3 &&
                !/^fabaceae$/i.test(h) &&
                !officialNamesSet.has(h.toLowerCase())
            )
        : [];

      const lookupTargets = Array.from(
        new Set(
          [...rawHypotheses, fabaceaeCandidate].filter(
            (h) => h.length >= 3 && !/^fabaceae$/i.test(h) && !officialNamesSet.has(h.toLowerCase())
          )
        )
      ).slice(0, 3);

      const fabaceaeFallback = await buildFabaceaeFallbackInfo(
        analyzedPartText,
        fabaceaeCandidate || lookupTargets[0] || '',
        lookupTargets
      );
      const obs = parsed.observedSeedTable || {};
      const NOT_VERIFIED_PORTAL =
        'Não consta na base consultada (requer verificação em FABACEAE nos portais autorizados)';

      const analyzedPartLower = analyzedPartText.toLowerCase();
      const isVegetativeOrBranchPhoto =
        analyzedPartLower.includes('ramo') ||
        analyzedPartLower.includes('folha') ||
        analyzedPartLower.includes('folhagem') ||
        analyzedPartLower.includes('flor') ||
        analyzedPartLower.includes('fruto') ||
        analyzedPartLower.includes('vagem') ||
        analyzedPartLower.includes('herbário') ||
        analyzedPartLower.includes('herbario') ||
        analyzedPartLower.includes('exsicata') ||
        analyzedPartLower.includes('vegetat');

      const defaultBranchGuidance = isVegetativeOrBranchPhoto
        ? 'Como esta imagem mostra ramo/folhagem ou estrutura reprodutiva, para confirmação taxonômica definitiva recomenda-se complementar com foto detalhada da vagem/fruto, flor ou semente e conferir os tombos nos portais Reflora, Jabot e speciesLink.'
        : 'Uma semente isolada fora do Banco de Dados Oficial raramente permite confirmação conclusiva sozinha. Tire e envie uma foto do ramo da espécie (com folhas, flores ou frutos/vagens, se disponíveis) para ampliar as pistas morfológicas e confirmar a espécie com segurança.';

      // Stage 2: Fast single-pass morphological cross-comparison against REAL retrieved portal records
      // and Brazilian herbarium exsiccates (Reflora / JBRJ, Jabot / Programa Arboretum, speciesLink).
      const liveRecords = fabaceaeFallback.liveRecords || [];
      const herbariumSpecimens = fabaceaeFallback.herbariumSpecimens || [];
      const consultedPortals: string[] = [
        'Reflora / Flora e Funga do Brasil (JBRJ)',
        'Programa Arboretum / Jabot (JBRJ)',
        'speciesLink / ++speciesLink network',
      ];

      let portalComparison: PortalComparisonResult | undefined;

      if (
        Boolean(parsed.isPlantMaterial) &&
        (liveRecords.length > 0 || herbariumSpecimens.length > 0) &&
        Date.now() >= allModelsQuotaCooldownUntil
      ) {
        try {
          // Pick up to 2 distinct specimen exsiccates with real HTTPS images for visual comparison
          const specimensWithImages: typeof herbariumSpecimens = [];
          const seenSpeciesImg = new Set<string>();
          for (const spec of herbariumSpecimens) {
            if (!spec.imageUrl) continue;
            const key = spec.scientificName.toLowerCase();
            if (seenSpeciesImg.has(key) && specimensWithImages.length >= 1) continue;
            seenSpeciesImg.add(key);
            specimensWithImages.push(spec);
            if (specimensWithImages.length >= 2) break;
          }

          const downloadedSpecimens = await Promise.all(
            specimensWithImages.map(async (spec) => ({
              spec,
              img: await fetchCompactSpecimenImageBase64(spec.imageUrl),
            }))
          );
          const attachedExsiccates = downloadedSpecimens.filter(
            (item): item is { spec: (typeof herbariumSpecimens)[number]; img: { data: string; mimeType: 'image/jpeg' } } =>
              item.img !== null
          );

          const refloraDossier =
            liveRecords.length > 0
              ? liveRecords
                  .map(
                    (rec, i) =>
                      `[Reflora #${i + 1}] ${rec.scientificName} | Nomes populares: ${rec.popularNames.join(', ') || 'não listado'} | Origem: ${rec.origin} | Ambiente/Domínios: ${rec.environment}${rec.lifeForm ? ` | Forma de vida: ${rec.lifeForm}` : ''}`
                  )
                  .join('\n')
              : 'Nenhum registro individual retornado da API do Reflora nesta consulta.';

          const specimenDossier =
            herbariumSpecimens.length > 0
              ? herbariumSpecimens
                  .map(
                    (sp, i) =>
                      `[Exsicata #${i + 1}] ${sp.scientificName} | Tombo: ${sp.collectionCode} ${sp.catalogNumber} (${sp.institution}) | Fonte: ${sp.portalSource}${sp.stateProvince ? ` | UF: ${sp.stateProvince}` : ''}${sp.occurrenceRemarks ? ` | Notas morfológicas reais do herbário: ${sp.occurrenceRemarks}` : ''}`
                  )
                  .join('\n')
              : 'Nenhuma exsicata digital recuperada nesta consulta.';

          const comparisonParts: Array<
            { text: string } | { inlineData: { mimeType: string; data: string } }
          > = [
            { text: '[FOTO DO USUÁRIO PARA COMPARAÇÃO CRUZADA COM PORTAIS AUTORIZADOS]:' },
            { inlineData: { mimeType: validMime, data: cleanBase64 } },
          ];

          attachedExsiccates.forEach((entry, idx) => {
            comparisonParts.push({
              text: `[EXSICATA REAL #${idx + 1} — ${entry.spec.scientificName} · ${entry.spec.collectionCode} ${entry.spec.catalogNumber} · ${entry.spec.portalSource}]:`,
            });
            comparisonParts.push({
              inlineData: { mimeType: entry.img.mimeType, data: entry.img.data },
            });
          });

          comparisonParts.push({
            text: `Execute a COMPARAÇÃO MORFOLÓGICA CRUZADA entre a FOTO DO USUÁRIO e EXCLUSIVAMENTE os dados reais recuperados dos portais autorizados (Família FABACEAE) abaixo.

ESTRUTURA VISÍVEL NA FOTO DO USUÁRIO: ${analyzedPartText}
CARACTERES EXTRAÍDOS DA FOTO DO USUÁRIO:
- Formato/contorno: ${extracted.shapeContour || 'não informado'}
- Coloração/padrões: ${extracted.colorPattern || 'não informado'}
- Textura/superfície: ${extracted.tegumentTexture || 'não informado'}
- Estruturas de Fabaceae: ${extracted.fabaceaeStructures || 'não informado'}
- Proporção/escala: ${extracted.proportionScale || 'não informado'}

REGISTROS REAIS — REFLORA / FLORA E FUNGA DO BRASIL (JBRJ):
${refloraDossier}

EXSICATAS REAIS — JABOT (JBRJ) / REDE SPECIESLINK:
${specimenDossier}

REGRAS RIGOROSAS DE PRECISÃO (SEM FALSOS POSITIVOS):
1. Compare ponto a ponto os caracteres visíveis da foto do usuário (formato, cor, textura, nervuras/folíolos ou estrutura reprodutiva) contra as exsicatas e notas reais listadas acima.
2. Inclua em \`matchedHypotheses\` APENAS espécies presentes nos registros reais listados acima que realmente apresentem semelhança visual/morfológica coerente com a foto do usuário (máximo 3, ordenadas da mais compatível para a menos compatível).
3. Se NENHUM dos registros/exsicatas consultados se parecer visualmente de forma segura com a foto, defina \`hasVisualMatch: false\` e \`matchedHypotheses: []\` e informe isso com total clareza em \`summary\`. NUNCA force correspondência nem invente espécies fora dos registros listados acima.
4. Em cada hipótese compatível, preencha \`whyItMatches\` explicando os traços semelhantes ponto a ponto, \`differencesOrCaveats\` indicando limitações ou divergências a conferir, \`originAndDomains\` usando os dados reais do Reflora acima, \`morphologicalNotes\` com notas reais das exsicatas/Reflora e \`specimenVoucher\` com o tombo real listado acima (se houver).
5. Em \`branchPhotoGuidance\`, oriente de forma clara quando enviar foto do ramo (com folhas, flores ou frutos) para confirmar a espécie.
Retorne apenas JSON válido.`,
          });

          const stage2Response = await withTimeout(
            ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: { parts: comparisonParts },
              config: {
                systemInstruction:
                  'Você é um taxonomista especialista em Fabaceae do sementIA. Compare a foto enviada exclusivamente contra os dados reais e exsicatas recuperadas do Reflora (JBRJ), Jabot (JBRJ) e speciesLink. Seja extremamente rigoroso contra falsos positivos: só aponte correspondência quando houver semelhança morfológica real; caso contrário, declare honestamente que não há correspondência visual segura nos registros consultados.',
                thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
                seed: 42,
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    hasVisualMatch: {
                      type: Type.BOOLEAN,
                      description:
                        'true SOMENTE se ao menos uma espécie dos registros reais fornecidos apresentar semelhança visual/morfológica genuína com a foto; false caso contrário.',
                    },
                    summary: {
                      type: Type.STRING,
                      description:
                        'Resumo objetivo em 2-3 frases da comparação cruzada entre a foto do usuário e os registros reais do Reflora, Jabot e speciesLink.',
                    },
                    matchedHypotheses: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          scientificName: { type: Type.STRING },
                          popularName: { type: Type.STRING },
                          similarityLevel: {
                            type: Type.STRING,
                            description: 'Ex.: Compatibilidade morfológica moderada, Semelhança parcial para conferência, Hipótese inicial em FABACEAE',
                          },
                          portalSource: { type: Type.STRING },
                          whyItMatches: { type: Type.STRING },
                          differencesOrCaveats: { type: Type.STRING },
                          originAndDomains: { type: Type.STRING },
                          morphologicalNotes: { type: Type.STRING },
                          specimenVoucher: { type: Type.STRING },
                        },
                        required: [
                          'scientificName',
                          'similarityLevel',
                          'portalSource',
                          'whyItMatches',
                          'originAndDomains',
                        ],
                      },
                    },
                    branchPhotoGuidance: {
                      type: Type.STRING,
                      description:
                        'Orientação prática sobre enviar foto do ramo (folhas, flores ou frutos/vagens) para confirmar a espécie.',
                    },
                  },
                  required: [
                    'hasVisualMatch',
                    'summary',
                    'matchedHypotheses',
                    'branchPhotoGuidance',
                  ],
                },
              },
            }),
            22_000
          );

          const stage2Raw = (stage2Response.text ?? '').trim();
          if (stage2Raw) {
            const stage2Parsed = JSON.parse(
              stage2Raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
            );

            // Deterministically hydrate referenceUrl & specimenImageUrl strictly from real fetched portal records
            const findMatchingLiveRecord = (sciName: string) => {
              const target = sciName.toLowerCase().trim();
              const targetBinomial = target.split(/\s+/).slice(0, 2).join(' ');
              return liveRecords.find((r) => {
                const rLower = r.scientificName.toLowerCase();
                return rLower === target || rLower.startsWith(targetBinomial);
              });
            };
            const findMatchingSpecimen = (sciName: string) => {
              const target = sciName.toLowerCase().trim();
              const targetBinomial = target.split(/\s+/).slice(0, 2).join(' ');
              return herbariumSpecimens.find((s) => {
                const sLower = s.scientificName.toLowerCase();
                return sLower === target || sLower.startsWith(targetBinomial);
              });
            };

            const rawMatched = Array.isArray(stage2Parsed.matchedHypotheses)
              ? stage2Parsed.matchedHypotheses
              : [];

            const hydratedHypotheses: PortalMatchedHypothesis[] = rawMatched
              .slice(0, 3)
              .map((item: Record<string, unknown>) => {
                const sciName = String(item.scientificName || '').trim();
                if (!sciName) return null;
                const matchedRec = findMatchingLiveRecord(sciName);
                const matchedSpec = findMatchingSpecimen(sciName);
                // Guardrail: keep ONLY hypotheses backed by actual fetched portal records/specimens
                if (!matchedRec && !matchedSpec) return null;

                const realOriginDomains = matchedRec
                  ? `${matchedRec.origin} · ${matchedRec.environment}${matchedRec.lifeForm ? ` · Forma de vida: ${matchedRec.lifeForm}` : ''}`
                  : String(item.originAndDomains || 'Consultar ficha oficial no Reflora / JBRJ');

                const realVoucher = matchedSpec
                  ? `${matchedSpec.collectionCode} ${matchedSpec.catalogNumber} (${matchedSpec.institution}${matchedSpec.stateProvince ? `, ${matchedSpec.stateProvince}` : ''})`
                  : typeof item.specimenVoucher === 'string' && item.specimenVoucher.trim()
                    ? item.specimenVoucher.trim()
                    : undefined;

                const realPopularName =
                  (typeof item.popularName === 'string' && item.popularName.trim()) ||
                  (matchedRec && matchedRec.popularNames.length > 0
                    ? matchedRec.popularNames.slice(0, 3).join(', ')
                    : undefined);

                return {
                  scientificName: matchedRec?.scientificName || matchedSpec?.scientificName || sciName,
                  popularName: realPopularName,
                  similarityLevel:
                    String(item.similarityLevel || '').trim() ||
                    'Semelhança parcial para conferência',
                  portalSource:
                    matchedSpec && matchedRec
                      ? `${matchedRec.sourceName} + ${matchedSpec.portalSource}`
                      : matchedRec?.sourceName ||
                        matchedSpec?.portalSource ||
                        String(item.portalSource || 'Reflora / Jabot / speciesLink'),
                  whyItMatches: String(item.whyItMatches || '').trim(),
                  differencesOrCaveats:
                    typeof item.differencesOrCaveats === 'string' &&
                    item.differencesOrCaveats.trim()
                      ? item.differencesOrCaveats.trim()
                      : undefined,
                  originAndDomains: realOriginDomains,
                  morphologicalNotes:
                    (typeof item.morphologicalNotes === 'string' &&
                      item.morphologicalNotes.trim()) ||
                    matchedSpec?.occurrenceRemarks ||
                    undefined,
                  specimenVoucher: realVoucher,
                  specimenImageUrl: matchedSpec?.imageUrl,
                  referenceUrl: matchedRec?.referenceUrl,
                } as PortalMatchedHypothesis;
              })
              .filter((h: PortalMatchedHypothesis | null): h is PortalMatchedHypothesis =>
                Boolean(h && h.whyItMatches)
              );

            const hasMatch = Boolean(stage2Parsed.hasVisualMatch) && hydratedHypotheses.length > 0;
            portalComparison = {
              performed: true,
              hasVisualMatch: hasMatch,
              comparedStructure: analyzedPartText,
              consultedPortals,
              summary:
                String(stage2Parsed.summary || '').trim() ||
                (hasMatch
                  ? `A comparação cruzada com os registros reais de FABACEAE (Reflora, Jabot e speciesLink) identificou ${hydratedHypotheses.length} hipótese(s) visualmente compatível(is) para conferência.`
                  : 'Foram consultados registros reais de FABACEAE nos portais autorizados, porém nenhuma exsicata ou descrição apresentou correspondência visual segura com a imagem enviada.'),
              matchedHypotheses: hydratedHypotheses,
              branchPhotoGuidance:
                String(stage2Parsed.branchPhotoGuidance || '').trim() || defaultBranchGuidance,
            };
          }
        } catch (stage2Err: unknown) {
          console.warn(
            '[SementIA Stage 2 portal comparison fallback]:',
            stage2Err instanceof Error ? stage2Err.message : String(stage2Err)
          );
        }
      }

      if (!portalComparison) {
        const totalFetched = liveRecords.length + herbariumSpecimens.length;
        portalComparison = {
          performed: true,
          hasVisualMatch: false,
          comparedStructure: analyzedPartText,
          consultedPortals,
          summary:
            !parsed.isPlantMaterial
              ? 'A imagem enviada não apresenta estrutura botânica clara de Fabaceae para cruzamento visual nos herbários digitais.'
              : totalFetched > 0
                ? `Foram recuperados ${liveRecords.length} registro(s) no Reflora (JBRJ) e ${herbariumSpecimens.length} exsicata(s) em herbários brasileiros (JBRJ / speciesLink), porém não foi possível confirmar correspondência visual segura para "${analyzedPartText}". Confira os registros reais abaixo e amplie a amostra com foto do ramo.`
                : 'Não foram encontrados registros com correspondência visual segura nos portais consultados (Reflora, Jabot e speciesLink) apenas com a imagem atual. Envie uma foto do ramo (com folhas, flores ou frutos) ou realize a consulta interativa nos portais abaixo filtrando por Família = FABACEAE.',
          matchedHypotheses: [],
          branchPhotoGuidance: defaultBranchGuidance,
        };
      }

      fabaceaeFallback.portalComparison = portalComparison;
      if (portalComparison.hasVisualMatch && portalComparison.matchedHypotheses[0]) {
        fabaceaeFallback.candidateSpecies = portalComparison.matchedHypotheses[0].scientificName;
      }

      const rejectionReasonPrefix =
        parsed.isMatchedSeed && (!isHighConfidence || isInsufficientImageQuality)
          ? isInsufficientImageQuality
            ? 'Qualidade de imagem insuficiente para confirmação segura (foco, sombra ou enquadramento impedem avaliar os traços decisivos). '
            : `Nível de confiança (${confidenceText || 'insuficiente'}) abaixo do critério rígido de Precisão Extrema — confirmação bloqueada para evitar falso positivo. `
          : '';

      const portalSummaryAppendix = portalComparison.hasVisualMatch
        ? ` Comparação nos portais autorizados (Reflora / Jabot / speciesLink): ${portalComparison.summary}`
        : '';

      const finalJustification =
        `${rejectionReasonPrefix}${morphologicalJustification || (isVegetativeOrBranchPhoto ? 'O ramo/material vegetativo foi analisado com base nos caracteres foliares e estruturais visíveis, porém não pertence com segurança às 7 espécies do Banco de Dados Oficial.' : 'Os caracteres morfológicos visíveis não permitiram confirmar com segurança nenhuma das 7 espécies oficiais do banco.')}${portalSummaryAppendix}`.trim();

      const apparentStateText =
        typeof extracted.apparentState === 'string' && extracted.apparentState.trim()
          ? extracted.apparentState.trim()
          : undefined;

      // Grounded most-likely match strictly verified against stored in-app database records (zero invented data)
      const rawMostLikely = parsed.mostLikelyDatabaseMatch || {};
      const groundedMostLikely = findInAppSpeciesByName(
        String(rawMostLikely.scientificName || '')
      );
      const mostLikelyVisualBasis =
        typeof rawMostLikely.visualSimilarityBasis === 'string'
          ? rawMostLikely.visualSimilarityBasis.trim()
          : '';
      const mostLikelyDoubtReason =
        typeof rawMostLikely.doubtOrLimitation === 'string'
          ? rawMostLikely.doubtOrLimitation.trim()
          : '';

      const parsedCandidates: CandidateSpeciesComparison[] = Array.isArray(
        parsed.candidateComparisons
      )
        ? parsed.candidateComparisons
            .slice(0, 3)
            .map((item: Record<string, unknown>) => {
              const sci = String(item?.scientificName || '').trim();
              const sim = String(item?.similarityReason || '').trim();
              const diff = String(item?.keyDifferences || '').trim();
              if (!sci || (!sim && !diff)) return null;
              const storedMatch = findInAppSpeciesByName(sci);
              const pop = storedMatch
                ? `${storedMatch.popularName} (${storedMatch.sourceLabel})`
                : typeof item?.popularName === 'string' && item.popularName.trim()
                  ? item.popularName.trim()
                  : undefined;
              return {
                scientificName: storedMatch ? storedMatch.scientificName : sci,
                popularName: pop,
                similarityReason: sim || 'Traços visuais parcialmente compatíveis com as imagens armazenadas.',
                keyDifferences:
                  diff ||
                  storedMatch?.differentialNote ||
                  'Requer foto mais nítida para distinguir formato, hilo, pleurograma e textura.',
              } as CandidateSpeciesComparison;
            })
            .filter(
              (c: CandidateSpeciesComparison | null): c is CandidateSpeciesComparison =>
                c !== null
            )
        : [];

      const candidateComparisons: CandidateSpeciesComparison[] = [];
      if (groundedMostLikely) {
        const existingIdx = parsedCandidates.findIndex(
          (c) =>
            c.scientificName.toLowerCase() === groundedMostLikely.scientificName.toLowerCase()
        );
        const existing = existingIdx >= 0 ? parsedCandidates[existingIdx] : null;
        candidateComparisons.push({
          scientificName: groundedMostLikely.scientificName,
          popularName: `${groundedMostLikely.popularName} · Correspondência mais provável (${groundedMostLikely.sourceLabel})`,
          similarityReason:
            mostLikelyVisualBasis ||
            existing?.similarityReason ||
            'Semelhança visual direta com as imagens armazenadas no banco de dados do aplicativo.',
          keyDifferences:
            mostLikelyDoubtReason ||
            existing?.keyDifferences ||
            groundedMostLikely.differentialNote,
        });
        for (let i = 0; i < parsedCandidates.length; i++) {
          if (i === existingIdx) continue;
          if (candidateComparisons.length >= 3) break;
          candidateComparisons.push(parsedCandidates[i]);
        }
      } else {
        candidateComparisons.push(...parsedCandidates.slice(0, 3));
      }

      const mostLikelySummaryPrefix = groundedMostLikely
        ? `Correspondência mais provável com base direta nas imagens armazenadas no aplicativo: ${groundedMostLikely.scientificName} (${groundedMostLikely.popularName} — ${groundedMostLikely.sourceLabel}).${mostLikelyVisualBasis ? ` Semelhança visual: ${mostLikelyVisualBasis}.` : ''}${mostLikelyDoubtReason ? ` Ponto de dúvida: ${mostLikelyDoubtReason}.` : ''} `
        : '';

      const finalJustificationWithMostLikely = `${mostLikelySummaryPrefix}${finalJustification}`.trim();

      res.json({
        requestId,
        userId: resolvedUserId,
        isMatchedSeed: false,
        isPlantMaterial: Boolean(parsed.isPlantMaterial),
        verificationResult: 'erro de verificação',
        catalogStatus: 'Não catalogado',
        analyzedPart: analyzedPartText,
        apparentState: apparentStateText,
        confidence: isInsufficientImageQuality
          ? 'Incerta (qualidade da foto insuficiente)'
          : confidenceText ||
            (groundedMostLikely
              ? `Semelhança próxima com ${groundedMostLikely.scientificName} (requer confirmação visual)`
              : portalComparison.hasVisualMatch
                ? 'Hipótese em FABACEAE via portais autorizados (fora do banco oficial)'
                : isVegetativeOrBranchPhoto
                  ? 'Análise vegetativa (fora do banco oficial)'
                  : 'Incompatível'),
        imageQuality: imageQualityText || 'Avaliação de nitidez/iluminação pendente.',
        morphologicalJustification: finalJustificationWithMostLikely,
        differentialComparison:
          differentialComparison ||
          (groundedMostLikely
            ? `Mais próxima de ${groundedMostLikely.scientificName} (${groundedMostLikely.popularName}) com base nas imagens armazenadas: ${groundedMostLikely.differentialNote}`
            : isVegetativeOrBranchPhoto
              ? 'Os caracteres do ramo/folhagem não coincidiram integralmente com as espécies dos bancos internos — confira a comparação cruzada com Reflora, Jabot e speciesLink abaixo.'
              : 'Nenhuma das espécies dos bancos internos apresentou compatibilidade completa em formato, coloração, textura, tamanho relativo e marcas da semente.'),
        candidateComparisons: candidateComparisons.length > 0 ? candidateComparisons : undefined,
        pdfEvidence:
          `${mostLikelySummaryPrefix}${rejectionReasonPrefix}${parsed.pdfEvidence || (isVegetativeOrBranchPhoto ? 'Material vegetativo/ramo analisado e confrontado com todos os bancos do aplicativo e registros oficiais de FABACEAE no Reflora (JBRJ), Jabot e speciesLink.' : 'A amostra enviada foi comparada com todos os bancos de dados do aplicativo e confrontada em FABACEAE nos portais Reflora (JBRJ), Jabot e speciesLink.')}`.trim(),
        limitations:
          parsed.limitations || portalComparison.branchPhotoGuidance || defaultBranchGuidance,
        seedTable: {
          origin: obs.origin || NOT_VERIFIED_PORTAL,
          environment: obs.environment || NOT_VERIFIED_PORTAL,
          shapeContour:
            obs.shapeContour || extracted.shapeContour || 'Não verificado no banco principal',
          proportion:
            obs.proportion || extracted.proportionScale || 'Não verificado no banco principal',
          thicknessAngle: obs.thicknessAngle || 'Não verificado no banco principal',
          color: obs.color || extracted.colorPattern || 'Não verificado no banco principal',
          glossTexture:
            obs.glossTexture || extracted.tegumentTexture || 'Não verificado no banco principal',
          associatedStructures:
            obs.associatedStructures || extracted.fabaceaeStructures || analyzedPartText,
        },
        fabaceaeFallback,
        notPlantReason: finalJustificationWithMostLikely,
        foundInArboretum: false,
        expandedToHerbaria: true,
        matchedCatalogId: '',
        databaseSource:
          personalSpecies.length > 0
            ? 'Banco Oficial + Banco Pessoal SementIA -> Comparação Cruzada FABACEAE (Reflora / Jabot / speciesLink)'
            : 'Banco Principal SementIA -> Comparação Cruzada FABACEAE (Reflora / Jabot / speciesLink)',
        materialType: analyzedPartText,
        scientificName: '',
        popularName: '',
        family: '',
        genus: '',
        plantType: '',
        origin: '',
        environment: '',
        reproduction: '',
        height: '',
        leaves: '',
        flowers: '',
        flowering: '',
        fruits: '',
        seeds: '',
        summary: '',
        referenceImages: [],
      });
      return;
    }

    const apparentStateText =
      typeof extracted.apparentState === 'string' && extracted.apparentState.trim()
        ? extracted.apparentState.trim()
        : undefined;

    if (matchedPersonalProfile && !matchedOfficialProfile) {
      const normalizedPersonal = {
        requestId,
        userId: resolvedUserId,
        isMatchedSeed: true,
        isPlantMaterial: true,
        verificationResult: matchedPersonalProfile.scientificName,
        catalogStatus: 'Catalogado',
        analyzedPart: parsed.analyzedPart || 'Semente',
        apparentState: apparentStateText,
        confidence: confidenceText || 'Alta',
        imageQuality: imageQualityText || 'Adequada para análise morfológica.',
        morphologicalJustification,
        differentialComparison:
          differentialComparison ||
          matchedPersonalProfile.notes ||
          `Correspondência confirmada com o registro armazenado no Banco de Dados Pessoal (${matchedPersonalProfile.scientificName}).`,
        pdfEvidence:
          parsed.pdfEvidence ||
          `Correspondência visual confirmada com as imagens armazenadas no Banco de Dados Pessoal da conta para ${matchedPersonalProfile.scientificName} (${matchedPersonalProfile.popularName}).`,
        limitations:
          parsed.limitations ||
          'Dados exibidos exatamente conforme cadastrados no Banco de Dados Pessoal da conta.',
        foundInArboretum: true,
        expandedToHerbaria: false,
        matchedCatalogId: matchedPersonalProfile.id,
        databaseSource: 'Banco de Dados Pessoal da Conta · SementIA',
        materialType: parsed.analyzedPart || 'Semente',
        scientificName: matchedPersonalProfile.scientificName,
        popularName: matchedPersonalProfile.popularName,
        family: matchedPersonalProfile.family,
        genus: matchedPersonalProfile.genus,
        plantType: matchedPersonalProfile.plantType,
        origin: matchedPersonalProfile.origin,
        environment: matchedPersonalProfile.environment,
        reproduction: matchedPersonalProfile.reproduction,
        height: matchedPersonalProfile.height,
        leaves: matchedPersonalProfile.leaves,
        flowers: matchedPersonalProfile.flowers,
        flowering: matchedPersonalProfile.flowering,
        fruits: matchedPersonalProfile.fruits,
        seeds: matchedPersonalProfile.seeds,
        seedTable: matchedPersonalProfile.seedTable,
        summary: morphologicalJustification || parsed.pdfEvidence,
        referenceImages: matchedPersonalProfile.plates.map((pl) => pl.url),
      };
      res.json(normalizedPersonal);
      return;
    }

    const confirmedOfficial = matchedOfficialProfile!;
    const normalized = {
      requestId,
      userId: resolvedUserId,
      isMatchedSeed: true,
      isPlantMaterial: true,
      verificationResult: confirmedOfficial.scientificName,
      catalogStatus: 'Catalogado',
      analyzedPart: parsed.analyzedPart || 'Semente',
      apparentState: apparentStateText,
      confidence: confidenceText || 'Alta',
      imageQuality: imageQualityText || 'Adequada para análise morfológica.',
      morphologicalJustification,
      differentialComparison: differentialComparison || confirmedOfficial.differentialDiagnosis,
      pdfEvidence: parsed.pdfEvidence || morphologicalJustification,
      limitations: parsed.limitations || 'Nenhuma limitação relevante.',
      foundInArboretum: true,
      expandedToHerbaria: false,
      matchedCatalogId: parsed.matchedCatalogId || '',
      databaseSource: `${confirmedOfficial.pdfFile} · Programa Arboretum / Banco Exclusivo de PDFs`,
      materialType: parsed.analyzedPart || 'Semente',
      scientificName: confirmedOfficial.scientificName,
      popularName: confirmedOfficial.popularName,
      family: confirmedOfficial.family,
      genus: confirmedOfficial.genus,
      plantType: confirmedOfficial.plantType,
      origin: confirmedOfficial.origin,
      environment: confirmedOfficial.environment,
      reproduction: confirmedOfficial.reproduction,
      height: confirmedOfficial.height,
      leaves: confirmedOfficial.leaves,
      flowers: confirmedOfficial.flowers,
      flowering: confirmedOfficial.flowering,
      fruits: confirmedOfficial.fruits,
      seeds: confirmedOfficial.seeds,
      seedTable: confirmedOfficial.seedTable,
      summary: morphologicalJustification || parsed.pdfEvidence,
      referenceImages: confirmedOfficial.plates.map((pl) => pl.url),
    };

    res.json(normalized);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[SementIA /api/identify] Unexpected error:', message);
    res.status(503).json({
      requestId,
      userId: resolvedUserId,
      retryable: true,
      error:
        'Ocorreu uma falha temporária durante a análise da imagem. Sua foto foi mantida — toque em "Tentar novamente".',
    });
  }
});

// Ensure any unmatched /api/* route always returns JSON (never an HTML fallback page)
app.use('/api', (_req, res) => {
  res.status(404).json({
    error: 'Rota da API não encontrada.',
  });
});

// Ensure Express body-parser and middleware errors on /api/* always return JSON (never <!DOCTYPE html>)
app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    const status =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    if (status === 413) {
      res.status(413).json({
        error:
          'A imagem enviada excedeu o tamanho permitido. Tente capturar novamente ou escolher uma foto menor.',
      });
      return;
    }
    if (status === 400) {
      res.status(400).json({
        error: 'Formato de requisição inválido. Tente enviar a foto novamente.',
      });
      return;
    }
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error:
        'Erro interno ao processar a solicitação. Aguarde alguns instantes e tente novamente.',
    });
  }
);

async function startServer() {
  const distDir = path.resolve(__dirname, 'dist');
  const hasProdBuild = fs.existsSync(path.join(distDir, 'index.html'));
  const isRunningUnderTsx =
    process.env.npm_lifecycle_event === 'dev' ||
    process.execArgv.some((arg) => arg.includes('tsx')) ||
    process.argv.some((arg) => arg.includes('tsx'));
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (!isRunningUnderTsx && process.env.NODE_ENV !== 'development' && hasProdBuild);

  if (!isProd) {
    // Serve a clean WebSocket-free /@vite/client shim in middleware mode so Vite 8
    // never attempts an unsupported WebSocket connection while preserving CSS injection.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`const sheetsMap = new Map();

export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    if (style.parentNode) style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    decline: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

export function injectQuery(url) {
  return url;
}

export class ErrorOverlay {}
`);
    });

    app.get(['/manifest.json', '/manifest.webmanifest'], (_req, res) => {
      res.type('application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      const distManifest = path.resolve(__dirname, 'dist', 'manifest.webmanifest');
      if (fs.existsSync(distManifest)) {
        res.sendFile(distManifest);
        return;
      }
      res.json({
        id: '/',
        name: 'SementIA — Identificador de Espécies da Hiléia Baiana',
        short_name: 'SementIA',
        description:
          'Identificador de sementes, folhas e flores nativas da Hiléia Baiana em parceria com o Programa Arboretum.',
        theme_color: '#133617',
        background_color: '#133617',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        lang: 'pt-BR',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          {
            src: '/pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      });
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Alias /manifest.json to manifest.webmanifest for mobile browser/PWA compatibility
    app.get(['/manifest.json', '/manifest.webmanifest'], (_req, res) => {
      const manifestPath = path.join(distDir, 'manifest.webmanifest');
      if (fs.existsSync(manifestPath)) {
        res.type('application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(manifestPath);
        return;
      }
      res.status(404).json({ error: 'Manifest not found' });
    });

    // Serve reference images from public/assets/reference as fallback if added dynamically
    app.use(
      '/assets/reference',
      express.static(path.resolve(__dirname, 'public', 'assets', 'reference'))
    );

    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (base === 'index.html' || base === 'sw.js') {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (base === 'manifest.webmanifest') {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}index-`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(indexPath);
      } else {
        res.status(503).type('text/html; charset=utf-8').send(`<!doctype html>
<html lang="pt-BR"><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#133617;color:#F7F6F2;font-family:system-ui,sans-serif;padding:24px;">
<div style="max-width:420px;background:#1C201B;border:2px solid #5E4533;border-radius:20px;padding:24px;text-align:center;">
<h1 style="margin:0 0 8px;font-size:18px;">SementIA — Build de produção ausente</h1>
<p style="margin:0;font-size:13px;color:#E2D8CA;line-height:1.5;">O diretório <code>dist/index.html</code> ainda não foi gerado. Execute <code>npm run build</code> antes de iniciar em modo produção.</p>
</div></body></html>`);
      }
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(
      `SementIA server running on http://${HOST}:${PORT} (mode=${isProd ? 'production' : 'development'})`
    );
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    console.error(`SementIA failed to listen on ${HOST}:${PORT}:`, err);
    process.exit(1);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

process.on('unhandledRejection', (reason) => {
  console.error('SementIA unhandledRejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('SementIA uncaughtException:', err);
  if ((err as NodeJS.ErrnoException)?.code === 'EADDRINUSE') {
    process.exit(1);
  }
});

startServer().catch((err) => {
  console.error('SementIA fatal startup error:', err);
  process.exit(1);
});
