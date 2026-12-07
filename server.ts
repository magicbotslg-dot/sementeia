import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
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
  warmPlateIndex,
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
  type PersonalSpeciesPayload,
  type PublicAccountInfo,
} from './data/accountRepository.ts';
import {
  downloadAndOptimizeTrustedImage,
  fetchTrustedImagesForMainSpecies,
} from './data/trustedImageFeeder.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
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
const MAX_QUEUED_IDENTIFY = 12;
const IDENTIFY_QUEUE_TIMEOUT_MS = 12_000;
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
  const isGlazioviiA4Pdf = plate.caption.includes('Enterolobium glaziovii — Orelha de macaco.pdf');
  const isGlazioviiCatalog =
    plate.caption.includes('L.4341') || plate.caption.includes('L.4760');
  const isMacrolobiumA4Pdf = plate.caption.includes('Macrolobrum talifolium — Óleo de comerenbá.pdf');
  const isMacrolobiumCatalog =
    profile.id === 'macrolobium-latifolium' || plate.caption.includes('L.4149');
  const isDalbergiaA4Pdf = plate.caption.includes('Dalbergia nigra — jacarandá da bahia.pdf');
  const isDalbergiaCatalog = profile.id === 'dalbergia-nigra';
  const prefix = isDried
    ? 'Variação ressecada/escurecida de semente confirmada no banco do aplicativo.'
    : isPauBrasilA4Pdf
      ? 'Amostra confirmada diretamente no PDF oficial "Paubrasilia enchinata — pau-brasil.pdf" (vista superior sobre folha A4 branca) vinculado a Paubrasilia echinata.'
      : isPauBrasilCatalog
        ? 'Amostra confirmada diretamente no Catálogo de Imagens — Amostras L.4463 e L.4336 de Paubrasilia echinata.'
        : isGlazioviiA4Pdf
          ? 'Amostra confirmada diretamente no PDF oficial "Enterolobium glaziovii — Orelha de macaco.pdf" (sementes em vista superior sobre fundo claro/folha branca).'
          : isGlazioviiCatalog
            ? 'Amostra confirmada diretamente no Registro Fotográfico de Amostras — Enterolobium glaziovii (Amostras L.4341 e L.4760).'
            : isMacrolobiumA4Pdf
              ? 'Amostra confirmada diretamente no PDF oficial "Macrolobrum talifolium — Óleo de comerenbá.pdf" (sementes escuras rugosas sobre fundo branco/claro) vinculado a Macrolobium latifolium.'
              : isMacrolobiumCatalog
                ? 'Amostra confirmada diretamente no Registro Fotográfico de Sementes e Frutos de Macrolobium latifolium (Óleo-comumbá / Comumbá / Óleo de comerenbá).'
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

// Curated set of maximally distinct, non-redundant official vision plates per species
// covering seed grids, white A4 / light backgrounds, hilum/furrow close-ups, dark lots, and diagnostic fruits/leaves.
// NOTE: All 100+ official plates remain 100% displayed in Banco de Dados and 100% indexed in visualPlateMatcher.
const CURATED_VISION_PLATE_URLS: Record<string, Set<string>> = {
  'paubrasilia-echinata': new Set([
    '/assets/reference/paubrasilia_echinata/semente_grade.jpg',
    '/assets/reference/paubrasilia_echinata/a4_enchinata_02.jpg',
    '/assets/reference/paubrasilia_echinata/a4_enchinata_05.jpg',
    '/assets/reference/paubrasilia_echinata/a4_enchinata_12.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_01_sementes_grade_L4463_L4336.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_02_valvas_aculeos_sementes_fundo_preto.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_03_lote_sementes_fundo_preto_a.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_05_sementes_grade_castanho_escuro.jpg',
    '/assets/reference/paubrasilia_echinata/semente_ressecada_02.jpg',
  ]),
  'enterolobium-glaziovii': new Set([
    '/assets/reference/enterolobium_glaziovii/catalogo_01_L4341_sementes_papel_quad.jpg',
    '/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_03.jpg',
    '/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_02.jpg',
    '/assets/reference/enterolobium_glaziovii/catalogo_02_L4760_sementes_papel_quad.jpg',
    '/assets/reference/enterolobium_glaziovii/catalogo_03_L4760_sementes_fundo_preto.jpg',
    '/assets/reference/enterolobium_glaziovii/semente_grade.jpg',
  ]),
  'macrolobium-latifolium': new Set([
    '/assets/reference/macrolobium_latifolium/01_sementes_grade_perfil.jpg',
    '/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_02.jpg',
    '/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_03.jpg',
    '/assets/reference/macrolobium_latifolium/zenital_fundo_branco_02.jpg',
    '/assets/reference/macrolobium_latifolium/zenital_fundo_branco_04.jpg',
    '/assets/reference/macrolobium_latifolium/02_sementes_frutos_valvas_fundo_preto.jpg',
    '/assets/reference/macrolobium_latifolium/19_semente_partida_cotiledones_amarelos_grade.jpg',
    '/assets/reference/macrolobium_latifolium/21_sementes_escuras_fundo_branco_detalhe.jpg',
    '/assets/reference/macrolobium_latifolium/06_frutos_valvas_abertas_grade.jpg',
  ]),
  'dalbergia-nigra': new Set([
    '/assets/reference/dalbergia_nigra/01_sementes_grade_5x5_azul_a.jpg',
    '/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_01.jpg',
    '/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_02.jpg',
    '/assets/reference/dalbergia_nigra/fundo_branco_01.jpg',
    '/assets/reference/dalbergia_nigra/fundo_branco_03.jpg',
    '/assets/reference/dalbergia_nigra/fundo_branco_05.jpg',
    '/assets/reference/dalbergia_nigra/02_sementes_lote_fundo_preto_a.jpg',
    '/assets/reference/dalbergia_nigra/04_frutos_e_sementes_grade_azul.jpg',
    '/assets/reference/dalbergia_nigra/07_flores_brancas_ramo_folhas.jpg',
    '/assets/reference/dalbergia_nigra/08_ramo_foliar_frutos_maduros_fundo_preto.jpg',
  ]),
};

type GeminiReferencePart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

let cachedVisionPartsKey = '';
let cachedVisionParts: GeminiReferencePart[] = [];

function invalidateVerificationCaches(): void {
  invalidatePlateMatcherCache();
  cachedVisionPartsKey = '';
  cachedVisionParts = [];
}

function selectDiagnosticVisionPlates(profile: ReferenceSpeciesProfile): ReferencePlate[] {
  const visionCandidates = profile.plates.filter((p) => p.sendToVision);
  const curated = CURATED_VISION_PLATE_URLS[profile.id];
  if (!curated) {
    return visionCandidates;
  }
  const filtered = visionCandidates.filter(
    (p) =>
      curated.has(p.url) ||
      p.url.includes('/custom') ||
      Boolean((p as ReferencePlate & { isCustom?: boolean }).isCustom)
  );
  // Safety guarantee: never return 0 plates when a species has sendToVision plates available
  return filtered.length > 0 ? filtered : visionCandidates;
}

function getCachedVisionReferenceParts(
  mainBankProfiles: ReferenceSpeciesProfile[],
  pdfFiles: string[],
  profiledPdfNames: Set<string>
): GeminiReferencePart[] {
  const key =
    mainBankProfiles
      .map((p) => `${p.id}:${p.plates.map((pl) => pl.url).join(',')}`)
      .join('|') +
    '||' +
    pdfFiles.join(',');
  if (key === cachedVisionPartsKey && cachedVisionParts.length > 0) {
    return cachedVisionParts;
  }

  const parts: GeminiReferencePart[] = [];

  for (const profile of mainBankProfiles) {
    const selectedPlates = selectDiagnosticVisionPlates(profile);
    parts.push({
      text: `[ESPÉCIE: ${profile.scientificName} (${profile.popularName}) | ${selectedPlates.length} prancha(s)]`,
    });

    for (const plate of selectedPlates) {
      const preferredRelPath = plate.visionFilePath || plate.filePath;
      const publicPlatePath = path.resolve(__dirname, preferredRelPath);
      const fallbackPublicPath = path.resolve(__dirname, plate.filePath);
      const distVisionUrl = preferredRelPath.replace(/^public\/+/, '');
      const distPlatePath = path.resolve(__dirname, 'dist', distVisionUrl);
      const distFallbackPath = path.resolve(
        __dirname,
        'dist',
        plate.url.replace(/^\/+/, '')
      );
      const absPlatePath = fs.existsSync(publicPlatePath)
        ? publicPlatePath
        : fs.existsSync(distPlatePath)
          ? distPlatePath
          : fs.existsSync(fallbackPublicPath)
            ? fallbackPublicPath
            : distFallbackPath;
      if (fs.existsSync(absPlatePath)) {
        const plateBase64 = fs.readFileSync(absPlatePath).toString('base64');
        const plateMime = absPlatePath.toLowerCase().endsWith('.png')
          ? 'image/png'
          : 'image/jpeg';
        parts.push({
          text: `[${profile.scientificName} | ${plate.part}]`,
        });
        parts.push({
          inlineData: {
            mimeType: plateMime,
            data: plateBase64,
          },
        });
      }
    }
  }

  // Include any additional raw PDFs not yet extracted into profiles (if size permits)
  for (const fileName of pdfFiles) {
    if (profiledPdfNames.has(fileName.toLowerCase())) continue;
    const fullPath = path.join(REFERENCE_PDF_DIR, fileName);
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

    const ai = getGenAIClient();
    if (!ai || Date.now() < allModelsQuotaCooldownUntil) {
      await sendLiveAuthorizedPortalsFallback();
      return;
    }

    // Use in-memory cached diagnostic visual references (zero per-request disk I/O & full non-redundant vision pack)
    const referenceParts = getCachedVisionReferenceParts(
      mainBankProfiles,
      pdfFiles,
      profiledPdfNames
    );

    const catalogListText =
      arboretumCatalog.length > 0
        ? arboretumCatalog
            .slice(0, 120)
            .map((sp) => `${sp.id}: ${sp.scientificName} (${sp.popularName})`)
            .join(' | ')
        : 'Nenhum item catalogado manualmente.';

    const speciesNamesList = mainBankProfiles
      .map((p) => `${p.scientificName} (${p.popularName})`)
      .join(', ');

    const systemInstruction = `Você é o motor botânico de **PRECISÃO EXTREMA** do aplicativo sementIA, especializado na identificação morfológica rigorosa de **sementes, ramos, folhas, flores e frutos/vagens** da família **FABACEAE** (Hiléia Baiana / Mata Atlântica — referências Programa Arboretum, Reflora / Flora e Funga do Brasil, speciesLink e Jabot JBRJ).

PRINCÍPIO INEGOCIÁVEL: Rigor morfológico e eliminação total de falsos positivos estão ACIMA da velocidade. NUNCA dê palpites apressados nem force correspondência apenas pela cor. Só confirme uma espécie quando houver alta compatibilidade morfológica comprovada ponto a ponto.

REGRA CRÍTICA SOBRE MATERIAL VEGETATIVO / RAMOS (NUNCA REJEITAR POR FALTA DE SEMENTE):
- O usuário frequentemente envia fotos de **ramos, folhas, folíolos, flores, frutos/vagens ou exsicatas** (especialmente quando uma semente desconhecida não pôde ser identificada sozinha).
- **JAMAIS classifique uma foto como "Qualidade insuficiente" ou erro apenas por não conter semente!** Avalie a nitidez, iluminação e enquadramento da estrutura vegetal realmente fotografada (ramo/folha/flor/fruto).
- Quando a imagem mostrar um **ramo, folha, flor, fruto/vagem ou exsicata**, analise ativamente todos os caracteres vegetativos e reprodutivos visíveis: **filotaxia** (alterna, oposta), **tipo de folha** (simples, composta paripinada, unijugada, imparipinada, bipinada), **formato/tamanho/base/ápice dos folíolos**, **padrão de nervuras**, presença de **glândulas, estípulas, acúleos/espinhos, flores ou vagens**.
- Confronte esses caracteres do ramo/folha com as 7 espécies oficiais (que também possuem dados de folhas, flores, frutos e casca). Se o ramo não pertencer com segurança às 7 espécies oficiais (ou precisar de conferência adicional), **não diga que faltou semente**: preencha \`fabaceaeCandidate\` com a(s) melhor(es) hipótese(s) taxonômica(s) em Fabaceae (gênero, subfamília ou espécie provável — ex.: *Inga sp.*, *Senna sp.*, *Machaerium sp.*, *Albizia sp.*, *Bauhinia sp.*) e descreva detalhadamente as pistas do ramo/folhagem para facilitar a consulta do usuário nos herbários digitais (**speciesLink**, **Jabot** e **Reflora**).

=====================================================================
ETAPA 1 — ANÁLISE VISUAL DETALHADA DA IMAGEM ENVIADA (OBRIGATÓRIA ANTES DE CONCLUIR)
=====================================================================
Antes de cogitar qualquer espécie, inspecione minuciosamente a FOTO DO USUÁRIO (semente sobre folha A4 branca OU ramo/folha/flor/fruto/exsicata) e extraia objetivamente TODOS os caracteres diagnósticos visíveis:
1. **Qualidade da imagem (\`imageQuality\`):** avalie nitidez/foco, iluminação/sombras, ângulo e contraste com o fundo em relação à estrutura efetivamente fotografada (semente OU ramo/folha/flor/fruto). Só use "Insuficiente:" se a foto estiver realmente muito borrada, escura, cortada ou ilegível — NUNCA use "Insuficiente:" apenas por ser folha/ramo sem semente. Classifique iniciando com "Adequada:", "Parcial:" ou "Insuficiente:".
2. **Formato e contorno (\`extractedMorphology.shapeContour\`):** para sementes: circular, orbicular, oval, elíptico, reniforme, oblongo, alado ou achatado/túrgido, simetria e extremidades; para ramos/folhas/flores/frutos: tipo de folha (bipinada, paripinada, unijugada, imparipinada, simples), filotaxia, formato dos folíolos (oblongo, elíptico, lanceolado, linear, obovado), base/ápice ou contorno da vagem/flor.
3. **Coloração e padrões (\`extractedMorphology.colorPattern\`):** tons exatos observados na semente ou na folhagem/ramo/flor/fruto (verde-escuro, face abaxial mais clara, manchas, estrias, faixa marginal, cor de pétalas/estames/vagens, brilho ou opacidade).
4. **Textura do tegumento / superfície foliar ou do ramo (\`extractedMorphology.tegumentTexture\`):** para sementes: lisa, polida/vitrificada, finamente rugosa, profundamente sulcada/enrugada, estriada, coriácea ou opaca; para ramos/folhas/frutos: textura foliar (coriácea, cartácea, membranácea), nervação (peninérvea, reticulada, nervura central proeminente), indumento/pilosidade, lenticelas ou superfície da vagem.
5. **Estruturas específicas de Fabaceae (\`extractedMorphology.fabaceaeStructures\`):** para sementes: hilo (formato/posição/cor), pleurograma/linha de fissura ovalada, arilo, micrópila, bico de inserção ou ala/endocarpo alado; para ramos/folhas/flores/frutos: pulvino, raque/pecíolo alado ou canaliculado, nectários extraflorais/glândulas entre pares de folíolos, estípulas, acúleos/espinhos, inflorescência (racemo, panícula, capítulo), pétalas/estames ou tipo de legume/vagem/sâmara.
6. **Proporção e dimensões estimadas (\`extractedMorphology.proportionScale\`):** relação comprimento × largura × espessura da semente OU tamanho/número de pinas e pares de folíolos no ramo, usando a referência do fundo (folha A4, malha azul de 1 cm, escala de herbário ou proporção do enquadramento).

=====================================================================
ETAPA 2 — COMPARAÇÃO CRUZADA RIGOROSA CONTRA AS 7 ESPÉCIES OFICIAIS DO SEMENTIA
=====================================================================
Confronte os caracteres extraídos na Etapa 1 ponto a ponto com CADA UMA das 7 espécies oficiais do banco e com as pranchas anexadas (eliminando sistematicamente qualquer espécie que divergir em hilo, pleurograma, textura, espessura ou proporção):

1. **Paubrasilia echinata** (Pau-brasil):
   - Formato/contorno: achatada a discretamente convexa (lenticular/discoidal comprimida), contorno oval-arredondado a suborbicular ou levemente cordiforme/assimétrico, bordas arredondadas suaves e pequeno bico discreto na inserção; SEM curvatura reniforme estreita nem ala.
   - Coloração/padrões: verde-claro (imatura em valva), bege-amarelado, castanho-claro/alaranjado, castanho-avermelhado, marrom-acinzentado até a variação RESSECADA/ESCURA (marrom-escuro/enegrecido).
   - Textura do tegumento: fosca a levemente acetinada, lisa a finamente rugosa/com discretas estrias radiais quando ressecada (NUNCA profundamente sulcada/coriácea como Macrolobium).
   - Estruturas Fabaceae: hilo basal/apical discreto junto ao pequeno bico de inserção; AUSÊNCIA de pleurograma; sem arilo nem ala.
   - Proporção/escala: compacta e larga (~1,1 a 1,5 cm, comprimento e largura próximos, baixa espessura de perfil).
   - Partes associadas: vagens achatadas com acúleos/espinhos; folhas bipinadas de numerosos folíolos pequenos oblongos.

2. **Melanoxylon brauna** (Braúna):
   - Formato/contorno: alongada, elíptico-oblonga a levemente reniforme/curva ou clavado-assimétrica (uma lateral convexa e a oposta reta/levemente inflexa), moderadamente achatada a abaulada e firme.
   - Coloração/padrões: marrom-avermelhada, castanho-escura a pardo-acinzentada, brilho discreto a moderado (acetinado/lustroso).
   - Textura do tegumento: lisa-acetinada com finas rugas ou estrias longitudinais/irregulares.
   - Estruturas Fabaceae: hilo pequeno lateral/sub-basal; AUSÊNCIA de pleurograma; frequentemente acompanhada de **ala/invólucro papiráceo bege-amarelado** (SEPARAR rigorosamente a asa papirácea da semente marrom-escura).
   - Proporção/escala: estreita e alongada (comprimento claramente maior que a largura em qualquer ângulo).
   - Partes associadas: vagem achatada lenhosa-fibrosa ondulada/constrita; folhas com folíolos grandes ovais-lanceolados; casca profundamente fissurada.

3. **Enterolobium contortisiliquum** (Tamboril / Orelha-de-negro):
   - Formato/contorno: oval-elíptico a oblongo-arredondado, simétrico a levemente assimétrico, extremidades arredondadas; perfil **ESPESSO, túrgido/abaulado e encorpado** (ovoide/elipsoide comprimido, nunca achatado como disco).
   - Coloração/padrões: castanho-escura, marrom-avermelhada, pardo-acinzentada ou ocre-escura, frequentemente com borda/faixa lateral contrastante.
   - Textura do tegumento: lisa a levemente acetinada e rígida (menos vitrificada/mel-claro que E. glaziovii).
   - Estruturas Fabaceae: **PLEUROGRAMA (linha de fissura) ovalado/em U nítido e bem marcado em ambas as faces**; hilo pequeno basal/apical (podendo reter pequeno funículo/resíduo fibroso); sem arilo nem ala.
   - Proporção/escala: claramente MAIOR, mais larga e bojuda que E. glaziovii (~1,4 a 1,7 cm; ~1,5 quadrado grande na malha azul).
   - Partes associadas: fruto lenhoso escuro em forma de orelha/anel com superfície lisa a levemente ondulada (sem verrugas densas).

4. **Enterolobium glaziovii** (Orelha-de-macaco · L.4341 / L.4760 / L.4866):
   - Formato/contorno: oval-oblongo a estreito-elíptico ou levemente obovado, compacto e regular; perfil **túrgido/abaulado e espesso** em relação ao pequeno porte (nunca achatado como moeda).
   - Coloração/padrões: âmbar-alaranjado/caramelo vivo (L.4341), mel/dourado-amarronzado, castanho-claro, ocre ou oliva-acinzentado (L.4760).
   - Textura do tegumento: **muito lisa e fortemente lustrosa/brilhante** (aspecto polido/vitrificado).
   - Estruturas Fabaceae: **PLEUROGRAMA ovalado nítido na face lateral**; hilo pequeno basal; sem arilo nem ala.
   - Proporção/escala: visivelmente MENOR e mais estreita que E. contortisiliquum (~0,9 a 1,2 cm; ~1 quadrado grande na malha azul).
   - Partes associadas: fruto lenhoso reniforme fortemente **tuberculado/verrucoso e profundamente rugoso**; folhas bipinadas plumosas lineares.

5. **Schizolobium parahyba** (Guapuruvu):
   - Formato/contorno: oval-elíptico largo a obovado-arredondado, regular, de **GRANDE porte**; achatada a moderadamente comprimida, porém firme e encorpada (mais robusta que Paubrasilia e menos cilíndrica/túrgida que Enterolobium).
   - Coloração/padrões: bege-amarelada, ocre-clara, marrom-acinzentada ou castanho-escura.
   - Textura do tegumento: lisa a finamente fosca/acetinada e dura (sem sulcos profundos irregulares).
   - Estruturas Fabaceae: hilo basal/apical discreto; AUSÊNCIA de pleurograma; frequentemente associada a **endocarpo alado em forma de gota/espátula** (bege, cinza ou marrom craquelado — não confundir o endocarpo alado com a semente).
   - Proporção/escala: semente grande e robusta, mais espessa e encorpada que Paubrasilia e sem a rugosidade profunda de Macrolobium.

6. **Macrolobium latifolium** (Óleo-comumbá / Comumbá · Detarioideae · L.4149):
   - Formato/contorno: **GRANDE e larga**, fortemente achatada/laminar (comprimida lateralmente), contorno variando entre orbicular, ovalado e sub-reniforme/oblongo, com **bordas contínuas ligeiramente espessadas e lisas**; quando partida ao meio, exibe **cotilédones amarelo-vivos**.
   - Coloração/padrões: marrom-escura a castanho-avermelhada **opaca** na casca externa (cotilédones amarelo-intensos no interior).
   - Textura do tegumento: **TRAÇO DECISIVO** — tegumento coriáceo a sublenhoso, **fortemente rugoso, profundamente sulcado e enrugado de forma irregular** por toda a superfície (nervuras/sulcos pronunciados), contrastando com as bordas lisas e levemente espessadas.
   - Estruturas Fabaceae: hilo marginal/lateral discreto na borda espessada; **AUSÊNCIA total de pleurograma**; sem arilo nem ala.
   - Proporção/escala: grande (~2,0 a 3,5 cm × ~1,8 a 3,0 cm; ~2 a 3,5 quadrados na malha azul), muito maior que Paubrasilia e Dalbergia.
   - Partes associadas: vagens alongadas achatadas amareladas/ocráceas; folhas unijugadas (1 par de folíolos grandes).

7. **Dalbergia nigra** (Jacarandá-da-Bahia):
   - Formato/contorno: **PEQUENA, estreita/alongada e RENIFORME/CURVA** a oblongo-elíptica, com extremidades arredondadas e **reentrância hilar lateral nítida**; fortemente achatada e comprimida lateralmente (perfil fino).
   - Coloração/padrões: castanho-escura, marrom-avermelhada, pardo-acinzentada ou enegrecida.
   - Textura do tegumento: fino a moderadamente rígido, liso a levemente estriado/rugoso ou fosco/acetinado.
   - Estruturas Fabaceae: **hilo marginal/lateral bem visível situado na reentrância côncava (sinus reniforme)**; **AUSÊNCIA de pleurograma**; sem arilo e sem ala na semente isolada.
   - Proporção/escala: pequena, fina e nitidamente reniforme/estreita em comparação às demais espécies do banco.
   - Partes associadas: frutos/vagens alongados estreitos achatados (samaróides) sem espinhos; folhas compostas de numerosos folíolos oblongos/elípticos; flores pequenas brancas/creme.

COMPARAÇÃO DIFERENCIAL OBRIGATÓRIA ENTRE PARES SEMELHANTES:
Sempre confronte explicitamente as 2 ou mais espécies mais parecidas antes de concluir:
- *Enterolobium contortisiliquum* vs *Enterolobium glaziovii*: ambas túrgidas com pleurograma ovalado — diferenciar por porte/largura (~1,4–1,7 cm bojuda vs ~0,9–1,2 cm estreita), cor/brilho (castanho-escura/avermelhada acetinada vs âmbar/caramelo/mel fortemente lustrosa) e rugosidade do fruto.
- *Dalbergia nigra* vs *Melanoxylon brauna*: ambas castanho-escuras e alongadas sem pleurograma — diferenciar por contorno/hilo (menor, muito fina e claramente reniforme com reentrância hilar lateral sem asa vs mais encorpada/alongada, acetinada/lustrosa com finas estrias e associada a invólucro papiráceo bege).
- *Macrolobium latifolium* vs *Paubrasilia echinata* vs *Schizolobium parahyba*: sementes achatadas sem pleurograma — diferenciar por porte, textura e borda (Macrolobium: grande ~2–3,5 cm, coriácea profundamente sulcada/enrugada de forma irregular com bordas lisas espessadas; Paubrasilia: menor ~1,1–1,5 cm, lenticular quase lisa ou finamente rugosa com pequeno bico de inserção; Schizolobium: grande, mais encorpada, tegumento liso/fosco sem sulcos profundos e associada a endocarpo alado em gota).
- Semente escura/ressecada de *Paubrasilia echinata* vs *Dalbergia nigra*: suborbicular/oval-larga com bico de inserção vs estreita/reniforme com reentrância hilar lateral.

=====================================================================
ETAPA 3 — CRITÉRIO RÍGIDO DE CONFIANÇA E FORMATO CLARO DE RESPOSTA
=====================================================================
1. **Quando CONFIRMAR (\`isMatchedSeed: true\`, \`catalogStatus: "Catalogado"\`):**
   - EXCLUSIVAMENTE quando \`imageQuality\` for "Adequada" ou "Parcial" (com traços-chave visíveis), \`confidence\` for **"Alta"** ou **"Média-alta"**, e TODOS os caracteres diagnósticos visíveis (formato/contorno, textura do tegumento, estruturas de Fabaceae como hilo/pleurograma/ala, coloração compatível e proporção) coincidirem inequivocamente com UMA ÚNICA das 7 espécies oficiais, após descartar as espécies parecidas.
2. **Quando REJEITAR / INFORMAR INCERTEZA (\`isMatchedSeed: false\`, \`verificationResult: "erro de verificação"\`, \`catalogStatus: "Não catalogado"\`):**
   - Foto borrada, tremida, com sombra forte cobrindo caracteres decisivos, muito distante ou ilegível;
   - Semelhança apenas por cor ou compatibilidade meramente parcial/ambígua entre 2+ espécies;
   - Semente, ramo, folha, flor ou fruto de outra espécie de Fabaceae (ou outra família) que não pertence com segurança às 7 espécies oficiais (nunca invente resultados nem force um encaixe!).
   - **Importante para ramos/folhas/exsicatas:** NÃO rejeite por ausência de semente; extraia integralmente as características do ramo/folhagem (filotaxia, tipo de folha, folíolos, nervuras, glândulas, flores ou vagens), proponha em \`fabaceaeCandidate\` as hipóteses taxonômicas mais compatíveis em Fabaceae (gênero/subfamília/espécie provável) e oriente a comparação nos herbários digitais integrados (**speciesLink**, **Jabot** e **Reflora**).
   - **Importante para sementes não identificadas:** explique em \`morphologicalJustification\` e \`limitations\` quais detalhes impediram a confirmação e oriente explicitamente o usuário a: (1) tirar e enviar uma foto do **ramo da espécie** (com folhas, flores ou frutos, se disponíveis) para ampliar as pistas morfológicas, e (2) consultar os herbários digitais integrados (**speciesLink**, **Jabot** e **Reflora**) filtrando por Família = FABACEAE.
3. **Campos claros e didáticos para o usuário:**
   - \`morphologicalJustification\`: justificativa morfológica detalhada e clara em português natural, citando exatamente o que foi observado na foto (seja semente OU ramo/folha/flor/vagem: filotaxia, tipo de folha, folíolos, nervuras, flores/vagens, ou formato/cor/tegumento/hilo/pleurograma da semente) que confirmou a espécie ou que serve como pista taxonômica para consulta nos herbários.
   - \`differentialComparison\`: diferenciação rápida e prática em relação às espécies mais parecidas do banco (2 a 3 frases objetivas) para evitar confusão em campo.
   - \`pdfEvidence\`: resumo técnico objetivo da comparação cruzada com o banco oficial e fontes da Hiléia Baiana.`;

    const promptText = `Requisição stateless independente (ID: ${requestId}) — analise EXCLUSIVAMENTE a imagem atual enviada abaixo, sem pressupor histórico anterior.
Banco Oficial (${mainBankProfiles.length} espécies): ${speciesNamesList}
IDs locais: ${catalogListText}

A ÚLTIMA imagem é a FOTO ATUAL DO USUÁRIO (semente OU ramo/folha/flor/fruto/exsicata). Siga rigorosamente esta ordem interna ANTES de emitir qualquer classificação:
a) Extraia primeiro \`imageQuality\` e todos os 6 blocos de \`extractedMorphology\` diretamente da imagem atual: formato e contorno, proporção, coloração predominante e manchas, textura e brilho do tegumento, presença/formato de hilo ou pleurograma (ou estruturas foliares/reprodutivas) e estado aparente (fresca, seca/ressecada ou indeterminada). NUNCA marque "Insuficiente" apenas por ser ramo/folha sem semente;
b) Compare esses traços ponto a ponto com todas as 7 espécies cadastradas no banco oficial (Paubrasilia echinata, Melanoxylon brauna, Enterolobium contortisiliquum, Enterolobium glaziovii, Schizolobium parahyba, Macrolobium latifolium e Dalbergia nigra) e com as pranchas de referência anexadas;
c) Se a foto estiver borrada, com sombra excessiva, fora de foco ou sem ângulo suficiente para distinguir espécies semelhantes (ou houver ambiguidade entre 2 ou mais espécies), NÃO force uma identificação definitiva: retorne \`isMatchedSeed: false\`, \`verificationResult: "erro de verificação"\`, \`catalogStatus: "Não catalogado"\`, informe claramente a limitação da imagem em \`imageQuality\` e \`limitations\`, preencha \`candidateComparisons\` com as 2 ou 3 espécies candidatas mais prováveis destacando suas diferenças morfológicas decisivas e solicite uma nova foto mais nítida. Além disso, para espécies de FABACEAE fora do banco oficial, preencha \`fabaceaeCandidate\` e até 3 nomes binomiais brasileiros em \`fabaceaeHypotheses\` para comparação nos portais Reflora, Jabot e speciesLink. Retorne apenas o JSON estruturado.`;

    const runModelCall = async (model: string) => {
      const isGemini4Model = model.startsWith('gemini-4');
      return ai.models.generateContent({
        model,
        contents: {
          parts: [
            ...referenceParts,
            { text: `[FOTO ATUAL DO USUÁRIO — ANÁLISE INDEPENDENTE ${requestId}]:` },
            {
              inlineData: {
                mimeType: validMime,
                data: cleanBase64,
              },
            },
            { text: promptText },
          ],
        },
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          seed: 42,
          // Per Gemini API SDK guidance: apply low temperature (0.1) on Gemini 3 models;
          // omit deprecated sampling parameters on Gemini 4 models (using seed + ThinkingLevel.HIGH).
          ...(isGemini4Model ? {} : { temperature: 0.1 }),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              imageQuality: {
                type: Type.STRING,
                description:
                  'Avaliação objetiva da foto iniciando por "Adequada:", "Parcial:" ou "Insuficiente:", avaliando nitidez/foco, iluminação/sombras, ângulo e contraste da estrutura fotografada (semente OU ramo/folha/flor/fruto). Nunca classifique como Insuficiente apenas por ser ramo/folha sem semente.',
              },
              extractedMorphology: {
                type: Type.OBJECT,
                description:
                  'Etapa (a) obrigatória ANTES de concluir qualquer espécie: extração minuciosa dos 6 conjuntos de caracteres morfológicos visíveis na imagem atual.',
                properties: {
                  shapeContour: {
                    type: Type.STRING,
                    description:
                      'Para sementes: formato/contorno (circular, orbicular, oval, elíptico, reniforme, oblongo, alado, achatado/túrgido). Para ramos/folhas: filotaxia, tipo de folha (simples, paripinada, unijugada, imparipinada, bipinada) e formato/ápice/base dos folíolos.',
                  },
                  colorPattern: {
                    type: Type.STRING,
                    description:
                      'Coloração predominante exata, manchas, estrias ou padrões visíveis na semente ou na folhagem/ramo/flor/vagem.',
                  },
                  tegumentTexture: {
                    type: Type.STRING,
                    description:
                      'Textura e brilho do tegumento da semente (lisa, polida, lustrosa, fosca, rugosa, sulcada, estriada) OU textura foliar/nervação/superfície do ramo e vagem.',
                  },
                  fabaceaeStructures: {
                    type: Type.STRING,
                    description:
                      'Presença e formato de hilo, pleurograma, arilo, micrópila, bico de inserção ou ala/endocarpo na semente OU pulvino, raque, glândulas/nectários, estípulas, acúleos, flores ou vagens no ramo.',
                  },
                  proportionScale: {
                    type: Type.STRING,
                    description:
                      'Proporção/dimensões estimadas da semente ou número/tamanho de pinas e folíolos do ramo com base na referência do fundo.',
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
              isMatchedSeed: {
                type: Type.BOOLEAN,
                description:
                  'true APENAS quando houver alta compatibilidade morfológica comprovada (confiança Alta ou Média-alta e qualidade de imagem suficiente) com exatamente uma das 7 espécies do banco principal; false em qualquer caso de dúvida, compatibilidade parcial, foto borrada/sombreada/sem ângulo suficiente ou espécie fora do banco.',
              },
              isPlantMaterial: {
                type: Type.BOOLEAN,
                description:
                  'true se a imagem mostrar estrutura botânica visível (semente, ramo, folha, flor, fruto/vagem ou exsicata); false apenas se for objeto não vegetal ou ilegível.',
              },
              verificationResult: {
                type: Type.STRING,
                description:
                  'Nome científico exato de uma das 7 espécies do banco principal quando isMatchedSeed for true, OU exatamente "erro de verificação" quando false.',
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
                  'Confiança rigorosa: Alta, Média-alta, Média, Baixa, Incerta ou Incompatível. Use Alta ou Média-alta SOMENTE quando todos os caracteres decisivos visíveis coincidirem com segurança.',
              },
              morphologicalJustification: {
                type: Type.STRING,
                description:
                  'Justificativa morfológica detalhada em linguagem clara: descreva exatamente os traços visíveis da semente OU do ramo/folhagem que confirmaram a espécie ou que impediram confirmação definitiva.',
              },
              differentialComparison: {
                type: Type.STRING,
                description:
                  'Diferenciação rápida em relação às espécies mais parecidas do banco (comparando caracteres de semente ou folha/ramo/fruto) para evitar confusão em campo.',
              },
              candidateComparisons: {
                type: Type.ARRAY,
                description:
                  'Quando isMatchedSeed for false (especialmente se a foto estiver borrada, com sombra, fora de foco, sem ângulo suficiente ou ambígua entre espécies semelhantes), liste as 2 ou 3 espécies candidatas mais prováveis do banco ou de Fabaceae com o motivo da semelhança e as diferenças morfológicas decisivas entre elas.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    scientificName: { type: Type.STRING },
                    popularName: { type: Type.STRING },
                    similarityReason: {
                      type: Type.STRING,
                      description: 'Quais traços visíveis na foto lembram esta candidata.',
                    },
                    keyDifferences: {
                      type: Type.STRING,
                      description:
                        'Diferenças morfológicas decisivas (formato, hilo, pleurograma, textura, brilho, proporção ou estado fresco/seco) para distingui-la das demais candidatas.',
                    },
                  },
                  required: ['scientificName', 'similarityReason', 'keyDifferences'],
                },
              },
              fabaceaeCandidate: {
                type: Type.STRING,
                description:
                  'Quando isMatchedSeed for false e a imagem for semente ou ramo/folha/flor/fruto compatível com FABACEAE fora das 7 espécies do banco principal, informe a melhor hipótese taxonômica (gênero, subfamília ou espécie provável em Fabaceae, ex.: "Inga edulis", "Senna macranthera", "Machaerium sp.") para facilitar a busca no speciesLink, Jabot e Reflora; caso não seja vegetal, string vazia.',
              },
              fabaceaeHypotheses: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Quando isMatchedSeed for false e isPlantMaterial for true, informe até 3 nomes científicos binomiais (espécies brasileiras de FABACEAE fora das 7 oficiais, ex.: ["Inga edulis", "Senna macranthera", "Hymenaea courbaril"]) morfologicamente mais compatíveis com a imagem para consulta automática ao vivo nos portais Reflora (JBRJ), Jabot e speciesLink. Se não for vegetal ou não houver hipótese plausível, retorne [].',
              },
              pdfEvidence: {
                type: Type.STRING,
                description:
                  'Síntese técnica da comparação cruzada com o banco oficial (7 espécies) e pistas úteis para consulta nos herbários digitais (speciesLink, Jabot e Reflora).',
              },
              limitations: {
                type: Type.STRING,
                description:
                  'Limitações claras da foto atual e orientações objetivas: quando houver desfoque, sombra ou ângulo insuficiente, solicitar uma nova foto mais nítida de cima em fundo A4 branco; quando semente fora do banco, sugerir também foto do ramo (folhas/flores/frutos) e consulta nos herbários digitais.',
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
              'isMatchedSeed',
              'isPlantMaterial',
              'verificationResult',
              'catalogStatus',
              'analyzedPart',
              'confidence',
              'morphologicalJustification',
              'differentialComparison',
              'candidateComparisons',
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
      const TOTAL_BUDGET_MS = 48000;

      // 1. Primary (Extreme Precision): gemini-4-hydrogen with ThinkingLevel.HIGH + seed
      if (Date.now() >= primaryModelCooldownUntil) {
        try {
          return await withTimeout(runModelCall('gemini-4-hydrogen'), 30000);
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

      // 2. Fallback (temperature 0.1 + ThinkingLevel.HIGH): gemini-3.1-flash-lite within budget
      const liteDelays = [0, 600];
      for (let i = 0; i < liteDelays.length; i++) {
        const remaining = TOTAL_BUDGET_MS - (Date.now() - aiStart);
        if (remaining < 6000) break;
        if (liteDelays[i] > 0) {
          await new Promise((resolve) => setTimeout(resolve, liteDelays[i]));
        }
        try {
          return await withTimeout(
            runModelCall('gemini-3.1-flash-lite'),
            Math.min(15000, Math.max(8000, remaining - 500))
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
          ? 'A análise demorou mais do que o esperado devido ao alto volume simultâneo. Sua foto foi mantida — toque em "Tentar novamente".'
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
    const parsed = JSON.parse(cleanedJsonText);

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

    // Hydrate confirmed seed match deterministically ONLY from official verified main-bank profiles
    const verificationLower = String(parsed.verificationResult || '').trim().toLowerCase();
    const matchedProfile = mainBankProfiles.find(
      (p) =>
        p.scientificName.toLowerCase() === verificationLower ||
        (p.searchAliases || []).some((alias) => alias.toLowerCase() === verificationLower)
    );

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
      (matchedProfile ? matchedProfile.differentialDiagnosis : '');

    // Server-side Extreme Precision anti-false-positive guardrail:
    // Confirm ONLY when isMatchedSeed=true, exact official profile exists, confidence is Alta/Média-alta,
    // and image quality is NOT Insuficiente.
    const isErrorResult =
      !parsed.isMatchedSeed ||
      !matchedProfile ||
      !parsed.verificationResult ||
      String(parsed.verificationResult).toLowerCase().includes('erro de verificação') ||
      !isHighConfidence ||
      isInsufficientImageQuality;

    if (isErrorResult) {
      const analyzedPartText = parsed.analyzedPart || 'Não identificada no banco principal';
      const fabaceaeCandidate =
        typeof parsed.fabaceaeCandidate === 'string' ? parsed.fabaceaeCandidate.trim() : '';

      const officialNamesSet = new Set(
        mainBankProfiles.flatMap((p) => [
          p.scientificName.toLowerCase(),
          ...(p.searchAliases || []).map((a) => a.toLowerCase()),
        ])
      );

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
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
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
            14000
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

      const candidateComparisons: CandidateSpeciesComparison[] = Array.isArray(
        parsed.candidateComparisons
      )
        ? parsed.candidateComparisons
            .slice(0, 3)
            .map((item: Record<string, unknown>) => {
              const sci = String(item?.scientificName || '').trim();
              const sim = String(item?.similarityReason || '').trim();
              const diff = String(item?.keyDifferences || '').trim();
              if (!sci || (!sim && !diff)) return null;
              const pop =
                typeof item?.popularName === 'string' && item.popularName.trim()
                  ? item.popularName.trim()
                  : mainBankProfiles.find(
                      (p) => p.scientificName.toLowerCase() === sci.toLowerCase()
                    )?.popularName;
              return {
                scientificName: sci,
                popularName: pop,
                similarityReason: sim || 'Traços morfológicos parcialmente compatíveis com a foto.',
                keyDifferences: diff || 'Requer foto mais nítida para distinguir hilo, pleurograma e textura.',
              } as CandidateSpeciesComparison;
            })
            .filter(
              (c: CandidateSpeciesComparison | null): c is CandidateSpeciesComparison =>
                c !== null
            )
        : [];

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
            (portalComparison.hasVisualMatch
              ? 'Hipótese em FABACEAE via portais autorizados (fora do banco oficial)'
              : isVegetativeOrBranchPhoto
                ? 'Análise vegetativa (fora do banco oficial)'
                : 'Incompatível'),
        imageQuality: imageQualityText || 'Avaliação de nitidez/iluminação pendente.',
        morphologicalJustification: finalJustification,
        differentialComparison:
          differentialComparison ||
          (isVegetativeOrBranchPhoto
            ? 'Os caracteres do ramo/folhagem não coincidiram integralmente com as 7 espécies oficiais do banco principal — confira a comparação cruzada com Reflora, Jabot e speciesLink abaixo.'
            : 'Nenhuma das 7 espécies do banco apresentou compatibilidade completa em formato, hilo, pleurograma, textura do tegumento e proporção.'),
        candidateComparisons: candidateComparisons.length > 0 ? candidateComparisons : undefined,
        pdfEvidence:
          `${rejectionReasonPrefix}${parsed.pdfEvidence || (isVegetativeOrBranchPhoto ? 'Material vegetativo/ramo analisado e confrontado com registros oficiais de FABACEAE no Reflora (JBRJ), Jabot e speciesLink.' : 'A amostra enviada não pôde ser confirmada com segurança em nenhuma das 7 espécies do banco principal; o sistema executou a consulta e comparação cruzada em FABACEAE nos portais Reflora (JBRJ), Jabot e speciesLink.')}`.trim(),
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
        notPlantReason: finalJustification,
        foundInArboretum: false,
        expandedToHerbaria: true,
        matchedCatalogId: '',
        databaseSource:
          'Banco Principal SementIA -> Comparação Cruzada FABACEAE (Reflora / Jabot / speciesLink)',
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

    const normalized = {
      requestId,
      userId: resolvedUserId,
      isMatchedSeed: true,
      isPlantMaterial: true,
      verificationResult: matchedProfile.scientificName,
      catalogStatus: 'Catalogado',
      analyzedPart: parsed.analyzedPart || 'Semente',
      apparentState: apparentStateText,
      confidence: confidenceText || 'Alta',
      imageQuality: imageQualityText || 'Adequada para análise morfológica.',
      morphologicalJustification,
      differentialComparison: differentialComparison || matchedProfile.differentialDiagnosis,
      pdfEvidence: parsed.pdfEvidence || morphologicalJustification,
      limitations: parsed.limitations || 'Nenhuma limitação relevante.',
      foundInArboretum: true,
      expandedToHerbaria: false,
      matchedCatalogId: parsed.matchedCatalogId || '',
      databaseSource: `${matchedProfile.pdfFile} · Programa Arboretum / Banco Exclusivo de PDFs`,
      materialType: parsed.analyzedPart || 'Semente',
      scientificName: matchedProfile.scientificName,
      popularName: matchedProfile.popularName,
      family: matchedProfile.family,
      genus: matchedProfile.genus,
      plantType: matchedProfile.plantType,
      origin: matchedProfile.origin,
      environment: matchedProfile.environment,
      reproduction: matchedProfile.reproduction,
      height: matchedProfile.height,
      leaves: matchedProfile.leaves,
      flowers: matchedProfile.flowers,
      flowering: matchedProfile.flowering,
      fruits: matchedProfile.fruits,
      seeds: matchedProfile.seeds,
      seedTable: matchedProfile.seedTable,
      summary: morphologicalJustification || parsed.pdfEvidence,
      referenceImages: matchedProfile.plates.map((pl) => pl.url),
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `SementIA server running on http://0.0.0.0:${PORT} (mode=${isProd ? 'production' : 'development'})`
    );
    // Non-blocking background warmup of visual plate index and Gemini reference payload
    setTimeout(() => {
      try {
        const pdfFiles = getReferencePdfFiles();
        const activeProfiles = getActiveReferenceProfiles(pdfFiles);
        const mainBankProfiles = getMainBankProfiles();
        const profiledPdfNames = new Set(
          mainBankProfiles.flatMap((p) => [
            p.pdfFile.toLowerCase(),
            ...(p.additionalPdfFiles || []).map((f) => f.toLowerCase()),
          ])
        );
        getCachedVisionReferenceParts(mainBankProfiles, pdfFiles, profiledPdfNames);
        void warmPlateIndex(__dirname, activeProfiles).catch((err: unknown) => {
          console.warn(
            '[SementIA plate index warmup skipped]:',
            err instanceof Error ? err.message : String(err)
          );
        });
      } catch (err: unknown) {
        console.warn(
          '[SementIA warmup skipped]:',
          err instanceof Error ? err.message : String(err)
        );
      }
    }, 100);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('SementIA unhandledRejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('SementIA uncaughtException:', err);
});

startServer();
