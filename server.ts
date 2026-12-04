import 'dotenv/config';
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
  fetchRefloraFabaceaeTaxon,
  initJabotFabaceaeSession,
  queryJabotFabaceae,
} from './data/fabaceaePortalFallback.ts';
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
  arboretumCatalog?: CatalogSummaryItem[];
  enabledDatabases?: string[];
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

app.post('/api/auth/register', (req, res) => {
  try {
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName : username;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = registerStandardAccount(__dirname, {
      username,
      displayName,
      password,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Não foi possível criar a conta.',
    });
  }
});

app.post('/api/auth/login', (req, res) => {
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

app.post('/api/auth/claim-owner', (req, res) => {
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
    const result = claimOwnerAccount(__dirname, password, displayName);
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
  const token = extractBearerToken(req);
  if (token) {
    revokeSessionToken(token);
  }
  res.json({ ok: true });
});

// === CAIXA INDIVIDUAL DO USUÁRIO (100% ISOLADA POR ACCOUNT ID) ===

app.get('/api/account/workspace', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const account = (req as AuthenticatedRequest).authAccount!;
  const workspace = getAccountWorkspace(__dirname, account.accountId);
  res.json({
    account,
    personalSpecies: workspace.personalSpecies,
    gallery: workspace.gallery,
    arboretumWhatsApp: workspace.arboretumWhatsApp,
    databaseSources: workspace.databaseSources,
  });
});

app.post('/api/account/species', requireAuth, (req, res) => {
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const payload = req.body as PersonalSpeciesPayload;
    const species = addPersonalSpecies(__dirname, account.accountId, payload);
    res.status(201).json({ ok: true, species });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível adicionar a espécie ao seu Banco de Dados Pessoal.',
    });
  }
});

app.put('/api/account/species/:id', requireAuth, (req, res) => {
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const speciesId = String(req.params.id || '').trim();
    const payload = req.body as Partial<PersonalSpeciesPayload>;
    const species = updatePersonalSpecies(__dirname, account.accountId, speciesId, payload);
    res.json({ ok: true, species });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar a espécie pessoal.',
    });
  }
});

app.delete('/api/account/species/:id', requireAuth, (req, res) => {
  const account = (req as AuthenticatedRequest).authAccount!;
  const speciesId = String(req.params.id || '').trim();
  const removed = deletePersonalSpecies(__dirname, account.accountId, speciesId);
  if (!removed) {
    res.status(404).json({ error: 'Espécie não encontrada no seu Banco Pessoal.' });
    return;
  }
  res.json({ ok: true, removedId: speciesId });
});

app.post('/api/account/species/:id/plates', requireAuth, (req, res) => {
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
    const plate = addPersonalSpeciesPlate(__dirname, account.accountId, speciesId, {
      imageBase64,
      part,
      caption,
    });
    res.status(201).json({ ok: true, plate });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error ? err.message : 'Não foi possível adicionar a imagem.',
    });
  }
});

app.delete('/api/account/species/:id/plates/:plateId', requireAuth, (req, res) => {
  const account = (req as AuthenticatedRequest).authAccount!;
  const speciesId = String(req.params.id || '').trim();
  const plateId = String(req.params.plateId || '').trim();
  const removed = deletePersonalSpeciesPlate(
    __dirname,
    account.accountId,
    speciesId,
    plateId
  );
  if (!removed) {
    res.status(404).json({ error: 'Imagem não encontrada no seu Banco Pessoal.' });
    return;
  }
  res.json({ ok: true, removedPlateId: plateId });
});

app.post('/api/account/gallery', requireAuth, (req, res) => {
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const { species, capturedImage, materialType } = req.body as {
      species?: Record<string, unknown>;
      capturedImage?: string;
      materialType?: string;
    };
    if (!species || !capturedImage) {
      res.status(400).json({ error: 'Espécie e imagem são obrigatórias para a Minha Galeria.' });
      return;
    }
    const entry = savePersonalGalleryEntry(__dirname, account.accountId, {
      species,
      capturedImage,
      materialType,
    });
    res.status(201).json({ ok: true, entry });
  } catch (err: unknown) {
    res.status(400).json({
      error:
        err instanceof Error
          ? err.message
          : 'Não foi possível salvar o registro na sua Minha Galeria.',
    });
  }
});

app.delete('/api/account/gallery/:entryId', requireAuth, (req, res) => {
  const account = (req as AuthenticatedRequest).authAccount!;
  const entryId = String(req.params.entryId || '').trim();
  const removed = deletePersonalGalleryEntry(__dirname, account.accountId, entryId);
  if (!removed) {
    res.status(404).json({ error: 'Registro não encontrado na sua Minha Galeria.' });
    return;
  }
  res.json({ ok: true, removedEntryId: entryId });
});

app.put('/api/account/settings', requireAuth, (req, res) => {
  try {
    const account = (req as AuthenticatedRequest).authAccount!;
    const workspace = updatePersonalSettings(__dirname, account.accountId, {
      arboretumWhatsApp: req.body?.arboretumWhatsApp,
      databaseSources: req.body?.databaseSources,
    });
    res.json({
      ok: true,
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
  try {
    const body = req.body as IdentifyRequestBody;
    const { imageBase64, mimeType, arboretumCatalog = [] } = body;

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      res.status(400).json({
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
        error:
          'A imagem é muito grande. Tente capturar novamente ou escolher uma foto menor.',
      });
      return;
    }

    const pdfFiles = getReferencePdfFiles();
    const preloadedProfiles = getActiveReferenceProfiles(pdfFiles);

    if (pdfFiles.length === 0 && preloadedProfiles.length === 0) {
      res.json({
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
    // instead of ever surfacing a technical API quota / Settings > Secrets error box.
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
          'A semente, folha ou flor enviada não pôde ser confirmada com alta segurança em nenhuma das 7 espécies do Banco de Dados principal (Enterolobium contortisiliquum, Schizolobium parahyba, Enterolobium glaziovii, Paubrasilia echinata, Melanoxylon brauna, Macrolobium latifolium e Dalbergia nigra). Acione o botão "Pedir identificação nos sites autorizados (FABACEAE)" para consultar ao vivo arbo.jbrj.gov.br (com Família = FABACEAE e código de verificação), specieslink.net / ++speciesLink network e reflora.jbrj.gov.br.',
        limitations:
          'Nenhuma catalogação foi adicionada à Minha Galeria. Utilize o botão "Pedir identificação nos sites autorizados (FABACEAE)" acima para iniciar a consulta filtrada por FABACEAE com o código de verificação oficial, ou envie uma nova foto sobre folha A4 branca limpa, tirada de cima (visão superior) e bem focada.',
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

    const systemInstruction = `Você é o motor botânico de **PRECISÃO EXTREMA** do aplicativo sementIA, especializado na identificação morfológica rigorosa de sementes e estruturas vegetais da família **FABACEAE** (Hiléia Baiana / Mata Atlântica — referências Programa Arboretum, Reflora / Flora e Funga do Brasil, speciesLink e Jabot JBRJ).

PRINCÍPIO INEGOCIÁVEL: Rigor morfológico e eliminação total de falsos positivos estão ACIMA da velocidade. NUNCA dê palpites apressados nem force correspondência apenas pela cor. Só confirme uma espécie quando houver alta compatibilidade morfológica comprovada ponto a ponto.

=====================================================================
ETAPA 1 — ANÁLISE VISUAL DETALHADA DA IMAGEM ENVIADA (OBRIGATÓRIA ANTES DE CONCLUIR)
=====================================================================
Antes de cogitar qualquer espécie, inspecione minuciosamente a FOTO DO USUÁRIO (preferencialmente sobre folha A4 branca) e extraia objetivamente TODOS os caracteres diagnósticos visíveis:
1. **Qualidade da imagem (\`imageQuality\`):** avalie nitidez/foco, iluminação/sombras encobrindo a semente, ângulo (zenital/de cima vs oblíquo), contraste com o fundo (folha A4 branca/lisa, grade azul ou fundo escuro) e se a amostra está inteira ou cortada/misturada. Classifique explicitamente iniciando com "Adequada:", "Parcial:" ou "Insuficiente:".
2. **Formato e contorno (\`extractedMorphology.shapeContour\`):** circular, orbicular, oval, elíptico, reniforme (em forma de rim), oblongo, alado ou achatado/lenticular/túrgido; simetria, curvatura e extremidades (bico discreto, ponta arredondada ou reentrância).
3. **Coloração e padrões (\`extractedMorphology.colorPattern\`):** tons exatos observados (preto, marrom-escuro, castanho, avermelhado, ocre, âmbar/caramelo, verde imaturo, bicolor), presença de manchas, estrias, faixa marginal contrastante, brilho (lustroso/acetinado) ou opacidade.
4. **Textura do tegumento / casca (\`extractedMorphology.tegumentTexture\`):** lisa, polida/vitrificada, finamente rugosa, profundamente sulcada/enrugada de forma irregular, estriada, fissurada, coriácea/sublenhosa ou opaca.
5. **Estruturas específicas de Fabaceae (\`extractedMorphology.fabaceaeStructures\`):** presença, formato, posição e cor do **hilo** (circular, linear, marginal, basal ou em reentrância hilar); presença ou ausência de **pleurograma / linha de fissura ovalada** nas faces laterais; presença de **arilo**, **micrópila**, **bico de inserção**, **ala membranácea / invólucro papiráceo** ou **endocarpo alado** (nunca confundir ala/endocarpo com a semente).
6. **Proporção e dimensões estimadas (\`extractedMorphology.proportionScale\`):** relação comprimento × largura × espessura e estimativa de tamanho usando a referência do fundo (folha A4, malha quadriculada azul de 1 cm, fruto adjacente ou proporção do enquadramento).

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
   - Foto borrada, tremida, com sombra forte cobrindo o tegumento/hilo, ângulo desfavorável, semente cortada/muito distante ou fundo confuso que impeça ver os traços decisivos;
   - Semelhança apenas por cor ou compatibilidade meramente parcial/ambígua entre 2+ espécies;
   - Semente de outra espécie de Fabaceae (ou outra família) que não pertence com segurança às 7 espécies oficiais (nunca invente resultados nem force um encaixe!).
   - Nesses casos, explique claramente em \`morphologicalJustification\` e \`limitations\` quais detalhes morfológicos ou problemas da imagem impediram a confirmação, e em \`differentialComparison\` quais espécies parecidas do banco foram descartadas e por qual critério; direcione a Etapa 2 para arbo.jbrj.gov.br (Família = FABACEAE + "Digite o código (*)"), specieslink.net e reflora.jbrj.gov.br.
3. **Campos claros e didáticos para o usuário:**
   - \`morphologicalJustification\`: justificativa morfológica detalhada e clara em português natural, citando exatamente o que foi observado na foto (formato/contorno, coloração/padrões, textura do tegumento, estruturas de Fabaceae como hilo/pleurograma/ala e proporção) que confirmou a espécie (ou impediu a confirmação).
   - \`differentialComparison\`: diferenciação rápida e prática em relação às espécies mais parecidas do banco (2 a 3 frases objetivas) para evitar confusão em campo.
   - \`pdfEvidence\`: resumo técnico objetivo da comparação cruzada com o banco oficial e fontes da Hiléia Baiana.`;

    const promptText = `Banco Oficial (${mainBankProfiles.length} espécies): ${speciesNamesList}
IDs locais: ${catalogListText}

A ÚLTIMA imagem é a FOTO DO USUÁRIO. Execute rigorosamente o protocolo de PRECISÃO EXTREMA em 3 etapas:
1) Extraia primeiro \`imageQuality\` e todos os 5 blocos de \`extractedMorphology\` (formato/contorno, coloração/padrões, textura do tegumento, estruturas de Fabaceae como hilo/pleurograma/ala, e proporção/dimensões estimadas) diretamente da foto;
2) Compare ponto a ponto com todas as 7 espécies oficiais e pranchas anexadas, eliminando sistematicamente espécies que divergem em hilo, pleurograma, textura, espessura ou proporção, e realizando comparação diferencial entre as mais parecidas;
3) Só confirme (\`isMatchedSeed: true\`, \`confidence: "Alta"\` ou \`"Média-alta"\`) se houver alta compatibilidade morfológica comprovada. Caso a foto esteja borrada, com sombra, em mau ângulo ou não corresponda com segurança ao banco, retorne \`isMatchedSeed: false\`, \`verificationResult: "erro de verificação"\`, \`catalogStatus: "Não catalogado"\` explicando claramente quais detalhes impediram a confirmação. Retorne apenas o JSON estruturado.`;

    const runModelCall = async (model: string) =>
      ai.models.generateContent({
        model,
        contents: {
          parts: [
            ...referenceParts,
            { text: '[FOTO DO USUÁRIO PARA ANÁLISE DE PRECISÃO EXTREMA]:' },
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
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              imageQuality: {
                type: Type.STRING,
                description:
                  'Avaliação objetiva da foto iniciando por "Adequada:", "Parcial:" ou "Insuficiente:", detalhando nitidez/foco, iluminação/sombras, ângulo e contraste com o fundo (folha A4 branca ou outro).',
              },
              extractedMorphology: {
                type: Type.OBJECT,
                description:
                  'Etapa 1 obrigatória ANTES de concluir qualquer espécie: extração minuciosa dos 5 conjuntos de caracteres morfológicos visíveis na foto do usuário.',
                properties: {
                  shapeContour: {
                    type: Type.STRING,
                    description:
                      'Formato e contorno observados (circular, orbicular, oval, elíptico, reniforme, oblongo, alado, achatado ou túrgido; simetria e extremidades).',
                  },
                  colorPattern: {
                    type: Type.STRING,
                    description:
                      'Coloração exata e padrões (tons específicos, manchas, estrias, faixa marginal, brilho ou opacidade).',
                  },
                  tegumentTexture: {
                    type: Type.STRING,
                    description:
                      'Textura do tegumento/casca (lisa, polida, rugosa, enrugada, profundamente sulcada, estriada, fissurada ou opaca).',
                  },
                  fabaceaeStructures: {
                    type: Type.STRING,
                    description:
                      'Estruturas de Fabaceae observadas ou ausentes: presença, formato, posição e cor do hilo (circular, linear, marginal, reentrância hilar), pleurograma/linha de fissura ovalada, arilo, micrópila, bico de inserção ou ala/endocarpo alado.',
                  },
                  proportionScale: {
                    type: Type.STRING,
                    description:
                      'Proporção comprimento × largura × espessura e dimensões estimadas com base na referência do fundo.',
                  },
                },
                required: [
                  'shapeContour',
                  'colorPattern',
                  'tegumentTexture',
                  'fabaceaeStructures',
                  'proportionScale',
                ],
              },
              isMatchedSeed: {
                type: Type.BOOLEAN,
                description:
                  'true APENAS quando houver alta compatibilidade morfológica comprovada (confiança Alta ou Média-alta e qualidade de imagem suficiente) com exatamente uma das 7 espécies do banco principal; false em qualquer caso de dúvida, compatibilidade parcial, foto borrada/sombreada ou espécie fora do banco.',
              },
              isPlantMaterial: {
                type: Type.BOOLEAN,
                description:
                  'true se a imagem mostrar estrutura botânica visível; false se for objeto não vegetal ou ilegível.',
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
                  'Separação explícita da(s) parte(s) analisada(s) na imagem (ex.: Semente; Semente ressecada/escura; Semente e fruto/vagem; Fruto/vagem e asa; Folha; Flor; Casca; Objeto não botânico).',
              },
              confidence: {
                type: Type.STRING,
                description:
                  'Confiança rigorosa: Alta, Média-alta, Média, Baixa, Incerta ou Incompatível. Use Alta ou Média-alta SOMENTE quando todos os caracteres decisivos visíveis coincidirem com segurança.',
              },
              morphologicalJustification: {
                type: Type.STRING,
                description:
                  'Justificativa morfológica detalhada em linguagem clara: liste exatamente quais traços visíveis da semente (formato/contorno, cor/padrões, textura do tegumento, estruturas de Fabaceae como hilo/pleurograma/ala e proporção) confirmaram a espécie — ou, em caso de erro de verificação, quais detalhes morfológicos ou defeitos da foto impediram a confirmação.',
              },
              differentialComparison: {
                type: Type.STRING,
                description:
                  'Diferenciação rápida em relação às 2 ou mais espécies mais parecidas do banco (comparando hilo, pleurograma, textura, espessura e proporção) para evitar confusão em campo.',
              },
              fabaceaeCandidate: {
                type: Type.STRING,
                description:
                  'Quando isMatchedSeed for false e houver indício visual compatível com algum táxon da família FABACEAE fora das 7 espécies do banco principal, informe o nome científico/gênero como hipótese; caso contrário, string vazia.',
              },
              pdfEvidence: {
                type: Type.STRING,
                description:
                  'Síntese técnica da comparação cruzada com o banco oficial (7 espécies) e referências da Hiléia Baiana (Programa Arboretum, Reflora, speciesLink, Jabot).',
              },
              limitations: {
                type: Type.STRING,
                description:
                  'Observações objetivas sobre qualidade da foto (foco, sombra, ângulo), variações naturais de ressecamento ou orientações para confirmação nos portais FABACEAE.',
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
              'fabaceaeCandidate',
              'pdfEvidence',
              'limitations',
              'matchedCatalogId',
            ],
          },
        },
      });

    const isQuotaError = (msg: string) =>
      msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED');

    const isDemandError = (msg: string) =>
      msg.includes('503') ||
      msg.includes('UNAVAILABLE') ||
      msg.includes('DEADLINE_EXCEEDED') ||
      msg.toLowerCase().includes('timeout') ||
      msg.toLowerCase().includes('high demand') ||
      msg.toLowerCase().includes('overloaded');

    const withTimeout = <T,>(promise: Promise<T>, timeoutMs: number): Promise<T> =>
      new Promise<T>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`503 UNAVAILABLE: timeout after ${timeoutMs}ms`)),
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
      const TOTAL_BUDGET_MS = 52000;

      // 1. Primary (Extreme Precision): gemini-4-hydrogen with ThinkingLevel.HIGH
      if (Date.now() >= primaryModelCooldownUntil) {
        try {
          return await withTimeout(runModelCall('gemini-4-hydrogen'), 34000);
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

      // 2. Fallback (still ThinkingLevel.HIGH): gemini-3.1-flash-lite within proxy-safe budget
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
            Math.min(16000, Math.max(8000, remaining - 500))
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
      response = await generateWithRetry();
    } catch (aiErr: unknown) {
      const aiMsg = aiErr instanceof Error ? aiErr.message : String(aiErr);
      console.warn('[SementIA AI unavailable, routing directly to live Fabaceae portals]:', aiMsg);
      if (isQuotaError(aiMsg)) {
        allModelsQuotaCooldownUntil = Date.now() + 5 * 60 * 1000;
      }
      await sendLiveAuthorizedPortalsFallback();
      return;
    }

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      await sendLiveAuthorizedPortalsFallback();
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
      const fabaceaeFallback = await buildFabaceaeFallbackInfo(
        analyzedPartText,
        fabaceaeCandidate,
        mainBankProfiles.map((p) => p.scientificName).slice(0, 3)
      );
      const obs = parsed.observedSeedTable || {};
      const NOT_VERIFIED_PORTAL =
        'Não consta na base consultada (requer verificação em FABACEAE nos portais autorizados)';

      const rejectionReasonPrefix =
        parsed.isMatchedSeed && (!isHighConfidence || isInsufficientImageQuality)
          ? isInsufficientImageQuality
            ? 'Qualidade de imagem insuficiente para confirmação segura (foco, sombra ou enquadramento impedem avaliar os traços decisivos). '
            : `Nível de confiança (${confidenceText || 'insuficiente'}) abaixo do critério rígido de Precisão Extrema — confirmação bloqueada para evitar falso positivo. `
          : '';

      const finalJustification =
        `${rejectionReasonPrefix}${morphologicalJustification || 'Os caracteres morfológicos visíveis não permitiram confirmar com segurança nenhuma das 7 espécies oficiais do banco.'}`.trim();

      res.json({
        isMatchedSeed: false,
        isPlantMaterial: Boolean(parsed.isPlantMaterial),
        verificationResult: 'erro de verificação',
        catalogStatus: 'Não catalogado',
        analyzedPart: analyzedPartText,
        confidence: isInsufficientImageQuality
          ? 'Incerta (qualidade da foto insuficiente)'
          : confidenceText || 'Incompatível',
        imageQuality: imageQualityText || 'Avaliação de nitidez/iluminação pendente.',
        morphologicalJustification: finalJustification,
        differentialComparison:
          differentialComparison ||
          'Nenhuma das 7 espécies do banco apresentou compatibilidade completa em formato, hilo, pleurograma, textura do tegumento e proporção.',
        pdfEvidence:
          `${rejectionReasonPrefix}${parsed.pdfEvidence || 'A amostra enviada não pôde ser confirmada com segurança em nenhuma das 7 espécies do banco principal. Acionado o fluxo da Etapa 2 para consulta na família FABACEAE nos portais autorizados.'}`.trim(),
        limitations:
          parsed.limitations ||
          'Nenhuma catalogação foi realizada no acervo principal. Envie uma nova foto bem focada, de cima e sobre folha A4 branca sem sombras, ou consulte os portais FABACEAE abaixo.',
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
        databaseSource: 'Banco Principal SementIA -> Fallback FABACEAE (Fontes Autorizadas)',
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

    const normalized = {
      isMatchedSeed: true,
      isPlantMaterial: true,
      verificationResult: matchedProfile.scientificName,
      catalogStatus: 'Catalogado',
      analyzedPart: parsed.analyzedPart || 'Semente',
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
    try {
      const fabaceaeFallback = await buildFabaceaeFallbackInfo(
        'Amostra enviada para consulta nos portais autorizados de FABACEAE',
        '',
        getMainBankProfiles().map((p) => p.scientificName).slice(0, 3)
      );
      res.json({
        isMatchedSeed: false,
        isPlantMaterial: true,
        verificationResult: 'erro de verificação',
        catalogStatus: 'Não catalogado',
        analyzedPart: 'Amostra enviada para verificação nos portais FABACEAE',
        confidence: 'Verificação nos portais FABACEAE',
        pdfEvidence:
          'Não foi possível confirmar correspondência direta no Banco de Dados principal. O aplicativo acionou automaticamente a busca nos sites autorizados da família FABACEAE abaixo.',
        limitations:
          'Nenhuma catalogação foi realizada na Minha Galeria. Utilize os links oficiais abaixo com o filtro Família = FABACEAE.',
        fabaceaeFallback,
        foundInArboretum: false,
        expandedToHerbaria: true,
        matchedCatalogId: '',
        databaseSource: 'Banco de Dados SementIA -> Portais Autorizados FABACEAE',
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
    } catch {
      res.status(500).json({
        error: 'Não foi possível concluir a verificação da imagem. Tente enviar novamente.',
      });
    }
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
