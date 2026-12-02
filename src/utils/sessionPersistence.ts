import type {
  ActiveTab,
  AuthAccountInfo,
  FabaceaeLiveRecord,
  InfoTopic,
  JabotSessionInfo,
  JabotSpecimenRecord,
  SpeciesRecord,
  VerificationFailureReport,
} from '../types/species';

export const ACTIVE_SESSION_STORAGE_KEY = 'sementia_active_session';
const LEGACY_FIXED_SESSION_KEY = 'sementia_fixed_device_session_v1';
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

/**
 * Guarantees critical lightweight metadata (sementia_all_accounts & sementia_active_session)
 * is saved even if localStorage is close to quota due to cached base64 scan photos.
 */
function safeWriteCriticalJson(key: string, value: unknown): boolean {
  if (safeWriteJson(key, value)) return true;
  const storage = safeGetStorage();
  if (!storage) return false;

  try {
    const serialized = JSON.stringify(value);
    // Free disposable heavy base64 image caches only — never touch accounts or active session
    for (let i = storage.length - 1; i >= 0; i--) {
      const candidateKey = storage.key(i);
      if (!candidateKey) continue;
      if (
        candidateKey.startsWith(SCAN_STATE_PREFIX) ||
        candidateKey === 'sementia_gallery_v1'
      ) {
        storage.removeItem(candidateKey);
      } else if (candidateKey.startsWith(NAV_STATE_PREFIX)) {
        try {
          const nav = JSON.parse(storage.getItem(candidateKey) || '{}') as Partial<PersistedAppNavigation>;
          if (nav?.selectedSpecies?.capturedImage) {
            nav.selectedSpecies.capturedImage = undefined;
            storage.setItem(candidateKey, JSON.stringify(nav));
          }
        } catch {
          storage.removeItem(candidateKey);
        }
      }
    }
    storage.setItem(key, serialized);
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

// === 1. FIXED DEVICE SESSION (sementia_active_session — PERSISTS UNTIL "TROCAR DE CONTA") ===

function parseStoredSession(
  parsed: Partial<StoredDeviceSession> | null
): StoredDeviceSession | null {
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

export function loadFixedDeviceSession(): StoredDeviceSession | null {
  const active = parseStoredSession(
    safeReadJson<Partial<StoredDeviceSession>>(ACTIVE_SESSION_STORAGE_KEY)
  );
  if (active) return active;

  // Seamless migration from legacy fixed session key so active login is never lost
  const legacy = parseStoredSession(
    safeReadJson<Partial<StoredDeviceSession>>(LEGACY_FIXED_SESSION_KEY)
  );
  if (legacy) {
    safeWriteCriticalJson(ACTIVE_SESSION_STORAGE_KEY, legacy);
    return legacy;
  }
  return null;
}

export function saveFixedDeviceSession(account: AuthAccountInfo, token: string): void {
  const payload: StoredDeviceSession = {
    token,
    account: {
      accountId: account.accountId,
      username: account.username,
      displayName: account.displayName,
      role: account.role,
      createdAt: account.createdAt,
    },
    savedAt: Date.now(),
  };
  safeWriteCriticalJson(ACTIVE_SESSION_STORAGE_KEY, payload);
}

export function clearFixedDeviceSession(): void {
  safeRemoveKey(ACTIVE_SESSION_STORAGE_KEY);
  safeRemoveKey(LEGACY_FIXED_SESSION_KEY);
}

// === 2. PER-ACCOUNT APP NAVIGATION STATE ===

const VALID_TABS = new Set<ActiveTab>(['home', 'scan', 'database', 'gallery']);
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
