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
  listRegisteredAccountsMetadata,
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
  const isPauBrasilCatalog =
    plate.caption.includes('L.4463') || plate.caption.includes('L.4336');
  const isGlazioviiCatalog =
    plate.caption.includes('L.4341') || plate.caption.includes('L.4760');
  const isMacrolobiumCatalog =
    profile.id === 'macrolobium-latifolium' || plate.caption.includes('L.4149');
  const isDalbergiaCatalog = profile.id === 'dalbergia-nigra';
  const prefix = isDried
    ? 'Variação ressecada/escurecida de semente confirmada no banco do aplicativo.'
    : isPauBrasilCatalog
      ? 'Amostra confirmada diretamente no Catálogo de Imagens — Amostras L.4463 e L.4336 de Paubrasilia echinata.'
      : isGlazioviiCatalog
        ? 'Amostra confirmada diretamente no Registro Fotográfico de Amostras — Enterolobium glaziovii (Amostras L.4341 e L.4760).'
        : isMacrolobiumCatalog
          ? 'Amostra confirmada diretamente no Registro Fotográfico de Sementes e Frutos de Macrolobium latifolium (Óleo-comumbá / Comumbá).'
          : isDalbergiaCatalog
            ? 'Amostra confirmada diretamente no Registro Fotográfico Oficial de Dalbergia nigra (Jacarandá-da-Bahia).'
            : 'Correspondência visual direta confirmada no banco de referências do aplicativo.';
  const extraPdfLabel = profile.additionalPdfFiles?.length
    ? `, ${profile.additionalPdfFiles.join(', ')}`
    : '';
  return `${prefix} Fontes autorizadas (FABACEAE): ${profile.pdfFile}${extraPdfLabel}, Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO), speciesLink (https://specieslink.net/search/) e Reflora (https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do).`;
}

// Curated set of maximally distinct, non-redundant official vision plates per species
// so Gemini receives every morphological variation & background with ~40% fewer redundant image tokens.
// NOTE: All 100+ official plates remain 100% displayed in Banco de Dados and 100% indexed in visualPlateMatcher.
const CURATED_VISION_PLATE_URLS: Record<string, Set<string>> = {
  'paubrasilia-echinata': new Set([
    '/assets/reference/paubrasilia_echinata/catalogo_01_L4463_sementes_papel_quad.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_03_L4336_sementes_fundo_preto.jpg',
    '/assets/reference/paubrasilia_echinata/semente_ressecada_escura_a.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_04_vagem_aberta_sementes_verdes.jpg',
    '/assets/reference/paubrasilia_echinata/catalogo_07_ramo_folhas_bipinadas.jpg',
  ]),
  'enterolobium-glaziovii': new Set([
    '/assets/reference/enterolobium_glaziovii/catalogo_01_L4341_sementes_papel_quad.jpg',
    '/assets/reference/enterolobium_glaziovii/catalogo_02_L4760_sementes_papel_quad.jpg',
    '/assets/reference/enterolobium_glaziovii/catalogo_03_L4760_sementes_fundo_preto.jpg',
    '/assets/reference/enterolobium_glaziovii/semente_grade.jpg',
  ]),
  'macrolobium-latifolium': new Set([
    '/assets/reference/macrolobium_latifolium/01_sementes_grade_perfil.jpg',
    '/assets/aistudio/image_97938e28.png',
    '/assets/reference/macrolobium_latifolium/02_sementes_frutos_valvas_fundo_preto.jpg',
    '/assets/reference/macrolobium_latifolium/19_semente_partida_cotiledones_amarelos_grade.jpg',
    '/assets/reference/macrolobium_latifolium/06_frutos_valvas_abertas_grade.jpg',
  ]),
  'dalbergia-nigra': new Set([
    '/assets/reference/dalbergia_nigra/01_sementes_grade_5x5_azul_a.jpg',
    '/assets/aistudio/image_fec38bcd.png',
    '/assets/aistudio/image_bec647b5.png',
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
  return visionCandidates.filter(
    (p) =>
      curated.has(p.url) ||
      p.url.includes('/custom') ||
      Boolean((p as ReferencePlate & { isCustom?: boolean }).isCustom)
  );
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

app.get('/api/admin/users', requireOwner, (_req, res) => {
  res.json({
    accounts: listRegisteredAccountsMetadata(__dirname),
  });
});

// === CAIXA INDIVIDUAL DO USUÁRIO (100% ISOLADA POR ACCOUNT ID) ===

app.get('/api/account/workspace', requireAuth, (req, res) => {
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
      scientificName: p.scientificName,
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
  const record = await fetchRefloraFabaceaeTaxon(q);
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
        confidence: 'Fora do banco principal — Etapa 2 disponível',
        pdfEvidence:
          'A semente, folha ou flor enviada não correspondeu a nenhuma das 7 espécies do Banco de Dados principal (Enterolobium contortisiliquum, Schizolobium parahyba, Enterolobium glaziovii, Paubrasilia echinata, Melanoxylon brauna, Macrolobium latifolium e Dalbergia nigra). Acione o botão "Pedir identificação nos sites autorizados (FABACEAE)" para consultar ao vivo arbo.jbrj.gov.br (com Família = FABACEAE e código de verificação), specieslink.net / ++speciesLink network e reflora.jbrj.gov.br.',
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

        res.json({
          isMatchedSeed: true,
          isPlantMaterial: true,
          verificationResult: profile.scientificName,
          catalogStatus: 'Catalogado',
          analyzedPart: plate.part,
          confidence: 'Alta',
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

    // Use in-memory cached diagnostic visual references (zero per-request disk I/O & non-redundant vision pack)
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

    const systemInstruction = `Você é o módulo especialista de triagem botânica rápida e precisa do SementIA (família FABACEAE / Hiléia Baiana). Seja direto, técnico e sem rodeios.

### 1. CHAVE DIAGNÓSTICA DECISIVA — 7 ESPÉCIES DO BANCO OFICIAL
Compare exclusivamente pelos 6 traços decisivos (Contorno/formato · Curvatura reniforme ou asa/estrutura · Espessura/perfil · Cor do tegumento · Textura/nervação/sulcos · Pleurograma) e estruturas associadas:

1. **Paubrasilia echinata** (Pau-brasil):
   - Contorno: oval-arredondado, suborbicular ou levemente cordiforme/assimétrico (~1,1–1,5 cm) com pequeno bico de inserção; SEM curvatura reniforme nem asa.
   - Espessura: achatada/lenticular fina com bordas suaves.
   - Cor: bege-acinzentada, castanho-clara/alaranjada, marrom-avermelhada, verde-clara (imatura em valva) ou RESSECADA/ESCURA (marrom-acinzentada/enegrecida).
   - Textura/Pleurograma: lisa a finamente rugosa quando ressecada; SEM pleurograma.
   - Partes: vagens achatadas COM acúleos/espinhos; folhas bipinadas de folíolos pequenos oblongos.

2. **Melanoxylon brauna** (Braúna):
   - Contorno: alongado, elíptico-oblongo a levemente curvo ou clavado-assimétrico; associada a ASA/invólucro papiráceo bege-amarelado (separar asa da semente).
   - Espessura: moderadamente achatada/abaulada e firme.
   - Cor: marrom-avermelhada a castanho-escura.
   - Textura/Pleurograma: brilho acetinado/lustroso com finas rugas/estrias; SEM pleurograma.

3. **Enterolobium contortisiliquum** (Timburi / Orelha-de-negro):
   - Contorno: oval-elíptico a oblongo-arredondado (~1,4–1,7 cm; maior que E. glaziovii); SEM curvatura reniforme nem asa.
   - Espessura: ESPESSA, túrgida/abaulada e encorpada (nunca achatada).
   - Cor: castanho-escura, marrom-avermelhada ou ocre-escura.
   - Textura/Pleurograma: lisa a acetinada; COM pleurograma ovalado nítido.
   - Partes: fruto lenhoso escuro em forma de orelha/rim liso-ondulado; folhas bipinadas.

4. **Enterolobium glaziovii** (Orelha-de-macaco · L.4341 / L.4760 / L.4866):
   - Contorno: oval-oblongo a estreito-elíptico compacto (~0,9–1,2 cm; visivelmente MENOR e mais estreito que E. contortisiliquum); SEM asa.
   - Espessura: túrgida/abaulada e espessa para o porte reduzido.
   - Cor: caramelo/âmbar-alaranjado vivo (L.4341), mel, ocre, castanho-claro ou oliva-acinzentado (L.4760).
   - Textura/Pleurograma: muito lisa e fortemente lustrosa/brilhante; COM pleurograma ovalado nítido.
   - Partes: fruto reniforme lenhoso fortemente tuberculado/verrucoso e rugoso; folhas bipinadas plumosas lineares.

5. **Schizolobium parahyba** (Guapuruvu):
   - Contorno: oval-elíptico largo a obovado-arredondado de GRANDE porte; associada a endocarpo alado em forma de gota/espátula (bege/cinza/marrom craquelado — não confundir com a semente).
   - Espessura: achatada a moderadamente comprimida, porém firme/encorpada.
   - Cor: bege-amarelada, ocre-clara, marrom-acinzentada ou castanho-escura.
   - Textura/Pleurograma: lisa a finamente fosca/acetinada (sem sulcos profundos); SEM pleurograma.

6. **Macrolobium latifolium** (Óleo-comumbá / Comumbá · Detarioideae · L.4149):
   - Contorno: GRANDE e largo (~2,0–3,5 cm × ~1,8–3,0 cm), variando entre orbicular, ovalado e sub-reniforme/oblongo no mesmo lote; SEM asa.
   - Espessura: fortemente achatada/laminar com bordas ligeiramente espessadas e lisas.
   - Cor: marrom-escura a castanho-avermelhada opaca (cotilédones AMARELO-VIVOS quando partida ao meio).
   - Textura/Pleurograma: TRAÇO DECISIVO — tegumento coriáceo/sublenhoso FORTEMENTE rugoso, profundamente sulcado e enrugado de forma irregular por toda a superfície; SEM pleurograma.
   - Partes: vagens alongadas achatadas amareladas/ocráceas com valvas abertas; folhas unijugadas (1 par de folíolos grandes).

7. **Dalbergia nigra** (Jacarandá-da-Bahia):
   - Contorno: PEQUENA e estreita/alongada, RENIFORME/CURVA a oblongo-elíptica com reentrância hilar nítida e extremidades arredondadas; SEM asa na semente.
   - Espessura: achatada e comprimida lateralmente (perfil fino).
   - Cor: castanho-escura, marrom-avermelhada, pardo-acinzentada ou enegrecida (em malha azul, fundo escuro ou fundo branco/claro).
   - Textura/Pleurograma: tegumento liso a levemente estriado/rugoso ou fosco/acetinado; SEM pleurograma.
   - Partes: frutos/vagens alongados estreitos e achatados (samaróides) sem espinhos; folhas compostas de numerosos folíolos oblongos/elípticos; flores pequenas brancas/creme.

### 2. PROTOCOLO OBRIGATÓRIO: TRIAGEM DIRETA + VERIFICAÇÃO CRUZADA RIGOROSA
1. **Triagem direta:** Identifique a(s) parte(s) visíveis e leia objetivamente os 6 traços decisivos na foto do usuário (sem rodeios).
2. **Verificação cruzada contra TODAS as 7 espécies:** Antes de confirmar qualquer espécie, confronte o candidato principal contra os pares mais próximos:
   - *Dalbergia nigra* vs *Melanoxylon brauna* (reniforme fina/pequena sem asa vs alongada/encorpada acetinada com invólucro papiráceo) e vs *Paubrasilia echinata* (reniforme estreita vs lenticular/suborbicular com bico);
   - *Macrolobium latifolium* vs *Paubrasilia echinata* vs *Schizolobium parahyba* (grande com sulcos profundos irregulares e borda espessada lisa vs menor quase lisa com bico vs lisa/fosca encorpada com endocarpo alado);
   - *Enterolobium glaziovii* vs *Enterolobium contortisiliquum* (menor/estreita âmbar-lustrosa vs maior/mais escura e encorpada, ambas túrgidas com pleurograma).
3. **Regra absoluta anti-palpite:** Só defina "isMatchedSeed": true e "catalogStatus": "Catalogado" quando TODOS os traços decisivos visíveis coincidirem de forma segura com uma única espécie do banco. Se houver semelhança apenas parcial, dúvida real entre espécies, ou foto desfocada/cortada/distante/subexposta:
   - Defina "isMatchedSeed": false, "verificationResult": "erro de verificação", "catalogStatus": "Não catalogado";
   - Nunca invente dados de Origem/Ambiente nem simule consultas CAPTCHA;
   - Preencha "observedSeedTable" apenas com o que está visível (use "Não consta na base consultada / requer verificação em FABACEAE" em Origem/Ambiente);
   - Em "pdfEvidence", aponte objetivamente os critérios diferenciadores que afastaram os candidatos do banco e direcione exclusivamente para arbo.jbrj.gov.br (Família = FABACEAE + "Digite o código (*)"), specieslink.net (Família = FABACEAE) e reflora.jbrj.gov.br.

### 3. CONCISÃO TÉCNICA (RESPOSTA RÁPIDA E OBJETIVA)
- Escreva "pdfEvidence" em 2 a 4 frases diretas listando os traços decisivos confirmados (ou divergentes) e o resultado da verificação cruzada contra os candidatos mais próximos, sem repetições.
- Escreva "limitations" em 1 a 2 frases objetivas.`;

    const promptText = `Banco Oficial (${mainBankProfiles.length}): ${speciesNamesList}
IDs locais: ${catalogListText}

A ÚLTIMA imagem é a FOTO DO USUÁRIO. Execute a triagem direta pelos 6 traços diagnósticos decisivos e a verificação cruzada rigorosa contra todas as 7 espécies e pranchas anexadas. Se houver dúvida real ou correspondência apenas parcial, retorne "erro de verificação" (isMatchedSeed: false, Não catalogado) citando os critérios diferenciadores exatos e direcionando para os portais FABACEAE autorizados. Retorne apenas o JSON conciso.`;

    const runModelCall = async (model: string) =>
      ai.models.generateContent({
        model,
        contents: {
          parts: [
            ...referenceParts,
            { text: '[FOTO DO USUÁRIO PARA VERIFICAÇÃO]:' },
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
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isMatchedSeed: {
                type: Type.BOOLEAN,
                description:
                  'true apenas quando a imagem corresponder consistentemente a uma das 7 espécies do banco principal (incluindo semente ressecada/escura de Paubrasilia echinata, sementes/cotilédones amarelos e frutos de Macrolobium latifolium, sementes achatadas reniformes, vagens samaróides, folhas compostas e flores brancas/creme de Dalbergia nigra, frutos/vagens, ramos/folhas, flores ou cascas); false caso contrário.',
              },
              isPlantMaterial: {
                type: Type.BOOLEAN,
                description:
                  'true se a imagem mostrar estrutura botânica visível; false se for objeto não vegetal ou ilegível.',
              },
              verificationResult: {
                type: Type.STRING,
                description:
                  'Nome científico exato de uma das 7 espécies do banco principal, OU exatamente "erro de verificação" quando não corresponder ao banco principal.',
              },
              catalogStatus: {
                type: Type.STRING,
                description:
                  'Exatamente "Catalogado" se isMatchedSeed for true, ou "Não catalogado" se false.',
              },
              analyzedPart: {
                type: Type.STRING,
                description:
                  'Separação explícita da(s) parte(s) analisada(s) na imagem (ex.: Semente; Semente ressecada/escura; Semente e flor; Fruto/vagem e asa; Folha; Casca; Objeto não botânico).',
              },
              confidence: {
                type: Type.STRING,
                description: 'Confiança objetiva: Alta, Média-alta, Média, Baixa ou Incompatível.',
              },
              fabaceaeCandidate: {
                type: Type.STRING,
                description:
                  'Quando isMatchedSeed for false e houver indício visual compatível com algum táxon da família FABACEAE fora das 7 espécies do banco principal, informe o nome científico/gênero como hipótese; caso contrário, string vazia.',
              },
              pdfEvidence: {
                type: Type.STRING,
                description:
                  'Análise e comparação objetiva contra as 7 espécies do banco principal (semelhanças e diferenças contra candidatos parecidos) e, se fora do banco, detalhamento do fallback em FABACEAE nos portais autorizados comparando as mesmas estruturas presentes na imagem.',
              },
              limitations: {
                type: Type.STRING,
                description:
                  'Observações objetivas: limitações de ângulo/foco/iluminação, variação de ressecamento/escurecimento, ausência de dados ou exigência do código de verificação "Digite o código (*)" nos portais.',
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
              'isMatchedSeed',
              'isPlantMaterial',
              'verificationResult',
              'catalogStatus',
              'analyzedPart',
              'confidence',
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
      const TOTAL_BUDGET_MS = 22000;

      // 1. Primary: gemini-4-hydrogen (skip during cooldown if daily free-tier 429 quota was reached)
      if (Date.now() >= primaryModelCooldownUntil) {
        try {
          return await withTimeout(runModelCall('gemini-4-hydrogen'), 11000);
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

      // 2. Fast fallback: gemini-3.1-flash-lite (up to 2 rapid attempts within proxy-safe budget)
      const liteDelays = [0, 500];
      for (let i = 0; i < liteDelays.length; i++) {
        if (Date.now() - aiStart >= TOTAL_BUDGET_MS) break;
        if (liteDelays[i] > 0) {
          await new Promise((resolve) => setTimeout(resolve, liteDelays[i]));
        }
        try {
          return await withTimeout(runModelCall('gemini-3.1-flash-lite'), 9500);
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

    const NOT_AVAILABLE = 'Não disponível no banco de dados de PDFs do aplicativo';

    // Server-side strict verification guardrail
    const isErrorResult =
      !parsed.isMatchedSeed ||
      !parsed.verificationResult ||
      String(parsed.verificationResult).toLowerCase().includes('erro de verificação');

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

      res.json({
        isMatchedSeed: false,
        isPlantMaterial: Boolean(parsed.isPlantMaterial),
        verificationResult: 'erro de verificação',
        catalogStatus: 'Não catalogado',
        analyzedPart: analyzedPartText,
        confidence: parsed.confidence || 'Incompatível',
        pdfEvidence:
          parsed.pdfEvidence ||
          'A amostra enviada não corresponde a nenhuma das 7 espécies do banco principal. Acionado o fluxo da Etapa 2 para consulta na família FABACEAE nos portais autorizados.',
        limitations:
          parsed.limitations ||
          'Nenhuma catalogação foi realizada no acervo principal. Para consultar registros externos em arbo.jbrj.gov.br, selecione Família = FABACEAE e preencha "Digite o código (*)".',
        seedTable: {
          origin: obs.origin || NOT_VERIFIED_PORTAL,
          environment: obs.environment || NOT_VERIFIED_PORTAL,
          shapeContour: obs.shapeContour || 'Não verificado no banco principal',
          proportion: obs.proportion || 'Não verificado no banco principal',
          thicknessAngle: obs.thicknessAngle || 'Não verificado no banco principal',
          color: obs.color || 'Não verificado no banco principal',
          glossTexture: obs.glossTexture || 'Não verificado no banco principal',
          associatedStructures: obs.associatedStructures || analyzedPartText,
        },
        fabaceaeFallback,
        notPlantReason: parsed.pdfEvidence || '',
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

    // Hydrate confirmed seed match deterministically from official verified main-bank profile & plates
    const matchedProfile = mainBankProfiles.find(
      (p) =>
        p.scientificName.toLowerCase() === String(parsed.verificationResult).trim().toLowerCase()
    );

    const normalized = matchedProfile
      ? {
          isMatchedSeed: true,
          isPlantMaterial: true,
          verificationResult: matchedProfile.scientificName,
          catalogStatus: 'Catalogado',
          analyzedPart: parsed.analyzedPart || 'Semente',
          confidence: parsed.confidence || 'Alta',
          pdfEvidence: parsed.pdfEvidence,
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
          summary: parsed.pdfEvidence,
          referenceImages: matchedProfile.plates.map((pl) => pl.url),
        }
      : {
          isMatchedSeed: true,
          isPlantMaterial: true,
          verificationResult: String(parsed.verificationResult).trim(),
          catalogStatus: 'Catalogado',
          analyzedPart: parsed.analyzedPart || 'Semente',
          confidence: parsed.confidence || 'Alta',
          pdfEvidence: parsed.pdfEvidence,
          limitations: parsed.limitations || 'Nenhuma limitação relevante.',
          foundInArboretum: true,
          expandedToHerbaria: false,
          matchedCatalogId: parsed.matchedCatalogId || '',
          databaseSource: 'Banco Exclusivo de PDFs de Referência',
          materialType: parsed.analyzedPart || 'Semente',
          scientificName: String(parsed.verificationResult).trim(),
          popularName: NOT_AVAILABLE,
          family: NOT_AVAILABLE,
          genus: NOT_AVAILABLE,
          plantType: NOT_AVAILABLE,
          origin: NOT_AVAILABLE,
          environment: NOT_AVAILABLE,
          reproduction: NOT_AVAILABLE,
          height: NOT_AVAILABLE,
          leaves: NOT_AVAILABLE,
          flowers: NOT_AVAILABLE,
          flowering: NOT_AVAILABLE,
          fruits: NOT_AVAILABLE,
          seeds: parsed.pdfEvidence || NOT_AVAILABLE,
          seedTable: {
            origin: NOT_AVAILABLE,
            environment: NOT_AVAILABLE,
            shapeContour: parsed.pdfEvidence || NOT_AVAILABLE,
            proportion: NOT_AVAILABLE,
            thicknessAngle: NOT_AVAILABLE,
            color: NOT_AVAILABLE,
            glossTexture: NOT_AVAILABLE,
            associatedStructures: NOT_AVAILABLE,
          },
          summary: parsed.pdfEvidence || NOT_AVAILABLE,
          referenceImages: [],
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
