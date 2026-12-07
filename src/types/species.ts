export interface SeedCharacteristicsTable {
  origin: string;
  environment: string;
  shapeContour: string;
  proportion: string;
  thicknessAngle: string;
  color: string;
  glossTexture: string;
  associatedStructures: string;
}

export interface SpeciesRecord {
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
  summary?: string;
  images: string[];
  databaseSource: string;
  foundInArboretum: boolean;
  expandedToHerbaria: boolean;
  materialType?: string;
  isCustom?: boolean;
  verificationResult?: string;
  catalogStatus?: 'Catalogado' | 'Não catalogado';
  analyzedPart?: string;
  confidence?: string;
  imageQuality?: string;
  morphologicalJustification?: string;
  differentialComparison?: string;
  pdfEvidence?: string;
  limitations?: string;
  seedTable?: SeedCharacteristicsTable;
}

export interface GalleryEntry {
  entryId: string;
  species: SpeciesRecord;
  capturedImage?: string;
  sourceType: 'scanned' | 'searched';
  timestamp: string;
  materialType?: string;
}

export interface DatabaseSourceConfig {
  id: string;
  name: string;
  description: string;
  priority: 'primary' | 'fallback' | 'custom';
  enabled: boolean;
  speciesCount?: number;
  url?: string;
}

export interface InfoTopic {
  id: 'arboretum' | 'fll' | 'magicbots' | 'hileia';
  title: string;
  shortSubtitle: string;
  eyebrow: string;
  bodyParagraphs: string[];
  highlights: { label: string; value: string }[];
  heroImage?: string;
}

export interface FabaceaeFallbackPortal {
  name: string;
  url: string;
  filterFamily: string;
  requiresCaptcha: boolean;
  captchaField?: string;
  statusNote: string;
  stepByStep: string;
}

export interface FabaceaeLiveRecord {
  scientificName: string;
  popularNames: string[];
  family: string;
  origin: string;
  environment: string;
  lifeForm?: string;
  referenceUrl: string;
  sourceName: string;
}

export interface JabotSpecimenRecord {
  tombo: string;
  barcode: string;
  scientificName: string;
  family: string;
  determiner: string;
  locality: string;
  observations: string;
  collector: string;
  imageUrl?: string;
  viewerUrl?: string;
  fichaUrl?: string;
  refloraUrl?: string;
  herbarioUrl?: string;
}

export interface JabotSessionInfo {
  sessionId: string;
  captchaDataUrl: string;
  genera: string[];
}

export interface PortalSpecimenEvidence {
  scientificName: string;
  institution: string;
  collectionCode: string;
  catalogNumber: string;
  stateProvince?: string;
  occurrenceRemarks?: string;
  imageUrl?: string;
  portalSource: string;
}

export interface PortalMatchedHypothesis {
  scientificName: string;
  popularName?: string;
  similarityLevel: string;
  portalSource: string;
  whyItMatches: string;
  differencesOrCaveats?: string;
  originAndDomains: string;
  morphologicalNotes?: string;
  specimenVoucher?: string;
  specimenImageUrl?: string;
  referenceUrl?: string;
}

export interface PortalComparisonResult {
  performed: boolean;
  hasVisualMatch: boolean;
  comparedStructure: string;
  consultedPortals: string[];
  summary: string;
  matchedHypotheses: PortalMatchedHypothesis[];
  branchPhotoGuidance: string;
}

export interface FabaceaeFallbackInfo {
  triggered: boolean;
  candidateSpecies?: string;
  analyzedStructures: string;
  procedureSummary: string;
  captchaNotice: string;
  portals: FabaceaeFallbackPortal[];
  liveRecords?: FabaceaeLiveRecord[];
  herbariumSpecimens?: PortalSpecimenEvidence[];
  portalComparison?: PortalComparisonResult;
}

export interface CandidateSpeciesComparison {
  scientificName: string;
  popularName?: string;
  similarityReason: string;
  keyDifferences: string;
}

export interface VerificationFailureReport {
  requestId?: string;
  userId?: string;
  verificationResult: string;
  catalogStatus: 'Não catalogado';
  analyzedPart: string;
  apparentState?: string;
  confidence: string;
  imageQuality?: string;
  morphologicalJustification?: string;
  differentialComparison?: string;
  candidateComparisons?: CandidateSpeciesComparison[];
  pdfEvidence: string;
  limitations: string;
  seedTable?: SeedCharacteristicsTable;
  fabaceaeFallback?: FabaceaeFallbackInfo;
}

export interface IdentifyApiResponse {
  requestId?: string;
  userId?: string;
  retryable?: boolean;
  isMatchedSeed: boolean;
  isPlantMaterial: boolean;
  notPlantReason?: string;
  verificationResult: string;
  catalogStatus: 'Catalogado' | 'Não catalogado';
  analyzedPart: string;
  apparentState?: string;
  confidence: string;
  imageQuality?: string;
  morphologicalJustification?: string;
  differentialComparison?: string;
  candidateComparisons?: CandidateSpeciesComparison[];
  pdfEvidence: string;
  limitations: string;
  seedTable?: SeedCharacteristicsTable;
  fabaceaeFallback?: FabaceaeFallbackInfo;
  referenceImages?: string[];
  foundInArboretum: boolean;
  expandedToHerbaria: boolean;
  matchedCatalogId?: string;
  databaseSource: string;
  materialType: string;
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
  summary?: string;
  error?: string;
}

export interface DatabasePlateItem {
  part: string;
  caption: string;
  url: string;
  sendToVision?: boolean;
}

export interface DatabaseSpeciesItem {
  id: string;
  pdfFile: string;
  additionalPdfFiles?: string[];
  scientificName: string;
  searchAliases?: string[];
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
  seedTable: SeedCharacteristicsTable;
  differentialDiagnosis: string;
  authorizedSources: string[];
  plates: DatabasePlateItem[];
  isBuiltIn?: boolean;
  isOfficial?: boolean;
}

export type AccountRole = 'owner' | 'user';

export interface AuthAccountInfo {
  accountId: string;
  username: string;
  displayName: string;
  role: AccountRole;
  createdAt?: string;
}

export interface AuthStatusResponse {
  authenticated: boolean;
  account: AuthAccountInfo | null;
  ownerEmail: string;
  ownerConfigured: boolean;
  ownerManagedByEnv: boolean;
}

export interface PersonalPlateItem {
  id: string;
  part: string;
  caption: string;
  url: string;
  addedAt: string;
}

export interface PersonalSpeciesItem {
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
  plates: PersonalPlateItem[];
  createdAt: string;
  updatedAt: string;
}

export interface AccountWorkspaceData {
  account: AuthAccountInfo;
  personalSpecies: PersonalSpeciesItem[];
  gallery: GalleryEntry[];
  arboretumWhatsApp: string;
  databaseSources: DatabaseSourceConfig[];
}

export type ActiveTab = 'home' | 'scan' | 'database' | 'gallery';
