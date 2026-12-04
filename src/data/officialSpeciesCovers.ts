import dalbergiaNigraCover from '../assets/covers/dalbergia-nigra.webp';
import enterolobiumContortisiliquumCover from '../assets/covers/enterolobium-contortisiliquum.webp';
import enterolobiumGlazioviiCover from '../assets/covers/enterolobium-glaziovii.webp';
import macrolobiumLatifoliumCover from '../assets/covers/macrolobium-latifolium.webp';
import melanoxylonBraunaCover from '../assets/covers/melanoxylon-brauna.webp';
import paubrasiliaEchinataCover from '../assets/covers/paubrasilia-echinata.webp';
import schizolobiumParahybaCover from '../assets/covers/schizolobium-parahyba.webp';

/**
 * Capas oficiais embutidas diretamente no bundle do aplicativo (WebP leve)
 * para todas as 7 espécies do Banco de Dados Oficial.
 * Garante carregamento instantâneo no mobile/PWA sem depender de localStorage
 * ou caminhos externos temporários.
 */
export const OFFICIAL_SPECIES_COVERS: Record<string, string> = {
  'paubrasilia-echinata': paubrasiliaEchinataCover,
  'melanoxylon-brauna': melanoxylonBraunaCover,
  'enterolobium-contortisiliquum': enterolobiumContortisiliquumCover,
  'enterolobium-glaziovii': enterolobiumGlazioviiCover,
  'schizolobium-parahyba': schizolobiumParahybaCover,
  'macrolobium-latifolium': macrolobiumLatifoliumCover,
  'dalbergia-nigra': dalbergiaNigraCover,
};

const SCIENTIFIC_NAME_TO_COVER: Record<string, string> = {
  'paubrasilia echinata': paubrasiliaEchinataCover,
  'paubrasilia enchinata': paubrasiliaEchinataCover,
  'caesalpinia echinata': paubrasiliaEchinataCover,
  'melanoxylon brauna': melanoxylonBraunaCover,
  'enterolobium contortisiliquum': enterolobiumContortisiliquumCover,
  'enterolobium glaziovii': enterolobiumGlazioviiCover,
  'schizolobium parahyba': schizolobiumParahybaCover,
  'macrolobium latifolium': macrolobiumLatifoliumCover,
  'macrolobrum talifolium': macrolobiumLatifoliumCover,
  'dalbergia nigra': dalbergiaNigraCover,
};

function normalizeKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

export function getOfficialSpeciesCover(
  speciesId?: string,
  scientificName?: string
): string | null {
  if (speciesId && OFFICIAL_SPECIES_COVERS[speciesId]) {
    return OFFICIAL_SPECIES_COVERS[speciesId];
  }
  if (scientificName) {
    const norm = normalizeKey(scientificName);
    if (SCIENTIFIC_NAME_TO_COVER[norm]) {
      return SCIENTIFIC_NAME_TO_COVER[norm];
    }
  }
  return null;
}

/**
 * Monta a cadeia ordenada de URLs candidatas para exibição de capa de uma espécie:
 * 1) Capa oficial embutida no bundle (prioridade absoluta para espécies oficiais)
 * 2) Demais URLs válidas registradas na espécie (ignorando caminhos temporários /assets/aistudio/)
 */
export function getSpeciesCoverCandidates(
  speciesId: string,
  scientificName: string,
  urls: Array<string | undefined | null>
): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (u: string | undefined | null) => {
    if (!u || typeof u !== 'string') return;
    const trimmed = u.trim();
    if (!trimmed) return;
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      candidates.push(trimmed);
    }
  };

  const embedded = getOfficialSpeciesCover(speciesId, scientificName);
  pushUnique(embedded);

  for (const url of urls) {
    if (typeof url === 'string' && !url.includes('/assets/aistudio/')) {
      pushUnique(url);
    }
  }

  return candidates;
}
