import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Database,
  Download,
  ExternalLink,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AuthAccountInfo,
  DatabaseSpeciesItem,
} from '../types/species';
import {
  getOfficialSpeciesCover,
  getSpeciesCoverCandidates,
} from '../data/officialSpeciesCovers';
import {
  loadDatabaseNav,
  saveDatabaseNav,
} from '../utils/sessionPersistence';
import { compressImageToDataUrl } from '../utils/storage';
import { BotanicalImageFallback } from './BrandLogo';

interface DatabaseViewProps {
  account: AuthAccountInfo;
  authToken: string;
  onOpenExternalConfig: () => void;
  onDatabaseMutated?: () => void;
}

interface TrustedImageCandidate {
  id: string;
  imageUrl: string;
  previewUrl: string;
  sourceName: string;
  institution: string;
  suggestedPart: string;
  alreadyInDatabase: boolean;
}

const PART_OPTIONS = [
  'Semente',
  'Semente ressecada/escura',
  'Semente (lote / grade)',
  'Fruto / Vagem',
  'Asa / Endocarpo',
  'Ramo / Folha',
  'Flor',
  'Casca / Tronco',
  'Exsicata / Herbário',
];

export const DatabaseView: React.FC<DatabaseViewProps> = ({
  account,
  authToken,
  onOpenExternalConfig,
  onDatabaseMutated,
}) => {
  const isOwner = account.role === 'owner';
  const initialNav = useRef(loadDatabaseNav(account.accountId)).current;

  const [speciesList, setSpeciesList] = useState<DatabaseSpeciesItem[]>([]);
  const [removedBuiltInCount, setRemovedBuiltInCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(initialNav?.searchQuery ?? '');
  const [selectedOfficialId, setSelectedOfficialId] = useState<string>(
    initialNav?.selectedOfficialId ?? ''
  );
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [thumbAttemptIndex, setThumbAttemptIndex] = useState<Record<string, number>>({});
  const [plateFallbackUsed, setPlateFallbackUsed] = useState<Record<string, boolean>>({});
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    part: string;
    caption: string;
  } | null>(null);

  // Confirmations (no window.confirm)
  const [confirmDeletePlateKey, setConfirmDeletePlateKey] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Owner-only Trusted Scientific Image Collector modal
  const [showTrustedModal, setShowTrustedModal] = useState(
    isOwner ? Boolean(initialNav?.showTrustedModal) : false
  );
  const [loadingTrustedImages, setLoadingTrustedImages] = useState(false);
  const [trustedImages, setTrustedImages] = useState<TrustedImageCandidate[]>([]);
  const [trustedError, setTrustedError] = useState<string | null>(null);
  const [trustedPart, setTrustedPart] = useState('Semente');
  const [importingImageId, setImportingImageId] = useState<string | null>(null);

  // Owner-only Add Image modal
  const [showAddPlateModal, setShowAddPlateModal] = useState(
    isOwner ? Boolean(initialNav?.showAddPlateModal) : false
  );
  const [platePart, setPlatePart] = useState(initialNav?.platePart ?? 'Semente');
  const [plateCaption, setPlateCaption] = useState(initialNav?.plateCaption ?? '');
  const [platePreview, setPlatePreview] = useState<string | null>(null);
  const addPlateFileRef = useRef<HTMLInputElement | null>(null);
  const trustedAutoLoadedRef = useRef(false);

  const authHeaders = useMemo(
    () => ({
      Accept: 'application/json',
      Authorization: `Bearer ${authToken}`,
    }),
    [authToken]
  );

  const showToast = (msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => {
      setFeedbackMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const fetchOfficialDatabase = useCallback(async (preferredId?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/database', { headers: { Accept: 'application/json' } });
      if (!res.ok) {
        throw new Error('Não foi possível carregar o Banco de Dados Oficial.');
      }
      const data = (await res.json()) as {
        species?: DatabaseSpeciesItem[];
        removedBuiltInCount?: number;
      };
      const items = Array.isArray(data.species) ? data.species : [];
      setSpeciesList(items);
      setRemovedBuiltInCount(data.removedBuiltInCount || 0);
      setSelectedOfficialId((prev) => {
        if (preferredId && items.some((s) => s.id === preferredId)) return preferredId;
        if (prev && items.some((s) => s.id === prev)) return prev;
        return items[0]?.id || '';
      });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao carregar o Banco de Dados Oficial.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOfficialDatabase();
  }, [fetchOfficialDatabase]);

  const persistDatabaseNav = useCallback(() => {
    saveDatabaseNav(account.accountId, {
      selectedOfficialId,
      searchQuery,
      showTrustedModal: isOwner && showTrustedModal,
      showAddPlateModal: isOwner && showAddPlateModal,
      platePart,
      plateCaption,
    });
  }, [
    account.accountId,
    selectedOfficialId,
    searchQuery,
    isOwner,
    showTrustedModal,
    showAddPlateModal,
    platePart,
    plateCaption,
  ]);

  useEffect(() => {
    persistDatabaseNav();
  }, [persistDatabaseNav]);

  useEffect(() => {
    const handleFlush = () => {
      if (document.visibilityState === 'hidden') {
        persistDatabaseNav();
      }
    };
    document.addEventListener('visibilitychange', handleFlush);
    window.addEventListener('pagehide', persistDatabaseNav);
    return () => {
      document.removeEventListener('visibilitychange', handleFlush);
      window.removeEventListener('pagehide', persistDatabaseNav);
    };
  }, [persistDatabaseNav]);

  const filteredOfficialSpecies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return speciesList;
    const stripAccents = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const qPlain = stripAccents(q);
    const normalizedQ = qPlain
      .replace(/enchinata/g, 'echinata')
      .replace(/macrolobrum/g, 'macrolobium')
      .replace(/talifolium/g, 'latifolium');
    return speciesList.filter(
      (sp) =>
        stripAccents(sp.scientificName).includes(qPlain) ||
        stripAccents(sp.scientificName).includes(normalizedQ) ||
        (sp.searchAliases || []).some((alias) => stripAccents(alias).includes(qPlain)) ||
        stripAccents(sp.popularName).includes(qPlain) ||
        stripAccents(sp.family).includes(qPlain) ||
        stripAccents(sp.origin).includes(qPlain) ||
        stripAccents(sp.environment).includes(qPlain) ||
        stripAccents(sp.seeds).includes(qPlain) ||
        sp.authorizedSources.some((src) => stripAccents(src).includes(qPlain))
    );
  }, [speciesList, searchQuery]);

  const activeOfficialSpecies = useMemo(() => {
    if (filteredOfficialSpecies.length === 0) return null;
    return (
      filteredOfficialSpecies.find((sp) => sp.id === selectedOfficialId) ||
      filteredOfficialSpecies[0]
    );
  }, [filteredOfficialSpecies, selectedOfficialId]);

  const totalOfficialImages = useMemo(
    () => speciesList.reduce((acc, sp) => acc + sp.plates.length, 0),
    [speciesList]
  );

  const handleImageFileSelect = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onResult: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const compressed = await compressImageToDataUrl(reader.result, 900, 0.8);
        onResult(compressed);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // === OWNER-ONLY OFFICIAL DATABASE ACTIONS ===

  const openTrustedImagesModal = useCallback(
    async (species: DatabaseSpeciesItem) => {
      if (!isOwner) return;
      setShowTrustedModal(true);
      setLoadingTrustedImages(true);
      setTrustedError(null);
      setTrustedImages([]);
      try {
        const res = await fetch(
          `/api/database/species/${encodeURIComponent(species.id)}/trusted-images`,
          { headers: authHeaders }
        );
        const data = (await res.json()) as {
          images?: TrustedImageCandidate[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(
            data.error || 'Não foi possível buscar imagens confiáveis para esta espécie.'
          );
        }
        setTrustedImages(Array.isArray(data.images) ? data.images : []);
      } catch (err: unknown) {
        setTrustedError(
          err instanceof Error
            ? err.message
            : 'Erro ao consultar imagens confiáveis acessíveis.'
        );
      } finally {
        setLoadingTrustedImages(false);
      }
    },
    [isOwner, authHeaders]
  );

  useEffect(() => {
    if (
      isOwner &&
      showTrustedModal &&
      activeOfficialSpecies &&
      !trustedAutoLoadedRef.current
    ) {
      trustedAutoLoadedRef.current = true;
      void openTrustedImagesModal(activeOfficialSpecies);
    }
  }, [isOwner, showTrustedModal, activeOfficialSpecies, openTrustedImagesModal]);

  const handleImportTrustedImage = async (
    species: DatabaseSpeciesItem,
    candidate: TrustedImageCandidate
  ) => {
    if (!isOwner) return;
    setImportingImageId(candidate.id);
    setTrustedError(null);
    try {
      const res = await fetch(
        `/api/database/species/${encodeURIComponent(species.id)}/import-trusted-image`,
        {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageUrl: candidate.imageUrl,
            part: trustedPart || candidate.suggestedPart,
            sourceName: candidate.sourceName,
          }),
        }
      );
      const data = (await res.json()) as { duplicate?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível importar esta imagem.');
      }
      setTrustedImages((prev) =>
        prev.map((item) =>
          item.id === candidate.id ? { ...item, alreadyInDatabase: true } : item
        )
      );
      await fetchOfficialDatabase(species.id);
      onDatabaseMutated?.();
      showToast(
        data.duplicate
          ? 'Esta imagem já consta no Banco Oficial (duplicata ignorada).'
          : `Imagem oficial incorporada a ${species.scientificName}.`
      );
    } catch (err: unknown) {
      setTrustedError(
        err instanceof Error ? err.message : 'Erro ao importar imagem.'
      );
    } finally {
      setImportingImageId(null);
    }
  };


  const handleRemoveOfficialPlate = async (speciesId: string, plateUrl: string) => {
    if (!isOwner) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/database/species/${encodeURIComponent(speciesId)}/plates`,
        {
          method: 'DELETE',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: plateUrl }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao remover imagem oficial.');
      }
      setConfirmDeletePlateKey(null);
      await fetchOfficialDatabase(speciesId);
      onDatabaseMutated?.();
      showToast('Imagem removida do Banco de Dados Oficial.');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível remover a imagem.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestoreDefaults = async () => {
    if (!isOwner) return;
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/database/restore-defaults', {
        method: 'POST',
        headers: authHeaders,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao restaurar referências padrão.');
      }
      await fetchOfficialDatabase();
      onDatabaseMutated?.();
      showToast('Referências oficiais padrão restauradas no Banco Oficial.');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível restaurar.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddPlateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platePreview || !isOwner || !activeOfficialSpecies) return;

    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/database/species/${encodeURIComponent(activeOfficialSpecies.id)}/plates`,
        {
          method: 'POST',
          headers: { ...authHeaders, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: platePreview,
            part: platePart,
            caption:
              plateCaption.trim() ||
              `${platePart} — ${activeOfficialSpecies.scientificName}`,
          }),
        }
      );
      const data = (await res.json()) as { duplicate?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível adicionar a imagem oficial.');
      }
      setShowAddPlateModal(false);
      setPlatePreview(null);
      setPlateCaption('');
      setPlatePart('Semente');
      await fetchOfficialDatabase(activeOfficialSpecies.id);
      onDatabaseMutated?.();
      showToast(
        data.duplicate
          ? 'Imagem idêntica já existe no Banco Oficial.'
          : `Imagem adicionada a ${activeOfficialSpecies.scientificName} no Banco Oficial.`
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao salvar imagem oficial.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-safe pb-28">
      {/* Header & Global Controls */}
      <header className="pt-4 pb-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-[#1C201B]/95 border-2 border-[#5E4533] flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-[#6BD148]" />
          </span>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-[0.04em] text-[#F7F6F2] uppercase">
              Banco de Dados
            </h1>
            <p className="text-xs text-[#E2D8CA]/90 mt-0.5 tabular-nums">
              <span>{speciesList.length} espécies oficiais ({totalOfficialImages} fotos)</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwner && (
            <>
              {activeOfficialSpecies && activeOfficialSpecies.isBuiltIn && (
                <button
                  type="button"
                  onClick={() => void openTrustedImagesModal(activeOfficialSpecies)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.05em] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <Globe className="w-4 h-4" />
                  <span>Alimentar imagens</span>
                </button>
              )}
              {removedBuiltInCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleRestoreDefaults()}
                  disabled={busyAction}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#241B14] border border-[#5E4533] hover:border-[#6BD148] text-[#EFE6D9] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#6BD148]" />
                  <span>Restaurar padrão</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onOpenExternalConfig}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#1C201B]/95 border border-[#5E4533] hover:border-[#6BD148] text-[#EFE6D9] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#5BC13B]" />
            <span>Fontes</span>
          </button>
        </div>
      </header>

      {/* Official Database Header Card */}
      <div className="mb-4 rounded-2xl p-3.5 border-2 bg-[#1D321E] border-[#5BC13B] shadow-md flex items-center gap-3">
        <span className="w-10 h-10 rounded-xl bg-[#4EA832] text-[#111311] flex items-center justify-center shrink-0">
          {isOwner ? <Crown className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
        </span>
        <div className="min-w-0">
          <p className="font-display font-extrabold text-sm text-[#F7F6F2] truncate">
            Banco de Dados Oficial ({speciesList.length})
          </p>
          <p className="text-[11px] text-[#E2D8CA]/85 truncate">
            {isOwner
              ? 'Acesso do Dono · Gestão oficial do catálogo e imagens'
              : 'Somente visualização · Protegido pelo dono'}
          </p>
        </div>
      </div>

      {/* Read-only protection banner for non-owners viewing Official DB */}
      {!isOwner && (
        <div className="mb-4 rounded-2xl bg-[#241B14]/95 border border-[#7D5C43] px-4 py-3 flex items-start gap-2.5 text-xs text-[#EFE6D9]">
          <Lock className="w-4 h-4 text-[#F6D086] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-[#F6D086]">Banco de Dados Oficial protegido:</strong> você pode consultar todas as fichas e fotos oficiais, mas apenas o dono do SementIA pode adicionar ou gerenciar itens da base oficial.
          </p>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative mb-4">
        <Search
          className="w-4 h-4 text-[#E2D8CA]/70 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Filtrar no Banco Oficial por nome científico, popular, origem ou semente..."
          aria-label="Filtrar Banco de Dados"
          className="w-full min-h-[44px] pl-11 pr-10 rounded-2xl bg-[#1C201B]/95 border border-[#5E4533] text-sm text-[#F7F6F2] placeholder:text-[#E2D8CA]/50 focus:border-[#5BC13B] focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl text-[#E2D8CA]/70 hover:text-[#F7F6F2] cursor-pointer"
            aria-label="Limpar filtro"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Feedback / Error Banners */}
      {feedbackMsg && (
        <div
          role="status"
          className="mb-4 rounded-2xl bg-[#173219] border border-[#4EA832] px-4 py-3 text-xs text-[#E7F7E3] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#6BD148] shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="mb-4 rounded-2xl bg-[#2A1614] border border-[#993B2C] px-4 py-3 text-xs text-[#F8B4AD] flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-[#F8B4AD] hover:text-white cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* === BANCO DE DADOS OFICIAL === */}
      {loading ? (
          <div className="rounded-[24px] bg-[#1C201B]/95 border border-[#5E4533] p-12 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-8 h-8 text-[#5BC13B] animate-spin" />
            <p className="mt-3 text-sm text-[#E2D8CA]">
              Carregando Banco de Dados Oficial...
            </p>
          </div>
        ) : filteredOfficialSpecies.length === 0 ? (
          <div className="rounded-[24px] bg-[#1C201B]/95 border border-[#5E4533] p-8 text-center max-w-lg mx-auto">
            <p className="font-display font-bold text-base text-[#F7F6F2]">
              Nenhuma espécie encontrada no Banco Oficial
            </p>
            <p className="mt-1.5 text-xs text-[#D5CBBF]/85">
              Ajuste o filtro de busca para consultar as espécies oficiais cadastradas.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Official Species List */}
            <aside
              aria-label="Espécies no Banco de Dados Oficial"
              className="lg:col-span-4 rounded-[24px] bg-[#1C201B]/95 border border-[#5E4533] p-3 space-y-1.5"
            >
              <p className="px-2 pt-1 pb-2 text-xs font-semibold text-[#D5CBBF]/85 border-b border-[#2F251D]">
                Banco Oficial ({filteredOfficialSpecies.length})
              </p>
              <div className="space-y-1.5 max-h-[420px] lg:max-h-[70vh] overflow-y-auto pr-0.5">
                {filteredOfficialSpecies.map((sp) => {
                  const isSelected = activeOfficialSpecies?.id === sp.id;
                  const thumbCandidates = getSpeciesCoverCandidates(
                    sp.id,
                    sp.scientificName,
                    sp.plates.map((p) => p.url)
                  );
                  const thumbIdx = thumbAttemptIndex[sp.id] ?? 0;
                  const thumbUrl = thumbCandidates[thumbIdx];
                  return (
                    <button
                      key={sp.id}
                      type="button"
                      onClick={() => {
                        setSelectedOfficialId(sp.id);
                        setConfirmDeletePlateKey(null);
                      }}
                      className={`w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-colors cursor-pointer min-h-[64px] border ${
                        isSelected
                          ? 'bg-[#213B22] border-[#5BC13B]'
                          : 'bg-[#151916] border-[#2E251D] hover:border-[#5E4533]'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#111311] shrink-0 border border-[#3D2E22]">
                        {thumbUrl ? (
                          <img
                            src={thumbUrl}
                            alt={sp.scientificName}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setThumbAttemptIndex((prev) => ({
                                ...prev,
                                [sp.id]: (prev[sp.id] ?? 0) + 1,
                              }))
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#5BC13B]">
                            <Database className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-display font-bold text-sm text-[#F7F6F2] truncate">
                          {sp.popularName}
                        </p>
                        <p className="text-xs italic text-[#D5CBBF]/85 truncate">
                          {sp.scientificName}
                        </p>
                        <p className="text-[11px] text-[#8CE05F] mt-0.5 tabular-nums">
                          {sp.plates.length}{' '}
                          {sp.plates.length === 1 ? 'imagem' : 'imagens'} · Oficial
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* Right Official Species Detail */}
            {activeOfficialSpecies && (
              <section
                aria-label={`Detalhes oficiais de ${activeOfficialSpecies.scientificName}`}
                className="lg:col-span-8 rounded-[24px] bg-[#1C201B]/95 border border-[#5E4533] p-5 sm:p-6 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#2F251D]">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.06em] text-[#8CE05F] mb-1">
                      <Lock className="w-3 h-3" />
                      <span>Registro do Banco de Dados Oficial</span>
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#F7F6F2] leading-snug text-balance">
                      <span className="italic">{activeOfficialSpecies.scientificName}</span> —{' '}
                      {activeOfficialSpecies.popularName}
                    </h2>
                    <p className="mt-1 text-xs text-[#D5CBBF]/85">
                      <span>Família {activeOfficialSpecies.family}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="italic">Gênero {activeOfficialSpecies.genus}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{activeOfficialSpecies.pdfFile}</span>
                    </p>
                  </div>

                  {/* OWNER-ONLY OFFICIAL IMAGE ACTIONS (HIDDEN FOR COMMON USERS) */}
                  {isOwner && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {activeOfficialSpecies.isBuiltIn && (
                        <button
                          type="button"
                          onClick={() => void openTrustedImagesModal(activeOfficialSpecies)}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.04em] whitespace-nowrap cursor-pointer"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>Buscar imagens</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowAddPlateModal(true)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#241B14] border border-[#5E4533] hover:border-[#6BD148] text-[#EFE6D9] font-display font-bold text-xs uppercase tracking-[0.04em] whitespace-nowrap cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-[#5BC13B]" />
                        <span>Enviar foto</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Official Reference Images Grid */}
                <div>
                  <div className="flex items-baseline justify-between gap-2 mb-3">
                    <h3 className="font-display text-xs font-extrabold tracking-[0.07em] text-[#8CE05F] uppercase">
                      Imagens de referência oficiais ({activeOfficialSpecies.plates.length})
                    </h3>
                    <span className="text-[11px] text-[#D5CBBF]/75">
                      Toque em uma imagem para ampliar
                    </span>
                  </div>

                  {activeOfficialSpecies.plates.length === 0 ? (
                    <div className="rounded-2xl bg-[#151916] border border-[#2E251D] p-5 text-center">
                      <p className="text-xs text-[#D5CBBF]">
                        Nenhuma imagem de referência cadastrada para esta espécie oficial ainda.
                      </p>
                      {isOwner && (
                        <button
                          type="button"
                          onClick={() => setShowAddPlateModal(true)}
                          className="mt-3 inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#255A23] hover:bg-[#2F702C] text-[#F7F6F2] text-xs font-bold cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>Adicionar imagem oficial</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {activeOfficialSpecies.plates.map((plate, idx) => {
                        const imgKey = `${activeOfficialSpecies.id}-${plate.url}-${idx}`;
                        const isConfirmPlate = confirmDeletePlateKey === plate.url;
                        const embeddedCover =
                          idx === 0
                            ? getOfficialSpeciesCover(
                                activeOfficialSpecies.id,
                                activeOfficialSpecies.scientificName
                              )
                            : null;
                        const displayUrl =
                          idx === 0 && embeddedCover
                            ? plateFallbackUsed[imgKey]
                              ? plate.url
                              : embeddedCover
                            : plateFallbackUsed[imgKey] && embeddedCover
                              ? embeddedCover
                              : plate.url;

                        return (
                          <figure
                            key={imgKey}
                            className="rounded-2xl overflow-hidden bg-[#151916] border border-[#3D2E22] flex flex-col"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: displayUrl,
                                  part: plate.part,
                                  caption: plate.caption,
                                })
                              }
                              className="aspect-[4/3] w-full overflow-hidden bg-[#111311] cursor-pointer block"
                              aria-label={`Ampliar ${plate.caption}`}
                            >
                              {!brokenImages[imgKey] ? (
                                <img
                                  src={displayUrl}
                                  alt={plate.caption}
                                  referrerPolicy="no-referrer"
                                  onError={() => {
                                    if (
                                      !plateFallbackUsed[imgKey] &&
                                      embeddedCover &&
                                      displayUrl !== plate.url
                                    ) {
                                      setPlateFallbackUsed((prev) => ({
                                        ...prev,
                                        [imgKey]: true,
                                      }));
                                    } else {
                                      setBrokenImages((prev) => ({
                                        ...prev,
                                        [imgKey]: true,
                                      }));
                                    }
                                  }}
                                  className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                                />
                              ) : (
                                <BotanicalImageFallback
                                  title={plate.part}
                                  subtitle={activeOfficialSpecies.scientificName}
                                />
                              )}
                            </button>

                            <figcaption className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                              <div>
                                <p className="text-[11px] font-bold text-[#8CE05F] leading-snug">
                                  {plate.part}
                                </p>
                                <p className="text-[11px] text-[#D5CBBF]/85 leading-snug mt-0.5 line-clamp-2">
                                  {plate.caption}
                                </p>
                              </div>

                              {/* Delete plate button ONLY rendered for Owner */}
                              {isOwner && (
                                <div className="pt-1.5 border-t border-[#28201A] flex items-center justify-end">
                                  {isConfirmPlate ? (
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        disabled={busyAction}
                                        onClick={() =>
                                          void handleRemoveOfficialPlate(
                                            activeOfficialSpecies.id,
                                            plate.url
                                          )
                                        }
                                        className="px-2 py-1 rounded-lg bg-[#991B1B] text-[#F7F6F2] text-[10px] font-bold cursor-pointer"
                                      >
                                        Remover
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeletePlateKey(null)}
                                        className="px-2 py-1 rounded-lg bg-[#241B14] text-[#EFE6D9] text-[10px] font-semibold cursor-pointer"
                                      >
                                        Não
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeletePlateKey(plate.url)}
                                      className="inline-flex items-center gap-1 text-[11px] text-[#D5CBBF]/75 hover:text-[#F8B4AD] py-0.5 px-1.5 rounded-lg cursor-pointer"
                                      aria-label={`Remover imagem ${plate.part}`}
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Remover</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </figcaption>
                          </figure>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Unified 8-Row Seed Characteristics Table */}
                <div>
                  <h3 className="font-display text-xs font-extrabold tracking-[0.07em] text-[#8CE05F] uppercase mb-2.5">
                    Tabela de características da semente
                  </h3>
                  <div className="rounded-2xl overflow-hidden border border-[#3B6435] divide-y divide-[#2F3B2D]">
                    {[
                      { label: 'Origem', value: activeOfficialSpecies.seedTable.origin },
                      {
                        label: 'Ambiente',
                        value: activeOfficialSpecies.seedTable.environment,
                      },
                      {
                        label: 'Formato / Contorno',
                        value: activeOfficialSpecies.seedTable.shapeContour,
                      },
                      {
                        label: 'Proporção',
                        value: activeOfficialSpecies.seedTable.proportion,
                      },
                      {
                        label: 'Espessura / Ângulo',
                        value: activeOfficialSpecies.seedTable.thicknessAngle,
                      },
                      { label: 'Cor', value: activeOfficialSpecies.seedTable.color },
                      {
                        label: 'Brilho / Textura',
                        value: activeOfficialSpecies.seedTable.glossTexture,
                      },
                      {
                        label: 'Estruturas associadas',
                        value: activeOfficialSpecies.seedTable.associatedStructures,
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="grid grid-cols-12 items-stretch text-xs sm:text-[13px]"
                      >
                        <div className="col-span-5 sm:col-span-4 bg-[#255A23] px-3 py-2 flex items-center font-semibold text-[#F7F6F2]">
                          {row.label}
                        </div>
                        <div className="col-span-7 sm:col-span-8 bg-[#151A16] px-3 py-2 text-[#F7F6F2] leading-snug flex items-center">
                          {row.value || 'Não consta na base consultada'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Technical details & Authorized Portals */}
                <div className="pt-4 border-t border-[#2F251D] space-y-3 text-xs sm:text-[13px] leading-relaxed">
                  <h3 className="font-display text-xs font-extrabold tracking-[0.07em] text-[#EFE6D9] uppercase">
                    Informações técnicas e diferenciação
                  </h3>
                  <dl className="space-y-2">
                    <div>
                      <dt className="inline font-bold text-[#EFE6D9]">Altura: </dt>
                      <dd className="inline text-[#E2D8CA]">
                        {activeOfficialSpecies.height}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-bold text-[#EFE6D9]">Folhas: </dt>
                      <dd className="inline text-[#E2D8CA]">
                        {activeOfficialSpecies.leaves}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-bold text-[#EFE6D9]">Flores: </dt>
                      <dd className="inline text-[#E2D8CA]">
                        {activeOfficialSpecies.flowers}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-bold text-[#EFE6D9]">Floração: </dt>
                      <dd className="inline text-[#E2D8CA]">
                        {activeOfficialSpecies.flowering}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-bold text-[#EFE6D9]">Frutos / Vagens: </dt>
                      <dd className="inline text-[#E2D8CA]">
                        {activeOfficialSpecies.fruits}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-bold text-[#EFE6D9]">Casca / Tronco: </dt>
                      <dd className="inline text-[#E2D8CA]">
                        {activeOfficialSpecies.bark}
                      </dd>
                    </div>
                    <div>
                      <dt className="inline font-bold text-[#EFE6D9]">
                        Confronto diferencial:{' '}
                      </dt>
                      <dd className="inline text-[#E2D8CA]">
                        {activeOfficialSpecies.differentialDiagnosis}
                      </dd>
                    </div>
                  </dl>

                  <div className="pt-3 border-t border-[#28201A]">
                    <p className="font-bold text-[#EFE6D9] mb-1.5">
                      Fontes autorizadas (Família Fabaceae):
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                      <a
                        href="https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#6BD148] hover:underline inline-flex items-center gap-1"
                      >
                        <span>Programa Arboretum / Jabot</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href="https://specieslink.net/search/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#6BD148] hover:underline inline-flex items-center gap-1"
                      >
                        <span>speciesLink / ++speciesLink</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href="https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#6BD148] hover:underline inline-flex items-center gap-1"
                      >
                        <span>Reflora / Flora e Funga do Brasil</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </div>
      )}

      {/* Owner-only Modal: Alimentar Imagens Confiáveis */}
      {isOwner && showTrustedModal && activeOfficialSpecies && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trusted-images-modal-title"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#1A1D19] border-2 border-[#4EA832] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#2E3C2B]">
              <div>
                <h2
                  id="trusted-images-modal-title"
                  className="font-display text-base sm:text-lg font-extrabold text-[#F7F6F2]"
                >
                  Alimentar imagens oficiais —{' '}
                  <span className="italic text-[#8CE05F]">
                    {activeOfficialSpecies.scientificName}
                  </span>
                </h2>
                <p className="text-xs text-[#D5CBBF] mt-1 leading-relaxed">
                  Ação exclusiva do Dono: coleta de imagens verificadas em fontes científicas confiáveis para o Banco Oficial.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTrustedModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#D5CBBF] hover:bg-[#241B14] cursor-pointer shrink-0"
                aria-label="Fechar busca de imagens"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#141A15] border border-[#2F4E2B] px-3.5 py-2.5">
              <span className="text-xs font-semibold text-[#EFE6D9]">
                Classificação da estrutura ao importar:
              </span>
              <select
                value={trustedPart}
                onChange={(e) => setTrustedPart(e.target.value)}
                aria-label="Estrutura botânica da imagem importada"
                className="min-h-[38px] px-3 rounded-xl bg-[#111311] border border-[#3B6435] text-xs text-[#F7F6F2]"
              >
                {PART_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {trustedError && (
              <div className="rounded-xl bg-[#2A1614] border border-[#993B2C] px-3.5 py-2.5 text-xs text-[#F8B4AD]">
                {trustedError}
              </div>
            )}

            {loadingTrustedImages ? (
              <div className="py-10 flex flex-col items-center justify-center text-center">
                <Loader2 className="w-7 h-7 text-[#5BC13B] animate-spin" />
                <p className="mt-2.5 text-xs text-[#D5CBBF]">
                  Buscando imagens verificadas de{' '}
                  <em className="italic">{activeOfficialSpecies.scientificName}</em>...
                </p>
              </div>
            ) : trustedImages.length === 0 ? (
              <div className="rounded-2xl bg-[#151916] border border-[#2E251D] p-6 text-center text-xs text-[#D5CBBF]">
                Nenhuma imagem adicional retornada neste momento para{' '}
                <em className="italic">{activeOfficialSpecies.scientificName}</em>.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {trustedImages.map((cand) => {
                  const isImporting = importingImageId === cand.id;
                  return (
                    <div
                      key={cand.id}
                      className="rounded-2xl overflow-hidden bg-[#141815] border border-[#334A30] flex flex-col"
                    >
                      <div className="aspect-[4/3] w-full bg-[#0D100D] overflow-hidden">
                        <img
                          src={cand.previewUrl}
                          alt={`${activeOfficialSpecies.scientificName} — ${cand.institution}`}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-[0.04em] text-[#8CE05F] truncate">
                            {cand.institution}
                          </p>
                          <p className="text-[11px] text-[#D5CBBF]/85 truncate">
                            {cand.suggestedPart}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={cand.alreadyInDatabase || isImporting}
                          onClick={() =>
                            void handleImportTrustedImage(activeOfficialSpecies, cand)
                          }
                          className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-display font-extrabold uppercase tracking-[0.04em] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                            cand.alreadyInDatabase
                              ? 'bg-[#1D321E] text-[#8CE05F] border border-[#3B6435] cursor-default'
                              : 'bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] disabled:opacity-50'
                          }`}
                        >
                          {cand.alreadyInDatabase ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>No Banco</span>
                            </>
                          ) : isImporting ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Salvando...</span>
                            </>
                          ) : (
                            <>
                              <Download className="w-3.5 h-3.5" />
                              <span>Adicionar imagem</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Owner-only Modal: Adicionar Foto Oficial */}
      {showAddPlateModal && isOwner && activeOfficialSpecies && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-plate-modal-title"
          >
            <div className="w-full max-w-md rounded-3xl bg-[#1A1D19] border-2 border-[#5E4533] p-5 sm:p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#2E251D]">
                <div>
                  <h2
                    id="add-plate-modal-title"
                    className="font-display text-base font-bold text-[#F7F6F2]"
                  >
                    Adicionar foto oficial (Dono)
                  </h2>
                  <p className="text-xs italic text-[#8CE05F] mt-0.5">
                    {activeOfficialSpecies.scientificName} — {activeOfficialSpecies.popularName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddPlateModal(false);
                    setPlatePreview(null);
                  }}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#D5CBBF] hover:bg-[#241B14] cursor-pointer"
                  aria-label="Fechar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={(e) => void handleAddPlateSubmit(e)} className="mt-4 space-y-3">
                <label className="block text-xs">
                  <span className="font-semibold text-[#EFE6D9]">
                    Estrutura fotografada
                  </span>
                  <select
                    value={platePart}
                    onChange={(e) => setPlatePart(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#111311] border border-[#5E4533] text-sm text-[#F7F6F2]"
                  >
                    {PART_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="font-semibold text-[#EFE6D9]">
                    Legenda / Observação
                  </span>
                  <input
                    type="text"
                    value={plateCaption}
                    onChange={(e) => setPlateCaption(e.target.value)}
                    placeholder={`Ex.: ${platePart} em detalhe`}
                    className="mt-1 w-full min-h-[42px] px-3 rounded-xl bg-[#111311] border border-[#5E4533] text-sm text-[#F7F6F2] focus:border-[#5BC13B] focus:outline-none"
                  />
                </label>

                <input
                  ref={addPlateFileRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImageFileSelect(e, setPlatePreview)}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => addPlateFileRef.current?.click()}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#241B14] border border-[#5E4533] hover:border-[#6BD148] text-xs font-semibold text-[#F7F6F2] inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 text-[#5BC13B]" />
                  <span>{platePreview ? 'Trocar foto selecionada' : 'Selecionar foto'}</span>
                </button>

                {platePreview && (
                  <div className="aspect-[4/3] w-full rounded-2xl overflow-hidden border border-[#5BC13B] bg-[#111311]">
                    <img
                      src={platePreview}
                      alt="Prévia da foto"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="pt-2 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddPlateModal(false);
                      setPlatePreview(null);
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#241B14] border border-[#5E4533] text-xs font-semibold text-[#EFE6D9] cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={!platePreview || busyAction}
                    className="min-h-[44px] px-5 py-2 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] disabled:opacity-45 text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.05em] cursor-pointer"
                  >
                    {busyAction ? 'Enviando...' : 'Adicionar imagem'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="w-full max-w-3xl rounded-3xl overflow-hidden bg-[#1A1D19] border border-[#5E4533] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-[#2E251D]">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#8CE05F] truncate">
                  {lightboxImage.part}
                </p>
                <p className="text-xs text-[#E2D8CA] truncate">{lightboxImage.caption}</p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#D5CBBF] hover:bg-[#241B14] cursor-pointer shrink-0"
                aria-label="Fechar visualização"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#0D100D] max-h-[75vh] flex items-center justify-center overflow-hidden">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.caption}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
