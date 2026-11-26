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
  customSpecies: ReferenceSpeciesProfile[];
}

const DEFAULT_STATE: PersistedDatabaseState = {
  removedSpeciesIds: [],
  removedPlateUrlsBySpecies: {},
  addedPlatesBySpecies: {},
  customSpecies: [],
};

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
      customSpecies: [],
    };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedDatabaseState>;
    return {
      removedSpeciesIds: Array.isArray(parsed.removedSpeciesIds) ? parsed.removedSpeciesIds : [],
      removedPlateUrlsBySpecies:
        parsed.removedPlateUrlsBySpecies && typeof parsed.removedPlateUrlsBySpecies === 'object'
          ? parsed.removedPlateUrlsBySpecies
          : {},
      addedPlatesBySpecies:
        parsed.addedPlatesBySpecies && typeof parsed.addedPlatesBySpecies === 'object'
          ? parsed.addedPlatesBySpecies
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
 * Returns the complete, deduplicated list of the 5 official main-bank Fabaceae
 * species currently active in the central "Banco de Dados" repository (minus any
 * user-removed items + user/trusted-source added reference images).
 * Strictly restricted to the 5 species of the Banco Principal.
 */
export function getDatabaseProfiles(rootDir: string): ReferenceSpeciesProfile[] {
  const state = loadState(rootDir);
  const removedIds = new Set(state.removedSpeciesIds);

  return REFERENCE_SPECIES_PROFILES.filter(
    (profile) => !removedIds.has(profile.id)
  ).map((profile) => {
    const removedUrls = new Set(state.removedPlateUrlsBySpecies[profile.id] || []);
    const addedPlates = state.addedPlatesBySpecies[profile.id] || [];
    const basePlates = profile.plates.filter((plate) => !removedUrls.has(plate.url));
    const seenUrls = new Set(basePlates.map((p) => p.url));
    const mergedPlates = [
      ...basePlates,
      ...addedPlates.filter((p) => !seenUrls.has(p.url)),
    ];
    return {
      ...profile,
      plates: mergedPlates,
    };
  });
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
  leaves?: string;
  flowers?: string;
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
  const clean = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
  const buffer = Buffer.from(clean, 'base64');
  const folderRel = path.join('public', 'assets', 'reference', 'custom', speciesSlug);
  const folderAbs = path.resolve(rootDir, folderRel);
  if (!fs.existsSync(folderAbs)) {
    fs.mkdirSync(folderAbs, { recursive: true });
  }
  const fileName = `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`;
  const fileRel = path.join(folderRel, fileName).replace(/\\/g, '/');
  const fileAbs = path.resolve(rootDir, fileRel);
  fs.writeFileSync(fileAbs, buffer);

  // Also mirror into dist/ if a production build folder exists
  const distFolder = path.resolve(rootDir, 'dist', 'assets', 'reference', 'custom', speciesSlug);
  if (fs.existsSync(path.resolve(rootDir, 'dist'))) {
    fs.mkdirSync(distFolder, { recursive: true });
    fs.writeFileSync(path.join(distFolder, fileName), buffer);
  }

  return {
    url: `/assets/reference/custom/${speciesSlug}/${fileName}`,
    filePath: fileRel,
  };
}

/**
 * Strictly restricted to the 5 official species of the Banco Principal:
 * restores a previously removed main-bank species or attaches a new reference image
 * to one of the 5 species without ever adding external species.
 */
export function addSpeciesToDatabase(
  rootDir: string,
  payload: AddSpeciesPayload
): { species: ReferenceSpeciesProfile; mergedIntoExisting: boolean } {
  const sci = payload.scientificName.trim();
  if (!sci) {
    throw new Error('Nome científico é obrigatório.');
  }

  const builtInMatch = REFERENCE_SPECIES_PROFILES.find(
    (p) => p.scientificName.toLowerCase() === sci.toLowerCase()
  );
  if (!builtInMatch) {
    throw new Error(
      'Restrição do Banco Principal: é proibido adicionar espécies fora das 5 oficiais do banco (Paubrasilia echinata, Melanoxylon brauna, Enterolobium contortisiliquum, Enterolobium glaziovii e Schizolobium parahyba).'
    );
  }

  const state = loadState(rootDir);
  if (state.removedSpeciesIds.includes(builtInMatch.id)) {
    state.removedSpeciesIds = state.removedSpeciesIds.filter((id) => id !== builtInMatch.id);
    saveState(rootDir, state);
  }

  if (payload.imageBase64) {
    addPlateToDatabaseSpecies(rootDir, builtInMatch.id, {
      imageBase64: payload.imageBase64,
      part: payload.imagePart || 'Semente',
      caption: payload.imageCaption || `Referência adicionada — ${builtInMatch.scientificName}`,
    });
  }

  const updated = getDatabaseProfiles(rootDir).find((p) => p.id === builtInMatch.id)!;
  return { species: updated, mergedIntoExisting: true };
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
  const builtInTarget = REFERENCE_SPECIES_PROFILES.find((p) => p.id === speciesId);
  if (!builtInTarget) {
    throw new Error(
      'Apenas as 5 espécies oficiais do Banco Principal podem receber novas imagens de referência.'
    );
  }

  const state = loadState(rootDir);
  const existingList = state.addedPlatesBySpecies[speciesId] || [];

  const clean = input.imageBase64.includes(',')
    ? input.imageBase64.split(',')[1]
    : input.imageBase64;
  const computedHash =
    input.contentHash ||
    crypto.createHash('sha256').update(Buffer.from(clean, 'base64')).digest('hex');

  // Prevent exact duplicates by sourceUrl or SHA-256 content hash
  const duplicatePlate = existingList.find(
    (p) =>
      (input.sourceUrl && p.sourceUrl === input.sourceUrl) ||
      (p.contentHash && p.contentHash === computedHash)
  );
  if (duplicatePlate) {
    return { plate: duplicatePlate, duplicate: true };
  }

  const speciesSlug = slugify(builtInTarget.scientificName) || speciesId;
  const saved = saveBase64PlateToDisk(rootDir, speciesSlug, input.imageBase64);
  const plate: StoredAddedPlate = {
    part: input.part?.trim() || 'Semente',
    caption:
      input.caption?.trim() ||
      `${input.part?.trim() || 'Referência'} — ${builtInTarget.scientificName}`,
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
    state.addedPlatesBySpecies[speciesId] = customAdded.filter((p) => p.url !== plateUrl);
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
  saveState(rootDir, state);
}
