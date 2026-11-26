import {
  DEFAULT_ARBORETUM_WHATSAPP,
  DEFAULT_DATABASE_SOURCES,
} from '../data/arboretumCatalog';
import type {
  DatabaseSourceConfig,
  GalleryEntry,
  SpeciesRecord,
} from '../types/species';

const GALLERY_KEY = 'sementia_gallery_v1';
const CUSTOM_SPECIES_KEY = 'sementia_custom_species_v1';
const DB_SOURCES_KEY = 'sementia_db_sources_v1';
const WHATSAPP_KEY = 'sementia_arboretum_whatsapp_v1';

export function loadGallery(): GalleryEntry[] {
  try {
    const raw = localStorage.getItem(GALLERY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Strict rule: Minha Galeria only displays user-registered seeds (with image)
    // and never duplicates the same registered seed or leaks loose DB images.
    const seenSpecies = new Set<string>();
    const sanitized: GalleryEntry[] = [];
    for (const item of parsed as GalleryEntry[]) {
      if (
        !item ||
        item.sourceType !== 'scanned' ||
        !item.capturedImage ||
        !item.species?.scientificName
      ) {
        continue;
      }
      const key = item.species.scientificName.trim().toLowerCase();
      if (seenSpecies.has(key)) continue;
      seenSpecies.add(key);
      sanitized.push({
        ...item,
        species: {
          ...item.species,
          images: [item.capturedImage],
        },
      });
    }
    return sanitized;
  } catch {
    return [];
  }
}

export function saveGallery(entries: GalleryEntry[]): void {
  try {
    // Enforce strictly 1 image per registered seed entry
    const normalized = entries
      .filter((e) => e.sourceType === 'scanned' && Boolean(e.capturedImage))
      .slice(0, 40)
      .map((e) => ({
        ...e,
        species: {
          ...e.species,
          images: e.capturedImage ? [e.capturedImage] : [],
        },
      }));
    localStorage.setItem(GALLERY_KEY, JSON.stringify(normalized));
  } catch {
    // If quota exceeded due to large images, trim older items and retry once
    try {
      const compact = entries
        .filter((e) => e.sourceType === 'scanned' && Boolean(e.capturedImage))
        .slice(0, 15)
        .map((e) => ({
          ...e,
          species: {
            ...e.species,
            images: e.capturedImage ? [e.capturedImage] : [],
          },
        }));
      localStorage.setItem(GALLERY_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage failure silently in private browsing modes
    }
  }
}

export function loadCustomSpecies(): SpeciesRecord[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SPECIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomSpecies(species: SpeciesRecord[]): void {
  try {
    localStorage.setItem(CUSTOM_SPECIES_KEY, JSON.stringify(species));
  } catch {
    // Ignore storage failure
  }
}

export function loadDatabaseSources(): DatabaseSourceConfig[] {
  try {
    const raw = localStorage.getItem(DB_SOURCES_KEY);
    if (!raw) return DEFAULT_DATABASE_SOURCES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : DEFAULT_DATABASE_SOURCES;
  } catch {
    return DEFAULT_DATABASE_SOURCES;
  }
}

export function saveDatabaseSources(sources: DatabaseSourceConfig[]): void {
  try {
    localStorage.setItem(DB_SOURCES_KEY, JSON.stringify(sources));
  } catch {
    // Ignore storage failure
  }
}

export function loadArboretumWhatsApp(): string {
  try {
    const saved = localStorage.getItem(WHATSAPP_KEY)?.replace(/\D/g, '');
    if (!saved || saved === '5573999000000') {
      return DEFAULT_ARBORETUM_WHATSAPP;
    }
    return saved;
  } catch {
    return DEFAULT_ARBORETUM_WHATSAPP;
  }
}

export function saveArboretumWhatsApp(phoneDigits: string): void {
  try {
    const cleaned = phoneDigits.replace(/\D/g, '');
    if (cleaned.length >= 10) {
      localStorage.setItem(WHATSAPP_KEY, cleaned);
    }
  } catch {
    // Ignore storage failure
  }
}

/**
 * Compresses a captured or uploaded image to a crisp JPEG data URL suitable for
 * both AI identification upload and lightweight automatic persistence in Minha Galeria.
 */
export function compressImageToDataUrl(
  sourceDataUrl: string,
  maxDimension = 1024,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(sourceDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(sourceDataUrl);
      }
    };
    img.onerror = () => resolve(sourceDataUrl);
    img.src = sourceDataUrl;
  });
}

export function formatRecordDate(iso: string): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return '';
  }
}
