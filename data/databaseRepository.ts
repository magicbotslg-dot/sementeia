import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  REFERENCE_SPECIES_PROFILES,
  type ReferencePlate,
  type ReferenceSpeciesProfile,
  type SeedCharacteristicsTable,
} from './speciesReferenceProfiles.ts';

interface StoredAddedPlate extends ReferencePlate {
  sourceUrl?: string;
  contentHash?: string;
}

interface PersistedDatabaseState {
  removedSpeciesIds: string[];
  removedPlateUrlsBySpecies: Record<string, string[]>;
  addedPlatesBySpecies: Record<string, StoredAddedPlate[]>;
  editedSpeciesOverrides: Record<string, Partial<ReferenceSpeciesProfile>>;
  customSpecies: ReferenceSpeciesProfile[];
}

const DEFAULT_STATE: PersistedDatabaseState = {
  removedSpeciesIds: [],
  removedPlateUrlsBySpecies: {},
  addedPlatesBySpecies: {},
  editedSpeciesOverrides: {},
  customSpecies: [],
};

const AUTHORIZED_PORTALS = [
  'https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO',
  'https://specieslink.net/search/',
  'https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do',
];

function getStateFilePath(rootDir: string): string {
  return path.resolve(rootDir, 'data', 'database_state.json');
}

function loadState(rootDir: string): PersistedDatabaseState {
  const filePath = getStateFilePath(rootDir);
  if (!fs.existsSync(filePath)) {
    return {
      removedSpeciesIds: [],
      removedPlateUrlsBySpecies: {},
      addedPlatesBySpecies: {},
      editedSpeciesOverrides: {},
      customSpecies: [],
    };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedDatabaseState>;
    return {
      removedSpeciesIds: Array.isArray(parsed.removedSpeciesIds)
        ? parsed.removedSpeciesIds
        : [],
      removedPlateUrlsBySpecies:
        parsed.removedPlateUrlsBySpecies &&
        typeof parsed.removedPlateUrlsBySpecies === 'object'
          ? parsed.removedPlateUrlsBySpecies
          : {},
      addedPlatesBySpecies:
        parsed.addedPlatesBySpecies &&
        typeof parsed.addedPlatesBySpecies === 'object'
          ? parsed.addedPlatesBySpecies
          : {},
      editedSpeciesOverrides:
        parsed.editedSpeciesOverrides &&
        typeof parsed.editedSpeciesOverrides === 'object'
          ? parsed.editedSpeciesOverrides
          : {},
      customSpecies: Array.isArray(parsed.customSpecies) ? parsed.customSpecies : [],
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function saveState(rootDir: string, state: PersistedDatabaseState): void {
  const filePath = getStateFilePath(rootDir);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2), 'utf-8');
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/**
 * Returns the complete list of active species in the protected Official Database
 * ("Banco de Dados Oficial"): built-in official profiles (with any owner edits/plates)
 * plus any additional official species registered exclusively by the app owner.
 */
export function getDatabaseProfiles(rootDir: string): ReferenceSpeciesProfile[] {
  const state = loadState(rootDir);
  const removedIds = new Set(state.removedSpeciesIds);

  const builtInActive = REFERENCE_SPECIES_PROFILES.filter(
    (profile) => !removedIds.has(profile.id)
  ).map((profile) => {
    const override = state.editedSpeciesOverrides[profile.id];
    const mergedBase: ReferenceSpeciesProfile = override
      ? {
          ...profile,
          ...override,
          id: profile.id,
          seedTable: {
            ...profile.seedTable,
            ...(override.seedTable || {}),
          },
        }
      : profile;

    const removedUrls = new Set(state.removedPlateUrlsBySpecies[profile.id] || []);
    const addedPlates = state.addedPlatesBySpecies[profile.id] || [];
    const basePlates = profile.plates.filter((plate) => !removedUrls.has(plate.url));
    const seenUrls = new Set(basePlates.map((p) => p.url));
    const mergedPlates = [
      ...basePlates,
      ...addedPlates.filter((p) => !seenUrls.has(p.url)),
    ];
    return {
      ...mergedBase,
      plates: mergedPlates,
    };
  });

  const customOfficial = state.customSpecies.map((sp) => {
    const removedUrls = new Set(state.removedPlateUrlsBySpecies[sp.id] || []);
    const addedPlates = state.addedPlatesBySpecies[sp.id] || [];
    const basePlates = (sp.plates || []).filter((plate) => !removedUrls.has(plate.url));
    const seenUrls = new Set(basePlates.map((p) => p.url));
    return {
      ...sp,
      plates: [...basePlates, ...addedPlates.filter((p) => !seenUrls.has(p.url))],
    };
  });

  return [...builtInActive, ...customOfficial];
}

export function getExistingSourceUrlsForSpecies(
  rootDir: string,
  speciesId: string
): Set<string> {
  const state = loadState(rootDir);
  const added = state.addedPlatesBySpecies[speciesId] || [];
  return new Set(
    added.map((p) => p.sourceUrl).filter((u): u is string => Boolean(u))
  );
}

export interface AddSpeciesPayload {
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
  differentialDiagnosis?: string;
  seedTable?: Partial<SeedCharacteristicsTable>;
  imageBase64?: string;
  imagePart?: string;
  imageCaption?: string;
}

function saveBase64PlateToDisk(
  rootDir: string,
  speciesSlug: string,
  imageBase64: string
): { url: string; filePath: string } {
  const safeSlug = slugify(speciesSlug) || 'especie';
  const clean = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
  const buffer = Buffer.from(clean, 'base64');

  const baseCustomDir = path.resolve(rootDir, 'public', 'assets', 'reference', 'custom');
  const folderAbs = path.resolve(baseCustomDir, safeSlug);
  if (!folderAbs.startsWith(baseCustomDir + path.sep)) {
    throw new Error('Caminho de espécie inválido.');
  }
  if (!fs.existsSync(folderAbs)) {
    fs.mkdirSync(folderAbs, { recursive: true });
  }

  const fileName = `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
  const fileAbs = path.resolve(folderAbs, fileName);
  if (!fileAbs.startsWith(folderAbs + path.sep)) {
    throw new Error('Caminho de arquivo inválido.');
  }
  fs.writeFileSync(fileAbs, buffer);

  const fileRel = path
    .join('public', 'assets', 'reference', 'custom', safeSlug, fileName)
    .replace(/\\/g, '/');

  // Also mirror into dist/ if a production build folder exists
  const distBaseDir = path.resolve(rootDir, 'dist', 'assets', 'reference', 'custom');
  if (fs.existsSync(path.resolve(rootDir, 'dist'))) {
    const distFolder = path.resolve(distBaseDir, safeSlug);
    if (distFolder.startsWith(distBaseDir + path.sep)) {
      fs.mkdirSync(distFolder, { recursive: true });
      fs.writeFileSync(path.join(distFolder, fileName), buffer);
    }
  }

  return {
    url: `/assets/reference/custom/${safeSlug}/${fileName}`,
    filePath: fileRel,
  };
}

/**
 * Owner-only operation: adds a new official species to the protected Official Database,
 * or restores / enriches an existing official species with the same scientific name.
 */
export function addSpeciesToDatabase(
  rootDir: string,
  payload: AddSpeciesPayload
): { species: ReferenceSpeciesProfile; mergedIntoExisting: boolean } {
  const sci = (payload.scientificName || '').trim();
  const pop = (payload.popularName || '').trim();
  if (!sci) {
    throw new Error('Nome científico é obrigatório.');
  }
  if (!pop) {
    throw new Error('Nome popular é obrigatório.');
  }

  const state = loadState(rootDir);

  // Check if matches one of the built-in official species (including registered spelling aliases)
  const sciLower = sci.toLowerCase();
  const builtInMatch = REFERENCE_SPECIES_PROFILES.find(
    (p) =>
      p.scientificName.toLowerCase() === sciLower ||
      (p.searchAliases || []).some((alias) => alias.toLowerCase() === sciLower)
  );
  if (builtInMatch) {
    if (state.removedSpeciesIds.includes(builtInMatch.id)) {
      state.removedSpeciesIds = state.removedSpeciesIds.filter(
        (id) => id !== builtInMatch.id
      );
      saveState(rootDir, state);
    }
    if (payload.imageBase64) {
      addPlateToDatabaseSpecies(rootDir, builtInMatch.id, {
        imageBase64: payload.imageBase64,
        part: payload.imagePart || 'Semente',
        caption:
          payload.imageCaption || `Referência oficial — ${builtInMatch.scientificName}`,
      });
    }
    const updated = getDatabaseProfiles(rootDir).find((p) => p.id === builtInMatch.id)!;
    return { species: updated, mergedIntoExisting: true };
  }

  // Check if matches an existing owner-added official species
  const existingCustom = state.customSpecies.find(
    (p) => p.scientificName.toLowerCase() === sci.toLowerCase()
  );
  if (existingCustom) {
    if (payload.imageBase64) {
      addPlateToDatabaseSpecies(rootDir, existingCustom.id, {
        imageBase64: payload.imageBase64,
        part: payload.imagePart || 'Semente',
        caption:
          payload.imageCaption || `Referência oficial — ${existingCustom.scientificName}`,
      });
    }
    const updated = getDatabaseProfiles(rootDir).find(
      (p) => p.id === existingCustom.id
    )!;
    return { species: updated, mergedIntoExisting: true };
  }

  const id = `official-${slugify(sci) || Date.now()}-${Date.now().toString(36)}`;
  const genus = (payload.genus || sci.split(/\s+/)[0] || '').trim();
  const origin = (payload.origin || 'Não informada').trim();
  const environment = (payload.environment || 'Não informado').trim();
  const seeds = (payload.seeds || 'Não informado').trim();

  const plates: ReferencePlate[] = [];
  if (payload.imageBase64) {
    const saved = saveBase64PlateToDisk(rootDir, slugify(sci) || id, payload.imageBase64);
    plates.push({
      part: (payload.imagePart || 'Semente').trim(),
      caption: (
        payload.imageCaption || `${payload.imagePart || 'Semente'} — ${sci}`
      ).trim(),
      url: saved.url,
      filePath: saved.filePath,
      sendToVision: true,
    });
  }

  const newOfficial: ReferenceSpeciesProfile = {
    id,
    pdfFile: 'Banco de Dados Oficial SementIA',
    scientificName: sci,
    popularName: pop,
    family: (payload.family || 'Fabaceae').trim(),
    genus,
    plantType: (payload.plantType || 'Árvore nativa').trim(),
    origin,
    environment,
    reproduction: (payload.reproduction || 'Por sementes').trim(),
    height: (payload.height || 'Não informado').trim(),
    leaves: (payload.leaves || 'Não informado').trim(),
    flowers: (payload.flowers || 'Não informado').trim(),
    flowering: (payload.flowering || 'Não informado').trim(),
    fruits: (payload.fruits || 'Não informado').trim(),
    seeds,
    bark: (payload.bark || 'Não informado').trim(),
    seedTable: {
      origin: (payload.seedTable?.origin || origin).trim(),
      environment: (payload.seedTable?.environment || environment).trim(),
      shapeContour: (payload.seedTable?.shapeContour || seeds).trim(),
      proportion: (payload.seedTable?.proportion || 'Não informado').trim(),
      thicknessAngle: (payload.seedTable?.thicknessAngle || 'Não informado').trim(),
      color: (payload.seedTable?.color || 'Não informada').trim(),
      glossTexture: (payload.seedTable?.glossTexture || 'Não informada').trim(),
      associatedStructures: (
        payload.seedTable?.associatedStructures || 'Não informada'
      ).trim(),
    },
    seedMorphologyGuide: seeds,
    otherPartsDifferentiation: `${payload.leaves || ''} ${payload.fruits || ''}`.trim() || 'Não informado',
    differentialDiagnosis: (
      payload.differentialDiagnosis ||
      'Espécie cadastrada pelo dono no Banco de Dados Oficial do SementIA.'
    ).trim(),
    authorizedSources: AUTHORIZED_PORTALS,
    plates,
  };

  state.customSpecies.push(newOfficial);
  saveState(rootDir, state);
  return { species: newOfficial, mergedIntoExisting: false };
}

/**
 * Owner-only operation: edits metadata/descriptions of an official species.
 */
export function updateSpeciesInDatabase(
  rootDir: string,
  speciesId: string,
  payload: Partial<AddSpeciesPayload>
): ReferenceSpeciesProfile {
  const state = loadState(rootDir);

  const builtInTarget = REFERENCE_SPECIES_PROFILES.find((p) => p.id === speciesId);
  if (builtInTarget) {
    const prevOverride = state.editedSpeciesOverrides[speciesId] || {};
    const nextOrigin = payload.origin?.trim() || prevOverride.origin || builtInTarget.origin;
    const nextEnv =
      payload.environment?.trim() || prevOverride.environment || builtInTarget.environment;
    const nextSeeds = payload.seeds?.trim() || prevOverride.seeds || builtInTarget.seeds;

    state.editedSpeciesOverrides[speciesId] = {
      ...prevOverride,
      ...(payload.scientificName?.trim()
        ? { scientificName: payload.scientificName.trim() }
        : {}),
      ...(payload.popularName?.trim() ? { popularName: payload.popularName.trim() } : {}),
      ...(payload.family?.trim() ? { family: payload.family.trim() } : {}),
      ...(payload.genus?.trim() ? { genus: payload.genus.trim() } : {}),
      ...(payload.plantType?.trim() ? { plantType: payload.plantType.trim() } : {}),
      origin: nextOrigin,
      environment: nextEnv,
      ...(payload.reproduction?.trim()
        ? { reproduction: payload.reproduction.trim() }
        : {}),
      ...(payload.height?.trim() ? { height: payload.height.trim() } : {}),
      ...(payload.leaves?.trim() ? { leaves: payload.leaves.trim() } : {}),
      ...(payload.flowers?.trim() ? { flowers: payload.flowers.trim() } : {}),
      ...(payload.flowering?.trim() ? { flowering: payload.flowering.trim() } : {}),
      ...(payload.fruits?.trim() ? { fruits: payload.fruits.trim() } : {}),
      seeds: nextSeeds,
      ...(payload.bark?.trim() ? { bark: payload.bark.trim() } : {}),
      ...(payload.differentialDiagnosis?.trim()
        ? { differentialDiagnosis: payload.differentialDiagnosis.trim() }
        : {}),
      seedTable: {
        ...builtInTarget.seedTable,
        ...(prevOverride.seedTable || {}),
        ...(payload.seedTable || {}),
        origin: payload.seedTable?.origin?.trim() || nextOrigin,
        environment: payload.seedTable?.environment?.trim() || nextEnv,
      },
    };
    saveState(rootDir, state);
    return getDatabaseProfiles(rootDir).find((p) => p.id === speciesId)!;
  }

  const customIdx = state.customSpecies.findIndex((sp) => sp.id === speciesId);
  if (customIdx === -1) {
    throw new Error('Espécie não encontrada no Banco de Dados Oficial.');
  }

  const current = state.customSpecies[customIdx];
  const nextOrigin = payload.origin?.trim() || current.origin;
  const nextEnv = payload.environment?.trim() || current.environment;
  const nextSeeds = payload.seeds?.trim() || current.seeds;

  state.customSpecies[customIdx] = {
    ...current,
    scientificName: payload.scientificName?.trim() || current.scientificName,
    popularName: payload.popularName?.trim() || current.popularName,
    family: payload.family?.trim() || current.family,
    genus: payload.genus?.trim() || current.genus,
    plantType: payload.plantType?.trim() || current.plantType,
    origin: nextOrigin,
    environment: nextEnv,
    reproduction: payload.reproduction?.trim() || current.reproduction,
    height: payload.height?.trim() || current.height,
    leaves: payload.leaves?.trim() || current.leaves,
    flowers: payload.flowers?.trim() || current.flowers,
    flowering: payload.flowering?.trim() || current.flowering,
    fruits: payload.fruits?.trim() || current.fruits,
    seeds: nextSeeds,
    bark: payload.bark?.trim() || current.bark,
    differentialDiagnosis:
      payload.differentialDiagnosis?.trim() || current.differentialDiagnosis,
    seedTable: {
      ...current.seedTable,
      ...(payload.seedTable || {}),
      origin: payload.seedTable?.origin?.trim() || nextOrigin,
      environment: payload.seedTable?.environment?.trim() || nextEnv,
    },
  };
  saveState(rootDir, state);
  return getDatabaseProfiles(rootDir).find((p) => p.id === speciesId)!;
}

export function addPlateToDatabaseSpecies(
  rootDir: string,
  speciesId: string,
  input: {
    imageBase64: string;
    part?: string;
    caption?: string;
    sourceUrl?: string;
    contentHash?: string;
  }
): { plate: ReferencePlate; duplicate: boolean } {
  const state = loadState(rootDir);
  const target =
    REFERENCE_SPECIES_PROFILES.find((p) => p.id === speciesId) ||
    state.customSpecies.find((p) => p.id === speciesId);
  if (!target) {
    throw new Error('Espécie não encontrada no Banco de Dados Oficial.');
  }

  const existingList = state.addedPlatesBySpecies[speciesId] || [];

  const clean = input.imageBase64.includes(',')
    ? input.imageBase64.split(',')[1]
    : input.imageBase64;
  const computedHash =
    input.contentHash ||
    crypto.createHash('sha256').update(Buffer.from(clean, 'base64')).digest('hex');

  const duplicatePlate = existingList.find(
    (p) =>
      (input.sourceUrl && p.sourceUrl === input.sourceUrl) ||
      (p.contentHash && p.contentHash === computedHash)
  );
  if (duplicatePlate) {
    return { plate: duplicatePlate, duplicate: true };
  }

  const speciesSlug = slugify(target.scientificName) || speciesId;
  const saved = saveBase64PlateToDisk(rootDir, speciesSlug, input.imageBase64);
  const plate: StoredAddedPlate = {
    part: input.part?.trim() || 'Semente',
    caption:
      input.caption?.trim() ||
      `${input.part?.trim() || 'Referência'} — ${target.scientificName}`,
    url: saved.url,
    filePath: saved.filePath,
    sendToVision: true,
    sourceUrl: input.sourceUrl,
    contentHash: computedHash,
  };

  existingList.push(plate);
  state.addedPlatesBySpecies[speciesId] = existingList;
  saveState(rootDir, state);
  return { plate, duplicate: false };
}

export function removeSpeciesFromDatabase(rootDir: string, speciesId: string): boolean {
  const state = loadState(rootDir);
  const isCustom = state.customSpecies.some((sp) => sp.id === speciesId);
  if (isCustom) {
    state.customSpecies = state.customSpecies.filter((sp) => sp.id !== speciesId);
    delete state.addedPlatesBySpecies[speciesId];
    delete state.removedPlateUrlsBySpecies[speciesId];
    saveState(rootDir, state);
    return true;
  }

  const isBuiltIn = REFERENCE_SPECIES_PROFILES.some((sp) => sp.id === speciesId);
  if (isBuiltIn) {
    if (!state.removedSpeciesIds.includes(speciesId)) {
      state.removedSpeciesIds.push(speciesId);
      saveState(rootDir, state);
    }
    return true;
  }

  return false;
}

export function removePlateFromDatabaseSpecies(
  rootDir: string,
  speciesId: string,
  plateUrl: string
): boolean {
  const state = loadState(rootDir);
  const customAdded = state.addedPlatesBySpecies[speciesId] || [];
  if (customAdded.some((p) => p.url === plateUrl)) {
    state.addedPlatesBySpecies[speciesId] = customAdded.filter(
      (p) => p.url !== plateUrl
    );
    saveState(rootDir, state);
    return true;
  }

  const customSp = state.customSpecies.find((sp) => sp.id === speciesId);
  if (customSp && customSp.plates.some((p) => p.url === plateUrl)) {
    customSp.plates = customSp.plates.filter((p) => p.url !== plateUrl);
    saveState(rootDir, state);
    return true;
  }

  const removed = state.removedPlateUrlsBySpecies[speciesId] || [];
  if (!removed.includes(plateUrl)) {
    removed.push(plateUrl);
    state.removedPlateUrlsBySpecies[speciesId] = removed;
    saveState(rootDir, state);
    return true;
  }

  return false;
}

export function restoreBuiltInDatabaseDefaults(rootDir: string): void {
  const state = loadState(rootDir);
  state.removedSpeciesIds = [];
  state.removedPlateUrlsBySpecies = {};
  state.editedSpeciesOverrides = {};
  saveState(rootDir, state);
}
