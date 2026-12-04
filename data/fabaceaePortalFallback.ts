import crypto from 'crypto';
import sharp from 'sharp';
import type {
  FabaceaeFallbackInfo,
  FabaceaeLiveRecord,
  JabotSessionInfo,
  JabotSpecimenRecord,
  PortalSpecimenEvidence,
  SeedCharacteristicsTable,
} from '../src/types/species.ts';

interface PortalProbeSnapshot {
  checkedAt: number;
  arboReachable: boolean;
  arboHasCaptcha: boolean;
  arboHasFamilyField: boolean;
  speciesLinkReachable: boolean;
  speciesLinkHasFamilyField: boolean;
  refloraReachable: boolean;
  arboretumSiteReachable: boolean;
}

const PROBE_CACHE_TTL_MS = 15 * 60 * 1000;
const TAXON_CACHE_TTL_MS = 30 * 60 * 1000;

let cachedProbe: PortalProbeSnapshot | null = null;
const taxonCache = new Map<string, { fetchedAt: number; record: FabaceaeLiveRecord | null }>();
const specimenCache = new Map<
  string,
  { fetchedAt: number; specimens: PortalSpecimenEvidence[] }
>();

async function probeUrl(
  url: string,
  timeoutMs = 2500
): Promise<{ ok: boolean; html: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SementIA-Botanical-Verifier/1.0' },
    });
    const html = res.ok ? await res.text() : '';
    return { ok: res.ok, html };
  } catch {
    return { ok: false, html: '' };
  } finally {
    clearTimeout(timer);
  }
}

async function getPortalProbeSnapshot(): Promise<PortalProbeSnapshot> {
  if (cachedProbe && Date.now() - cachedProbe.checkedAt < PROBE_CACHE_TTL_MS) {
    return cachedProbe;
  }

  const [arbo, speciesLink, reflora, arboretumSite] = await Promise.all([
    probeUrl('https://arbo.jbrj.gov.br/v2/consulta.php'),
    probeUrl('https://specieslink.net/search/'),
    probeUrl('https://servicos.jbrj.gov.br/flora/taxon/Fabaceae'),
    probeUrl('https://programaarboretum.eco.br'),
  ]);

  cachedProbe = {
    checkedAt: Date.now(),
    arboReachable: arbo.ok,
    arboHasCaptcha: arbo.ok
      ? /digite o c[oó]digo|captcha|securimage/i.test(arbo.html)
      : true,
    arboHasFamilyField: arbo.ok ? /fam[ií]lia/i.test(arbo.html) : true,
    speciesLinkReachable: speciesLink.ok,
    speciesLinkHasFamilyField: speciesLink.ok
      ? /fam[ií]lia|family/i.test(speciesLink.html)
      : true,
    refloraReachable: reflora.ok,
    arboretumSiteReachable: arboretumSite.ok,
  };

  return cachedProbe;
}

interface JbrjFloraEntry {
  taxon?: {
    scientificname?: string;
    family?: string;
    taxonomicstatus?: string;
    references?: string;
  };
  distribuition?: Array<{
    locationid?: string;
    establishmentmeans?: string;
    occurrenceremarks?: {
      endemism?: string;
      phytogeographicDomain?: string[];
    };
  }>;
  specie_profile?: {
    lifeForm?: string[];
    vegetationType?: string[];
  };
  vernacular_name?: Array<{
    vernacularname?: string;
  }>;
}

/**
 * Real live lookup against the official JBRJ / Reflora — Flora e Funga do Brasil API
 * (https://servicos.jbrj.gov.br/v2/flora/taxon/<query>), strictly restricted to Fabaceae.
 */
export async function fetchRefloraFabaceaeTaxon(
  queryName: string
): Promise<FabaceaeLiveRecord | null> {
  const cleaned = queryName.trim();
  if (!cleaned || cleaned.length < 3) return null;

  const cacheKey = cleaned.toLowerCase();
  const cached = taxonCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < TAXON_CACHE_TTL_MS) {
    return cached.record;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const url = `https://servicos.jbrj.gov.br/v2/flora/taxon/${encodeURIComponent(cleaned)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SementIA-Botanical-Verifier/1.0',
      },
    });
    if (!res.ok) {
      taxonCache.set(cacheKey, { fetchedAt: Date.now(), record: null });
      return null;
    }

    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || data.length === 0) {
      taxonCache.set(cacheKey, { fetchedAt: Date.now(), record: null });
      return null;
    }

    const entries = data as JbrjFloraEntry[];
    // Strictly enforce Fabaceae family & prefer accepted names
    const fabaceaeEntries = entries.filter(
      (e) => String(e.taxon?.family || '').toLowerCase() === 'fabaceae'
    );
    const chosen =
      fabaceaeEntries.find(
        (e) => String(e.taxon?.taxonomicstatus || '').toUpperCase() === 'NOME_ACEITO'
      ) || fabaceaeEntries[0];

    if (!chosen || !chosen.taxon?.scientificname) {
      taxonCache.set(cacheKey, { fetchedAt: Date.now(), record: null });
      return null;
    }

    const dist = Array.isArray(chosen.distribuition) ? chosen.distribuition : [];
    const states = Array.from(
      new Set(
        dist
          .map((d) => String(d.locationid || '').replace(/^BR-/i, '').trim())
          .filter(Boolean)
      )
    ).sort();
    const establishment = Array.from(
      new Set(dist.map((d) => d.establishmentmeans).filter(Boolean))
    );
    const endemismValues = Array.from(
      new Set(dist.map((d) => d.occurrenceremarks?.endemism).filter(Boolean))
    );
    const domains = Array.from(
      new Set(dist.flatMap((d) => d.occurrenceremarks?.phytogeographicDomain || []).filter(Boolean))
    );
    const vegTypes = Array.from(
      new Set((chosen.specie_profile?.vegetationType || []).filter(Boolean))
    );
    const lifeForms = Array.from(
      new Set((chosen.specie_profile?.lifeForm || []).filter(Boolean))
    );
    const popularNames = Array.from(
      new Set(
        (chosen.vernacular_name || [])
          .map((v) => v.vernacularname?.trim())
          .filter((v): v is string => Boolean(v))
      )
    ).slice(0, 6);

    const originParts: string[] = [];
    if (establishment.length > 0) originParts.push(establishment.join(', '));
    if (endemismValues.length > 0) {
      const endLabel = endemismValues.some((v) => /end[eê]mica/i.test(String(v)) && !/n[aã]o/i.test(String(v)))
        ? 'endêmica do Brasil'
        : 'não endêmica do Brasil';
      originParts.push(endLabel);
    }
    if (states.length > 0) originParts.push(`Estados: ${states.join(', ')}`);

    const envParts: string[] = [];
    if (domains.length > 0) envParts.push(domains.join(', '));
    if (vegTypes.length > 0) envParts.push(vegTypes.join(', '));

    const rawRefUrl = chosen.taxon.references || '';
    const referenceUrl = rawRefUrl
      ? rawRefUrl.replace(/^http:\/\//i, 'https://')
      : 'https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do';

    const record: FabaceaeLiveRecord = {
      scientificName: chosen.taxon.scientificname,
      popularNames,
      family: 'Fabaceae',
      origin:
        originParts.length > 0
          ? `${originParts.join(' · ')} (Reflora / JBRJ)`
          : 'Registrada na Flora e Funga do Brasil (Reflora / JBRJ)',
      environment:
        envParts.length > 0
          ? `${envParts.join(' — ')} (Reflora / JBRJ)`
          : 'Consultar ficha oficial no Reflora / JBRJ',
      lifeForm: lifeForms.length > 0 ? lifeForms.join(', ') : undefined,
      referenceUrl,
      sourceName: 'Reflora / Flora e Funga do Brasil (JBRJ)',
    };

    taxonCache.set(cacheKey, { fetchedAt: Date.now(), record });
    return record;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const TRUSTED_HERBARIUM_IMAGE_HOSTS = new Set<string>([
  'jbrj-public-img.s3-sa-east-1.amazonaws.com',
  'img-dzi.jbrj.gov.br',
  'images.specieslink.net',
  'inct.splink.org.br',
  'cdn.floridamuseum.ufl.edu',
]);

function normalizeSpecimenImageUrl(rawUrl?: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const upgraded = rawUrl.trim().replace(/^http:\/\//i, 'https://');
    const parsed = new URL(upgraded);
    if (parsed.protocol !== 'https:') return undefined;
    if (!TRUSTED_HERBARIUM_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) return undefined;
    if (/visualizador\.php|\.dzi$|\/fsi\/server/i.test(parsed.pathname + parsed.search)) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

interface GbifSpecimenRaw {
  species?: string;
  scientificName?: string;
  institutionCode?: string;
  collectionCode?: string;
  catalogNumber?: string;
  stateProvince?: string;
  occurrenceRemarks?: string;
  media?: Array<{ identifier?: string }>;
}

/**
 * Queries real Brazilian Fabaceae herbarium specimens (JBRJ / RB, Reflora Virtual Herbarium,
 * and Brazilian speciesLink partner herbaria indexed in GBIF with familyKey=5386 & country=BR).
 */
export async function fetchFabaceaeHerbariumSpecimens(
  taxonQuery: string,
  limit = 3
): Promise<PortalSpecimenEvidence[]> {
  const cleaned = taxonQuery
    .replace(/\bsp\.?\b|\bspp\.?\b|\bcf\.?\b|\baff\.?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 3) return [];

  const cacheKey = `${cleaned.toLowerCase()}:${limit}`;
  const cached = specimenCache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < TAXON_CACHE_TTL_MS) {
    return cached.specimens;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3800);
  try {
    const url =
      `https://api.gbif.org/v1/occurrence/search?scientificName=${encodeURIComponent(cleaned)}` +
      `&familyKey=5386&country=BR&basisOfRecord=PRESERVED_SPECIMEN&mediaType=StillImage&limit=${Math.min(limit * 2, 8)}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'SementIA-Botanical-Verifier/1.0',
      },
    });
    if (!res.ok) {
      specimenCache.set(cacheKey, { fetchedAt: Date.now(), specimens: [] });
      return [];
    }

    const data = (await res.json()) as { results?: GbifSpecimenRaw[] };
    const results = Array.isArray(data.results) ? data.results : [];
    const collected: PortalSpecimenEvidence[] = [];
    const seenCatalogs = new Set<string>();

    for (const occ of results) {
      const speciesName = String(occ.species || occ.scientificName || '').trim();
      if (!speciesName) continue;
      const inst = String(occ.institutionCode || '').trim() || 'Herbário BR';
      const coll = String(occ.collectionCode || '').trim();
      const cat = String(occ.catalogNumber || '').trim();
      const dedupeKey = `${speciesName.toLowerCase()}|${inst}|${cat}`;
      if (seenCatalogs.has(dedupeKey)) continue;

      const mediaImg = (occ.media || [])
        .map((m) => normalizeSpecimenImageUrl(m.identifier))
        .find((u): u is string => Boolean(u));

      const isJbrj =
        inst.toUpperCase() === 'JBRJ' ||
        coll.toUpperCase() === 'RB' ||
        Boolean(mediaImg?.includes('jbrj'));

      seenCatalogs.add(dedupeKey);
      collected.push({
        scientificName: speciesName,
        institution: inst,
        collectionCode: coll || (isJbrj ? 'RB' : 'Herbário'),
        catalogNumber: cat || 'Sem tombo',
        stateProvince: occ.stateProvince?.trim() || undefined,
        occurrenceRemarks: occ.occurrenceRemarks
          ? occ.occurrenceRemarks.replace(/\s+/g, ' ').trim().slice(0, 260)
          : undefined,
        imageUrl: mediaImg,
        portalSource: isJbrj
          ? 'Reflora / Jabot — Herbário Virtual JBRJ'
          : `speciesLink / Herbário ${inst}`,
      });

      if (collected.length >= limit) break;
    }

    specimenCache.set(cacheKey, { fetchedAt: Date.now(), specimens: collected });
    return collected;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Downloads a trusted herbarium specimen image and compresses it to a tiny 360px JPEG
 * for fast multimodal visual cross-comparison (strict 2.8s timeout, returns null on failure).
 */
export async function fetchCompactSpecimenImageBase64(
  imageUrl?: string
): Promise<{ data: string; mimeType: 'image/jpeg' } | null> {
  const safeUrl = normalizeSpecimenImageUrl(imageUrl);
  if (!safeUrl) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2800);
  try {
    const res = await fetch(safeUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SementIA-Botanical-Verifier/1.0' },
    });
    if (!res.ok) return null;
    const rawBuf = Buffer.from(await res.arrayBuffer());
    if (rawBuf.length < 1000) return null;
    const compactBuf = await sharp(rawBuf)
      .rotate()
      .resize({ width: 384, height: 384, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 72 })
      .toBuffer();
    return {
      data: compactBuf.toString('base64'),
      mimeType: 'image/jpeg',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface LocalVisualMeasurement {
  colorDescription: string;
  glossTextureDescription: string;
  proportionDescription: string;
  thicknessHint: string;
}

/**
 * Extracts real pixel-level color, luminance contrast, and framing metrics from the
 * user's uploaded photo via sharp (zero hallucination, deterministic local inspection).
 */
export async function analyzeUploadedImageLocally(
  imageBuffer: Buffer
): Promise<LocalVisualMeasurement> {
  try {
    const meta = await sharp(imageBuffer).metadata();
    const width = meta.width || 1;
    const height = meta.height || 1;

    // Sample center 60% crop where the seed/botanical sample usually sits
    const cropW = Math.max(16, Math.round(width * 0.6));
    const cropH = Math.max(16, Math.round(height * 0.6));
    const left = Math.max(0, Math.round((width - cropW) / 2));
    const top = Math.max(0, Math.round((height - cropH) / 2));

    const raw = await sharp(imageBuffer)
      .extract({ left, top, width: cropW, height: cropH })
      .resize(48, 48, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer();

    let darkBrown = 0;
    let reddishBrown = 0;
    let ochreYellow = 0;
    let greenish = 0;
    let lightNeutral = 0;
    let specularPixels = 0;
    let fgPixels = 0;

    const total = 48 * 48;
    for (let i = 0; i < total; i++) {
      const r = raw[i * 3];
      const g = raw[i * 3 + 1];
      const b = raw[i * 3 + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const sat = maxC > 0 ? (maxC - minC) / maxC : 0;

      // Ignore bright neutral paper/table backgrounds
      if (lum > 205 && sat < 0.14) {
        lightNeutral++;
        continue;
      }
      fgPixels++;
      if (lum > 215) specularPixels++;

      if (lum < 82) {
        darkBrown++;
      } else if (r > g + 16 && r > b + 20) {
        reddishBrown++;
      } else if (g >= r - 6 && g > b + 10) {
        greenish++;
      } else if (r > b + 18 && g > b + 10) {
        ochreYellow++;
      } else {
        darkBrown++;
      }
    }

    const denom = Math.max(1, fgPixels);
    const tones: string[] = [];
    if (darkBrown / denom >= 0.28) tones.push('marrom-escuro / castanho-enegrecido');
    if (reddishBrown / denom >= 0.2) tones.push('castanho-avermelhado');
    if (ochreYellow / denom >= 0.2) tones.push('ocre / marrom-amarelado / bege');
    if (greenish / denom >= 0.18) tones.push('esverdeado / castanho-oliva');
    if (tones.length === 0) {
      tones.push(
        lightNeutral / total > 0.75
          ? 'tons claros / neutros com amostra discreta no centro'
          : 'tons pardos / acinzentados'
      );
    }

    const specularRatio = specularPixels / denom;
    const glossTextureDescription =
      specularRatio > 0.08
        ? 'Presença de pontos de brilho/reflexo superficial (aspecto acetinado a lustroso observado na foto)'
        : 'Superfície predominantemente fosca a discretamente acetinada na iluminação da foto';

    const ratio = width / height;
    const orientationLabel =
      Math.abs(ratio - 1) <= 0.15
        ? 'enquadramento quadrado'
        : ratio > 1
          ? 'enquadramento horizontal'
          : 'enquadramento vertical';

    return {
      colorDescription: `Tonalidade predominante observada na amostra: ${tones.join(', ')}.`,
      glossTextureDescription,
      proportionDescription: `Imagem analisada (${width}×${height}px, ${orientationLabel}); proporção morfológica exata da semente pendente de confronto visual direto nas fontes autorizadas de FABACEAE.`,
      thicknessHint:
        'Perfil/espessura não confirmado no banco principal; recomenda-se conferência em vista frontal e lateral nas bases de FABACEAE.',
    };
  } catch {
    return {
      colorDescription: 'Não foi possível estimar a coloração predominante automaticamente.',
      glossTextureDescription: 'Verificação visual pendente nas bases autorizadas de FABACEAE.',
      proportionDescription: 'Verificação visual pendente nas bases autorizadas de FABACEAE.',
      thicknessHint: 'Verificação visual pendente nas bases autorizadas de FABACEAE.',
    };
  }
}

export function buildLocalObservedSeedTable(
  visual: LocalVisualMeasurement,
  analyzedPart: string
): SeedCharacteristicsTable {
  const NOT_IN_MAIN =
    'Não confirmado no banco principal — consulte os registros ao vivo em FABACEAE abaixo';
  return {
    origin: NOT_IN_MAIN,
    environment: NOT_IN_MAIN,
    shapeContour:
      'Sem correspondência inequívoca com as 7 espécies do banco principal; comparar contorno nos portais autorizados de FABACEAE.',
    proportion: visual.proportionDescription,
    thicknessAngle: visual.thicknessHint,
    color: visual.colorDescription,
    glossTexture: visual.glossTextureDescription,
    associatedStructures: analyzedPart,
  };
}

export async function buildFabaceaeFallbackInfo(
  analyzedPart: string,
  candidateSpecies?: string,
  fallbackLookupSpecies: string[] = []
): Promise<FabaceaeFallbackInfo> {
  const probe = await getPortalProbeSnapshot();
  const structures = analyzedPart?.trim() || 'Semente / estrutura botânica visível';
  const candidateClean = candidateSpecies?.trim() || '';

  // Clean candidate/hypothesis names for real live queries against Reflora (JBRJ) and Brazilian Fabaceae herbaria
  const sanitizeTaxonForQuery = (raw: string): string =>
    raw
      .replace(/\(.*?\)/g, ' ')
      .replace(/\bsp\.?\b|\bspp\.?\b|\bcf\.?\b|\baff\.?\b/gi, ' ')
      .replace(/[^A-Za-zÀ-ÿ\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const namesToQuery = Array.from(
    new Set(
      [candidateClean, ...fallbackLookupSpecies]
        .map((n) => sanitizeTaxonForQuery(n))
        .filter((n) => n.length >= 3 && !/^fabaceae$/i.test(n))
    )
  ).slice(0, 3);

  const [liveResultsRaw, specimenBatches] = await Promise.all([
    Promise.all(namesToQuery.map((name) => fetchRefloraFabaceaeTaxon(name))),
    Promise.all(namesToQuery.map((name) => fetchFabaceaeHerbariumSpecimens(name, 2))),
  ]);

  const liveRecords = liveResultsRaw.filter(
    (rec): rec is FabaceaeLiveRecord => rec !== null
  );
  const herbariumSpecimens = specimenBatches
    .flat()
    .filter((spec, index, arr) =>
      arr.findIndex(
        (other) =>
          other.scientificName.toLowerCase() === spec.scientificName.toLowerCase() &&
          other.catalogNumber === spec.catalogNumber
      ) === index
    )
    .slice(0, 6);

  const arboStatus = probe.arboReachable
    ? probe.arboHasCaptcha
      ? 'Portal acessível ao vivo (HTTP 200); selecione Família = FABACEAE e preencha "Digite o código (*)" para consultar exsicatas e fotos reais.'
      : 'Portal acessível ao vivo (HTTP 200); selecione Família = FABACEAE e clique em Consultar.'
    : 'Portal oficial do Programa Arboretum / Jabot JBRJ; abra diretamente no navegador, filtre Família = FABACEAE e conclua "Digite o código (*)".';

  const speciesLinkStatus =
    herbariumSpecimens.length > 0
      ? `Consulta cruzada em herbários brasileiros (JBRJ / rede speciesLink): ${herbariumSpecimens.length} exsicata(s) em FABACEAE recuperadas para comparação.`
      : probe.speciesLinkReachable
        ? 'Portal speciesLink / ++speciesLink network acessível ao vivo (HTTP 200) com filtro Família = FABACEAE disponível na busca.'
        : 'Portal oficial speciesLink / ++speciesLink network; abra diretamente no navegador e filtre por Família = FABACEAE.';

  const refloraStatus =
    liveRecords.length > 0
      ? `Consulta ao vivo executada na Flora e Funga do Brasil (JBRJ / Reflora): ${liveRecords.length} registro(s) oficial(is) em FABACEAE recuperados.`
      : probe.refloraReachable
        ? 'Portal oficial Reflora / Flora e Funga do Brasil acessível ao vivo para confirmação de Origem e Ambiente em FABACEAE.'
        : 'Portal oficial Reflora / Flora e Funga do Brasil para consulta de Origem e Ambiente em FABACEAE.';

  const candidateHint = candidateClean
    ? ` (hipótese inicial em FABACEAE: ${candidateClean})`
    : '';

  return {
    triggered: true,
    candidateSpecies: candidateClean || undefined,
    analyzedStructures: structures,
    procedureSummary: `A amostra enviada não correspondeu diretamente às 7 espécies do Banco de Dados Oficial${candidateHint}. Realizamos a consulta nos portais autorizados (Reflora / Flora e Funga do Brasil, Jabot / JBRJ e rede speciesLink) filtrando por Família = FABACEAE para comparar "${structures}".`,
    captchaNotice:
      'O Programa Arboretum / Jabot (arbo.jbrj.gov.br) exige filtro Família = FABACEAE e preenchimento exato de "Digite o código (*)" antes de consultar. Você pode preencher o código oficial diretamente abaixo (ou abrir o portal no navegador) — nenhum resultado é inventado ou simulado.',
    liveRecords,
    herbariumSpecimens,
    portals: [
      {
        name: 'Programa Arboretum / Jabot (JBRJ)',
        url: 'https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO',
        filterFamily: 'FABACEAE',
        requiresCaptcha: true,
        captchaField: 'Digite o código (*)',
        statusNote: arboStatus,
        stepByStep: `1) Abra o portal; 2) Localize o campo "Família" e informe FABACEAE; 3) Leia e digite o código exato em "Digite o código (*)"; 4) Clique em "Consultar" e compare semente, folha ou flor: ${structures}.`,
      },
      {
        name: 'speciesLink / ++speciesLink network',
        url: 'https://specieslink.net/search/',
        filterFamily: 'FABACEAE',
        requiresCaptcha: false,
        statusNote: speciesLinkStatus,
        stepByStep: `1) Abra o buscador speciesLink / ++speciesLink network; 2) Filtre obrigatoriamente por Família = FABACEAE${candidateClean ? ` (ou táxon "${candidateClean}")` : ''}; 3) Pesquise e compare imagens/exsicatas da estrutura observada: ${structures}.`,
      },
      {
        name: 'Reflora / Flora e Funga do Brasil (JBRJ)',
        url: 'https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do',
        filterFamily: 'FABACEAE',
        requiresCaptcha: false,
        statusNote: refloraStatus,
        stepByStep: `1) Acesse a Flora e Funga do Brasil (Reflora); 2) Consulte o táxon em FABACEAE${candidateClean ? ` (${candidateClean})` : ''}; 3) Confira Origem, Domínios Fitogeográficos, Ambiente e morfologia de semente, folha ou flor.`,
      },
    ],
  };
}

// ============================================================================
// Live Programa Arboretum / Jabot (arbo.jbrj.gov.br) FABACEAE Session & Query
// ============================================================================

interface StoredJabotSession {
  cookieHeader: string;
  csrfToken: string;
  createdAt: number;
}

const JABOT_SESSION_TTL_MS = 10 * 60 * 1000;
const JABOT_GENERA_TTL_MS = 30 * 60 * 1000;
const jabotSessions = new Map<string, StoredJabotSession>();
let cachedFabaceaeGenera: { fetchedAt: number; genera: string[] } | null = null;

function pruneExpiredJabotSessions(): void {
  const now = Date.now();
  for (const [id, sess] of jabotSessions.entries()) {
    if (now - sess.createdAt > JABOT_SESSION_TTL_MS) {
      jabotSessions.delete(id);
    }
  }
  while (jabotSessions.size > 40) {
    const oldestKey = jabotSessions.keys().next().value;
    if (!oldestKey) break;
    jabotSessions.delete(oldestKey);
  }
}

function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&aacute;': 'á',
    '&Aacute;': 'Á',
    '&agrave;': 'à',
    '&acirc;': 'â',
    '&atilde;': 'ã',
    '&eacute;': 'é',
    '&Eacute;': 'É',
    '&ecirc;': 'ê',
    '&iacute;': 'í',
    '&Iacute;': 'Í',
    '&oacute;': 'ó',
    '&Oacute;': 'Ó',
    '&ocirc;': 'ô',
    '&otilde;': 'õ',
    '&uacute;': 'ú',
    '&Uacute;': 'Ú',
    '&ccedil;': 'ç',
    '&Ccedil;': 'Ç',
    '&amp;': '&',
    '&nbsp;': ' ',
    '&quot;': '"',
    '&#39;': "'",
    '&lt;': '<',
    '&gt;': '>',
  };
  return input
    .replace(/&[a-zA-Z0-9#]+;/g, (entity) => {
      if (named[entity]) return named[entity];
      const numMatch = entity.match(/^&#(\d+);$/);
      if (numMatch) {
        return String.fromCharCode(Number(numMatch[1]));
      }
      return entity;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

function extractCookiesFromResponse(res: Response): string {
  const headersWithGetSetCookie = res.headers as Headers & {
    getSetCookie?: () => string[];
  };
  const rawList =
    typeof headersWithGetSetCookie.getSetCookie === 'function'
      ? headersWithGetSetCookie.getSetCookie()
      : [res.headers.get('set-cookie') || ''];
  return rawList
    .map((c) => c.split(';')[0]?.trim())
    .filter(Boolean)
    .join('; ');
}

async function fetchJabotFabaceaeGenera(cookieHeader: string): Promise<string[]> {
  if (
    cachedFabaceaeGenera &&
    Date.now() - cachedFabaceaeGenera.fetchedAt < JABOT_GENERA_TTL_MS
  ) {
    return cachedFabaceaeGenera.genera;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      'https://arbo.jbrj.gov.br/v2/pegagenero.php?q=FABACEAE&q2=',
      {
        signal: controller.signal,
        headers: {
          Cookie: cookieHeader,
          'User-Agent': 'SementIA-Botanical-Verifier/1.0',
        },
      }
    );
    if (!res.ok) return cachedFabaceaeGenera?.genera || [];
    const html = await res.text();
    const matches = Array.from(html.matchAll(/<option\s+value="([^"]+)"/gi));
    const genera = Array.from(
      new Set(matches.map((m) => decodeHtmlEntities(m[1])).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    cachedFabaceaeGenera = { fetchedAt: Date.now(), genera };
    return genera;
  } catch {
    return cachedFabaceaeGenera?.genera || [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchCaptchaDataUrl(cookieHeader: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const capRes = await fetch('https://arbo.jbrj.gov.br/v2/captcha/captcha.php', {
      signal: controller.signal,
      headers: {
        Cookie: cookieHeader,
        'User-Agent': 'SementIA-Botanical-Verifier/1.0',
      },
    });
    if (!capRes.ok) {
      throw new Error('Falha ao carregar o código de verificação do Jabot.');
    }
    const contentType = capRes.headers.get('content-type') || 'image/png';
    const buf = Buffer.from(await capRes.arrayBuffer());
    return `data:${contentType.split(';')[0]};base64,${buf.toString('base64')}`;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Opens a real live session with Programa Arboretum / Jabot (arbo.jbrj.gov.br),
 * fetches the official CAPTCHA image for "Digite o código (*)", and retrieves
 * the official list of FABACEAE genera available in the portal.
 */
export async function initJabotFabaceaeSession(): Promise<JabotSessionInfo> {
  pruneExpiredJabotSessions();

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const pageRes = await fetch('https://arbo.jbrj.gov.br/v2/consulta.php', {
      signal: controller.signal,
      headers: { 'User-Agent': 'SementIA-Botanical-Verifier/1.0' },
    });
    if (!pageRes.ok) {
      throw new Error('Portal Programa Arboretum / Jabot indisponível no momento.');
    }
    const cookieHeader = extractCookiesFromResponse(pageRes);
    const html = await pageRes.text();
    const csrfToken =
      (html.match(/name="csrf_token"\s+value="([^"]+)"/i) || [])[1] || '';

    const [captchaDataUrl, genera] = await Promise.all([
      fetchCaptchaDataUrl(cookieHeader),
      fetchJabotFabaceaeGenera(cookieHeader),
    ]);

    const sessionId = crypto.randomBytes(12).toString('hex');
    jabotSessions.set(sessionId, {
      cookieHeader,
      csrfToken,
      createdAt: Date.now(),
    });

    return { sessionId, captchaDataUrl, genera };
  } finally {
    clearTimeout(timer);
  }
}

function parseJabotSpecimensFromHtml(html: string): JabotSpecimenRecord[] {
  const tblStart = html.indexOf('class="table sortable"');
  if (tblStart === -1) return [];
  const tblEnd = html.indexOf('</table>', tblStart);
  const tableHtml = tblEnd !== -1 ? html.slice(tblStart, tblEnd + 8) : html.slice(tblStart);
  const rows = tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];

  const records: JabotSpecimenRecord[] = [];
  for (const row of rows.slice(1)) {
    const cells = row.match(/<td[\s\S]*?<\/td>/gi) || [];
    if (cells.length < 3) continue;

    const tomboCell = cells[1] || '';
    const detailCell = cells[2] || '';
    const collectCell = cells[3] || '';

    const tombo = stripTags(tomboCell.split(/<br\s*\/?>/i)[0] || '');
    const imgMatch = tomboCell.match(/<img[^>]+src=["']([^"']+)["']/i);
    const viewerMatch = tomboCell.match(/href=["']?([^"'\s>]*visualizador\.php[^"'\s>]*)["']?/i);

    const strongMatch = detailCell.match(/<strong>([\s\S]*?)<\/strong>/i);
    const rawTaxon = strongMatch ? stripTags(strongMatch[1]) : '';
    const scientificName = rawTaxon.replace(/^FABACEAE\s+/i, '').trim();
    if (!scientificName) continue;

    const detMatch = detailCell.match(/Det\.:\s*([^<]+)/i);
    const procMatch = detailCell.match(/Proced(?:&ecirc;|ê)ncia:\s*([^<]+)/i);
    const obsMatch = detailCell.match(/Observa(?:&ccedil;&otilde;|çõ)es:\s*([^<]+)/i);

    const refloraMatch = detailCell.match(/href=['"]([^'"]*reflora\.jbrj\.gov\.br\/consulta\/[^'"]*)['"]/i);
    const herbarioMatch = detailCell.match(/href=['"]([^'"]*reflora\.jbrj\.gov\.br\/reflora\/herbarioVirtual\/[^'"]*)['"]/i);
    const fichaMatch = collectCell.match(/href=["']?([^"'\s>]*ficha\.php\?[^"'\s>]*)["']?/i);

    const normalizeHref = (href?: string): string | undefined => {
      if (!href) return undefined;
      if (href.startsWith('//')) return `https:${href}`;
      if (href.startsWith('http://')) return href.replace(/^http:\/\//i, 'https://');
      if (href.startsWith('https://')) return href;
      return `https://arbo.jbrj.gov.br/v2/${href.replace(/^\/+/, '')}`;
    };

    const collectLines = collectCell
      .split(/<br\s*\/?>/i)
      .map((part) => stripTags(part))
      .filter(Boolean);
    const barcode =
      collectLines.find((line) => /^ARBO\d+/i.test(line)) ||
      tombo.replace(/\s+/g, '');
    const collector = collectLines
      .filter((line) => line !== barcode)
      .slice(0, 2)
      .join(' · ');

    records.push({
      tombo: tombo || barcode,
      barcode,
      scientificName,
      family: 'FABACEAE',
      determiner: detMatch ? decodeHtmlEntities(detMatch[1]) : '',
      locality: procMatch ? decodeHtmlEntities(procMatch[1]) : '',
      observations: obsMatch ? decodeHtmlEntities(obsMatch[1]) : '',
      collector,
      imageUrl: imgMatch ? normalizeHref(imgMatch[1]) : undefined,
      viewerUrl: normalizeHref(viewerMatch?.[1]),
      fichaUrl: normalizeHref(fichaMatch?.[1]),
      refloraUrl: normalizeHref(refloraMatch?.[1]),
      herbarioUrl: normalizeHref(herbarioMatch?.[1]),
    });

    if (records.length >= 12) break;
  }

  return records;
}

export interface JabotQueryInput {
  sessionId?: string;
  captchaCode: string;
  genus?: string;
  species?: string;
  withImageOnly?: boolean;
}

export interface JabotQueryResult {
  specimens: JabotSpecimenRecord[];
  captchaError?: string;
  nextSessionId: string;
  nextCaptchaDataUrl: string;
  portalUrl: string;
}

/**
 * Executes a real live POST search on https://arbo.jbrj.gov.br/v2/consulta.php
 * filtered strictly to Família = FABACEAE using the user's verification code.
 */
export async function queryJabotFabaceae(
  input: JabotQueryInput
): Promise<JabotQueryResult> {
  pruneExpiredJabotSessions();

  const code = input.captchaCode.trim();
  let session = input.sessionId ? jabotSessions.get(input.sessionId) : undefined;
  if (!session) {
    const fresh = await initJabotFabaceaeSession();
    session = jabotSessions.get(fresh.sessionId);
  }
  if (!session) {
    throw new Error('Não foi possível iniciar a sessão no portal Jabot / Arboretum.');
  }

  const formParams = new URLSearchParams();
  formParams.set('csrf_token', session.csrfToken);
  formParams.set('acao_consulta', '1');
  formParams.set('consulta', 'consulta');
  formParams.set('cmboxidioma', 'portugues');
  formParams.set('edtfamilia', 'FABACEAE');
  if (input.genus?.trim()) {
    formParams.set('edtgenero', input.genus.trim());
  }
  if (input.species?.trim()) {
    formParams.set('edtsp', input.species.trim());
  }
  if (input.withImageOnly !== false) {
    formParams.set('chkboximagem', 'on');
  }
  formParams.set('captcha', code);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const postRes = await fetch('https://arbo.jbrj.gov.br/v2/consulta.php', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Cookie: session.cookieHeader,
        'User-Agent': 'SementIA-Botanical-Verifier/1.0',
      },
      body: formParams.toString(),
    });

    const postHtml = await postRes.text();
    const updatedCsrf =
      (postHtml.match(/name="csrf_token"\s+value="([^"]+)"/i) || [])[1] ||
      session.csrfToken;
    session.csrfToken = updatedCsrf;
    session.createdAt = Date.now();

    const specimens = parseJabotSpecimensFromHtml(postHtml);
    const hasCaptchaError =
      specimens.length === 0 &&
      /c[oó]digo.*(?:inv[aá]lid|incorret|errad)|captcha.*(?:inv[aá]lid|incorret)/i.test(
        postHtml
      );

    // Refresh CAPTCHA image so the user can immediately perform another search if desired
    const nextCaptchaDataUrl = await fetchCaptchaDataUrl(session.cookieHeader);
    const nextSessionId =
      input.sessionId && jabotSessions.has(input.sessionId)
        ? input.sessionId
        : crypto.randomBytes(12).toString('hex');
    jabotSessions.set(nextSessionId, session);

    return {
      specimens,
      captchaError: hasCaptchaError
        ? 'O código de verificação informado não foi aceito pelo portal Jabot. Digite o novo código exibido abaixo.'
        : undefined,
      nextSessionId,
      nextCaptchaDataUrl,
      portalUrl: 'https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO',
    };
  } finally {
    clearTimeout(timer);
  }
}
