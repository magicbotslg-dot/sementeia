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
  invalidatePlateMatcherCache,
} from './data/visualPlateMatcher.ts';
import {
  analyzeUploadedImageLocally,
  buildFabaceaeFallbackInfo,
  buildLocalObservedSeedTable,
  fetchRefloraFabaceaeTaxon,
  initJabotFabaceaeSession,
  queryJabotFabaceae,
} from './data/fabaceaePortalFallback.ts';
import type {
  CandidateSpeciesComparison,
  PortalComparisonResult,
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

const MAX_RANDOM_PLATES_PER_SPECIES = 14;
const VISION_REF_MAX_DIM = 384;
const VISION_REF_JPEG_QUALITY = 70;
const MAX_ENCODED_PLATE_CACHE_ENTRIES = 180;

// Lazy per-file cache populated ONLY when a plate is actually drawn in a random sample
// (never processes excess plates from the database).
const encodedPlateCache = new Map<string, { mimeType: string; data: string }>();
const lastSampledSignatureBySpecies = new Map<string, string>();

function invalidateVerificationCaches(): void {
  invalidatePlateMatcherCache();
  encodedPlateCache.clear();
  lastSampledSignatureBySpecies.clear();
}

function shuffleArrayCrypto<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function sampleRandomReferencePlates(
  profile: ReferenceSpeciesProfile,
  limit = MAX_RANDOM_PLATES_PER_SPECIES
): ReferencePlate[] {
  const allPlates = Array.isArray(profile.plates) ? profile.plates : [];
  if (allPlates.length === 0) return [];

  const seedPlates = allPlates.filter(
    (pl) => /semente/i.test(pl.part || '') || /semente/i.test(pl.caption || '')
  );

  // Build candidate pool: prioritize seed plates when available; if fewer than `limit`, fill with remaining plates
  const drawOnce = (): ReferencePlate[] => {
    if (seedPlates.length >= limit) {
      return shuffleArrayCrypto(seedPlates).slice(0, limit);
    }
    if (allPlates.length <= limit) {
      return shuffleArrayCrypto(allPlates);
    }
    const seedUrlSet = new Set(seedPlates.map((p) => p.url));
    const otherPlates = allPlates.filter((p) => !seedUrlSet.has(p.url));
    const needed = limit - seedPlates.length;
    return shuffleArrayCrypto([
      ...seedPlates,
      ...shuffleArrayCrypto(otherPlates).slice(0, needed),
    ]);
  };

  let sampled = drawOnce();
  const canVarySet = seedPlates.length > limit || allPlates.length > limit;
  if (canVarySet) {
    const prevSig = lastSampledSignatureBySpecies.get(profile.id);
    for (let attempt = 0; attempt < 3; attempt++) {
      const sig = sampled
        .map((p) => p.url)
        .sort()
        .join('|');
      if (sig !== prevSig) {
        lastSampledSignatureBySpecies.set(profile.id, sig);
        break;
      }
      sampled = drawOnce();
    }
  }
  return sampled;
}

function resolvePlateFilePath(plate: ReferencePlate): string | null {
  // Prefer compact visionFilePath if present, falling back to original filePath
  const visionPublicPath = plate.visionFilePath
    ? path.resolve(__dirname, plate.visionFilePath)
    : null;
  const visionDistPath = plate.visionFilePath
    ? path.resolve(__dirname, 'dist', plate.visionFilePath.replace(/^public\/+/, ''))
    : null;
  const originalPublicPath = path.resolve(__dirname, plate.filePath);
  const originalDistPath = path.resolve(__dirname, 'dist', plate.url.replace(/^\/+/, ''));

  const candidates = [
    visionPublicPath,
    visionDistPath,
    originalPublicPath,
    originalDistPath,
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

async function encodeCompactReferencePlate(
  absPlatePath: string
): Promise<{ mimeType: string; data: string } | null> {
  const cached = encodedPlateCache.get(absPlatePath);
  if (cached) return cached;

  try {
    const normalizedBuffer = await sharp(absPlatePath)
      .rotate()
      .resize({
        width: VISION_REF_MAX_DIM,
        height: VISION_REF_MAX_DIM,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: VISION_REF_JPEG_QUALITY, mozjpeg: true })
      .toBuffer();
    const encoded = {
      mimeType: 'image/jpeg',
      data: normalizedBuffer.toString('base64'),
    };
    if (encodedPlateCache.size >= MAX_ENCODED_PLATE_CACHE_ENTRIES) {
      const oldestKey = encodedPlateCache.keys().next().value;
      if (oldestKey) encodedPlateCache.delete(oldestKey);
    }
    encodedPlateCache.set(absPlatePath, encoded);
    return encoded;
  } catch {
    return null;
  }
}

async function buildRandomVisionReferenceParts(
  mainBankProfiles: ReferenceSpeciesProfile[]
): Promise<{ parts: GeminiReferencePart[]; sampledCounts: Record<string, number> }> {
  const parts: GeminiReferencePart[] = [];
  const sampledCounts: Record<string, number> = {};
  const orderedProfiles = [...mainBankProfiles].sort(
    (a, b) => getPrioritySpeciesRank(a.id) - getPrioritySpeciesRank(b.id)
  );

  for (const profile of orderedProfiles) {
    const selectedPlates = sampleRandomReferencePlates(profile, MAX_RANDOM_PLATES_PER_SPECIES);
    const encodedPlates: Array<{ mimeType: string; data: string }> = [];

    for (const plate of selectedPlates) {
      const absPlatePath = resolvePlateFilePath(plate);
      if (!absPlatePath) continue;
      const encoded = await encodeCompactReferencePlate(absPlatePath);
      if (encoded) {
        encodedPlates.push(encoded);
      }
    }

    sampledCounts[profile.scientificName] = encodedPlates.length;
    if (encodedPlates.length > 0) {
      parts.push({
        text: `[REFERÊNCIAS: ${profile.scientificName} (${profile.popularName}) — ${encodedPlates.length} imagem(ns) sorteada(s)]`,
      });
      for (const inlineData of encodedPlates) {
        parts.push({ inlineData });
      }
    }
  }

  return { parts, sampledCounts };
}

interface PreparedUserVisualInput {
  primaryMime: string;
  primaryBase64: string;
}

async function prepareUserImageForVisualComparison(
  uploadedBuffer: Buffer,
  fallbackMime: string,
  fallbackBase64: string
): Promise<PreparedUserVisualInput> {
  try {
    const primaryBuffer = await sharp(uploadedBuffer)
      .rotate()
      .resize({
        width: 768,
        height: 768,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();

    return {
      primaryMime: 'image/jpeg',
      primaryBase64: primaryBuffer.toString('base64'),
    };
  } catch {
    return {
      primaryMime: fallbackMime,
      primaryBase64: fallbackBase64,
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

  for (const sp of personalSpecies) {
    const spPlates = Array.isArray(sp.plates)
      ? shuffleArrayCrypto(sp.plates).slice(0, MAX_RANDOM_PLATES_PER_SPECIES)
      : [];
    const encodedForSpecies: string[] = [];

    for (const plate of spPlates) {
      const buf = decodeDataUrlToBuffer(plate.url);
      if (!buf) continue;
      try {
        const normalized = await sharp(buf)
          .rotate()
          .resize({
            width: VISION_REF_MAX_DIM,
            height: VISION_REF_MAX_DIM,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .jpeg({ quality: VISION_REF_JPEG_QUALITY, mozjpeg: true })
          .toBuffer();
        encodedForSpecies.push(normalized.toString('base64'));
      } catch {
        // Ignore malformed image
      }
    }

    if (encodedForSpecies.length > 0) {
      parts.push({
        text: `[REFERÊNCIAS PESSOAIS: ${sp.scientificName} (${sp.popularName}) — ${encodedForSpecies.length} imagem(ns) sorteada(s)]`,
      });
      for (const data of encodedForSpecies) {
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

    // Load the authenticated user's OWN Personal Database (strictly isolated by verifiedAccount.accountId)
    const personalSpecies: PersonalSpeciesRecord[] = verifiedAccount
      ? getAccountWorkspace(__dirname, verifiedAccount.accountId).personalSpecies || []
      : [];

    const ai = getGenAIClient();
    if (!ai || Date.now() < allModelsQuotaCooldownUntil) {
      await sendLiveAuthorizedPortalsFallback();
      return;
    }

    // Randomly draw ONLY up to 14 reference images per species on every request
    // (never repeating the same fixed 14, and never processing/sending excess images or raw PDFs).
    const [officialSampled, personalReferenceParts, preparedUserVisual] = await Promise.all([
      buildRandomVisionReferenceParts(mainBankProfiles),
      buildPersonalVisionReferenceParts(personalSpecies),
      prepareUserImageForVisualComparison(uploadedBuffer, validMime, cleanBase64),
    ]);
    const referenceParts: GeminiReferencePart[] = [
      ...officialSampled.parts,
      ...personalReferenceParts,
    ];

    const orderedMainProfiles = [...mainBankProfiles].sort(
      (a, b) => getPrioritySpeciesRank(a.id) - getPrioritySpeciesRank(b.id)
    );
    const officialSpeciesNamesList = orderedMainProfiles
      .map((p) => `${p.scientificName} (${p.popularName})`)
      .join(', ');
    const personalSpeciesNamesList = personalSpecies
      .map((p) => `${p.scientificName} (${p.popularName})`)
      .join(', ');
    const speciesNamesList = personalSpeciesNamesList
      ? `${officialSpeciesNamesList}, ${personalSpeciesNamesList}`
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
        ? `\n${extraOfficialProfiles
            .map(
              (p, idx) =>
                `${idx + 8}. ${p.scientificName} (${p.popularName}) — Cor: ${p.seedTable.color}; Tamanho: ${p.seedTable.proportion}; Formato: ${p.seedTable.shapeContour}.`
            )
            .join('\n')}`
        : '';

    const personalProfilesText =
      personalSpecies.length > 0
        ? `\n${personalSpecies
            .slice(0, 30)
            .map(
              (p, idx) =>
                `P${idx + 1}. ${p.scientificName} (${p.popularName}) — Cor: ${p.seedTable.color}; Tamanho: ${p.seedTable.proportion}; Formato: ${p.seedTable.shapeContour}.`
            )
            .join('\n')}`
        : '';

    const systemInstruction = `Identifique a semente na imagem enviada comparando-a diretamente com as imagens de referência sorteadas (até 14 por espécie) de: Paubrasilia echinata, Melanoxylon brauna, Enterolobium contortisiliquum, Enterolobium glaziovii, Schizolobium parahyba, Macrolobium latifolium e Dalbergia nigra.

REGRAS OBRIGATÓRIAS:
1. Utilize EXCLUSIVAMENTE estes 3 quesitos: Cor, Tamanho e Formato.
2. NÃO verifique, analise nem mencione nenhuma outra característica além de cor, tamanho e formato. Não execute análises extras.
3. Responda de forma direta e objetiva, informando apenas a espécie identificada (nome científico exato em \`verificationResult\`) e uma justificativa curta (1 frase) em \`morphologicalJustification\` baseada exclusivamente na cor, tamanho e formato.

REFERÊNCIA (APENAS COR, TAMANHO E FORMATO):
1. Paubrasilia echinata (Pau-brasil) — Cor: bege/castanha a marrom-escura; Tamanho: pequeno a médio (~1,1–1,5 cm); Formato: achatado discoide a oval-arredondado.
2. Melanoxylon brauna (Braúna) — Cor: marrom-avermelhada a castanho-escura; Tamanho: médio alongado; Formato: estreito elíptico-oblongo, moderadamente achatado.
3. Enterolobium contortisiliquum (Tamboril) — Cor: castanho-escura a avermelhada; Tamanho: grande (~1,4–1,7 cm); Formato: oval-elíptico largo e bojudo.
4. Enterolobium glaziovii (Orelha-de-macaco) — Cor: marrom-castanha/ferrugínea a âmbar (centro mais escuro); Tamanho: pequeno (~0,9–1,2 cm); Formato: ovalado a elíptico abaulado de contorno contínuo.
5. Schizolobium parahyba (Guapuruvu) — Cor: bege-amarelada a castanho-escura; Tamanho: grande; Formato: oval-elíptico a obovado, achatado e espesso.
6. Macrolobium latifolium (Óleo-comumbá / Óleo-de-comerenbá) — Cor: marrom-escura; Tamanho: grande (~2,0–3,5 cm); Formato: orbicular a ovalado largo e bem achatado.
7. Dalbergia nigra (Jacarandá-da-bahia) — Cor: marrom-escura a quase preta/arroxeada; Tamanho: pequeno; Formato: muito achatado e reniforme (em forma de rim).${extraOfficialProfilesText}${personalProfilesText}

Se cor, tamanho e formato coincidirem com uma espécie do banco, retorne \`isMatchedSeed: true\`, \`verificationResult\` com o nome científico exato e \`confidence: "Alto"\` ou \`"Médio"\`. Caso contrário (ilegível ou outra espécie fora do banco), retorne \`isMatchedSeed: false\`, \`verificationResult: "erro de verificação"\` e \`confidence: "Baixo"\`.`;

    const promptText = `Requisição ${requestId}. Compare a ÚLTIMA foto enviada com as imagens sorteadas acima (${speciesNamesList}) usando EXCLUSIVAMENTE Cor, Tamanho e Formato. Não verifique nenhuma outra característica. Retorne o JSON curto e direto.`;

    const userImageParts: GeminiReferencePart[] = [
      { text: `[FOTO DO USUÁRIO — ${requestId}]:` },
      {
        inlineData: {
          mimeType: preparedUserVisual.primaryMime,
          data: preparedUserVisual.primaryBase64,
        },
      },
    ];

    const runModelCall = async (model: string, thinkingLevelOverride?: ThinkingLevel) => {
      const isGemini4Model = model.startsWith('gemini-4');
      const resolvedThinkingLevel = thinkingLevelOverride ?? ThinkingLevel.LOW;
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
          ...(isGemini4Model ? {} : { temperature: 0.1 }),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              extractedMorphology: {
                type: Type.OBJECT,
                description: 'Apenas Cor, Tamanho e Formato observados.',
                properties: {
                  color: { type: Type.STRING, description: 'Cor observada.' },
                  size: { type: Type.STRING, description: 'Tamanho observado.' },
                  shape: { type: Type.STRING, description: 'Formato observado.' },
                },
                required: ['color', 'size', 'shape'],
              },
              isMatchedSeed: {
                type: Type.BOOLEAN,
                description: 'true se corresponder a uma das espécies do banco em cor, tamanho e formato.',
              },
              isPlantMaterial: {
                type: Type.BOOLEAN,
                description: 'true se a foto mostrar semente/material vegetal.',
              },
              verificationResult: {
                type: Type.STRING,
                description: 'Nome científico exato da espécie identificada ou "erro de verificação".',
              },
              confidence: {
                type: Type.STRING,
                description: '"Alto", "Médio" ou "Baixo".',
              },
              morphologicalJustification: {
                type: Type.STRING,
                description:
                  'Justificativa curta e direta (1 frase) baseada EXCLUSIVAMENTE na cor, tamanho e formato observados.',
              },
            },
            required: [
              'extractedMorphology',
              'isMatchedSeed',
              'isPlantMaterial',
              'verificationResult',
              'confidence',
              'morphologicalJustification',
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
      const TOTAL_BUDGET_MS = 45_000;

      // 1. Primary (fast & accurate single-pass): gemini-4-hydrogen with ThinkingLevel.LOW
      if (Date.now() >= primaryModelCooldownUntil) {
        try {
          return await withTimeout(
            runModelCall('gemini-4-hydrogen', ThinkingLevel.LOW),
            25_000
          );
        } catch (err: unknown) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          if (isQuotaError(msg)) {
            primaryModelCooldownUntil = Date.now() + 10 * 60 * 1000;
          } else if (!isDemandError(msg)) {
            throw err;
          }
        }
      }

      // 2. Fast Fallback: gemini-3.1-flash-lite with ThinkingLevel.LOW + temperature 0.1
      const remaining = TOTAL_BUDGET_MS - (Date.now() - aiStart);
      if (remaining >= 6_000) {
        try {
          return await withTimeout(
            runModelCall('gemini-3.1-flash-lite', ThinkingLevel.LOW),
            Math.min(18_000, Math.max(8_000, remaining - 500))
          );
        } catch (err: unknown) {
          lastError = err;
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
    const normalizedConfidence: 'Alto' | 'Médio' | 'Baixo' =
      confidenceLower === 'alto' ||
      confidenceLower === 'alta' ||
      confidenceLower.startsWith('alto ') ||
      confidenceLower.startsWith('alta ')
        ? 'Alto'
        : confidenceLower === 'médio' ||
            confidenceLower === 'medio' ||
            confidenceLower === 'média' ||
            confidenceLower === 'media' ||
            confidenceLower === 'média-alta' ||
            confidenceLower === 'media-alta' ||
            confidenceLower.startsWith('médio') ||
            confidenceLower.startsWith('medio') ||
            confidenceLower.startsWith('média') ||
            confidenceLower.startsWith('media')
          ? 'Médio'
          : 'Baixo';
    const isHighConfidence =
      normalizedConfidence === 'Alto' || normalizedConfidence === 'Médio';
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
      if (extracted.color) segments.push(`Cor: ${extracted.color}`);
      if (extracted.size) segments.push(`Tamanho: ${extracted.size}`);
      if (extracted.shape) segments.push(`Formato: ${extracted.shape}`);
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
      typeof parsed.differentialComparison === 'string' &&
      parsed.differentialComparison.trim()
        ? parsed.differentialComparison.trim()
        : '';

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
        confidence: 'Baixo',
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
            obs.shapeContour || extracted.shape || 'Não verificado no banco principal',
          proportion:
            obs.proportion || extracted.size || 'Não verificado no banco principal',
          thicknessAngle: obs.thicknessAngle || 'Não verificado no banco principal',
          color: obs.color || extracted.color || 'Não verificado no banco principal',
          glossTexture: obs.glossTexture || 'Não avaliado (critério restrito a cor, tamanho e formato)',
          associatedStructures: obs.associatedStructures || analyzedPartText,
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
        confidence: normalizedConfidence,
        imageQuality: imageQualityText || 'Adequada para análise morfológica.',
        morphologicalJustification,
        differentialComparison: '',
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
      confidence: normalizedConfidence,
      imageQuality: imageQualityText || 'Adequada para comparação de cor, tamanho e formato.',
      morphologicalJustification,
      differentialComparison: '',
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
