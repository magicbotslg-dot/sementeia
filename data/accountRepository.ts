import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { SeedCharacteristicsTable } from './speciesReferenceProfiles.ts';

export type AccountRole = 'owner' | 'user';

export interface PublicAccountInfo {
  accountId: string;
  username: string;
  displayName: string;
  role: AccountRole;
  createdAt?: string;
}

interface StoredUserAccount {
  accountId: string;
  username: string;
  displayName: string;
  passwordHash: string;
  createdAt: string;
}

interface AccountsIndexState {
  ownerDisplayName: string;
  ownerPasswordHash: string | null;
  ownerCreatedAt?: string;
  users: StoredUserAccount[];
}

export interface PersonalPlateRecord {
  id: string;
  part: string;
  caption: string;
  url: string;
  addedAt: string;
}

export interface PersonalSpeciesRecord {
  id: string;
  scientificName: string;
  popularName: string;
  family: string;
  genus: string;
  plantType: string;
  origin: string;
  environment: string;
  reproduction: string;
  height: string;
  leaves: string;
  flowers: string;
  flowering: string;
  fruits: string;
  seeds: string;
  bark: string;
  notes: string;
  seedTable: SeedCharacteristicsTable;
  plates: PersonalPlateRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface StoredGalleryEntry {
  entryId: string;
  species: Record<string, unknown>;
  capturedImage: string;
  sourceType: 'scanned';
  timestamp: string;
  materialType?: string;
}

export interface StoredDatabaseSourceConfig {
  id: string;
  name: string;
  description: string;
  priority: 'primary' | 'fallback' | 'custom';
  enabled: boolean;
  url?: string;
}

export interface AccountWorkspace {
  accountId: string;
  personalSpecies: PersonalSpeciesRecord[];
  gallery: StoredGalleryEntry[];
  arboretumWhatsApp: string;
  databaseSources: StoredDatabaseSourceConfig[];
}

export interface PersonalSpeciesPayload {
  scientificName: string;
  popularName: string;
  family?: string;
  genus?: string;
  plantType?: string;
  origin?: string;
  environment?: string;
  reproduction?: string;
  height?: string;
  leaves?: string;
  flowers?: string;
  flowering?: string;
  fruits?: string;
  seeds?: string;
  bark?: string;
  notes?: string;
  seedTable?: Partial<SeedCharacteristicsTable>;
  imageBase64?: string;
  imagePart?: string;
  imageCaption?: string;
}

interface SessionPayload {
  jti: string;
  accountId: string;
  username: string;
  displayName: string;
  role: AccountRole;
  iat: number;
  exp: number;
}

const DEFAULT_WHATSAPP = '5573999558214';
const DEFAULT_OWNER_EMAIL = 'magicbotslg@gmail.com';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 180; // 180 days (fixed device session)
const MAX_IMAGE_DATA_URL_LENGTH = 3_000_000;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
export const SAFE_ACCOUNT_ID_RE = /^(owner_primary|usr_[a-f0-9]{16})$/;

// Per-account serialization queues prevent concurrent writes for the same userId
// from overwriting each other, while allowing different users to write in parallel.
const accountWriteQueues = new Map<string, Promise<unknown>>();
let indexWriteQueue: Promise<unknown> = Promise.resolve();

export function runAccountMutation<T>(
  accountId: string,
  operation: () => T | Promise<T>
): Promise<T> {
  if (!SAFE_ACCOUNT_ID_RE.test(accountId)) {
    return Promise.reject(new Error('Identificador de conta inválido.'));
  }
  const previous = accountWriteQueues.get(accountId) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(() => operation());

  const cleanup = next.finally(() => {
    if (accountWriteQueues.get(accountId) === cleanup) {
      accountWriteQueues.delete(accountId);
    }
  });
  accountWriteQueues.set(accountId, cleanup);
  return next;
}

export function runIndexMutation<T>(operation: () => T | Promise<T>): Promise<T> {
  const next = indexWriteQueue
    .catch(() => undefined)
    .then(() => operation());
  indexWriteQueue = next.catch(() => undefined);
  return next;
}

function writeJsonFileAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const nonce = crypto.randomBytes(6).toString('hex');
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${nonce}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

let cachedSessionSecret: string | null = null;

function getSessionSecret(rootDir?: string): string {
  const envSecret = process.env.SEMENTIA_SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  if (cachedSessionSecret) return cachedSessionSecret;

  const baseDir = rootDir || process.cwd();
  const secretPath = path.resolve(baseDir, 'data', '.session_secret');
  try {
    if (fs.existsSync(secretPath)) {
      const stored = fs.readFileSync(secretPath, 'utf-8').trim();
      if (stored.length >= 32) {
        cachedSessionSecret = stored;
        return cachedSessionSecret;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    const dir = path.dirname(secretPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(secretPath, generated, { encoding: 'utf-8', mode: 0o600 });
    cachedSessionSecret = generated;
    return cachedSessionSecret;
  } catch {
    cachedSessionSecret = crypto.randomBytes(32).toString('hex');
    return cachedSessionSecret;
  }
}

const revokedTokenIds = new Set<string>();

const DEFAULT_SOURCES: StoredDatabaseSourceConfig[] = [
  {
    id: 'arboretum',
    name: 'Programa Arboretum',
    description:
      'Base prioritária configurável para receber os registros oficiais de espécies da Hiléia Baiana.',
    priority: 'primary',
    enabled: true,
    url: 'https://programaarboretum.eco.br',
  },
  {
    id: 'herbaria-br',
    name: 'Herbários Digitais do Brasil (Reflora / SpeciesLink)',
    description:
      'Consulta ampliada automática quando a espécie não é localizada na base conectada do Programa Arboretum.',
    priority: 'fallback',
    enabled: true,
    url: 'https://floradobrasil.jbrj.gov.br',
  },
];

export function getConfiguredOwnerEmail(): string {
  return (process.env.SEMENTIA_OWNER_EMAIL || DEFAULT_OWNER_EMAIL)
    .trim()
    .toLowerCase();
}

export function isOwnerEnvPasswordConfigured(): boolean {
  return Boolean(process.env.SEMENTIA_OWNER_PASSWORD?.trim());
}

function getIndexFilePath(rootDir: string): string {
  return path.resolve(rootDir, 'data', 'accounts_index.json');
}

function getAccountsDir(rootDir: string): string {
  return path.resolve(rootDir, 'data', 'accounts');
}

function resolveWorkspacePath(rootDir: string, accountId: string): string {
  if (!SAFE_ACCOUNT_ID_RE.test(accountId)) {
    throw new Error('Identificador de conta inválido.');
  }
  const baseDir = getAccountsDir(rootDir);
  if (!fs.existsSync(baseDir)) {
    fs.mkdirSync(baseDir, { recursive: true });
  }
  const resolved = path.resolve(baseDir, `${accountId}.json`);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Caminho de conta inválido.');
  }
  return resolved;
}

function loadIndex(rootDir: string): AccountsIndexState {
  const filePath = getIndexFilePath(rootDir);
  if (!fs.existsSync(filePath)) {
    return {
      ownerDisplayName: 'Dono do SementIA',
      ownerPasswordHash: null,
      ownerCreatedAt: undefined,
      users: [],
    };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AccountsIndexState>;
    return {
      ownerDisplayName:
        typeof parsed.ownerDisplayName === 'string' && parsed.ownerDisplayName.trim()
          ? parsed.ownerDisplayName.trim()
          : 'Dono do SementIA',
      ownerPasswordHash:
        typeof parsed.ownerPasswordHash === 'string' && parsed.ownerPasswordHash.includes(':')
          ? parsed.ownerPasswordHash
          : null,
      ownerCreatedAt:
        typeof parsed.ownerCreatedAt === 'string' && parsed.ownerCreatedAt.trim()
          ? parsed.ownerCreatedAt.trim()
          : undefined,
      users: Array.isArray(parsed.users) ? parsed.users : [],
    };
  } catch {
    return {
      ownerDisplayName: 'Dono do SementIA',
      ownerPasswordHash: null,
      ownerCreatedAt: undefined,
      users: [],
    };
  }
}

function saveIndex(rootDir: string, state: AccountsIndexState): void {
  const filePath = getIndexFilePath(rootDir);
  writeJsonFileAtomic(filePath, state);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function verifyPlainSecretTimingSafe(input: string, secret: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

function isOwnerLoginIdentifier(normalized: string): boolean {
  const ownerEmail = getConfiguredOwnerEmail();
  return (
    normalized === ownerEmail ||
    normalized === 'dono' ||
    normalized === 'owner'
  );
}

function isReservedUsername(normalized: string): boolean {
  return (
    isOwnerLoginIdentifier(normalized) ||
    normalized === 'admin' ||
    normalized === 'administrador' ||
    normalized === 'root' ||
    normalized === 'oficial'
  );
}

function validateSafeImageDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new Error('Imagem inválida.');
  }
  const trimmed = raw.trim();
  if (trimmed.length > MAX_IMAGE_DATA_URL_LENGTH) {
    throw new Error('A imagem excedeu o tamanho máximo permitido (2 MB).');
  }
  if (!SAFE_DATA_IMAGE_RE.test(trimmed)) {
    throw new Error('Formato de imagem inválido. Envie uma foto JPG, PNG ou WebP.');
  }
  return trimmed;
}

function sanitizeShortText(value: unknown, fallback = '', maxLen = 200): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function sanitizeLongText(value: unknown, fallback = '', maxLen = 1500): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

export function isOwnerConfigured(rootDir: string): boolean {
  if (isOwnerEnvPasswordConfigured()) return true;
  const index = loadIndex(rootDir);
  return Boolean(index.ownerPasswordHash);
}

export function createSessionToken(account: PublicAccountInfo): string {
  const now = Date.now();
  const payload: SessionPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    accountId: account.accountId,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(
  rootDir: string,
  token: string | undefined | null
): PublicAccountInfo | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret(rootDir))
    .update(encodedPayload)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf-8')
    ) as SessionPayload;

    if (!parsed || !parsed.jti || !parsed.accountId || !parsed.exp) return null;
    if (Date.now() > parsed.exp) return null;
    if (revokedTokenIds.has(parsed.jti)) return null;
    if (!SAFE_ACCOUNT_ID_RE.test(parsed.accountId)) return null;

    if (parsed.role === 'owner' && parsed.accountId === 'owner_primary') {
      const index = loadIndex(rootDir);
      return {
        accountId: 'owner_primary',
        username: getConfiguredOwnerEmail(),
        displayName: index.ownerDisplayName,
        role: 'owner',
        createdAt: index.ownerCreatedAt,
      };
    }

    const index = loadIndex(rootDir);
    const user = index.users.find((u) => u.accountId === parsed.accountId);
    if (!user) return null;

    return {
      accountId: user.accountId,
      username: user.username,
      displayName: user.displayName,
      role: 'user',
      createdAt: user.createdAt,
    };
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string | undefined | null): void {
  if (!token || typeof token !== 'string') return;
  const [encodedPayload] = token.split('.');
  if (!encodedPayload) return;
  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf-8')
    ) as Partial<SessionPayload>;
    if (parsed?.jti) {
      revokedTokenIds.add(parsed.jti);
    }
  } catch {
    // Ignore malformed tokens on logout
  }
}

export function claimOwnerAccount(
  rootDir: string,
  password: string,
  displayName?: string
): { account: PublicAccountInfo; token: string } {
  if (isOwnerEnvPasswordConfigured()) {
    throw new Error(
      'A conta do dono já está protegida por SEMENTIA_OWNER_PASSWORD no servidor.'
    );
  }
  const index = loadIndex(rootDir);
  if (index.ownerPasswordHash) {
    throw new Error(
      'A senha da conta do dono já foi configurada. Faça login usando a aba Acesso do Dono.'
    );
  }
  const trimmedPassword = typeof password === 'string' ? password.trim() : '';
  if (trimmedPassword.length < 6) {
    throw new Error('A senha do dono deve ter pelo menos 6 caracteres.');
  }

  index.ownerPasswordHash = hashPassword(trimmedPassword);
  index.ownerDisplayName = sanitizeShortText(displayName, 'Dono do SementIA', 60);
  if (!index.ownerCreatedAt) {
    index.ownerCreatedAt = new Date().toISOString();
  }
  saveIndex(rootDir, index);

  // Ensure isolated workspace exists for owner
  getAccountWorkspace(rootDir, 'owner_primary');

  const account: PublicAccountInfo = {
    accountId: 'owner_primary',
    username: getConfiguredOwnerEmail(),
    displayName: index.ownerDisplayName,
    role: 'owner',
    createdAt: index.ownerCreatedAt,
  };
  return { account, token: createSessionToken(account) };
}

export function registerStandardAccount(
  rootDir: string,
  input: { username: string; displayName: string; password: string }
): { account: PublicAccountInfo; token: string } {
  const normalizedUsername = normalizeUsername(input.username || '');
  if (!/^[a-z0-9._@+-]{3,80}$/.test(normalizedUsername)) {
    throw new Error(
      'O e-mail ou nome de usuário deve ter entre 3 e 80 caracteres (letras, números, ponto, traço ou @).'
    );
  }
  if (isReservedUsername(normalizedUsername)) {
    throw new Error(
      'Este identificador é reservado à administração do SementIA. Escolha outro nome de usuário.'
    );
  }

  const trimmedPassword = typeof input.password === 'string' ? input.password.trim() : '';
  if (trimmedPassword.length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.');
  }

  const displayName = sanitizeShortText(input.displayName, normalizedUsername, 60);
  const index = loadIndex(rootDir);

  if (index.users.some((u) => u.username === normalizedUsername)) {
    throw new Error(
      'Já existe uma conta com este usuário. Entre na sua conta ou escolha outro nome.'
    );
  }

  const accountId = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const newUser: StoredUserAccount = {
    accountId,
    username: normalizedUsername,
    displayName,
    passwordHash: hashPassword(trimmedPassword),
    createdAt: new Date().toISOString(),
  };

  index.users.push(newUser);
  saveIndex(rootDir, index);

  // Initialize isolated empty workspace ("caixa individual") for this new user
  getAccountWorkspace(rootDir, accountId);

  const account: PublicAccountInfo = {
    accountId: newUser.accountId,
    username: newUser.username,
    displayName: newUser.displayName,
    role: 'user',
    createdAt: newUser.createdAt,
  };
  return { account, token: createSessionToken(account) };
}

export function authenticateAccount(
  rootDir: string,
  input: { username: string; password: string }
): { account: PublicAccountInfo; token: string } {
  const normalized = normalizeUsername(input.username || '');
  const password = typeof input.password === 'string' ? input.password.trim() : '';

  if (!normalized || !password) {
    throw new Error('Informe o usuário e a senha para entrar.');
  }

  const index = loadIndex(rootDir);

  // 1. Check Owner login
  if (isOwnerLoginIdentifier(normalized)) {
    const envPass = process.env.SEMENTIA_OWNER_PASSWORD?.trim();
    if (envPass) {
      if (!verifyPlainSecretTimingSafe(password, envPass)) {
        throw new Error('Credenciais inválidas para a conta do dono.');
      }
    } else if (index.ownerPasswordHash) {
      if (!verifyPasswordHash(password, index.ownerPasswordHash)) {
        throw new Error('Credenciais inválidas para a conta do dono.');
      }
    } else {
      throw new Error(
        'A conta do dono ainda não teve a senha definida. Use "Configurar senha do Dono" na aba Acesso do Dono.'
      );
    }

    if (!index.ownerCreatedAt) {
      index.ownerCreatedAt = new Date().toISOString();
      saveIndex(rootDir, index);
    }

    getAccountWorkspace(rootDir, 'owner_primary');
    const account: PublicAccountInfo = {
      accountId: 'owner_primary',
      username: getConfiguredOwnerEmail(),
      displayName: index.ownerDisplayName,
      role: 'owner',
      createdAt: index.ownerCreatedAt,
    };
    return { account, token: createSessionToken(account) };
  }

  // 2. Check standard user account
  const user = index.users.find((u) => u.username === normalized);
  if (!user || !verifyPasswordHash(password, user.passwordHash)) {
    throw new Error('Usuário ou senha incorretos.');
  }

  getAccountWorkspace(rootDir, user.accountId);
  const account: PublicAccountInfo = {
    accountId: user.accountId,
    username: user.username,
    displayName: user.displayName,
    role: 'user',
    createdAt: user.createdAt,
  };
  return { account, token: createSessionToken(account) };
}

// === ISOLATED ACCOUNT WORKSPACE ("CAIXA INDIVIDUAL") ===

function createDefaultWorkspace(accountId: string): AccountWorkspace {
  return {
    accountId,
    personalSpecies: [],
    gallery: [],
    arboretumWhatsApp: DEFAULT_WHATSAPP,
    databaseSources: DEFAULT_SOURCES.map((s) => ({ ...s })),
  };
}

export function getAccountWorkspace(
  rootDir: string,
  accountId: string
): AccountWorkspace {
  const filePath = resolveWorkspacePath(rootDir, accountId);
  if (!fs.existsSync(filePath)) {
    const fresh = createDefaultWorkspace(accountId);
    writeJsonFileAtomic(filePath, fresh);
    return fresh;
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<AccountWorkspace>;
    const savedWa =
      typeof parsed.arboretumWhatsApp === 'string'
        ? parsed.arboretumWhatsApp.replace(/\D/g, '')
        : '';
    return {
      accountId,
      personalSpecies: Array.isArray(parsed.personalSpecies)
        ? parsed.personalSpecies
        : [],
      gallery: Array.isArray(parsed.gallery) ? parsed.gallery : [],
      arboretumWhatsApp:
        !savedWa || savedWa === '5573999000000' ? DEFAULT_WHATSAPP : savedWa,
      databaseSources:
        Array.isArray(parsed.databaseSources) && parsed.databaseSources.length > 0
          ? parsed.databaseSources
          : DEFAULT_SOURCES.map((s) => ({ ...s })),
    };
  } catch {
    return createDefaultWorkspace(accountId);
  }
}

function saveAccountWorkspace(rootDir: string, workspace: AccountWorkspace): void {
  const filePath = resolveWorkspacePath(rootDir, workspace.accountId);
  writeJsonFileAtomic(filePath, workspace);
}

export function addPersonalSpecies(
  rootDir: string,
  accountId: string,
  payload: PersonalSpeciesPayload
): PersonalSpeciesRecord {
  const scientificName = sanitizeShortText(payload.scientificName, '', 160);
  const popularName = sanitizeShortText(payload.popularName, '', 160);

  if (!scientificName || !popularName) {
    throw new Error('Nome científico e nome popular são obrigatórios.');
  }

  const workspace = getAccountWorkspace(rootDir, accountId);
  const now = new Date().toISOString();
  const genus =
    sanitizeShortText(payload.genus, '', 80) || scientificName.split(/\s+/)[0] || '';
  const origin = sanitizeShortText(payload.origin, 'Não informada', 200);
  const environment = sanitizeShortText(payload.environment, 'Não informado', 250);
  const seeds = sanitizeLongText(payload.seeds, 'Não informado', 800);

  const plates: PersonalPlateRecord[] = [];
  if (payload.imageBase64) {
    const safeUrl = validateSafeImageDataUrl(payload.imageBase64);
    const part = sanitizeShortText(payload.imagePart, 'Semente', 80);
    plates.push({
      id: `pl_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      part,
      caption: sanitizeShortText(
        payload.imageCaption,
        `${part} — ${scientificName}`,
        180
      ),
      url: safeUrl,
      addedAt: now,
    });
  }

  const record: PersonalSpeciesRecord = {
    id: `ps_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    scientificName,
    popularName,
    family: sanitizeShortText(payload.family, 'Fabaceae', 100),
    genus,
    plantType: sanitizeShortText(payload.plantType, 'Árvore / Planta nativa', 120),
    origin,
    environment,
    reproduction: sanitizeShortText(payload.reproduction, 'Por sementes', 160),
    height: sanitizeShortText(payload.height, 'Não informado', 120),
    leaves: sanitizeLongText(payload.leaves, 'Não informado', 600),
    flowers: sanitizeLongText(payload.flowers, 'Não informado', 600),
    flowering: sanitizeShortText(payload.flowering, 'Não informado', 180),
    fruits: sanitizeLongText(payload.fruits, 'Não informado', 600),
    seeds,
    bark: sanitizeLongText(payload.bark, 'Não informado', 600),
    notes: sanitizeLongText(payload.notes, '', 1000),
    seedTable: {
      origin: sanitizeShortText(payload.seedTable?.origin, origin, 200),
      environment: sanitizeShortText(payload.seedTable?.environment, environment, 250),
      shapeContour: sanitizeShortText(payload.seedTable?.shapeContour, seeds, 300),
      proportion: sanitizeShortText(
        payload.seedTable?.proportion,
        'Registro pessoal',
        200
      ),
      thicknessAngle: sanitizeShortText(
        payload.seedTable?.thicknessAngle,
        'Registro pessoal',
        200
      ),
      color: sanitizeShortText(payload.seedTable?.color, 'Não informada', 200),
      glossTexture: sanitizeShortText(
        payload.seedTable?.glossTexture,
        'Não informada',
        200
      ),
      associatedStructures: sanitizeShortText(
        payload.seedTable?.associatedStructures,
        'Não informada',
        250
      ),
    },
    plates,
    createdAt: now,
    updatedAt: now,
  };

  workspace.personalSpecies = [record, ...workspace.personalSpecies].slice(0, 200);
  saveAccountWorkspace(rootDir, workspace);
  return record;
}

export function updatePersonalSpecies(
  rootDir: string,
  accountId: string,
  speciesId: string,
  payload: Partial<PersonalSpeciesPayload>
): PersonalSpeciesRecord {
  const workspace = getAccountWorkspace(rootDir, accountId);
  const idx = workspace.personalSpecies.findIndex((s) => s.id === speciesId);
  if (idx === -1) {
    throw new Error('Espécie não encontrada no seu Banco de Dados Pessoal.');
  }

  const current = workspace.personalSpecies[idx];
  const scientificName = sanitizeShortText(
    payload.scientificName,
    current.scientificName,
    160
  );
  const popularName = sanitizeShortText(
    payload.popularName,
    current.popularName,
    160
  );
  const origin = sanitizeShortText(payload.origin, current.origin, 200);
  const environment = sanitizeShortText(payload.environment, current.environment, 250);
  const seeds = sanitizeLongText(payload.seeds, current.seeds, 800);

  const updated: PersonalSpeciesRecord = {
    ...current,
    scientificName,
    popularName,
    family: sanitizeShortText(payload.family, current.family, 100),
    genus:
      sanitizeShortText(payload.genus, '', 80) ||
      scientificName.split(/\s+/)[0] ||
      current.genus,
    plantType: sanitizeShortText(payload.plantType, current.plantType, 120),
    origin,
    environment,
    reproduction: sanitizeShortText(payload.reproduction, current.reproduction, 160),
    height: sanitizeShortText(payload.height, current.height, 120),
    leaves: sanitizeLongText(payload.leaves, current.leaves, 600),
    flowers: sanitizeLongText(payload.flowers, current.flowers, 600),
    flowering: sanitizeShortText(payload.flowering, current.flowering, 180),
    fruits: sanitizeLongText(payload.fruits, current.fruits, 600),
    seeds,
    bark: sanitizeLongText(payload.bark, current.bark, 600),
    notes:
      typeof payload.notes === 'string'
        ? payload.notes.trim().slice(0, 1000)
        : current.notes,
    seedTable: {
      origin: sanitizeShortText(payload.seedTable?.origin, origin, 200),
      environment: sanitizeShortText(payload.seedTable?.environment, environment, 250),
      shapeContour: sanitizeShortText(
        payload.seedTable?.shapeContour,
        payload.seeds ? seeds : current.seedTable.shapeContour,
        300
      ),
      proportion: sanitizeShortText(
        payload.seedTable?.proportion,
        current.seedTable.proportion,
        200
      ),
      thicknessAngle: sanitizeShortText(
        payload.seedTable?.thicknessAngle,
        current.seedTable.thicknessAngle,
        200
      ),
      color: sanitizeShortText(payload.seedTable?.color, current.seedTable.color, 200),
      glossTexture: sanitizeShortText(
        payload.seedTable?.glossTexture,
        current.seedTable.glossTexture,
        200
      ),
      associatedStructures: sanitizeShortText(
        payload.seedTable?.associatedStructures,
        current.seedTable.associatedStructures,
        250
      ),
    },
    updatedAt: new Date().toISOString(),
  };

  workspace.personalSpecies[idx] = updated;
  saveAccountWorkspace(rootDir, workspace);
  return updated;
}

export function deletePersonalSpecies(
  rootDir: string,
  accountId: string,
  speciesId: string
): boolean {
  const workspace = getAccountWorkspace(rootDir, accountId);
  const before = workspace.personalSpecies.length;
  workspace.personalSpecies = workspace.personalSpecies.filter((s) => s.id !== speciesId);
  if (workspace.personalSpecies.length === before) return false;
  saveAccountWorkspace(rootDir, workspace);
  return true;
}

export function addPersonalSpeciesPlate(
  rootDir: string,
  accountId: string,
  speciesId: string,
  input: { imageBase64: string; part?: string; caption?: string }
): PersonalPlateRecord {
  const workspace = getAccountWorkspace(rootDir, accountId);
  const species = workspace.personalSpecies.find((s) => s.id === speciesId);
  if (!species) {
    throw new Error('Espécie não encontrada no seu Banco de Dados Pessoal.');
  }
  const safeUrl = validateSafeImageDataUrl(input.imageBase64);
  const part = sanitizeShortText(input.part, 'Semente', 80);
  const plate: PersonalPlateRecord = {
    id: `pl_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    part,
    caption: sanitizeShortText(input.caption, `${part} — ${species.scientificName}`, 180),
    url: safeUrl,
    addedAt: new Date().toISOString(),
  };
  species.plates = [...species.plates, plate].slice(0, 30);
  species.updatedAt = new Date().toISOString();
  saveAccountWorkspace(rootDir, workspace);
  return plate;
}

export function deletePersonalSpeciesPlate(
  rootDir: string,
  accountId: string,
  speciesId: string,
  plateId: string
): boolean {
  const workspace = getAccountWorkspace(rootDir, accountId);
  const species = workspace.personalSpecies.find((s) => s.id === speciesId);
  if (!species) return false;
  const before = species.plates.length;
  species.plates = species.plates.filter((p) => p.id !== plateId && p.url !== plateId);
  if (species.plates.length === before) return false;
  species.updatedAt = new Date().toISOString();
  saveAccountWorkspace(rootDir, workspace);
  return true;
}

export function savePersonalGalleryEntry(
  rootDir: string,
  accountId: string,
  input: {
    species: Record<string, unknown>;
    capturedImage: string;
    materialType?: string;
  }
): StoredGalleryEntry {
  const safeImg = validateSafeImageDataUrl(input.capturedImage);
  const sciName =
    typeof input.species?.scientificName === 'string'
      ? input.species.scientificName.trim()
      : '';
  if (!sciName) {
    throw new Error('Espécie identificada inválida para salvar na Minha Galeria.');
  }

  const workspace = getAccountWorkspace(rootDir, accountId);
  const sciKey = sciName.toLowerCase();
  const withoutDuplicate = workspace.gallery.filter((entry) => {
    const existingSci =
      typeof entry.species?.scientificName === 'string'
        ? entry.species.scientificName.trim().toLowerCase()
        : '';
    return existingSci !== sciKey;
  });

  const newEntry: StoredGalleryEntry = {
    entryId: `gal_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    species: {
      ...input.species,
      images: [safeImg],
    },
    capturedImage: safeImg,
    sourceType: 'scanned',
    timestamp: new Date().toISOString(),
    materialType: sanitizeShortText(input.materialType, 'Semente', 80),
  };

  workspace.gallery = [newEntry, ...withoutDuplicate].slice(0, 40);
  saveAccountWorkspace(rootDir, workspace);
  return newEntry;
}

export function deletePersonalGalleryEntry(
  rootDir: string,
  accountId: string,
  entryId: string
): boolean {
  const workspace = getAccountWorkspace(rootDir, accountId);
  const before = workspace.gallery.length;
  workspace.gallery = workspace.gallery.filter((item) => item.entryId !== entryId);
  if (workspace.gallery.length === before) return false;
  saveAccountWorkspace(rootDir, workspace);
  return true;
}

export function updatePersonalSettings(
  rootDir: string,
  accountId: string,
  input: {
    arboretumWhatsApp?: string;
    databaseSources?: StoredDatabaseSourceConfig[];
  }
): AccountWorkspace {
  const workspace = getAccountWorkspace(rootDir, accountId);
  if (typeof input.arboretumWhatsApp === 'string') {
    const cleaned = input.arboretumWhatsApp.replace(/\D/g, '');
    if (cleaned.length >= 10 && cleaned.length <= 15) {
      workspace.arboretumWhatsApp = cleaned;
    }
  }
  if (Array.isArray(input.databaseSources) && input.databaseSources.length > 0) {
    workspace.databaseSources = input.databaseSources.slice(0, 20).map((src) => ({
      id: sanitizeShortText(src.id, `src_${Date.now()}`, 60),
      name: sanitizeShortText(src.name, 'Base personalizada', 120),
      description: sanitizeShortText(src.description, '', 300),
      priority:
        src.priority === 'primary' || src.priority === 'fallback'
          ? src.priority
          : 'custom',
      enabled: Boolean(src.enabled),
      url: typeof src.url === 'string' && /^https?:\/\//i.test(src.url) ? src.url.slice(0, 240) : undefined,
    }));
  }
  saveAccountWorkspace(rootDir, workspace);
  return workspace;
}
