import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  FileText,
  Globe,
  ImagePlus,
  Leaf,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Sun,
  SwitchCamera,
} from 'lucide-react';
import type {
  FabaceaeLiveRecord,
  IdentifyApiResponse,
  JabotSessionInfo,
  JabotSpecimenRecord,
  SpeciesRecord,
  VerificationFailureReport,
} from '../types/species';
import {
  clearScanState,
  loadScanState,
  saveScanState,
} from '../utils/sessionPersistence';
import { compressImageToDataUrl } from '../utils/storage';
import { BrandLogo, CameraLeafIcon } from './BrandLogo';

interface ScanViewProps {
  accountId: string;
  authToken: string | null;
  catalog: SpeciesRecord[];
  enabledDatabaseNames: string[];
  onSpeciesIdentified: (
    species: SpeciesRecord,
    capturedImage: string,
    originAccountId: string,
    requestId: string
  ) => void;
}

function generateStatelessRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `req_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Tela de Escanear fiel à Página 6 do PDF APP - SEMENTIA adaptada ao tema escuro,
 * operando em modo de verificação exclusiva nos PDFs de referência.
 */
export const ScanView: React.FC<ScanViewProps> = ({
  accountId,
  authToken,
  catalog,
  enabledDatabaseNames,
  onSpeciesIdentified,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const requestIdRef = useRef(0);
  const activeAnalysisRequestIdRef = useRef<string | null>(null);
  const activeAbortControllerRef = useRef<AbortController | null>(null);
  const isAnalyzingRef = useRef(false);
  const mountedAccountIdRef = useRef(accountId);
  mountedAccountIdRef.current = accountId;

  const initialSaved = useRef(loadScanState(accountId)).current;

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [isRequestingCamera, setIsRequestingCamera] = useState(false);
  const [cameraFlash, setCameraFlash] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(
    initialSaved?.capturedImage ?? null
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisPhase, setAnalysisPhase] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [canRetryCurrentImage, setCanRetryCurrentImage] = useState(false);
  const [verificationReport, setVerificationReport] =
    useState<VerificationFailureReport | null>(
      initialSaved?.verificationReport ?? null
    );
  const [referencePdfCount, setReferencePdfCount] = useState<number | null>(null);
  const [referenceSpeciesNames, setReferenceSpeciesNames] = useState<string[]>([]);
  const [fabaceaeQuery, setFabaceaeQuery] = useState(initialSaved?.fabaceaeQuery ?? '');
  const [searchingFabaceae, setSearchingFabaceae] = useState(false);
  const [customFabaceaeResult, setCustomFabaceaeResult] = useState<{
    searched: string;
    record: FabaceaeLiveRecord | null;
  } | null>(initialSaved?.customFabaceaeResult ?? null);

  // Interactive Stage 2: "Pedir identificação nos sites autorizados (FABACEAE)"
  const [externalPanelOpen, setExternalPanelOpen] = useState(
    initialSaved?.externalPanelOpen ?? false
  );
  const [selectedStructure, setSelectedStructure] = useState<
    'Semente' | 'Folha' | 'Flor' | 'Fruto / Vagem' | 'Casca / Ramo'
  >(initialSaved?.selectedStructure ?? 'Semente');
  const [jabotSession, setJabotSession] = useState<JabotSessionInfo | null>(
    initialSaved?.jabotSession ?? null
  );
  const [loadingJabotSession, setLoadingJabotSession] = useState(false);
  const [jabotSessionError, setJabotSessionError] = useState<string | null>(null);
  const [jabotGenus, setJabotGenus] = useState(initialSaved?.jabotGenus ?? '');
  const [jabotSpecies, setJabotSpecies] = useState(initialSaved?.jabotSpecies ?? '');
  const [jabotCaptchaCode, setJabotCaptchaCode] = useState(
    initialSaved?.jabotCaptchaCode ?? ''
  );
  const [jabotWithImageOnly, setJabotWithImageOnly] = useState(
    initialSaved?.jabotWithImageOnly ?? true
  );
  const [queryingJabot, setQueryingJabot] = useState(false);
  const [jabotResults, setJabotResults] = useState<JabotSpecimenRecord[]>(
    initialSaved?.jabotResults ?? []
  );
  const [jabotQueriedOnce, setJabotQueriedOnce] = useState(
    initialSaved?.jabotQueriedOnce ?? false
  );
  const [jabotQueryError, setJabotQueryError] = useState<string | null>(null);
  const [jabotRefloraRecord, setJabotRefloraRecord] = useState<FabaceaeLiveRecord | null>(
    initialSaved?.jabotRefloraRecord ?? null
  );
  const [photoGuideOpen, setPhotoGuideOpen] = useState(
    initialSaved?.photoGuideOpen ?? true
  );

  const persistScanProgress = useCallback(() => {
    const hasMeaningfulProgress =
      Boolean(capturedImage) ||
      Boolean(verificationReport) ||
      externalPanelOpen ||
      jabotGenus.trim().length > 0 ||
      jabotSpecies.trim().length > 0 ||
      jabotCaptchaCode.trim().length > 0 ||
      jabotResults.length > 0 ||
      jabotQueriedOnce ||
      Boolean(jabotRefloraRecord) ||
      fabaceaeQuery.trim().length > 0 ||
      Boolean(customFabaceaeResult);

    if (!hasMeaningfulProgress) {
      clearScanState(accountId);
      return;
    }

    saveScanState(accountId, {
      capturedImage,
      verificationReport,
      externalPanelOpen,
      selectedStructure,
      jabotSession,
      jabotGenus,
      jabotSpecies,
      jabotCaptchaCode,
      jabotWithImageOnly,
      jabotResults,
      jabotQueriedOnce,
      jabotRefloraRecord,
      fabaceaeQuery,
      customFabaceaeResult,
      photoGuideOpen,
    });
  }, [
    accountId,
    capturedImage,
    verificationReport,
    externalPanelOpen,
    selectedStructure,
    jabotSession,
    jabotGenus,
    jabotSpecies,
    jabotCaptchaCode,
    jabotWithImageOnly,
    jabotResults,
    jabotQueriedOnce,
    jabotRefloraRecord,
    fabaceaeQuery,
    customFabaceaeResult,
    photoGuideOpen,
  ]);

  useEffect(() => {
    persistScanProgress();
  }, [persistScanProgress]);

  useEffect(() => {
    const handleFlush = () => {
      if (document.visibilityState === 'hidden') {
        persistScanProgress();
      }
    };
    const handlePageHide = () => {
      persistScanProgress();
    };
    document.addEventListener('visibilitychange', handleFlush);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      document.removeEventListener('visibilitychange', handleFlush);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [persistScanProgress]);

  useEffect(() => {
    let active = true;
    fetch('/api/reference-pdfs')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            count?: number;
            species?: { scientificName: string; popularName: string }[];
          } | null
        ) => {
          if (active && data && typeof data.count === 'number') {
            setReferencePdfCount(data.count);
            if (Array.isArray(data.species)) {
              setReferenceSpeciesNames(
                data.species.map((s) => `${s.scientificName} (${s.popularName})`)
              );
            }
          }
        }
      )
      .catch(() => {
        // Silent fallback if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      const reqId = ++requestIdRef.current;
      stopCamera();
      setCameraError(null);
      setIsRequestingCamera(true);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        if (reqId === requestIdRef.current) {
          setIsRequestingCamera(false);
          setCameraError(
            'Câmera ao vivo indisponível neste navegador. Use "Tirar foto" para abrir a câmera do aparelho ou envie uma imagem.'
          );
        }
        return;
      }

      const constraintFallbacks: MediaStreamConstraints[] = [
        {
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        },
        {
          video: {
            facingMode: mode,
          },
          audio: false,
        },
        {
          video: true,
          audio: false,
        },
      ];

      let stream: MediaStream | null = null;
      let lastError: unknown = null;

      for (const constraints of constraintFallbacks) {
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err: unknown) {
          lastError = err;
          const errName =
            typeof err === 'object' && err !== null && 'name' in err
              ? String((err as { name?: unknown }).name)
              : '';
          // Stop trying weaker constraints if permission or security blocked access
          if (
            errName === 'NotAllowedError' ||
            errName === 'PermissionDeniedError' ||
            errName === 'SecurityError'
          ) {
            break;
          }
        }
      }

      // Discard stream if component unmounted or a newer startCamera call happened
      if (reqId !== requestIdRef.current) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (!stream) {
        setIsRequestingCamera(false);
        const errName =
          typeof lastError === 'object' && lastError !== null && 'name' in lastError
            ? String((lastError as { name?: unknown }).name)
            : '';

        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setCameraError(
            'Permissão de câmera bloqueada. Libere a câmera no navegador e toque em "Tentar câmera", ou use "Tirar foto".'
          );
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setCameraError(
            'Nenhuma câmera detectada para visualização ao vivo. Toque em "Tirar foto" ou "Enviar foto".'
          );
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          setCameraError(
            'A câmera está em uso por outro aplicativo. Feche-o e toque em "Tentar câmera", ou use "Tirar foto".'
          );
        } else {
          setCameraError(
            'Não foi possível iniciar a visualização ao vivo. Toque em "Tentar câmera" ou use "Tirar foto".'
          );
        }
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;

      if (video) {
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;

        await new Promise<void>((resolve) => {
          if (video.readyState >= 1) {
            resolve();
            return;
          }
          const handleLoaded = () => {
            video.removeEventListener('loadedmetadata', handleLoaded);
            resolve();
          };
          video.addEventListener('loadedmetadata', handleLoaded, { once: true });
          window.setTimeout(resolve, 1500);
        });

        if (reqId !== requestIdRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        try {
          await video.play();
        } catch {
          // Keep stream ready if tracks are live and autoPlay handles playback
        }
      }

      const hasLiveVideo = stream
        .getVideoTracks()
        .some((track) => track.readyState === 'live');

      if (reqId === requestIdRef.current) {
        setIsRequestingCamera(false);
        if (hasLiveVideo) {
          setCameraReady(true);
          setCameraError(null);
        } else {
          stopCamera();
          setCameraError(
            'A câmera não pôde ser iniciada. Toque em "Tentar câmera" ou use "Tirar foto".'
          );
        }
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    if (!capturedImage && !verificationReport) {
      void startCamera(facingMode);
    }
    return () => {
      requestIdRef.current += 1;
      stopCamera();
    };
  }, [facingMode, capturedImage, verificationReport, startCamera, stopCamera]);

  const resetExternalSearchState = () => {
    setExternalPanelOpen(false);
    setSelectedStructure('Semente');
    setJabotSession(null);
    setLoadingJabotSession(false);
    setJabotSessionError(null);
    setJabotGenus('');
    setJabotSpecies('');
    setJabotCaptchaCode('');
    setJabotResults([]);
    setJabotQueriedOnce(false);
    setJabotQueryError(null);
    setJabotRefloraRecord(null);
    setCustomFabaceaeResult(null);
    setFabaceaeQuery('');
  };

  // Abort any in-flight analysis and invalidate pending requestId if user switches accounts or unmounts
  useEffect(() => {
    return () => {
      activeAnalysisRequestIdRef.current = null;
      isAnalyzingRef.current = false;
      if (activeAbortControllerRef.current) {
        activeAbortControllerRef.current.abort();
        activeAbortControllerRef.current = null;
      }
    };
  }, [accountId]);

  const runIdentification = async (rawDataUrl: string) => {
    // Strict duplicate-click & race-condition guard: block overlapping submissions while active
    if (isAnalyzingRef.current) return;

    const originAccountId = accountId;
    const currentRequestId = generateStatelessRequestId();

    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
      activeAbortControllerRef.current = null;
    }

    isAnalyzingRef.current = true;
    activeAnalysisRequestIdRef.current = currentRequestId;

    // Immediately clear all previous visual analysis state before starting the new stateless request
    setErrorMsg(null);
    setCanRetryCurrentImage(false);
    setVerificationReport(null);
    resetExternalSearchState();
    setIsAnalyzing(true);
    setAnalysisPhase(
      'Comparando cor, tamanho e formato com as imagens de referência das 4 espécies...'
    );

    const isStaleRequest = () =>
      activeAnalysisRequestIdRef.current !== currentRequestId ||
      mountedAccountIdRef.current !== originAccountId;

    const phaseTimer1 = window.setTimeout(() => {
      if (!isStaleRequest()) {
        setAnalysisPhase(
          'Conferindo correspondência entre Paubrasilia echinata, Enterolobium glaziovii, Macrolobium latifolium e Dalbergia nigra...'
        );
      }
    }, 3500);

    const phaseTimer2 = window.setTimeout(() => {
      if (!isStaleRequest()) {
        setAnalysisPhase(
          'Finalizando comparação de cor, tamanho e formato com o banco de dados...'
        );
      }
    }, 10000);

    const phaseTimer3 = window.setTimeout(() => {
      if (!isStaleRequest()) {
        setAnalysisPhase(
          'Carregando ficha técnica e galeria da espécie identificada...'
        );
      }
    }, 20000);

    try {
      const compressedDataUrl = await compressImageToDataUrl(rawDataUrl, 1024, 0.8);
      if (isStaleRequest()) return;
      setCapturedImage(compressedDataUrl);

      // Stateless payload: strictly current single image + requestId + userId + static catalog names (zero prior history/cache)
      const requestPayload = JSON.stringify({
        requestId: currentRequestId,
        userId: originAccountId,
        imageBase64: compressedDataUrl,
        mimeType: 'image/jpeg',
        arboretumCatalog: catalog.map((sp) => ({
          id: sp.id,
          scientificName: sp.scientificName,
          popularName: sp.popularName,
          family: sp.family,
          sourceName: sp.databaseSource,
        })),
        enabledDatabases: enabledDatabaseNames,
      });

      const sendIdentifyRequest = async () => {
        const controller = new AbortController();
        activeAbortControllerRef.current = controller;
        const fetchTimeout = window.setTimeout(() => controller.abort(), 125_000);
        try {
          const res = await fetch('/api/identify', {
            method: 'POST',
            cache: 'no-store',
            signal: controller.signal,
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
            },
            body: requestPayload,
          });

          const rawText = await res.text();
          const trimmed = rawText.trim();
          const contentType = res.headers.get('content-type') || '';
          const looksLikeJson =
            contentType.includes('application/json') ||
            trimmed.startsWith('{') ||
            trimmed.startsWith('[');

          let parsed: IdentifyApiResponse | null = null;
          if (looksLikeJson && trimmed.length > 0) {
            try {
              parsed = JSON.parse(trimmed) as IdentifyApiResponse;
            } catch {
              parsed = null;
            }
          }

          return { res, parsed, trimmed };
        } finally {
          window.clearTimeout(fetchTimeout);
          if (activeAbortControllerRef.current === controller) {
            activeAbortControllerRef.current = null;
          }
        }
      };

      let attempt: Awaited<ReturnType<typeof sendIdentifyRequest>>;
      try {
        attempt = await sendIdentifyRequest();
      } catch (firstErr: unknown) {
        if (isStaleRequest()) return;
        const isAbort =
          firstErr instanceof DOMException
            ? firstErr.name === 'AbortError'
            : firstErr instanceof Error && firstErr.name === 'AbortError';
        if (isAbort) {
          throw firstErr;
        }
        // Automatic single retry on transient network drop without losing the captured image
        setAnalysisPhase('Conexão oscilou — tentando novamente com sua foto preservada...');
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        if (isStaleRequest()) return;
        attempt = await sendIdentifyRequest();
      }
      if (isStaleRequest()) return;

      const isTransientGatewayOrOverload =
        (!attempt.parsed &&
          (attempt.res.status === 502 ||
            attempt.res.status === 503 ||
            attempt.res.status === 504 ||
            attempt.trimmed.toLowerCase().startsWith('<!doctype') ||
            attempt.trimmed.toLowerCase().startsWith('<html'))) ||
        (!attempt.res.ok &&
          (attempt.res.status === 502 ||
            attempt.res.status === 503 ||
            attempt.res.status === 504 ||
            Boolean(attempt.parsed?.retryable)));

      if (isTransientGatewayOrOverload) {
        setAnalysisPhase(
          'Pico de uso simultâneo detectado — repetindo a análise automaticamente sem perder sua foto...'
        );
        await new Promise((resolve) => window.setTimeout(resolve, 1500));
        if (isStaleRequest()) return;
        attempt = await sendIdentifyRequest();
        if (isStaleRequest()) return;
      }

      if (!attempt.parsed) {
        if (attempt.res.status === 413) {
          throw new Error(
            'A foto enviada é muito grande. Tente capturar novamente ou escolher outra imagem.'
          );
        }
        setCanRetryCurrentImage(true);
        if (attempt.res.status === 504 || attempt.res.status === 502 || attempt.res.status === 503) {
          throw new Error(
            'O servidor está temporariamente sobrecarregado ou atingiu o tempo limite. Sua imagem foi mantida — toque em "Tentar novamente".'
          );
        }
        throw new Error(
          'O servidor de verificação está temporariamente indisponível. Sua imagem foi mantida — aguarde alguns segundos e toque em "Tentar novamente".'
        );
      }

      const data = attempt.parsed;

      // Strict stateless response isolation: discard if requestId or userId does not match this exact session/request
      if (
        (data.requestId && data.requestId !== currentRequestId) ||
        (data.userId && data.userId !== originAccountId)
      ) {
        return;
      }

      if (!attempt.res.ok) {
        if (
          data.retryable ||
          attempt.res.status === 429 ||
          attempt.res.status === 502 ||
          attempt.res.status === 503 ||
          attempt.res.status === 504
        ) {
          setCanRetryCurrentImage(true);
        }
        throw new Error(
          data.error ||
            'Falha temporária ao concluir a verificação. Sua foto foi mantida — toque em "Tentar novamente".'
        );
      }

      // Regra estrita: se não houver correspondência inequívoca com semente nos PDFs,
      // retorna erro de verificação e NÃO cataloga o item.
      if (
        !data.isMatchedSeed ||
        data.catalogStatus !== 'Catalogado' ||
        data.verificationResult?.toLowerCase().includes('erro de verificação')
      ) {
        const partLower = (data.analyzedPart || data.materialType || '').toLowerCase();
        if (partLower.includes('flor')) {
          setSelectedStructure('Flor');
        } else if (partLower.includes('fruto') || partLower.includes('vagem')) {
          setSelectedStructure('Fruto / Vagem');
        } else if (partLower.includes('ramo') || partLower.includes('casca')) {
          setSelectedStructure('Casca / Ramo');
        } else if (
          partLower.includes('folha') ||
          partLower.includes('folhagem') ||
          partLower.includes('herbário') ||
          partLower.includes('herbario') ||
          partLower.includes('exsicata')
        ) {
          setSelectedStructure('Folha');
        } else {
          setSelectedStructure('Semente');
        }

        setVerificationReport({
          requestId: currentRequestId,
          userId: originAccountId,
          verificationResult: 'erro de verificação',
          catalogStatus: 'Não catalogado',
          analyzedPart: data.analyzedPart || data.materialType || 'Não identificada nos PDFs',
          apparentState: data.apparentState,
          confidence: data.confidence || 'Incompatível',
          imageQuality: data.imageQuality,
          morphologicalJustification: data.morphologicalJustification,
          differentialComparison: data.differentialComparison,
          candidateComparisons: data.candidateComparisons,
          pdfEvidence:
            data.pdfEvidence ||
            data.notPlantReason ||
            'A amostra enviada não apresenta correspondência verificável com nenhuma das 7 espécies do banco principal.',
          limitations:
            data.limitations ||
            'Nenhuma catalogação foi efetuada no acervo principal. Envie uma foto mais nítida ou do ramo da espécie (folhas, flores ou frutos) e consulte os herbários digitais integrados (speciesLink, Jabot e Reflora).',
          seedTable: data.seedTable,
          fabaceaeFallback: data.fabaceaeFallback,
        });
        setPhotoGuideOpen(false);
        return;
      }

      const matchedRecord = data.matchedCatalogId
        ? catalog.find((c) => c.id === data.matchedCatalogId)
        : catalog.find(
            (c) =>
              c.scientificName.toLowerCase() === data.scientificName.toLowerCase() ||
              c.scientificName.toLowerCase() === data.verificationResult.toLowerCase()
          );

      const officialImages = Array.isArray(data.referenceImages) ? data.referenceImages : [];
      const mergedDatabaseImages = Array.from(
        new Set([
          ...officialImages,
          ...(matchedRecord ? matchedRecord.images : []),
        ])
      );

      const resolvedSpecies: SpeciesRecord = matchedRecord
        ? {
            ...matchedRecord,
            origin: data.origin || matchedRecord.origin,
            environment: data.environment || matchedRecord.environment,
            seedTable: data.seedTable || matchedRecord.seedTable,
            images: mergedDatabaseImages,
            foundInArboretum: true,
            expandedToHerbaria: false,
            databaseSource:
              data.databaseSource || matchedRecord.databaseSource || 'Banco de PDFs de Referência',
            materialType: data.analyzedPart || data.materialType || matchedRecord.materialType,
            summary: data.summary || matchedRecord.summary,
            verificationResult: data.verificationResult || matchedRecord.scientificName,
            catalogStatus: 'Catalogado',
            analyzedPart: data.analyzedPart || data.materialType || 'Semente',
            confidence: data.confidence || 'Alta',
            imageQuality: data.imageQuality,
            morphologicalJustification: data.morphologicalJustification,
            differentialComparison: data.differentialComparison,
            pdfEvidence: data.pdfEvidence,
            limitations: data.limitations,
          }
        : {
            id: `pdf-${Date.now()}`,
            scientificName: data.scientificName || data.verificationResult,
            popularName:
              data.popularName || 'Não disponível no banco de dados de PDFs do aplicativo',
            family: data.family || 'Não disponível no banco de dados de PDFs do aplicativo',
            genus: data.genus || 'Não disponível no banco de dados de PDFs do aplicativo',
            plantType: data.plantType || 'Não disponível no banco de dados de PDFs do aplicativo',
            origin: data.origin || 'Não disponível no banco de dados de PDFs do aplicativo',
            environment:
              data.environment || 'Não disponível no banco de dados de PDFs do aplicativo',
            reproduction:
              data.reproduction || 'Não disponível no banco de dados de PDFs do aplicativo',
            height: data.height || 'Não disponível no banco de dados de PDFs do aplicativo',
            leaves: data.leaves || 'Não disponível no banco de dados de PDFs do aplicativo',
            flowers: data.flowers || 'Não disponível no banco de dados de PDFs do aplicativo',
            flowering: data.flowering || 'Não disponível no banco de dados de PDFs do aplicativo',
            fruits: data.fruits || 'Não disponível no banco de dados de PDFs do aplicativo',
            seeds: data.seeds || 'Não disponível no banco de dados de PDFs do aplicativo',
            seedTable: data.seedTable,
            summary: data.summary,
            images: officialImages,
            databaseSource: data.databaseSource || 'Banco de PDFs de Referência',
            foundInArboretum: true,
            expandedToHerbaria: false,
            materialType: data.analyzedPart || data.materialType || 'Semente',
            verificationResult: data.verificationResult || data.scientificName,
            catalogStatus: 'Catalogado',
            analyzedPart: data.analyzedPart || data.materialType || 'Semente',
            confidence: data.confidence || 'Alta',
            imageQuality: data.imageQuality,
            morphologicalJustification: data.morphologicalJustification,
            differentialComparison: data.differentialComparison,
            pdfEvidence: data.pdfEvidence,
            limitations: data.limitations,
          };

      const galleryThumb = await compressImageToDataUrl(compressedDataUrl, 720, 0.78);
      if (isStaleRequest()) return;
      clearScanState(originAccountId);
      onSpeciesIdentified(resolvedSpecies, galleryThumb, originAccountId, currentRequestId);
    } catch (err: unknown) {
      if (isStaleRequest()) return;
      const isAbortTimeout =
        err instanceof DOMException
          ? err.name === 'AbortError'
          : err instanceof Error && err.name === 'AbortError';
      setCanRetryCurrentImage(true);
      const msg = isAbortTimeout
        ? 'Tempo limite excedido ao processar a imagem durante pico de uso simultâneo. Sua foto foi mantida — toque em "Tentar novamente".'
        : err instanceof Error
          ? err.message
          : 'Falha temporária de conexão ao verificar a amostra. Sua foto foi mantida — toque em "Tentar novamente".';
      setErrorMsg(msg);
    } finally {
      window.clearTimeout(phaseTimer1);
      window.clearTimeout(phaseTimer2);
      window.clearTimeout(phaseTimer3);
      if (activeAnalysisRequestIdRef.current === currentRequestId) {
        isAnalyzingRef.current = false;
        setIsAnalyzing(false);
        setAnalysisPhase('');
      }
    }
  };

  const handleCapturePhoto = () => {
    if (isAnalyzing || isAnalyzingRef.current) return;

    // If live stream is active and has decoded frames, capture straight from viewfinder
    if (cameraReady && videoRef.current && videoRef.current.readyState >= 2) {
      const video = videoRef.current;
      const width = video.videoWidth || video.clientWidth || 1080;
      const height = video.videoHeight || video.clientHeight || 1080;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        cameraInputRef.current?.click();
        return;
      }
      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      setCameraFlash(true);
      window.setTimeout(() => setCameraFlash(false), 180);
      stopCamera();
      setCapturedImage(dataUrl);
      void runIdentification(dataUrl);
      return;
    }

    // Fallback: open native device camera (mobile rear camera / system capture picker)
    cameraInputRef.current?.click();
  };

  const handleRetryCamera = () => {
    if (isRequestingCamera || isAnalyzing) return;
    setErrorMsg(null);
    void startCamera(facingMode);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isAnalyzing || isAnalyzingRef.current) {
      e.target.value = '';
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        stopCamera();
        setCapturedImage(reader.result);
        void runIdentification(reader.result);
      }
    };
    reader.onerror = () => {
      setErrorMsg('Não foi possível ler a imagem selecionada. Tente novamente.');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRetake = () => {
    if (isAnalyzing || isAnalyzingRef.current) return;
    activeAnalysisRequestIdRef.current = null;
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
      activeAbortControllerRef.current = null;
    }
    setCapturedImage(null);
    setErrorMsg(null);
    setCanRetryCurrentImage(false);
    setVerificationReport(null);
    resetExternalSearchState();
    setPhotoGuideOpen(true);
    clearScanState(accountId);
  };

  const loadJabotSession = async () => {
    setLoadingJabotSession(true);
    setJabotSessionError(null);
    setJabotCaptchaCode('');
    try {
      const res = await fetch('/api/jabot-fabaceae/session', {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json()) as JabotSessionInfo & { error?: string };
      if (!res.ok || !data.captchaDataUrl) {
        throw new Error(
          data.error || 'Não foi possível carregar o código de verificação do portal Jabot.'
        );
      }
      setJabotSession({
        sessionId: data.sessionId,
        captchaDataUrl: data.captchaDataUrl,
        genera: Array.isArray(data.genera) ? data.genera : [],
      });
    } catch (err: unknown) {
      setJabotSessionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar o código de verificação do portal Jabot agora.'
      );
    } finally {
      setLoadingJabotSession(false);
    }
  };

  const handleRequestExternalIdentification = () => {
    const nextOpen = !externalPanelOpen;
    setExternalPanelOpen(nextOpen);
    if (nextOpen && !jabotSession && !loadingJabotSession) {
      // Pre-fill candidate genus/species if AI suggested one
      const candidate = verificationReport?.fabaceaeFallback?.candidateSpecies?.trim();
      if (candidate && !jabotGenus) {
        const parts = candidate.split(/\s+/);
        if (parts[0]) setJabotGenus(parts[0]);
        if (parts[1]) setJabotSpecies(parts[1]);
      }
      void loadJabotSession();
    }
  };

  const handleQueryJabot = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = jabotCaptchaCode.trim();
    if (!code) {
      setJabotQueryError('Digite o código de verificação exatamente como mostrado na imagem.');
      return;
    }
    setQueryingJabot(true);
    setJabotQueryError(null);
    try {
      const res = await fetch('/api/jabot-fabaceae/query', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sessionId: jabotSession?.sessionId || '',
          captchaCode: code,
          genus: jabotGenus.trim(),
          species: jabotSpecies.trim(),
          withImageOnly: jabotWithImageOnly,
          structure: selectedStructure,
        }),
      });
      const data = (await res.json()) as {
        specimens?: JabotSpecimenRecord[];
        captchaError?: string;
        nextSessionId?: string;
        nextCaptchaDataUrl?: string;
        refloraRecord?: FabaceaeLiveRecord | null;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao consultar o portal Jabot / Programa Arboretum.');
      }
      setJabotQueriedOnce(true);
      setJabotResults(Array.isArray(data.specimens) ? data.specimens : []);
      setJabotRefloraRecord(data.refloraRecord || null);
      if (data.captchaError) {
        setJabotQueryError(data.captchaError);
      }
      if (data.nextSessionId && data.nextCaptchaDataUrl) {
        setJabotSession((prev) => ({
          sessionId: data.nextSessionId!,
          captchaDataUrl: data.nextCaptchaDataUrl!,
          genera: prev?.genera || [],
        }));
      }
      setJabotCaptchaCode('');
    } catch (err: unknown) {
      setJabotQueryError(
        err instanceof Error
          ? err.message
          : 'Erro ao consultar o portal Programa Arboretum / Jabot.'
      );
    } finally {
      setQueryingJabot(false);
    }
  };

  const handleLiveFabaceaeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = fabaceaeQuery.trim();
    if (q.length < 3 || searchingFabaceae) return;
    setSearchingFabaceae(true);
    setCustomFabaceaeResult(null);
    try {
      const res = await fetch(`/api/fabaceae-search?q=${encodeURIComponent(q)}`, {
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json()) as { record?: FabaceaeLiveRecord | null };
      setCustomFabaceaeResult({ searched: q, record: data.record || null });
    } catch {
      setCustomFabaceaeResult({ searched: q, record: null });
    } finally {
      setSearchingFabaceae(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-xl px-4 sm:px-6 pt-safe pb-28">
      {/* Compact Brand Header Card (Page 6) */}
      <header className="mt-2 rounded-[26px] bg-[#1C201B]/95 border-2 border-[#5E4533] px-5 py-4 flex items-center justify-center relative shadow-md">
        <BrandLogo compact centered />
        {!capturedImage && cameraReady && (
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
            }
            className="absolute right-3 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-xl bg-[#281E17] border border-[#5E4533] text-[#F7F6F2] flex items-center justify-center hover:border-[#5BC13B] cursor-pointer"
            aria-label="Virar câmera"
          >
            <SwitchCamera className="w-4 h-4 text-[#5BC13B]" />
          </button>
        )}
      </header>

      {/* Short Top Instruction + Ideal A4 Top-Down Cue */}
      <div className="mt-4 text-center max-w-md mx-auto space-y-1">
        <p className="font-display text-xs sm:text-sm font-extrabold tracking-[0.06em] text-[#F7F6F2] uppercase leading-snug text-balance drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
          Tire uma foto da sua semente, folha ou flor para que possamos te ajudar a identificar
        </p>
        <p className="text-[11px] sm:text-xs font-semibold text-[#8CE05F] leading-snug">
          Padrão recomendado: coloque sobre uma folha A4 branca limpa e tire a foto de cima (visão superior).
        </p>
      </div>

      {/* Square Rounded Viewfinder with Earth-Brown Corner Brackets (PDF Page 6) */}
      <div className="mt-4 mx-auto max-w-[360px]">
        <div className="relative overflow-hidden rounded-[28px] bg-[#1C201B]/95 border-2 border-[#5E4533] aspect-square flex items-center justify-center shadow-xl">
          {/* 4 Earth-Brown Corner Brackets */}
          <div className="pointer-events-none absolute inset-4 z-20" aria-hidden="true">
            <span className="absolute top-0 left-0 w-10 h-10 border-t-[5px] border-l-[5px] border-[#B48A67] rounded-tl-2xl" />
            <span className="absolute top-0 right-0 w-10 h-10 border-t-[5px] border-r-[5px] border-[#B48A67] rounded-tr-2xl" />
            <span className="absolute bottom-0 left-0 w-10 h-10 border-b-[5px] border-l-[5px] border-[#B48A67] rounded-bl-2xl" />
            <span className="absolute bottom-0 right-0 w-10 h-10 border-b-[5px] border-r-[5px] border-[#B48A67] rounded-br-2xl" />
          </div>

          {!capturedImage ? (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  cameraReady ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {cameraFlash && (
                <div
                  className="pointer-events-none absolute inset-0 z-30 bg-white/80 transition-opacity"
                  aria-hidden="true"
                />
              )}

              {/* Central Capture Trigger Overlay when camera is ready */}
              {cameraReady && !isAnalyzing && (
                <button
                  type="button"
                  onClick={handleCapturePhoto}
                  className="absolute bottom-5 z-20 w-16 h-16 rounded-full bg-[#2A2018]/90 hover:bg-[#255A23] border-[3px] border-[#9C7657] hover:border-[#55B237] flex flex-col items-center justify-center shadow-lg active:scale-95 transition-all cursor-pointer"
                  aria-label="Capturar foto"
                >
                  <CameraLeafIcon className="w-8 h-7" />
                </button>
              )}

              {/* Standby / Camera Unavailable State with PDF Central Camera-Leaf Circle */}
              {!cameraReady && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center bg-[#1A1D19]">
                  <button
                    type="button"
                    onClick={handleCapturePhoto}
                    disabled={isAnalyzing}
                    className="w-28 h-28 rounded-full bg-[#2A2018] hover:bg-[#35281E] border-2 border-[#8F6B4E] hover:border-[#55B237] flex flex-col items-center justify-center shadow-lg active:scale-95 transition-all cursor-pointer"
                    aria-label="Tirar foto para escanear"
                  >
                    {isRequestingCamera ? (
                      <Loader2 className="w-9 h-9 text-[#55B237] animate-spin" />
                    ) : (
                      <CameraLeafIcon className="w-12 h-10" />
                    )}
                    <span className="mt-1 font-display text-[10px] font-bold tracking-[0.08em] text-[#F4F3EE] uppercase">
                      {isRequestingCamera ? 'Abrindo' : 'Escanear'}
                    </span>
                  </button>

                  <p className="mt-4 text-xs text-[#D5CBBF] max-w-[245px] leading-relaxed">
                    {isRequestingCamera
                      ? 'Solicitando acesso à câmera do dispositivo...'
                      : cameraError || 'Toque em "Tirar foto" ou ative a câmera ao vivo.'}
                  </p>

                  <button
                    type="button"
                    onClick={handleRetryCamera}
                    disabled={isRequestingCamera || isAnalyzing}
                    className="mt-3 inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#221B15] border border-[#5E4533] text-[#F4F3EE] text-xs font-semibold hover:border-[#55B237] hover:bg-[#2B221A] disabled:opacity-60 active:scale-95 transition-all cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#55B237] ${
                        isRequestingCamera ? 'animate-spin' : ''
                      }`}
                    />
                    <span>{isRequestingCamera ? 'Ativando câmera...' : 'Tentar câmera'}</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <img
                src={capturedImage}
                alt="Imagem capturada para verificação"
                className="w-full h-full object-cover"
              />
              {isAnalyzing && (
                <div className="absolute inset-0 z-30 bg-[#111311]/82 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center">
                  <Loader2 className="w-10 h-10 text-[#55B237] animate-spin mb-3" />
                  <p className="font-display font-bold text-base text-[#F4F3EE]">
                    Verificando nos PDFs de referência...
                  </p>
                  <p className="mt-1.5 text-xs text-[#D5CBBF] max-w-xs leading-relaxed">
                    {analysisPhase}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Action Buttons directly under Viewfinder */}
        <div className="mt-4 flex items-center gap-2.5">
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileUpload}
            className="hidden"
            aria-label="Tirar foto com a câmera do aparelho"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            className="hidden"
            aria-label="Enviar foto da galeria"
          />

          {!capturedImage ? (
            <>
              <button
                type="button"
                onClick={handleCapturePhoto}
                disabled={isAnalyzing}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-40 disabled:cursor-not-allowed text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer shadow-md"
              >
                <Camera className="w-4 h-4" />
                <span>Tirar foto</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isAnalyzing}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#221B15] border border-[#433326] hover:border-[#55B237] text-[#F4F3EE] font-display font-bold text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
              >
                <ImagePlus className="w-4 h-4 text-[#55B237]" />
                <span>Enviar foto</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleRetake}
                disabled={isAnalyzing}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-45 disabled:cursor-not-allowed text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Nova foto</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isAnalyzing}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#221B15] border border-[#433326] hover:border-[#55B237] disabled:opacity-45 disabled:cursor-not-allowed text-[#F4F3EE] font-display font-bold text-xs uppercase tracking-[0.06em] flex items-center justify-center gap-2 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4 text-[#55B237]" />
                <span>Enviar outra</span>
              </button>
            </>
          )}
        </div>

        {/* Guia de Fotografia Ideal — Aba Escanear */}
        <section
          aria-label="Instruções de fotografia na aba Escanear"
          className="mt-4 rounded-2xl bg-[#1C201B]/95 border border-[#4E6B47] overflow-hidden shadow-md"
        >
          <button
            type="button"
            onClick={() => setPhotoGuideOpen((prev) => !prev)}
            aria-expanded={photoGuideOpen}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#232A22] transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 font-display text-[11px] font-extrabold uppercase tracking-[0.06em] text-[#8CE05F]">
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>Como tirar a foto ideal (Folha A4 + foto de cima)</span>
            </span>
            {photoGuideOpen ? (
              <ChevronUp className="w-4 h-4 text-[#8CE05F] shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#8CE05F] shrink-0" />
            )}
          </button>

          {photoGuideOpen && (
            <div className="px-3.5 pb-3.5 pt-1 border-t border-[#2D3C2A] space-y-2 text-[11px] leading-relaxed text-[#E2D8CA]">
              <div className="flex items-start gap-2.5">
                <FileText className="w-3.5 h-3.5 text-[#8CE05F] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#F7F6F2]">1. Fundo branco e limpo:</strong> coloque a semente em cima de uma{' '}
                  <strong className="text-[#8CE05F]">folha A4 branca e lisa</strong>, sem rabiscos, sujeira ou outros objetos por perto, para destacar bem o formato dela.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Camera className="w-3.5 h-3.5 text-[#8CE05F] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#F7F6F2]">2. Foto bem de cima:</strong> posicione o celular reto, apontando diretamente de cima para a folha, para mostrar o formato real sem distorcer (tire uma foto de lado só se precisar mostrar se a semente é grossa ou fina).
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Sun className="w-3.5 h-3.5 text-[#F6D086] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#F7F6F2]">3. Boa luz e foco:</strong> segure o celular firme para a foto não sair tremida e procure um lugar bem iluminado, evitando que a sombra da sua mão ou do celular cubra a semente.
                </p>
              </div>
              <div className="flex items-start gap-2.5">
                <Crosshair className="w-3.5 h-3.5 text-[#8CE05F] shrink-0 mt-0.5" />
                <p>
                  <strong className="text-[#F7F6F2]">4. Semente centralizada e separada:</strong> deixe a semente no meio da foto sem cortar nenhuma ponta e separe ela de cascas, vagens, folhas ou outras sementes misturadas.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Structured erro de verificação + Etapa 2 FABACEAE Fallback Report Card */}
        {verificationReport && (
          <section
            role="status"
            aria-label="Resultado da verificação no banco principal e fallback FABACEAE"
            className="mt-4 rounded-2xl bg-[#261613]/95 border-2 border-[#8B3A2B] p-4 space-y-3.5 shadow-lg"
          >
            <div className="flex items-center gap-2 pb-2 border-b border-[#5E2A20]">
              <AlertCircle className="w-5 h-5 text-[#F8B4AD] shrink-0" />
              <h2 className="font-display text-xs font-extrabold tracking-[0.08em] text-[#F8B4AD] uppercase">
                Verificação concluída — Não catalogado
              </h2>
            </div>

            <dl className="space-y-2 text-xs leading-relaxed">
              <div>
                <dt className="font-bold text-[#EFE6D9]">Resultado / Espécie:</dt>
                <dd className="text-[#F8B4AD] font-semibold">
                  {verificationReport.verificationResult}
                  {verificationReport.fabaceaeFallback?.candidateSpecies && (
                    <span className="ml-1.5 text-[#F6D086] font-normal">
                      (hipótese em FABACEAE para verificação:{' '}
                      <em className="italic">
                        {verificationReport.fabaceaeFallback.candidateSpecies}
                      </em>
                      )
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-[#EFE6D9]">Status de catalogação e abas:</dt>
                <dd className="text-[#F4F3EE] font-semibold">
                  {verificationReport.catalogStatus}{' '}
                  <span className="font-normal text-[#E2D8CA]/85">
                    (não adicionado à Minha Galeria)
                  </span>
                </dd>
              </div>
              <div>
                <dt className="font-bold text-[#EFE6D9]">Parte(s) analisada(s):</dt>
                <dd className="text-[#E2D8CA]">{verificationReport.analyzedPart}</dd>
              </div>
              {verificationReport.apparentState && (
                <div>
                  <dt className="font-bold text-[#EFE6D9]">Estado aparente:</dt>
                  <dd className="text-[#E2D8CA]">{verificationReport.apparentState}</dd>
                </div>
              )}
              <div>
                <dt className="font-bold text-[#EFE6D9]">Nível de confiança:</dt>
                <dd className="text-[#F6D086] font-semibold">{verificationReport.confidence}</dd>
              </div>
              {verificationReport.imageQuality && (
                <div>
                  <dt className="font-bold text-[#EFE6D9]">Qualidade da foto:</dt>
                  <dd className="text-[#E2D8CA]">{verificationReport.imageQuality}</dd>
                </div>
              )}
            </dl>

            {/* 2–3 Espécies Candidatas Mais Prováveis e Diferenças Morfológicas */}
            {verificationReport.candidateComparisons &&
              verificationReport.candidateComparisons.length > 0 && (
                <div className="rounded-2xl bg-[#1F1A14] border-2 border-[#B3863B]/80 p-3.5 space-y-2.5 shadow-md">
                  <div className="space-y-0.5 pb-2 border-b border-[#4A3820]">
                    <h3 className="font-display text-xs font-extrabold tracking-[0.06em] text-[#F6D086] uppercase">
                      Espécies candidatas mais prováveis ({verificationReport.candidateComparisons.length})
                    </h3>
                    <p className="text-[11px] text-[#E5D7BE] leading-snug">
                      Nenhuma espécie foi forçada devido à limitação visual ou proximidade morfológica. Compare as diferenças abaixo e envie uma nova foto mais nítida:
                    </p>
                  </div>
                  <div className="space-y-2">
                    {verificationReport.candidateComparisons.map((cand, idx) => (
                      <div
                        key={`${cand.scientificName}-${idx}`}
                        className="rounded-xl bg-[#16120E] border border-[#523E23] p-2.5 space-y-1 text-[11px] leading-relaxed"
                      >
                        <p className="font-display font-bold text-[#F6D086]">
                          {idx + 1}. <em className="italic">{cand.scientificName}</em>
                          {cand.popularName ? (
                            <span className="font-normal text-[#EFE6D9]">
                              {' '}— {cand.popularName}
                            </span>
                          ) : null}
                        </p>
                        <p className="text-[#E2D8CA]">
                          <strong className="text-[#F7F6F2]">Semelhança observada:</strong>{' '}
                          {cand.similarityReason}
                        </p>
                        <p className="text-[#D8CCB9]">
                          <strong className="text-[#8CE05F]">Diferenças morfológicas decisivas:</strong>{' '}
                          {cand.keyDifferences}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* Comparação Cruzada com Portais Autorizados (Reflora / Jabot / speciesLink) */}
            {verificationReport.fabaceaeFallback?.portalComparison && (
              <div className="rounded-2xl bg-[#131C14] border-2 border-[#3F6C3A] p-3.5 space-y-3 shadow-md">
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-[#294326]">
                  <div className="flex items-start gap-2 min-w-0">
                    <Globe className="w-4 h-4 text-[#8CE05F] shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <h3 className="font-display text-xs font-extrabold tracking-[0.06em] text-[#8CE05F] uppercase">
                        Comparação cruzada — Portais autorizados (FABACEAE)
                      </h3>
                      <p className="text-[10px] text-[#C8D4C5] leading-snug mt-0.5">
                        Reflora / Flora e Funga do Brasil (JBRJ) · Programa Arboretum / Jabot · speciesLink
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                      verificationReport.fabaceaeFallback.portalComparison.hasVisualMatch
                        ? 'bg-[#255A23] text-[#E9F7E4]'
                        : 'bg-[#3D2C14] text-[#F6D086]'
                    }`}
                  >
                    {verificationReport.fabaceaeFallback.portalComparison.hasVisualMatch
                      ? 'Hipóteses compatíveis nos portais'
                      : 'Sem correspondência visual segura'}
                  </span>
                </div>

                <p className="text-[11px] text-[#E6EFE4] leading-relaxed">
                  {verificationReport.fabaceaeFallback.portalComparison.summary}
                </p>

                {verificationReport.fabaceaeFallback.portalComparison.matchedHypotheses.length > 0 && (
                  <div className="space-y-2.5">
                    {verificationReport.fabaceaeFallback.portalComparison.matchedHypotheses.map(
                      (hyp, idx) => (
                        <article
                          key={`${hyp.scientificName}-${idx}`}
                          className="rounded-xl bg-[#19231A] border border-[#355430] p-3 space-y-2"
                        >
                          <div className="flex gap-2.5 items-start">
                            {hyp.specimenImageUrl && (
                              <a
                                href={hyp.referenceUrl || hyp.specimenImageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-16 h-20 rounded-lg overflow-hidden bg-[#0E130F] border border-[#3B6435] shrink-0 block"
                                title={`Exsicata de ${hyp.scientificName}`}
                              >
                                <img
                                  src={hyp.specimenImageUrl}
                                  alt={`Exsicata de referência: ${hyp.scientificName}`}
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.parentElement!.style.display = 'none';
                                  }}
                                  className="w-full h-full object-cover"
                                />
                              </a>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-baseline justify-between gap-1.5">
                                <p className="font-display text-xs font-extrabold italic text-[#8CE05F] leading-snug">
                                  {hyp.scientificName}
                                </p>
                                <span className="text-[10px] font-bold text-[#F6D086]">
                                  {hyp.similarityLevel}
                                </span>
                              </div>
                              {hyp.popularName && (
                                <p className="text-[11px] text-[#EFE6D9] font-semibold">
                                  Nome popular: <span className="font-normal">{hyp.popularName}</span>
                                </p>
                              )}
                              <p className="text-[10px] text-[#B9CBB6]">
                                Fonte consultada: {hyp.portalSource}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-1.5 text-[11px] leading-relaxed text-[#E2D8CA] pt-1 border-t border-[#294026]">
                            <p>
                              <strong className="text-[#F7F6F2]">Por que se assemelha:</strong>{' '}
                              {hyp.whyItMatches}
                            </p>
                            {hyp.differencesOrCaveats && (
                              <p>
                                <strong className="text-[#F6D086]">Pontos a conferir:</strong>{' '}
                                {hyp.differencesOrCaveats}
                              </p>
                            )}
                            <p>
                              <strong className="text-[#8CE05F]">
                                Origem e Domínios / Ambiente (Reflora):
                              </strong>{' '}
                              {hyp.originAndDomains}
                            </p>
                            {hyp.morphologicalNotes && (
                              <p className="text-[#D5CBBF]">
                                <strong className="text-[#EFE6D9]">Notas de herbário:</strong>{' '}
                                {hyp.morphologicalNotes}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[10px]">
                              {hyp.specimenVoucher && (
                                <span className="text-[#C8D4C5] font-semibold">
                                  Tombo: {hyp.specimenVoucher}
                                </span>
                              )}
                              {hyp.referenceUrl && (
                                <a
                                  href={hyp.referenceUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#8CE05F] hover:underline font-bold inline-flex items-center gap-1 ml-auto"
                                >
                                  <span>Ver ficha oficial no Reflora</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </a>
                              )}
                            </div>
                          </div>
                        </article>
                      )
                    )}
                  </div>
                )}

                {!verificationReport.fabaceaeFallback.portalComparison.hasVisualMatch &&
                  ((verificationReport.fabaceaeFallback.liveRecords?.length ?? 0) > 0 ||
                    (verificationReport.fabaceaeFallback.herbariumSpecimens?.length ?? 0) > 0) && (
                    <div className="rounded-xl bg-[#182119] border border-[#2F4A2C] p-2.5 space-y-1.5 text-[11px]">
                      <p className="font-bold text-[#EFE6D9]">
                        Registros de FABACEAE conferidos durante a busca:
                      </p>
                      <ul className="space-y-1 text-[#D5CBBF]">
                        {(verificationReport.fabaceaeFallback.liveRecords || []).map((rec) => (
                          <li
                            key={rec.scientificName}
                            className="flex flex-wrap items-baseline justify-between gap-1.5"
                          >
                            <span>
                              <em className="italic text-[#8CE05F] font-semibold">
                                {rec.scientificName}
                              </em>{' '}
                              — {rec.origin}
                            </span>
                            <a
                              href={rec.referenceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-bold text-[#8CE05F] hover:underline inline-flex items-center gap-0.5"
                            >
                              <span>Reflora</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                {verificationReport.fabaceaeFallback.portalComparison.branchPhotoGuidance && (
                  <p className="text-[11px] text-[#CFE6C9] bg-[#1A281A] border border-[#345431] rounded-xl px-3 py-2 leading-relaxed">
                    <strong className="text-[#8CE05F]">Orientação para confirmação:</strong>{' '}
                    {verificationReport.fabaceaeFallback.portalComparison.branchPhotoGuidance}
                  </p>
                )}
              </div>
            )}

            {/* Orientação em Destaque — Próximos Passos quando não identificada */}
            <div className="rounded-2xl bg-[#1F271B] border-2 border-[#6BD148]/80 p-3.5 space-y-3 shadow-md">
              <div className="flex items-start gap-2.5">
                <Leaf className="w-5 h-5 text-[#8CE05F] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-display text-xs font-extrabold tracking-[0.06em] text-[#8CE05F] uppercase">
                    Como descobrir esta espécie — Próximos passos
                  </p>
                  <p className="text-[11px] text-[#E6EFE4] leading-relaxed">
                    Quando a semente não puder ser confirmada com segurança, amplie as pistas morfológicas seguindo estas 2 etapas:
                  </p>
                </div>
              </div>

              <ol className="space-y-2.5 text-[11px] leading-relaxed text-[#E2D8CA]">
                <li className="rounded-xl bg-[#141A13] border border-[#355430] p-3 space-y-2">
                  <p>
                    <strong className="text-[#F7F6F2]">
                      1. Envie uma foto do ramo da espécie:
                    </strong>{' '}
                    tire e envie uma foto do <strong className="text-[#8CE05F]">ramo da planta desconhecida</strong> (com folhas, flores ou frutos/vagens, se disponíveis). O sementIA analisa também o material vegetativo (filotaxia, tipo de folha, folíolos, nervuras, flores e vagens) para gerar hipóteses em <em>Fabaceae</em>.
                  </p>
                  <div className="flex flex-wrap gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={handleRetake}
                      disabled={isAnalyzing}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-45 disabled:cursor-not-allowed text-[#111311] font-display font-extrabold text-[11px] uppercase tracking-[0.04em] cursor-pointer transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                      <span>Tirar foto do ramo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isAnalyzing}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#221B15] border border-[#5E4533] hover:border-[#6BD148] disabled:opacity-45 disabled:cursor-not-allowed text-[#F7F6F2] font-display font-bold text-[11px] uppercase tracking-[0.04em] cursor-pointer transition-colors"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-[#8CE05F] shrink-0" />
                      <span>Enviar foto do ramo</span>
                    </button>
                  </div>
                </li>

                <li className="rounded-xl bg-[#141A13] border border-[#355430] p-3 space-y-2">
                  <p>
                    <strong className="text-[#F7F6F2]">
                      2. Compare nos herbários digitais integrados:
                    </strong>{' '}
                    use os atalhos integrados ao aplicativo para consultar e comparar o material em{' '}
                    <strong className="text-[#8CE05F]">speciesLink</strong>,{' '}
                    <strong className="text-[#8CE05F]">Jabot (Programa Arboretum)</strong> e{' '}
                    <strong className="text-[#8CE05F]">Reflora</strong> filtrando pela família{' '}
                    <strong>FABACEAE</strong>.
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    <a
                      href="https://specieslink.net/search/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1D2D1C] border border-[#4EA832]/70 hover:border-[#8CE05F] text-[11px] font-bold text-[#8CE05F]"
                    >
                      <span>speciesLink</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <a
                      href="https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1D2D1C] border border-[#4EA832]/70 hover:border-[#8CE05F] text-[11px] font-bold text-[#8CE05F]"
                    >
                      <span>Jabot / Arboretum</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <a
                      href="https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1D2D1C] border border-[#4EA832]/70 hover:border-[#8CE05F] text-[11px] font-bold text-[#8CE05F]"
                    >
                      <span>Reflora</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </li>
              </ol>
            </div>

            {/* Ação / Botão Principal de Etapa 2 — Busca integrada nos herbários digitais */}
            <div className="rounded-2xl bg-[#162217] border-2 border-[#4EA832] p-3.5 space-y-3">
              <div className="space-y-1">
                <p className="font-display text-[11px] font-extrabold tracking-[0.06em] text-[#8CE05F] uppercase">
                  Consulta integrada nos herbários digitais (FABACEAE)
                </p>
                <p className="text-[11px] text-[#DCE6DA] leading-relaxed">
                  Abra a busca guiada por <strong>Família = FABACEAE</strong> diretamente em <strong>Jabot / Programa Arboretum</strong>, <strong>speciesLink</strong> e <strong>Reflora</strong> para comparar sementes, ramos, folhas, flores ou frutos.
                </p>
              </div>

              <button
                type="button"
                onClick={handleRequestExternalIdentification}
                aria-expanded={externalPanelOpen}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.05em] flex items-center justify-between gap-2 shadow-md active:scale-[0.99] transition-all cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-left">
                  <Globe className="w-4 h-4 shrink-0" />
                  <span>Consultar herbários digitais (speciesLink, Jabot e Reflora)</span>
                </span>
                {externalPanelOpen ? (
                  <ChevronUp className="w-4 h-4 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 shrink-0" />
                )}
              </button>

              {/* Painel Interativo Etapa 2 — Aberto ao acionar o botão */}
              {externalPanelOpen && (
                <div className="pt-2.5 border-t border-[#2E542B] space-y-3.5">
                  {/* Seletor de estrutura observada na foto */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-[#EFE6D9]">
                      1. Estrutura visível na foto para comparar em FABACEAE:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          'Semente',
                          'Folha',
                          'Flor',
                          'Fruto / Vagem',
                          'Casca / Ramo',
                        ] as const
                      ).map((part) => (
                        <button
                          key={part}
                          type="button"
                          onClick={() => setSelectedStructure(part)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer border ${
                            selectedStructure === part
                              ? 'bg-[#4EA832] text-[#111311] border-[#6BD148]'
                              : 'bg-[#121913] text-[#DCE6DA] border-[#335330] hover:border-[#6BD148]'
                          }`}
                        >
                          {part}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Consulta Ao Vivo no Programa Arboretum / Jabot (arbo.jbrj.gov.br) com Código de Verificação */}
                  <div className="w-full min-w-0 box-border rounded-xl bg-[#111812] border border-[#3B6435] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <h3 className="font-display text-xs font-extrabold text-[#8CE05F]">
                          2. Consultar Programa Arboretum / Jabot (arbo.jbrj.gov.br)
                        </h3>
                        <p className="text-[10px] text-[#C8D4C5]">
                          Filtro obrigatório aplicado: <strong>Família = FABACEAE</strong> · Comparando:{' '}
                          <strong>{selectedStructure}</strong>
                        </p>
                      </div>
                      <span className="text-[10px] font-bold uppercase tracking-[0.04em] bg-[#255A23] text-[#F4F3EE] px-2 py-0.5 rounded-md shrink-0">
                        FABACEAE
                      </span>
                    </div>

                    <form
                      onSubmit={(e) => void handleQueryJabot(e)}
                      className="w-full min-w-0 space-y-2.5"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-[0.05em] text-[#D5CBBF] mb-1">
                            Gênero em FABACEAE (opcional)
                          </label>
                          <input
                            type="text"
                            list="jabot-fabaceae-genera"
                            value={jabotGenus}
                            onChange={(e) => setJabotGenus(e.target.value)}
                            placeholder="Ex.: Inga, Abarema, Hymenaea..."
                            className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#1A211B] border border-[#3B6435] text-xs text-[#F7F6F2] placeholder:text-[#B8AEA0]/60 focus:border-[#6BD148] focus:outline-none"
                          />
                          {jabotSession && jabotSession.genera.length > 0 && (
                            <datalist id="jabot-fabaceae-genera">
                              {jabotSession.genera.map((g) => (
                                <option key={g} value={g} />
                              ))}
                            </datalist>
                          )}
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-[0.05em] text-[#D5CBBF] mb-1">
                            Epíteto / Espécie (opcional)
                          </label>
                          <input
                            type="text"
                            value={jabotSpecies}
                            onChange={(e) => setJabotSpecies(e.target.value)}
                            placeholder="Ex.: cochliacarpos, capitata..."
                            className="w-full min-h-[38px] px-2.5 rounded-lg bg-[#1A211B] border border-[#3B6435] text-xs text-[#F7F6F2] placeholder:text-[#B8AEA0]/60 focus:border-[#6BD148] focus:outline-none"
                          />
                        </div>
                      </div>

                      <label className="inline-flex items-center gap-2 text-[11px] text-[#DCE6DA] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={jabotWithImageOnly}
                          onChange={(e) => setJabotWithImageOnly(e.target.checked)}
                          className="accent-[#4EA832] w-3.5 h-3.5"
                        />
                        <span>Apenas registros com imagem (exsicatas/fotos)</span>
                      </label>

                      {/* Código de Verificação Real do Portal Jabot */}
                      <div className="w-full min-w-0 box-border overflow-hidden rounded-lg bg-[#182119] border border-[#466E40] p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <span className="text-[11px] font-bold text-[#F6D086] min-w-0">
                            Digite o código (*) — Verificação oficial Jabot:
                          </span>
                          <button
                            type="button"
                            onClick={() => void loadJabotSession()}
                            disabled={loadingJabotSession}
                            className="text-[10px] font-bold text-[#8CE05F] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${loadingJabotSession ? 'animate-spin' : ''}`}
                            />
                            <span>Novo código</span>
                          </button>
                        </div>

                        {loadingJabotSession ? (
                          <div className="flex items-center gap-2 py-2 text-[11px] text-[#DCE6DA]">
                            <Loader2 className="w-4 h-4 text-[#55B237] animate-spin" />
                            <span>Carregando código de verificação ao vivo de arbo.jbrj.gov.br...</span>
                          </div>
                        ) : jabotSessionError ? (
                          <p className="text-[11px] text-[#F8B4AD]">{jabotSessionError}</p>
                        ) : jabotSession?.captchaDataUrl ? (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full min-w-0 box-border">
                            <img
                              src={jabotSession.captchaDataUrl}
                              alt="Código de verificação do portal Programa Arboretum / Jabot"
                              className="h-11 w-auto max-w-full shrink-0 rounded-md bg-white px-1.5 py-1 border border-[#5E4533] self-start"
                            />
                            <input
                              type="text"
                              value={jabotCaptchaCode}
                              onChange={(e) => setJabotCaptchaCode(e.target.value)}
                              placeholder="Digite o código exatamente como na imagem"
                              aria-label="Digite o código de verificação do Jabot"
                              required
                              autoComplete="off"
                              className="w-full sm:flex-1 min-w-0 max-w-full box-border min-h-[40px] px-3 rounded-lg bg-[#111512] border border-[#5E4533] text-xs text-[#F7F6F2] placeholder:text-[#B8AEA0]/65 focus:border-[#6BD148] focus:outline-none"
                            />
                          </div>
                        ) : null}

                        <button
                          type="submit"
                          disabled={queryingJabot || loadingJabotSession || !jabotCaptchaCode.trim()}
                          className="w-full min-h-[42px] px-4 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-45 text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.05em] flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {queryingJabot ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              <span>Consultando arbo.jbrj.gov.br (FABACEAE)...</span>
                            </>
                          ) : (
                            <>
                              <Search className="w-4 h-4" />
                              <span>Consultar no Jabot (Família FABACEAE)</span>
                            </>
                          )}
                        </button>
                      </div>
                    </form>

                    {jabotQueryError && (
                      <p className="text-[11px] text-[#F8B4AD] bg-[#2D1714] border border-[#7A352A] rounded-lg px-2.5 py-2">
                        {jabotQueryError}
                      </p>
                    )}

                    {/* Resultados Reais Retornados do Programa Arboretum / Jabot */}
                    {jabotQueriedOnce && (
                      <div className="space-y-2 pt-1">
                        <p className="text-[11px] font-bold text-[#8CE05F]">
                          {jabotResults.length > 0
                            ? `${jabotResults.length} registro(s) reais retornados do Jabot / Programa Arboretum (FABACEAE):`
                            : 'Nenhum espécime encontrado com esses filtros em FABACEAE no Jabot. Tente deixar o gênero/espécie em branco ou ajustar o nome.'}
                        </p>

                        {jabotRefloraRecord && (
                          <div className="rounded-lg bg-[#152418] border border-[#4EA832]/70 p-2.5 text-[11px] space-y-1">
                            <p className="font-bold text-[#8CE05F]">
                              Dados oficiais no Reflora / Flora e Funga do Brasil —{' '}
                              <em className="italic">{jabotRefloraRecord.scientificName}</em>
                            </p>
                            <p className="text-[#E2D8CA]">
                              <strong>Origem:</strong> {jabotRefloraRecord.origin}
                            </p>
                            <p className="text-[#E2D8CA]">
                              <strong>Ambiente:</strong> {jabotRefloraRecord.environment}
                            </p>
                          </div>
                        )}

                        {jabotResults.length > 0 && (
                          <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                            {jabotResults.map((spec) => (
                              <div
                                key={`${spec.tombo}-${spec.barcode}`}
                                className="rounded-xl bg-[#171E18] border border-[#32512F] p-2.5 flex gap-2.5 items-start"
                              >
                                {spec.imageUrl && (
                                  <a
                                    href={spec.viewerUrl || spec.imageUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-16 h-20 rounded-lg overflow-hidden bg-[#0E120F] border border-[#3B6435] shrink-0 block"
                                    title="Abrir imagem em alta resolução no Jabot"
                                  >
                                    <img
                                      src={spec.imageUrl}
                                      alt={`${spec.scientificName} (${spec.tombo})`}
                                      loading="lazy"
                                      className="w-full h-full object-cover"
                                    />
                                  </a>
                                )}
                                <div className="min-w-0 flex-1 text-[11px] space-y-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="font-bold italic text-[#8CE05F] leading-snug">
                                      {spec.scientificName}
                                    </p>
                                    <span className="text-[10px] font-bold text-[#EFE6D9] bg-[#253B24] px-1.5 py-0.5 rounded shrink-0">
                                      {spec.tombo}
                                    </span>
                                  </div>
                                  {spec.locality && (
                                    <p className="text-[#E2D8CA] leading-snug">
                                      <strong>Procedência:</strong> {spec.locality}
                                    </p>
                                  )}
                                  {spec.observations && (
                                    <p className="text-[#D5CBBF] leading-snug">
                                      <strong>Ambiente / Obs.:</strong> {spec.observations}
                                    </p>
                                  )}
                                  {spec.determiner && (
                                    <p className="text-[#B8AEA0] text-[10px]">
                                      Det.: {spec.determiner}
                                    </p>
                                  )}
                                  <div className="flex flex-wrap gap-2 pt-0.5 text-[10px] font-semibold">
                                    {spec.viewerUrl && (
                                      <a
                                        href={spec.viewerUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#6BD148] hover:underline inline-flex items-center gap-0.5"
                                      >
                                        <span>Ver foto HD</span>
                                        <ExternalLink className="w-2.5 h-2.5" />
                                      </a>
                                    )}
                                    {spec.fichaUrl && (
                                      <a
                                        href={spec.fichaUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#F6D086] hover:underline inline-flex items-center gap-0.5"
                                      >
                                        <span>Ficha Jabot</span>
                                        <ExternalLink className="w-2.5 h-2.5" />
                                      </a>
                                    )}
                                    {spec.refloraUrl && (
                                      <a
                                        href={spec.refloraUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#8CE05F] hover:underline inline-flex items-center gap-0.5"
                                      >
                                        <span>Reflora</span>
                                        <ExternalLink className="w-2.5 h-2.5" />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Consulta Ao Vivo no Reflora / Flora e Funga do Brasil (FABACEAE) */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold text-[#EFE6D9]">
                      3. Buscar espécie de FABACEAE no Reflora / Flora e Funga do Brasil:
                    </p>
                    <form
                      onSubmit={(e) => void handleLiveFabaceaeSearch(e)}
                      className="flex items-center gap-2"
                    >
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-[#D5CBBF]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={fabaceaeQuery}
                          onChange={(e) => setFabaceaeQuery(e.target.value)}
                          placeholder="Ex.: Hymenaea courbaril, Inga edulis..."
                          aria-label="Pesquisar espécie na família Fabaceae no Reflora"
                          className="w-full min-h-[40px] pl-8 pr-3 rounded-xl bg-[#141714] border border-[#3B6435] text-xs text-[#F7F6F2] placeholder:text-[#D5CBBF]/55 focus:border-[#6BD148] focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={searchingFabaceae || fabaceaeQuery.trim().length < 3}
                        className="min-h-[40px] px-3.5 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-45 text-[#111311] font-display font-extrabold text-[11px] uppercase tracking-[0.04em] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {searchingFabaceae ? 'Buscando...' : 'Buscar'}
                      </button>
                    </form>

                    {customFabaceaeResult && (
                      <div className="rounded-xl bg-[#142015] border border-[#4EA832] p-3 text-[11px] space-y-1">
                        {customFabaceaeResult.record ? (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-bold italic text-[#8CE05F]">
                                {customFabaceaeResult.record.scientificName}
                              </p>
                              <a
                                href={customFabaceaeResult.record.referenceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#6BD148] hover:underline inline-flex items-center gap-1 shrink-0 font-semibold"
                              >
                                <span>Abrir ficha</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                            {customFabaceaeResult.record.popularNames.length > 0 && (
                              <p className="text-[#EFE6D9]">
                                <strong>Nomes populares:</strong>{' '}
                                {customFabaceaeResult.record.popularNames.join(', ')}
                              </p>
                            )}
                            <p className="text-[#E2D8CA]">
                              <strong>Origem:</strong> {customFabaceaeResult.record.origin}
                            </p>
                            <p className="text-[#E2D8CA]">
                              <strong>Ambiente:</strong> {customFabaceaeResult.record.environment}
                            </p>
                          </>
                        ) : (
                          <p className="text-[#E2D8CA]">
                            Nenhum registro exato encontrado na família FABACEAE para “
                            {customFabaceaeResult.searched}” no Reflora / JBRJ. Tente pelo nome científico completo.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Links Diretos dos 3 Sites Autorizados (FABACEAE) */}
                  {verificationReport.fabaceaeFallback && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold text-[#EFE6D9]">
                        4. Acesso direto aos sites autorizados (filtrar Família = FABACEAE):
                      </p>
                      <div className="space-y-2">
                        {verificationReport.fabaceaeFallback.portals.map((portal) => (
                          <div
                            key={portal.url}
                            className="rounded-xl bg-[#181B17] border border-[#3B6435] p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <a
                                href={portal.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-display text-xs font-bold text-[#6BD148] hover:text-[#8CE05F] inline-flex items-center gap-1.5 underline underline-offset-2"
                              >
                                <span>{portal.name}</span>
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                              </a>
                              <span className="text-[10px] font-bold tracking-[0.05em] uppercase text-[#EFE6D9] bg-[#255A23] px-2 py-0.5 rounded-md shrink-0">
                                Família: {portal.filterFamily}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#D5CBBF] leading-snug">
                              {portal.stepByStep}
                            </p>
                            <p className="text-[10px] text-[#B8AEA0] leading-snug">
                              {portal.statusNote}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Tabela Unificada de Características da Semente / Ficha (mesma estrutura de 8 linhas) */}
            {verificationReport.seedTable && (
              <div>
                <h3 className="font-display text-[11px] font-extrabold tracking-[0.07em] text-[#F6D086] uppercase mb-1.5">
                  Tabela de características da semente / ficha
                </h3>
                <div className="rounded-xl overflow-hidden border border-[#5E2A20] divide-y divide-[#3F201A]">
                  {[
                    { label: 'Origem', value: verificationReport.seedTable.origin },
                    { label: 'Ambiente', value: verificationReport.seedTable.environment },
                    {
                      label: 'Formato / Contorno',
                      value: verificationReport.seedTable.shapeContour,
                    },
                    { label: 'Proporção', value: verificationReport.seedTable.proportion },
                    {
                      label: 'Espessura / Ângulo',
                      value: verificationReport.seedTable.thicknessAngle,
                    },
                    { label: 'Cor', value: verificationReport.seedTable.color },
                    {
                      label: 'Brilho / Textura',
                      value: verificationReport.seedTable.glossTexture,
                    },
                    {
                      label: 'Estruturas associadas',
                      value: verificationReport.seedTable.associatedStructures,
                    },
                  ].map((row) => (
                    <div key={row.label} className="grid grid-cols-12 text-[11px] leading-snug">
                      <div className="col-span-5 bg-[#3A1E18] px-2.5 py-1.5 font-semibold text-[#EFE6D9] flex items-center">
                        {row.label}
                      </div>
                      <div className="col-span-7 bg-[#1A110F] px-2.5 py-1.5 text-[#E2D8CA] flex items-center">
                        {row.value || 'Não consta na base consultada'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <dl className="space-y-2.5 text-xs leading-relaxed">
              <div className="rounded-xl bg-[#1A110F] border border-[#5E2A20] p-3">
                <dt className="font-bold text-[#F8B4AD] mb-1">
                  Análise visual:
                </dt>
                <dd className="text-[#E2D8CA]">
                  {verificationReport.morphologicalJustification || verificationReport.pdfEvidence}
                </dd>
              </div>
              {verificationReport.differentialComparison && (
                <div className="rounded-xl bg-[#1A110F] border border-[#5E2A20] p-3">
                  <dt className="font-bold text-[#F6D086] mb-1">
                    Diagnóstico diferencial:
                  </dt>
                  <dd className="text-[#E2D8CA]">
                    {verificationReport.differentialComparison}
                  </dd>
                </div>
              )}
              <div>
                <dt className="font-bold text-[#EFE6D9]">
                  Observações e guia de foto na aba &ldquo;Escanear&rdquo;:
                </dt>
                <dd className="text-[#E2D8CA]/90 space-y-1">
                  <p>{verificationReport.limitations}</p>
                  <p className="text-[#8CE05F]">
                    Dica de campo: para sementes, use fundo limpo (folha A4 branca/lisa, foto bem de cima); se a semente não for identificada, fotografe também um ramo com folhas, flores ou frutos e compare nos herbários digitais integrados (speciesLink, Jabot e Reflora).
                  </p>
                </dd>
              </div>
            </dl>
          </section>
        )}

        {/* Temporary Failure / Timeout Alert with Retry Without Losing Captured Image */}
        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-2xl bg-[#272013] border-2 border-[#A67C2E] p-4 space-y-3 shadow-md"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[#F6D086] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed min-w-0">
                <p className="font-semibold text-[#F7F6F2]">
                  Falha temporária na análise da imagem
                </p>
                <p className="mt-0.5 text-[#E5D7BE]">{errorMsg}</p>
              </div>
            </div>
            {capturedImage && canRetryCurrentImage && (
              <div className="flex flex-wrap gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={() => void runIdentification(capturedImage)}
                  className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-45 disabled:cursor-not-allowed text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.05em] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${isAnalyzing ? 'animate-spin' : ''}`} />
                  <span>Tentar novamente</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Bank + Authorized Fabaceae Fallback Notice */}
      <div className="mt-5 text-center space-y-2 max-w-md mx-auto">
        <p className="font-display text-xs sm:text-[13px] font-bold tracking-[0.05em] text-[#EAE1D5] uppercase leading-snug inline-flex items-center justify-center gap-1.5">
          <FileText className="w-4 h-4 text-[#5BC13B] shrink-0" aria-hidden="true" />
          <span>
            {referencePdfCount === null
              ? 'Etapa 1: Banco principal Fabaceae · Etapa 2: Portais autorizados.'
              : `Banco principal ativo (${referenceSpeciesNames.length || 5} espécies Fabaceae · ${referencePdfCount} PDFs com pranchas).`}
          </span>
        </p>
        {referenceSpeciesNames.length > 0 && (
          <p className="text-xs italic text-[#8CE05F] leading-snug">
            Banco principal: {referenceSpeciesNames.join(' · ')}
          </p>
        )}
        <p className="font-display text-[11px] sm:text-xs font-semibold tracking-[0.03em] text-[#D5CBBF]/85 leading-snug">
          Catalogação apenas após envio de imagem e confirmação no banco principal; fora dele, acionamos a Etapa 2 nos portais autorizados de FABACEAE (Arboretum/Jabot, speciesLink e Reflora).
        </p>
      </div>
    </div>
  );
};
