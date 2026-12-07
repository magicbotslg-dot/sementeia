import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import type { ReferencePlate, ReferenceSpeciesProfile } from './speciesReferenceProfiles.ts';

const GRID_SIZE = 32;
const HIST_BINS = 4; // 4x4x4 = 64 color bins

interface ImageSignature {
  rgbNorm: Float32Array; // zero-mean, unit-norm 32x32x3 vector
  edgeNorm: Float32Array; // zero-mean, unit-norm 31x31x2 luminance gradients
  histNorm: Float32Array; // unit-norm 64-bin RGB color histogram
  aspectRatio: number;
}

interface IndexedPlate {
  profile: ReferenceSpeciesProfile;
  plate: ReferencePlate;
  fullSig: ImageSignature;
  centerSig: ImageSignature;
}

export interface DirectPlateMatch {
  profile: ReferenceSpeciesProfile;
  plate: ReferencePlate;
  rgbNcc: number;
  edgeNcc: number;
  colorSim: number;
  combinedScore: number;
}

function normalizeZeroMean(arr: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const mean = sum / arr.length;

  let sqSum = 0;
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i] - mean;
    out[i] = v;
    sqSum += v * v;
  }
  const denom = Math.sqrt(sqSum) || 1;
  for (let i = 0; i < out.length; i++) out[i] /= denom;
  return out;
}

function normalizeL2(arr: Float32Array): Float32Array {
  let sqSum = 0;
  for (let i = 0; i < arr.length; i++) sqSum += arr[i] * arr[i];
  const denom = Math.sqrt(sqSum) || 1;
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) out[i] = arr[i] / denom;
  return out;
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function buildSignatureFromRawRgb(
  raw: Buffer,
  width: number,
  height: number
): ImageSignature {
  const nPixels = GRID_SIZE * GRID_SIZE;
  const rgb = new Float32Array(nPixels * 3);
  const gray = new Float32Array(nPixels);
  const hist = new Float32Array(HIST_BINS * HIST_BINS * HIST_BINS);

  for (let i = 0; i < nPixels; i++) {
    const r = raw[i * 3];
    const g = raw[i * 3 + 1];
    const b = raw[i * 3 + 2];
    rgb[i * 3] = r;
    rgb[i * 3 + 1] = g;
    rgb[i * 3 + 2] = b;
    gray[i] = 0.299 * r + 0.587 * g + 0.114 * b;

    const ri = Math.min(HIST_BINS - 1, r >> 6);
    const gi = Math.min(HIST_BINS - 1, g >> 6);
    const bi = Math.min(HIST_BINS - 1, b >> 6);
    hist[ri * 16 + gi * 4 + bi] += 1;
  }

  const edgeDim = GRID_SIZE - 1;
  const edge = new Float32Array(edgeDim * edgeDim * 2);
  let idx = 0;
  for (let y = 0; y < edgeDim; y++) {
    for (let x = 0; x < edgeDim; x++) {
      const p = y * GRID_SIZE + x;
      edge[idx++] = gray[p + 1] - gray[p];
      edge[idx++] = gray[p + GRID_SIZE] - gray[p];
    }
  }

  return {
    rgbNorm: normalizeZeroMean(rgb),
    edgeNorm: normalizeZeroMean(edge),
    histNorm: normalizeL2(hist),
    aspectRatio: width > 0 && height > 0 ? width / height : 1,
  };
}

async function computeSignatureFromNormalized(
  baseBuf: Buffer,
  width: number,
  height: number,
  rotateDeg = 0,
  centerCropFraction = 1
): Promise<ImageSignature> {
  const isQuarterTurn = rotateDeg === 90 || rotateDeg === 270;
  const effW = isQuarterTurn ? height : width;
  const effH = isQuarterTurn ? width : height;

  let pipeline = sharp(baseBuf);
  if (rotateDeg !== 0) {
    pipeline = pipeline.rotate(rotateDeg);
  }
  if (centerCropFraction < 1 && effW >= 64 && effH >= 64) {
    const cropW = Math.max(32, Math.round(effW * centerCropFraction));
    const cropH = Math.max(32, Math.round(effH * centerCropFraction));
    const left = Math.floor((effW - cropW) / 2);
    const top = Math.floor((effH - cropH) / 2);
    pipeline = pipeline.extract({ left, top, width: cropW, height: cropH });
  }

  const raw = await pipeline
    .resize(GRID_SIZE, GRID_SIZE, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer();

  return buildSignatureFromRawRgb(raw, effW, effH);
}

async function computeDualSignatures(
  input: Buffer
): Promise<{ fullSig: ImageSignature; centerSig: ImageSignature }> {
  // Single decode + auto-orient downscale to 160px max keeps exact 32x32/crop statistics while running ~4x faster
  const { data: normBuf, info } = await sharp(input)
    .rotate()
    .resize(160, 160, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true });

  const [fullSig, centerSig] = await Promise.all([
    computeSignatureFromNormalized(normBuf, info.width, info.height, 0, 1),
    computeSignatureFromNormalized(normBuf, info.width, info.height, 0, 0.82),
  ]);
  return { fullSig, centerSig };
}

let cachedIndexKey = '';
let cachedIndex: IndexedPlate[] = [];
let inFlightIndexKey = '';
let inFlightIndexPromise: Promise<IndexedPlate[]> | null = null;

function resolvePlateAbsPath(rootDir: string, plate: ReferencePlate): string | null {
  const candidates: string[] = [];
  // Prefer compact visionFilePath first since signature extraction downscales to 160px anyway
  if (plate.visionFilePath) {
    candidates.push(path.resolve(rootDir, plate.visionFilePath));
  }
  candidates.push(
    path.resolve(rootDir, plate.filePath),
    path.resolve(rootDir, 'dist', plate.url.replace(/^\/+/, ''))
  );
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function getProfileFolderRelPath(profile: ReferenceSpeciesProfile): string | null {
  const firstPlate = profile.plates[0];
  if (!firstPlate) return null;
  return path.dirname(firstPlate.filePath); // e.g. public/assets/reference/paubrasilia_echinata
}

async function buildPlateIndex(
  rootDir: string,
  activeProfiles: ReferenceSpeciesProfile[]
): Promise<IndexedPlate[]> {
  const tasks: Array<{
    profile: ReferenceSpeciesProfile;
    plate: ReferencePlate;
    absPath: string;
  }> = [];
  const seenPaths = new Set<string>();

  for (const profile of activeProfiles) {
    // 1. Collect all named official plates in profile.plates
    for (const plate of profile.plates) {
      const absPath = resolvePlateAbsPath(rootDir, plate);
      if (!absPath || seenPaths.has(absPath)) continue;
      seenPaths.add(absPath);
      tasks.push({ profile, plate, absPath });
    }

    // 2. Collect all additional PDF page images extracted in the species reference folder
    const folderRel = getProfileFolderRelPath(profile);
    if (folderRel) {
      const dirCandidates = [
        path.resolve(rootDir, folderRel),
        path.resolve(rootDir, 'dist', folderRel.replace(/^public\/+/, '')),
      ];
      const existingDir = dirCandidates.find((d) => fs.existsSync(d));
      if (existingDir) {
        const files = fs
          .readdirSync(existingDir)
          .filter(
            (name) =>
              /\.(jpe?g|png|webp)$/i.test(name) &&
              !name.startsWith('vision_')
          )
          .sort();

        for (const fileName of files) {
          const absPath = path.join(existingDir, fileName);
          if (seenPaths.has(absPath)) continue;
          seenPaths.add(absPath);
          const pageMatch = fileName.match(/pdf_page_(\d+)/i);
          const pageLabel = pageMatch ? ` (pág. ${Number(pageMatch[1])})` : '';
          const relUrl = '/' + path.join(folderRel.replace(/^public\/+/, ''), fileName);
          const syntheticPlate: ReferencePlate = {
            part: `Registro oficial do PDF${pageLabel}`,
            caption: `${profile.scientificName} — ${profile.pdfFile}${pageLabel}`,
            url: relUrl,
            filePath: path.join(folderRel, fileName),
            sendToVision: false,
          };
          tasks.push({ profile, plate: syntheticPlate, absPath });
        }
      }
    }
  }

  const index: IndexedPlate[] = [];
  const BATCH_SIZE = 2;
  for (let i = 0; i < tasks.length; i += BATCH_SIZE) {
    const batch = tasks.slice(i, i + BATCH_SIZE);
    const results = await Promise.all(
      batch.map(async (item) => {
        try {
          const buf = await fs.promises.readFile(item.absPath);
          const { fullSig, centerSig } = await computeDualSignatures(buf);
          return { profile: item.profile, plate: item.plate, fullSig, centerSig };
        } catch {
          return null;
        }
      })
    );
    for (const r of results) {
      if (r) index.push(r);
    }
    // Yield between small batches so Vite/Express requests remain responsive
    await new Promise<void>((resolve) => setImmediate(resolve));
  }

  return index;
}

async function getPlateIndex(
  rootDir: string,
  activeProfiles: ReferenceSpeciesProfile[]
): Promise<IndexedPlate[]> {
  const key = activeProfiles
    .map((p) => `${p.id}:${p.plates.map((pl) => pl.url).join(',')}`)
    .join('|');
  if (key === cachedIndexKey && cachedIndex.length > 0) {
    return cachedIndex;
  }
  if (inFlightIndexPromise && inFlightIndexKey === key) {
    return inFlightIndexPromise;
  }

  inFlightIndexKey = key;
  inFlightIndexPromise = buildPlateIndex(rootDir, activeProfiles)
    .then((built) => {
      cachedIndexKey = key;
      cachedIndex = built;
      return built;
    })
    .finally(() => {
      if (inFlightIndexKey === key) {
        inFlightIndexPromise = null;
      }
    });

  return inFlightIndexPromise;
}

export async function warmPlateIndex(
  rootDir: string,
  activeProfiles: ReferenceSpeciesProfile[]
): Promise<number> {
  const index = await getPlateIndex(rootDir, activeProfiles);
  return index.length;
}

export function invalidatePlateMatcherCache(): void {
  cachedIndex = [];
  cachedIndexKey = '';
  inFlightIndexKey = '';
  inFlightIndexPromise = null;
}

function comparePair(
  qSig: ImageSignature,
  refSig: ImageSignature
): { rgbNcc: number; edgeNcc: number; colorSim: number; combinedScore: number } {
  const rgbNcc = dot(qSig.rgbNorm, refSig.rgbNorm);
  const edgeNcc = dot(qSig.edgeNorm, refSig.edgeNorm);
  const colorSim = dot(qSig.histNorm, refSig.histNorm);
  const combinedScore = 0.45 * rgbNcc + 0.40 * edgeNcc + 0.15 * colorSim;
  return { rgbNcc, edgeNcc, colorSim, combinedScore };
}

/**
 * Compares a user-submitted image buffer directly against EVERY image in the app's
 * reference database (all named official plates + every single page extracted from
 * every active PDF, supporting rotations and slight cropping).
 * Returns a DirectPlateMatch ONLY when strict multi-channel correlation thresholds pass.
 */
export async function findDirectReferencePlateMatch(
  imageBuffer: Buffer,
  rootDir: string,
  activeProfiles: ReferenceSpeciesProfile[]
): Promise<DirectPlateMatch | null> {
  const index = await getPlateIndex(rootDir, activeProfiles);
  if (index.length === 0) return null;

  const { data: normQueryBuf, info: queryInfo } = await sharp(imageBuffer)
    .rotate()
    .resize(160, 160, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true });

  const rotations = [0, 90, 180, 270];
  const [fullQuerySigs, centerQuerySigs] = await Promise.all([
    Promise.all(
      rotations.map((deg) =>
        computeSignatureFromNormalized(normQueryBuf, queryInfo.width, queryInfo.height, deg, 1)
      )
    ),
    Promise.all(
      [0, 90].map((deg) =>
        computeSignatureFromNormalized(normQueryBuf, queryInfo.width, queryInfo.height, deg, 0.82)
      )
    ),
  ]);

  let best: (DirectPlateMatch & { isCenterOnly: boolean }) | null = null;
  let secondBestOtherSpeciesScore = -1;

  // Track best score per species so duplicate views of the SAME species (e.g. semente_lote.jpg
  // and pdf_page_04.jpg of the same species) don't penalize each other's margin!
  const bestBySpecies = new Map<
    string,
    DirectPlateMatch & { isCenterOnly: boolean }
  >();

  for (const entry of index) {
    let bestForEntry: (DirectPlateMatch & { isCenterOnly: boolean }) | null = null;

    // Full-frame vs full-frame (all 4 rotations) AND full-frame vs reference center-crop
    // (handles user-cropped screenshots of an official PDF plate)
    for (const qSig of fullQuerySigs) {
      const m = comparePair(qSig, entry.fullSig);
      if (!bestForEntry || m.combinedScore > bestForEntry.combinedScore) {
        bestForEntry = {
          profile: entry.profile,
          plate: entry.plate,
          ...m,
          isCenterOnly: false,
        };
      }
      const mCrop = comparePair(qSig, entry.centerSig);
      if (!bestForEntry || mCrop.combinedScore > bestForEntry.combinedScore) {
        bestForEntry = {
          profile: entry.profile,
          plate: entry.plate,
          ...mCrop,
          isCenterOnly: true,
        };
      }
    }

    // Center-crop vs center-crop AND center-crop vs full-frame
    for (const qSig of centerQuerySigs) {
      const m1 = comparePair(qSig, entry.centerSig);
      if (!bestForEntry || m1.combinedScore > bestForEntry.combinedScore) {
        bestForEntry = {
          profile: entry.profile,
          plate: entry.plate,
          ...m1,
          isCenterOnly: true,
        };
      }
      const m2 = comparePair(qSig, entry.fullSig);
      if (!bestForEntry || m2.combinedScore > bestForEntry.combinedScore) {
        bestForEntry = {
          profile: entry.profile,
          plate: entry.plate,
          ...m2,
          isCenterOnly: true,
        };
      }
    }

    if (bestForEntry) {
      const prev = bestBySpecies.get(entry.profile.id);
      // Prefer named official plates over synthetic pdf_page_XX on near-ties
      const isNamedCurrent = !bestForEntry.plate.filePath.includes('pdf_page_');
      const isNamedPrev = prev ? !prev.plate.filePath.includes('pdf_page_') : false;
      const shouldReplace =
        !prev ||
        bestForEntry.combinedScore > prev.combinedScore + 0.015 ||
        (isNamedCurrent &&
          !isNamedPrev &&
          bestForEntry.combinedScore >= prev.combinedScore - 0.025);
      if (shouldReplace) {
        bestBySpecies.set(entry.profile.id, bestForEntry);
      }
    }
  }

  for (const candidate of bestBySpecies.values()) {
    if (!best || candidate.combinedScore > best.combinedScore) {
      if (best) {
        secondBestOtherSpeciesScore = Math.max(
          secondBestOtherSpeciesScore,
          best.combinedScore
        );
      }
      best = candidate;
    } else {
      secondBestOtherSpeciesScore = Math.max(
        secondBestOtherSpeciesScore,
        candidate.combinedScore
      );
    }
  }

  if (!best) return null;

  const margin = best.combinedScore - secondBestOtherSpeciesScore;
  const isConfirmed = best.isCenterOnly
    ? best.rgbNcc >= 0.90 &&
      best.edgeNcc >= 0.80 &&
      best.colorSim >= 0.91 &&
      (margin >= 0.08 || best.combinedScore >= 0.96)
    : best.rgbNcc >= 0.88 &&
      best.edgeNcc >= 0.78 &&
      best.colorSim >= 0.90 &&
      (margin >= 0.08 || best.combinedScore >= 0.96);

  if (!isConfirmed) return null;

  return {
    profile: best.profile,
    plate: best.plate,
    rgbNcc: best.rgbNcc,
    edgeNcc: best.edgeNcc,
    colorSim: best.colorSim,
    combinedScore: best.combinedScore,
  };
}
