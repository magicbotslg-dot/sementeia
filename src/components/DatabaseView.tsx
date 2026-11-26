import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Globe,
  ImagePlus,
  Loader2,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import type { DatabaseSpeciesItem } from '../types/species';
import { compressImageToDataUrl } from '../utils/storage';
import { BotanicalImageFallback } from './BrandLogo';

interface DatabaseViewProps {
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
  onOpenExternalConfig,
  onDatabaseMutated,
}) => {
  const [speciesList, setSpeciesList] = useState<DatabaseSpeciesItem[]>([]);
  const [removedBuiltInCount, setRemovedBuiltInCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSpeciesId, setSelectedSpeciesId] = useState<string>('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    part: string;
    caption: string;
  } | null>(null);

  // Confirmations (no window.confirm)
  const [confirmDeleteSpeciesId, setConfirmDeleteSpeciesId] = useState<string | null>(null);
  const [confirmDeletePlateUrl, setConfirmDeletePlateUrl] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Trusted Scientific Image Collector modal (ONLY images, ONLY for the 5 main species)
  const [showTrustedModal, setShowTrustedModal] = useState(false);
  const [loadingTrustedImages, setLoadingTrustedImages] = useState(false);
  const [trustedImages, setTrustedImages] = useState<TrustedImageCandidate[]>([]);
  const [trustedError, setTrustedError] = useState<string | null>(null);
  const [trustedPart, setTrustedPart] = useState('Semente');
  const [importingImageId, setImportingImageId] = useState<string | null>(null);

  // Add Local Image modal state (ONLY for the 5 main species)
  const [showAddPlateModal, setShowAddPlateModal] = useState(false);
  const [platePart, setPlatePart] = useState('Semente');
  const [plateCaption, setPlateCaption] = useState('');
  const [platePreview, setPlatePreview] = useState<string | null>(null);
  const addPlateFileRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => {
      setFeedbackMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const fetchDatabase = useCallback(async (preferredId?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/database', { headers: { Accept: 'application/json' } });
      if (!res.ok) {
        throw new Error('Não foi possível carregar o Banco de Dados.');
      }
      const data = (await res.json()) as {
        species?: DatabaseSpeciesItem[];
        removedBuiltInCount?: number;
      };
      const items = Array.isArray(data.species) ? data.species : [];
      setSpeciesList(items);
      setRemovedBuiltInCount(data.removedBuiltInCount || 0);
      setSelectedSpeciesId((prev) => {
        if (preferredId && items.some((s) => s.id === preferredId)) return preferredId;
        if (prev && items.some((s) => s.id === prev)) return prev;
        return items[0]?.id || '';
      });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao carregar o Banco de Dados.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDatabase();
  }, [fetchDatabase]);

  const filteredSpecies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return speciesList;
    return speciesList.filter(
      (sp) =>
        sp.scientificName.toLowerCase().includes(q) ||
        sp.popularName.toLowerCase().includes(q) ||
        sp.family.toLowerCase().includes(q) ||
        sp.origin.toLowerCase().includes(q) ||
        sp.environment.toLowerCase().includes(q) ||
        sp.seeds.toLowerCase().includes(q)
    );
  }, [speciesList, searchQuery]);

  const activeSpecies = useMemo(() => {
    if (filteredSpecies.length === 0) return null;
    return (
      filteredSpecies.find((sp) => sp.id === selectedSpeciesId) || filteredSpecies[0]
    );
  }, [filteredSpecies, selectedSpeciesId]);

  const totalImagesCount = useMemo(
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
        const compressed = await compressImageToDataUrl(reader.result, 1024, 0.84);
        onResult(compressed);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const openTrustedImagesModal = async (species: DatabaseSpeciesItem) => {
    setShowTrustedModal(true);
    setLoadingTrustedImages(true);
    setTrustedError(null);
    setTrustedImages([]);
    try {
      const res = await fetch(
        `/api/database/species/${encodeURIComponent(species.id)}/trusted-images`,
        { headers: { Accept: 'application/json' } }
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
  };

  const handleImportTrustedImage = async (
    species: DatabaseSpeciesItem,
    candidate: TrustedImageCandidate
  ) => {
    setImportingImageId(candidate.id);
    setTrustedError(null);
    try {
      const res = await fetch(
        `/api/database/species/${encodeURIComponent(species.id)}/import-trusted-image`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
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
      await fetchDatabase(species.id);
      onDatabaseMutated?.();
      showToast(
        data.duplicate
          ? 'Esta imagem já consta no Banco de Dados (duplicata ignorada).'
          : `Imagem incorporada a ${species.scientificName} no Banco de Dados (Minha Galeria intacta).`
      );
    } catch (err: unknown) {
      setTrustedError(
        err instanceof Error ? err.message : 'Erro ao importar imagem.'
      );
    } finally {
      setImportingImageId(null);
    }
  };

  const handleAddPlateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSpecies || !platePreview) return;

    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/database/species/${encodeURIComponent(activeSpecies.id)}/plates`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageBase64: platePreview,
            part: platePart,
            caption:
              plateCaption.trim() || `${platePart} — ${activeSpecies.scientificName}`,
          }),
        }
      );
      const data = (await res.json()) as { duplicate?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Não foi possível adicionar a imagem.');
      }
      setShowAddPlateModal(false);
      setPlatePreview(null);
      setPlateCaption('');
      setPlatePart('Semente');
      await fetchDatabase(activeSpecies.id);
      onDatabaseMutated?.();
      showToast(
        data.duplicate
          ? 'Imagem idêntica já existe no Banco de Dados (duplicata evitada).'
          : `Imagem adicionada a ${activeSpecies.scientificName} no Banco de Dados.`
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao salvar imagem no Banco de Dados.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleRemoveSpecies = async (speciesId: string) => {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/database/species/${encodeURIComponent(speciesId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao remover espécie.');
      }
      setConfirmDeleteSpeciesId(null);
      await fetchDatabase();
      onDatabaseMutated?.();
      showToast(
        'Registro removido do Banco de Dados (itens salvos na Minha Galeria foram preservados).'
      );
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível remover a espécie.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleRemovePlate = async (speciesId: string, plateUrl: string) => {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/database/species/${encodeURIComponent(speciesId)}/plates`,
        {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: plateUrl }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao remover imagem.');
      }
      setConfirmDeletePlateUrl(null);
      await fetchDatabase(speciesId);
      onDatabaseMutated?.();
      showToast('Imagem removida do Banco de Dados.');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível remover a imagem.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestoreDefaults = async () => {
    setBusyAction(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/database/restore-defaults', { method: 'POST' });
      if (!res.ok) throw new Error('Falha ao restaurar referências padrão.');
      await fetchDatabase();
      onDatabaseMutated?.();
      showToast('Referências oficiais do Banco de Dados restauradas.');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível restaurar.'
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
              <span>{speciesList.length} espécies do Banco Principal</span>
              <span aria-hidden="true"> · </span>
              <span>{totalImagesCount} imagens de referência</span>
              <span aria-hidden="true"> · </span>
              <span>Restrito às 5 Fabaceae oficiais</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSpecies && (
            <button
              type="button"
              onClick={() => void openTrustedImagesModal(activeSpecies)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.05em] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Globe className="w-4 h-4" />
              <span>Alimentar imagens confiáveis</span>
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
              <span>Restaurar 5 espécies padrão</span>
            </button>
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
          placeholder="Filtrar por nome científico, popular, origem, ambiente ou característica..."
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

      {loading ? (
        <div className="rounded-[24px] bg-[#1C201B]/95 border border-[#5E4533] p-12 flex flex-col items-center justify-center text-center">
          <Loader2 className="w-8 h-8 text-[#5BC13B] animate-spin" />
          <p className="mt-3 text-sm text-[#E2D8CA]">
            Carregando repositório completo do Banco de Dados...
          </p>
        </div>
      ) : filteredSpecies.length === 0 ? (
        <div className="rounded-[24px] bg-[#1C201B]/95 border border-[#5E4533] p-8 text-center max-w-lg mx-auto">
          <p className="font-display font-bold text-base text-[#F7F6F2]">
            Nenhuma espécie encontrada no Banco de Dados
          </p>
          <p className="mt-1.5 text-xs text-[#D5CBBF]/85">
            Ajuste o filtro de busca ou clique em “Restaurar 5 espécies padrão” caso tenha removido alguma espécie do Banco Principal.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Species Navigation List */}
          <aside
            aria-label="Espécies no Banco de Dados"
            className="lg:col-span-4 rounded-[24px] bg-[#1C201B]/95 border border-[#5E4533] p-3 space-y-1.5"
          >
            <p className="px-2 pt-1 pb-2 text-xs font-semibold text-[#D5CBBF]/85 border-b border-[#2F251D]">
              Espécies no repositório ({filteredSpecies.length})
            </p>
            <div className="space-y-1.5 max-h-[420px] lg:max-h-[70vh] overflow-y-auto pr-0.5">
              {filteredSpecies.map((sp) => {
                const isSelected = activeSpecies?.id === sp.id;
                const thumbUrl = sp.plates[0]?.url;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => {
                      setSelectedSpeciesId(sp.id);
                      setConfirmDeleteSpeciesId(null);
                      setConfirmDeletePlateUrl(null);
                    }}
                    className={`w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-colors cursor-pointer min-h-[64px] border ${
                      isSelected
                        ? 'bg-[#213B22] border-[#5BC13B]'
                        : 'bg-[#151916] border-[#2E251D] hover:border-[#5E4533]'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-[#111311] shrink-0 border border-[#3D2E22]">
                      {thumbUrl && !brokenImages[`thumb-${sp.id}`] ? (
                        <img
                          src={thumbUrl}
                          alt={sp.scientificName}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({
                              ...prev,
                              [`thumb-${sp.id}`]: true,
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
                        {sp.plates.length === 1 ? 'imagem' : 'imagens'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Detailed Repository Panel */}
          {activeSpecies && (
            <section
              aria-label={`Detalhes de ${activeSpecies.scientificName}`}
              className="lg:col-span-8 rounded-[24px] bg-[#1C201B]/95 border border-[#5E4533] p-5 sm:p-6 space-y-6"
            >
              {/* Species Header + Explicit Add Image / Remove Species Actions */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[#2F251D]">
                <div className="min-w-0">
                  <h2 className="font-display text-lg sm:text-xl font-extrabold text-[#F7F6F2] leading-snug text-balance">
                    <span className="italic">{activeSpecies.scientificName}</span> —{' '}
                    {activeSpecies.popularName}
                  </h2>
                  <p className="mt-1 text-xs text-[#D5CBBF]/85">
                    <span>Família {activeSpecies.family}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="italic">Gênero {activeSpecies.genus}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{activeSpecies.pdfFile}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void openTrustedImagesModal(activeSpecies)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.04em] whitespace-nowrap cursor-pointer"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Buscar imagens</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAddPlateModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#241B14] border border-[#5E4533] hover:border-[#6BD148] text-[#EFE6D9] font-display font-bold text-xs uppercase tracking-[0.04em] whitespace-nowrap cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-[#5BC13B]" />
                    <span>Enviar foto</span>
                  </button>

                  {confirmDeleteSpeciesId === activeSpecies.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleRemoveSpecies(activeSpecies.id)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#991B1B] hover:bg-[#B91C1C] text-[#F7F6F2] text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        Confirmar remoção
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSpeciesId(null)}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#241B14] border border-[#5E4533] text-[#EFE6D9] text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSpeciesId(activeSpecies.id)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl bg-[#2A1614] border border-[#8B3A2B] hover:bg-[#3A1E1A] text-[#F8B4AD] text-xs font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remover espécie</span>
                    </button>
                  )}
                </div>
              </div>

              {/* ALL Reference Images Grid (Seeds, Dried Variations, Pods, Wings, Leaves, Flowers, Bark) */}
              <div>
                <div className="flex items-baseline justify-between gap-2 mb-3">
                  <h3 className="font-display text-xs font-extrabold tracking-[0.07em] text-[#8CE05F] uppercase">
                    Todas as imagens de referência ({activeSpecies.plates.length})
                  </h3>
                  <span className="text-[11px] text-[#D5CBBF]/75">
                    Toque em uma imagem para ampliar
                  </span>
                </div>

                {activeSpecies.plates.length === 0 ? (
                  <div className="rounded-2xl bg-[#151916] border border-[#2E251D] p-5 text-center">
                    <p className="text-xs text-[#D5CBBF]">
                      Nenhuma imagem de referência cadastrada para esta espécie ainda.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddPlateModal(true)}
                      className="mt-3 inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#255A23] hover:bg-[#2F702C] text-[#F7F6F2] text-xs font-bold cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Adicionar primeira imagem</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {activeSpecies.plates.map((plate, idx) => {
                      const imgKey = `${activeSpecies.id}-${plate.url}-${idx}`;
                      const isConfirmPlate = confirmDeletePlateUrl === plate.url;

                      return (
                        <figure
                          key={imgKey}
                          className="rounded-2xl overflow-hidden bg-[#151916] border border-[#3D2E22] flex flex-col"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxImage({
                                url: plate.url,
                                part: plate.part,
                                caption: plate.caption,
                              })
                            }
                            className="aspect-[4/3] w-full overflow-hidden bg-[#111311] cursor-pointer block"
                            aria-label={`Ampliar ${plate.caption}`}
                          >
                            {!brokenImages[imgKey] ? (
                              <img
                                src={plate.url}
                                alt={plate.caption}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenImages((prev) => ({
                                    ...prev,
                                    [imgKey]: true,
                                  }))
                                }
                                className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                              />
                            ) : (
                              <BotanicalImageFallback
                                title={plate.part}
                                subtitle={activeSpecies.scientificName}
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

                            <div className="pt-1.5 border-t border-[#28201A] flex items-center justify-end">
                              {isConfirmPlate ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={busyAction}
                                    onClick={() =>
                                      void handleRemovePlate(activeSpecies.id, plate.url)
                                    }
                                    className="px-2 py-1 rounded-lg bg-[#991B1B] text-[#F7F6F2] text-[10px] font-bold cursor-pointer"
                                  >
                                    Remover
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeletePlateUrl(null)}
                                    className="px-2 py-1 rounded-lg bg-[#241B14] text-[#EFE6D9] text-[10px] font-semibold cursor-pointer"
                                  >
                                    Não
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeletePlateUrl(plate.url)}
                                  className="inline-flex items-center gap-1 text-[11px] text-[#D5CBBF]/75 hover:text-[#F8B4AD] py-0.5 px-1.5 rounded-lg cursor-pointer"
                                  aria-label={`Remover imagem ${plate.part}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Remover</span>
                                </button>
                              )}
                            </div>
                          </figcaption>
                        </figure>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Unified 8-Row Tabela de Características da Semente */}
              <div>
                <h3 className="font-display text-xs font-extrabold tracking-[0.07em] text-[#8CE05F] uppercase mb-2.5">
                  Tabela de características da semente
                </h3>
                <div className="rounded-2xl overflow-hidden border border-[#3B6435] divide-y divide-[#2F3B2D]">
                  {[
                    { label: 'Origem', value: activeSpecies.seedTable.origin },
                    { label: 'Ambiente', value: activeSpecies.seedTable.environment },
                    {
                      label: 'Formato / Contorno',
                      value: activeSpecies.seedTable.shapeContour,
                    },
                    { label: 'Proporção', value: activeSpecies.seedTable.proportion },
                    {
                      label: 'Espessura / Ângulo',
                      value: activeSpecies.seedTable.thicknessAngle,
                    },
                    { label: 'Cor', value: activeSpecies.seedTable.color },
                    {
                      label: 'Brilho / Textura',
                      value: activeSpecies.seedTable.glossTexture,
                    },
                    {
                      label: 'Estruturas associadas',
                      value: activeSpecies.seedTable.associatedStructures,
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

              {/* Other Structures, Differential Diagnosis & Authorized Sources */}
              <div className="pt-4 border-t border-[#2F251D] space-y-3 text-xs sm:text-[13px] leading-relaxed">
                <h3 className="font-display text-xs font-extrabold tracking-[0.07em] text-[#EFE6D9] uppercase">
                  Informações técnicas e diferenciação
                </h3>
                <dl className="space-y-2">
                  <div>
                    <dt className="inline font-bold text-[#EFE6D9]">Folhas: </dt>
                    <dd className="inline text-[#E2D8CA]">{activeSpecies.leaves}</dd>
                  </div>
                  <div>
                    <dt className="inline font-bold text-[#EFE6D9]">Flores: </dt>
                    <dd className="inline text-[#E2D8CA]">{activeSpecies.flowers}</dd>
                  </div>
                  <div>
                    <dt className="inline font-bold text-[#EFE6D9]">Frutos / Vagens: </dt>
                    <dd className="inline text-[#E2D8CA]">{activeSpecies.fruits}</dd>
                  </div>
                  <div>
                    <dt className="inline font-bold text-[#EFE6D9]">Casca / Tronco: </dt>
                    <dd className="inline text-[#E2D8CA]">{activeSpecies.bark}</dd>
                  </div>
                  <div>
                    <dt className="inline font-bold text-[#EFE6D9]">
                      Confronto diferencial:{' '}
                    </dt>
                    <dd className="inline text-[#E2D8CA]">
                      {activeSpecies.differentialDiagnosis}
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

      {/* Modal: Alimentar Banco de Dados com APENAS IMAGENS de Fontes Confiáveis Acessíveis (Somente 5 Espécies) */}
      {showTrustedModal && activeSpecies && (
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
                  Alimentar apenas imagens — <span className="italic text-[#8CE05F]">{activeSpecies.scientificName}</span>
                </h2>
                <p className="text-xs text-[#D5CBBF] mt-1 leading-relaxed">
                  Coleta exclusiva de <strong>imagens reais e acessíveis</strong> de fontes científicas confiáveis (JBRJ / Reflora / GBIF) restrita a esta espécie do <strong>Banco Principal</strong>. Nenhum texto externo é importado e duplicatas são bloqueadas.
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
                  Buscando imagens acessíveis e verificadas de{' '}
                  <em className="italic">{activeSpecies.scientificName}</em> em fontes científicas confiáveis...
                </p>
              </div>
            ) : trustedImages.length === 0 ? (
              <div className="rounded-2xl bg-[#151916] border border-[#2E251D] p-6 text-center text-xs text-[#D5CBBF]">
                Nenhuma imagem acessível adicional retornada neste momento para{' '}
                <em className="italic">{activeSpecies.scientificName}</em>. Você pode adicionar imagens locais clicando em “Enviar foto”.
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
                          alt={`${activeSpecies.scientificName} — ${cand.institution}`}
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
                            void handleImportTrustedImage(activeSpecies, cand)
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

      {/* Modal: Adicionar Imagem a uma Espécie Existente */}
      {showAddPlateModal && activeSpecies && (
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
                  Adicionar imagem de referência
                </h2>
                <p className="text-xs italic text-[#8CE05F] mt-0.5">
                  {activeSpecies.scientificName} — {activeSpecies.popularName}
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
                <span className="font-semibold text-[#EFE6D9]">Estrutura fotografada</span>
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
                <span className="font-semibold text-[#EFE6D9]">Legenda / Observação</span>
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
                    alt="Prévia da referência"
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

      {/* Lightbox Modal for Reference Image Inspection */}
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
