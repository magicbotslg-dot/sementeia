import crypto from 'crypto';
import sharp from 'sharp';
import {
  REFERENCE_SPECIES_PROFILES,
  type ReferenceSpeciesProfile,
} from './speciesReferenceProfiles.ts';

export interface TrustedImageCandidate {
  id: string;
  imageUrl: string;
  previewUrl: string;
  sourceName: string;
  institution: string;
  suggestedPart: string;
  alreadyInDatabase: boolean;
}

const TRUSTED_IMAGE_HOSTS = new Set<string>([
  'img-dzi.jbrj.gov.br',
  'jbrj-public-img.s3-sa-east-1.amazonaws.com',
  'inaturalist-open-data.s3.amazonaws.com',
  'static.inaturalist.org',
  'cdn.floridamuseum.ufl.edu',
]);

export function getMainBankSpeciesById(
  speciesId: string
): ReferenceSpeciesProfile | undefined {
  return REFERENCE_SPECIES_PROFILES.find((sp) => sp.id === speciesId);
}

export function isMainBankScientificName(scientificName: string): boolean {
  const clean = scientificName.trim().toLowerCase();
  return REFERENCE_SPECIES_PROFILES.some(
    (sp) => sp.scientificName.toLowerCase() === clean
  );
}

function normalizeTrustedHttpsUrl(rawUrl: string): string | null {
  try {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    const upgraded = trimmed.startsWith('http://')
      ? trimmed.replace(/^http:\/\//i, 'https://')
      : trimmed;
    const parsed = new URL(upgraded);
    if (parsed.protocol !== 'https:') return null;
    if (!TRUSTED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    // Skip interactive tile viewer endpoints that are not direct static image files
    if (/\/fsi\/server|visualizador\.php|\.dzi$/i.test(parsed.pathname + parsed.search)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function toFastPreviewUrl(httpsUrl: string): string {
  // iNaturalist open-data supports /medium.jpg for fast, lightweight thumbnails
  if (
    httpsUrl.includes('inaturalist-open-data.s3.amazonaws.com/photos/') &&
    /\/original\.(jpe?g|png)$/i.test(httpsUrl)
  ) {
    return httpsUrl.replace(/\/original\.(jpe?g|png)$/i, '/medium.jpg');
  }
  return httpsUrl;
}

interface GbifOccurrenceResult {
  species?: string;
  scientificName?: string;
  taxonRank?: string;
  institutionCode?: string;
  collectionCode?: string;
  basisOfRecord?: string;
  media?: Array<{
    type?: string;
    format?: string;
    identifier?: string;
  }>;
}

async function fetchGbifTrustedImages(
  scientificName: string,
  basisOfRecord: 'PRESERVED_SPECIMEN' | 'HUMAN_OBSERVATION',
  limit: number
): Promise<Array<{ imageUrl: string; previewUrl: string; sourceName: string; institution: string; suggestedPart: string }>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const url =
      `https://api.gbif.org/v1/occurrence/search?scientificName=${encodeURIComponent(scientificName)}` +
      `&mediaType=StillImage&basisOfRecord=${basisOfRecord}&limit=${limit}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SementIA-Botanical-ImageFeeder/1.0',
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { results?: GbifOccurrenceResult[] };
    const results = Array.isArray(data.results) ? data.results : [];
    const targetLower = scientificName.toLowerCase();

    const collected: Array<{
      imageUrl: string;
      previewUrl: string;
      sourceName: string;
      institution: string;
      suggestedPart: string;
    }> = [];

    for (const occ of results) {
      // Strictly validate exact species match — never pull images from other species
      const occSpecies = String(occ.species || '').trim().toLowerCase();
      const occSci = String(occ.scientificName || '').trim().toLowerCase();
      if (occSpecies !== targetLower && !occSci.startsWith(targetLower)) {
        continue;
      }

      const inst = String(occ.institutionCode || occ.collectionCode || '').trim();
      const mediaList = Array.isArray(occ.media) ? occ.media : [];
      for (const m of mediaList) {
        if (!m.identifier) continue;
        const normalized = normalizeTrustedHttpsUrl(m.identifier);
        if (!normalized) continue;
        const preview = toFastPreviewUrl(normalized);
        const isJbrj = normalized.includes('jbrj');
        collected.push({
          imageUrl: preview,
          previewUrl: preview,
          sourceName: isJbrj
            ? 'Reflora / Herbário Virtual JBRJ (via GBIF)'
            : basisOfRecord === 'PRESERVED_SPECIMEN'
              ? `Herbário Científico ${inst || 'GBIF'}`
              : 'Observação Botânica Verificada (GBIF)',
          institution: isJbrj ? 'JBRJ / Reflora' : inst || 'GBIF',
          suggestedPart:
            basisOfRecord === 'PRESERVED_SPECIMEN'
              ? 'Exsicata / Ramo (Herbário)'
              : 'Semente / Planta (Campo)',
        });
        // Limit to 1 image per occurrence for diversity of specimens & angles
        break;
      }
    }
    return collected;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches ONLY verified, directly accessible botanical IMAGES from trusted scientific
 * sources (JBRJ / Reflora via GBIF and GBIF research-grade botanical media), strictly
 * restricted to the 5 official species already in the Banco Principal.
 */
export async function fetchTrustedImagesForMainSpecies(
  speciesId: string,
  existingSourceUrls: Set<string> = new Set()
): Promise<{
  species: ReferenceSpeciesProfile;
  candidates: TrustedImageCandidate[];
}> {
  const species = getMainBankSpeciesById(speciesId);
  if (!species) {
    throw new Error(
      'Restrição do Banco Principal: busca de imagens permitida apenas para as 5 espécies oficiais do banco.'
    );
  }

  const [herbariumImgs, fieldImgs] = await Promise.all([
    fetchGbifTrustedImages(species.scientificName, 'PRESERVED_SPECIMEN', 12),
    fetchGbifTrustedImages(species.scientificName, 'HUMAN_OBSERVATION', 14),
  ]);

  // Interleave field photos and herbarium JBRJ sheets for balanced visual variety
  const merged = [...fieldImgs.slice(0, 8), ...herbariumImgs.slice(0, 8)];
  const seen = new Set<string>();
  const candidates: TrustedImageCandidate[] = [];

  for (const item of merged) {
    if (seen.has(item.imageUrl)) continue;
    seen.add(item.imageUrl);
    const id = crypto.createHash('sha1').update(item.imageUrl).digest('hex').slice(0, 12);
    candidates.push({
      id,
      imageUrl: item.imageUrl,
      previewUrl: item.previewUrl,
      sourceName: item.sourceName,
      institution: item.institution,
      suggestedPart: item.suggestedPart,
      alreadyInDatabase: existingSourceUrls.has(item.imageUrl),
    });
  }

  return { species, candidates };
}

/**
 * Downloads ONLY verified image bytes from a strictly allowlisted trusted botanical host,
 * resizes/optimizes via sharp (max 1024px JPEG), and computes SHA-256 for exact deduplication.
 */
export async function downloadAndOptimizeTrustedImage(
  imageUrl: string
): Promise<{ imageBase64: string; sha256: string; normalizedUrl: string }> {
  const normalizedUrl = normalizeTrustedHttpsUrl(imageUrl);
  if (!normalizedUrl) {
    throw new Error(
      'URL não autorizada. Apenas imagens diretamente acessíveis de fontes científicas confiáveis são permitidas.'
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(normalizedUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'image/*',
        'User-Agent': 'SementIA-Botanical-ImageFeeder/1.0',
      },
    });
    if (!res.ok) {
      throw new Error(
        `A imagem na fonte externa não pôde ser carregada agora (HTTP ${res.status}).`
      );
    }

    const contentLength = Number(res.headers.get('content-length') || '0');
    if (contentLength > 25 * 1024 * 1024) {
      throw new Error('Imagem externa muito grande para importação direta.');
    }

    const rawBuffer = Buffer.from(await res.arrayBuffer());
    if (rawBuffer.length < 512) {
      throw new Error('Arquivo retornado pela fonte não contém uma imagem válida.');
    }

    // Validate actual image decoding & normalize with sharp (rejects HTML/text/non-images)
    const optimizedBuffer = await sharp(rawBuffer)
      .rotate()
      .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 84 })
      .toBuffer();

    const sha256 = crypto.createHash('sha256').update(optimizedBuffer).digest('hex');
    return {
      imageBase64: `data:image/jpeg;base64,${optimizedBuffer.toString('base64')}`,
      sha256,
      normalizedUrl,
    };
  } finally {
    clearTimeout(timer);
  }
}
