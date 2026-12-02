import type {
  ActiveTab,
  AuthAccountInfo,
  FabaceaeLiveRecord,
  InfoTopic,
  JabotSessionInfo,
  JabotSpecimenRecord,
  RegisteredAccountMetadata,
  SpeciesRecord,
  VerificationFailureReport,
} from '../types/species';

const FIXED_SESSION_KEY = 'sementia_fixed_device_session_v1';
const REGISTERED_ACCOUNTS_KEY = 'sementia_registered_accounts_v1';
const NAV_STATE_PREFIX = 'sementia_nav_state_v1:';
const SCAN_STATE_PREFIX = 'sementia_scan_state_v1:';
const DB_NAV_PREFIX = 'sementia_db_nav_v1:';

export interface StoredDeviceSession {
  token: string;
  account: AuthAccountInfo;
  savedAt: number;
}

export interface PersistedSpeciesSelection {
  species: SpeciesRecord;
  capturedImage?: string;
  singleImageOnly?: boolean;
}

export interface PersistedAppNavigation {
  activeTab: ActiveTab;
  selectedTopicId: InfoTopic['id'] | null;
  selectedSpecies: PersistedSpeciesSelection | null;
  showDbModal: boolean;
  scrollY?: number;
  updatedAt: number;
}

export interface PersistedScanState {
  capturedImage: string | null;
  verificationReport: VerificationFailureReport | null;
  externalPanelOpen: boolean;
  selectedStructure: 'Semente' | 'Folha' | 'Flor' | 'Fruto / Vagem' | 'Casca / Ramo';
  jabotSession: JabotSessionInfo | null;
  jabotGenus: string;
  jabotSpecies: string;
  jabotCaptchaCode: string;
  jabotWithImageOnly: boolean;
  jabotResults: JabotSpecimenRecord[];
  jabotQueriedOnce: boolean;
  jabotRefloraRecord: FabaceaeLiveRecord | null;
  fabaceaeQuery: string;
  customFabaceaeResult: {
    searched: string;
    record: FabaceaeLiveRecord | null;
  } | null;
  photoGuideOpen: boolean;
  updatedAt: number;
}

export interface PersistedDatabaseNav {
  selectedOfficialId: string;
  searchQuery: string;
  showTrustedModal: boolean;
  showAddPlateModal: boolean;
  platePart: string;
  plateCaption: string;
  updatedAt: number;
}

function safeGetStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): boolean {
  const storage = safeGetStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function safeReadJson<T>(key: string): T | null {
  const storage = safeGetStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeRemoveKey(key: string): void {
  const storage = safeGetStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

// === 1. FIXED DEVICE SESSION (PERSISTS ACROSS RELOADS & APP SWITCHES) ===

export function loadFixedDeviceSession(): StoredDeviceSession | null {
  const parsed = safeReadJson<Partial<StoredDeviceSession>>(FIXED_SESSION_KEY);
  if (
    !parsed ||
    typeof parsed.token !== 'string' ||
    !parsed.token.trim() ||
    !parsed.account ||
    typeof parsed.account.accountId !== 'string' ||
    typeof parsed.account.username !== 'string' ||
    typeof parsed.account.displayName !== 'string' ||
    (parsed.account.role !== 'owner' && parsed.account.role !== 'user')
  ) {
    return null;
  }
  return {
    token: parsed.token,
    account: {
      accountId: parsed.account.accountId,
      username: parsed.account.username,
      displayName: parsed.account.displayName,
      role: parsed.account.role,
      createdAt:
        typeof parsed.account.createdAt === 'string' && parsed.account.createdAt.trim()
          ? parsed.account.createdAt.trim()
          : undefined,
    },
    savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
  };
}

export function saveFixedDeviceSession(account: AuthAccountInfo, token: string): void {
  safeWriteJson(FIXED_SESSION_KEY, {
    token,
    account: {
      accountId: account.accountId,
      username: account.username,
      displayName: account.displayName,
      role: account.role,
      createdAt: account.createdAt,
    },
    savedAt: Date.now(),
  } satisfies StoredDeviceSession);
}

export function clearFixedDeviceSession(): void {
  safeRemoveKey(FIXED_SESSION_KEY);
}

// === 1B. REGISTERED ACCOUNTS LIGHTWEIGHT METADATA (NO PASSWORDS, NO HEAVY IMAGES) ===

function normalizeRegisteredMetadata(
  item: Partial<AuthAccountInfo> | Partial<RegisteredAccountMetadata> | null | undefined,
  fallbackIso?: string
): RegisteredAccountMetadata | null {
  if (
    !item ||
    typeof item.accountId !== 'string' ||
    !item.accountId.trim() ||
    typeof item.username !== 'string' ||
    !item.username.trim() ||
    typeof item.displayName !== 'string' ||
    !item.displayName.trim() ||
    (item.role !== 'owner' && item.role !== 'user')
  ) {
    return null;
  }

  const rawDate =
    typeof item.createdAt === 'string' && item.createdAt.trim()
      ? item.createdAt.trim()
      : fallbackIso || new Date().toISOString();

  return {
    accountId: item.accountId.trim(),
    username: item.username.trim(),
    displayName: item.displayName.trim(),
    role: item.role,
    createdAt: rawDate,
  };
}

export function loadRegisteredAccounts(): RegisteredAccountMetadata[] {
  const parsed = safeReadJson<unknown>(REGISTERED_ACCOUNTS_KEY);
  if (!Array.isArray(parsed)) return [];
  const result: RegisteredAccountMetadata[] = [];
  const seen = new Set<string>();

  for (const raw of parsed) {
    const normalized = normalizeRegisteredMetadata(
      raw as Partial<RegisteredAccountMetadata>
    );
    if (!normalized) continue;
    const dedupKey = `${normalized.accountId}|${normalized.username.toLowerCase()}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    result.push(normalized);
  }

  return result;
}

export function mergeRegisteredAccounts(
  incoming: Array<Partial<AuthAccountInfo> | Partial<RegisteredAccountMetadata>>,
  fallbackIso?: string
): RegisteredAccountMetadata[] {
  const existing = loadRegisteredAccounts();
  const byId = new Map<string, RegisteredAccountMetadata>();
  const idByUsername = new Map<string, string>();

  for (const acc of existing) {
    byId.set(acc.accountId, acc);
    idByUsername.set(acc.username.toLowerCase(), acc.accountId);
  }

  let changed = false;

  for (const raw of incoming) {
    const existingId =
      raw && typeof raw.accountId === 'string' && byId.has(raw.accountId.trim())
        ? raw.accountId.trim()
        : raw && typeof raw.username === 'string'
          ? idByUsername.get(raw.username.trim().toLowerCase())
          : undefined;
    const prev = existingId ? byId.get(existingId) : undefined;
    const normalized = normalizeRegisteredMetadata(raw, prev?.createdAt || fallbackIso);
    if (!normalized) continue;

    // Preserve original creation date when incoming payload lacks one
    const resolvedCreatedAt =
      typeof raw?.createdAt === 'string' && raw.createdAt.trim()
        ? raw.createdAt.trim()
        : prev?.createdAt || normalized.createdAt;

    const merged: RegisteredAccountMetadata = {
      accountId: normalized.accountId,
      username: normalized.username,
      displayName: normalized.displayName,
      role: normalized.role,
      createdAt: resolvedCreatedAt,
    };

    if (
      !prev ||
      prev.accountId !== merged.accountId ||
      prev.username !== merged.username ||
      prev.displayName !== merged.displayName ||
      prev.role !== merged.role ||
      prev.createdAt !== merged.createdAt
    ) {
      if (prev && prev.accountId !== merged.accountId) {
        byId.delete(prev.accountId);
      }
      byId.set(merged.accountId, merged);
      idByUsername.set(merged.username.toLowerCase(), merged.accountId);
      changed = true;
    }
  }

  const list = Array.from(byId.values()).sort((a, b) => {
    if (a.role === 'owner' && b.role !== 'owner') return -1;
    if (b.role === 'owner' && a.role !== 'owner') return 1;
    return b.createdAt.localeCompare(a.createdAt);
  });

  if (changed && list.length > 0) {
    safeWriteJson(REGISTERED_ACCOUNTS_KEY, list);
  }

  return list;
}

export function upsertRegisteredAccount(
  account: AuthAccountInfo,
  fallbackIso?: string
): RegisteredAccountMetadata[] {
  return mergeRegisteredAccounts([account], fallbackIso);
}

// === 2. PER-ACCOUNT APP NAVIGATION STATE ===

const VALID_TABS = new Set<ActiveTab>(['home', 'scan', 'database', 'gallery', 'users']);
const VALID_TOPIC_IDS = new Set<InfoTopic['id']>([
  'arboretum',
  'magicbots',
  'fll',
  'hileia',
]);

export function loadAppNavigation(accountId: string): PersistedAppNavigation | null {
  if (!accountId) return null;
  const parsed = safeReadJson<Partial<PersistedAppNavigation>>(
    `${NAV_STATE_PREFIX}${accountId}`
  );
  if (!parsed) return null;
  const activeTab: ActiveTab =
    parsed.activeTab && VALID_TABS.has(parsed.activeTab) ? parsed.activeTab : 'home';
  const selectedTopicId: InfoTopic['id'] | null =
    parsed.selectedTopicId && VALID_TOPIC_IDS.has(parsed.selectedTopicId)
      ? parsed.selectedTopicId
      : null;
  const selectedSpecies: PersistedSpeciesSelection | null =
    parsed.selectedSpecies &&
    parsed.selectedSpecies.species &&
    typeof parsed.selectedSpecies.species.id === 'string' &&
    typeof parsed.selectedSpecies.species.scientificName === 'string'
      ? parsed.selectedSpecies
      : null;

  return {
    activeTab,
    selectedTopicId,
    selectedSpecies,
    showDbModal: Boolean(parsed.showDbModal),
    scrollY: typeof parsed.scrollY === 'number' && parsed.scrollY >= 0 ? parsed.scrollY : 0,
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
  };
}

export function saveAppNavigation(
  accountId: string,
  nav: Omit<PersistedAppNavigation, 'updatedAt'>
): void {
  if (!accountId) return;
  const key = `${NAV_STATE_PREFIX}${accountId}`;
  const fullPayload: PersistedAppNavigation = {
    ...nav,
    updatedAt: Date.now(),
  };
  if (safeWriteJson(key, fullPayload)) return;

  // Fallback if capturedImage data URL exceeds localStorage quota
  if (fullPayload.selectedSpecies) {
    const compactSpecies: SpeciesRecord = {
      ...fullPayload.selectedSpecies.species,
      images: fullPayload.selectedSpecies.species.images.filter(
        (img) => !img.startsWith('data:')
      ),
    };
    safeWriteJson(key, {
      ...fullPayload,
      selectedSpecies: {
        ...fullPayload.selectedSpecies,
        species: compactSpecies,
        capturedImage: undefined,
      },
    } satisfies PersistedAppNavigation);
  }
}

// === 3. PER-ACCOUNT SCAN & AUTHORIZED PORTALS SEARCH PROGRESS ===

const VALID_STRUCTURES = new Set<PersistedScanState['selectedStructure']>([
  'Semente',
  'Folha',
  'Flor',
  'Fruto / Vagem',
  'Casca / Ramo',
]);

export function loadScanState(accountId: string): PersistedScanState | null {
  if (!accountId) return null;
  const parsed = safeReadJson<Partial<PersistedScanState>>(
    `${SCAN_STATE_PREFIX}${accountId}`
  );
  if (!parsed) return null;

  return {
    capturedImage: typeof parsed.capturedImage === 'string' ? parsed.capturedImage : null,
    verificationReport:
      parsed.verificationReport &&
      typeof parsed.verificationReport.verificationResult === 'string'
        ? parsed.verificationReport
        : null,
    externalPanelOpen: Boolean(parsed.externalPanelOpen),
    selectedStructure:
      parsed.selectedStructure && VALID_STRUCTURES.has(parsed.selectedStructure)
        ? parsed.selectedStructure
        : 'Semente',
    jabotSession:
      parsed.jabotSession &&
      typeof parsed.jabotSession.sessionId === 'string' &&
      typeof parsed.jabotSession.captchaDataUrl === 'string'
        ? parsed.jabotSession
        : null,
    jabotGenus: typeof parsed.jabotGenus === 'string' ? parsed.jabotGenus : '',
    jabotSpecies: typeof parsed.jabotSpecies === 'string' ? parsed.jabotSpecies : '',
    jabotCaptchaCode:
      typeof parsed.jabotCaptchaCode === 'string' ? parsed.jabotCaptchaCode : '',
    jabotWithImageOnly:
      typeof parsed.jabotWithImageOnly === 'boolean' ? parsed.jabotWithImageOnly : true,
    jabotResults: Array.isArray(parsed.jabotResults) ? parsed.jabotResults : [],
    jabotQueriedOnce: Boolean(parsed.jabotQueriedOnce),
    jabotRefloraRecord: parsed.jabotRefloraRecord || null,
    fabaceaeQuery: typeof parsed.fabaceaeQuery === 'string' ? parsed.fabaceaeQuery : '',
    customFabaceaeResult:
      parsed.customFabaceaeResult &&
      typeof parsed.customFabaceaeResult.searched === 'string'
        ? parsed.customFabaceaeResult
        : null,
    photoGuideOpen:
      typeof parsed.photoGuideOpen === 'boolean' ? parsed.photoGuideOpen : true,
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
  };
}

export function saveScanState(
  accountId: string,
  state: Omit<PersistedScanState, 'updatedAt'>
): void {
  if (!accountId) return;
  const key = `${SCAN_STATE_PREFIX}${accountId}`;
  const fullPayload: PersistedScanState = {
    ...state,
    updatedAt: Date.now(),
  };
  if (safeWriteJson(key, fullPayload)) return;

  // Fallback if capturedImage is too large for mobile browser storage quota:
  // still preserve the verification report, external portals panel, inputs & results.
  safeWriteJson(key, {
    ...fullPayload,
    capturedImage: null,
  } satisfies PersistedScanState);
}

export function clearScanState(accountId: string): void {
  if (!accountId) return;
  safeRemoveKey(`${SCAN_STATE_PREFIX}${accountId}`);
}

// === 4. PER-ACCOUNT DATABASE VIEW NAVIGATION STATE ===

export function loadDatabaseNav(accountId: string): PersistedDatabaseNav | null {
  if (!accountId) return null;
  const parsed = safeReadJson<Partial<PersistedDatabaseNav>>(
    `${DB_NAV_PREFIX}${accountId}`
  );
  if (!parsed) return null;
  return {
    selectedOfficialId:
      typeof parsed.selectedOfficialId === 'string' ? parsed.selectedOfficialId : '',
    searchQuery: typeof parsed.searchQuery === 'string' ? parsed.searchQuery : '',
    showTrustedModal: Boolean(parsed.showTrustedModal),
    showAddPlateModal: Boolean(parsed.showAddPlateModal),
    platePart: typeof parsed.platePart === 'string' ? parsed.platePart : 'Semente',
    plateCaption: typeof parsed.plateCaption === 'string' ? parsed.plateCaption : '',
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
  };
}

export function saveDatabaseNav(
  accountId: string,
  state: Omit<PersistedDatabaseNav, 'updatedAt'>
): void {
  if (!accountId) return;
  safeWriteJson(`${DB_NAV_PREFIX}${accountId}`, {
    ...state,
    updatedAt: Date.now(),
  } satisfies PersistedDatabaseNav);
}
