import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  FileCheck2,
  Flower2,
  GitBranch,
  Globe2,
  Images,
  Layers,
  Leaf,
  LocateFixed,
  MessageCircle,
  Mountain,
  Sprout,
  Tag,
  Trees,
  X,
} from 'lucide-react';
import { DEFAULT_ARBORETUM_WHATSAPP } from '../data/arboretumCatalog';
import { getOfficialSpeciesCover } from '../data/officialSpeciesCovers';
import type { SpeciesRecord } from '../types/species';
import {
  BotanicalImageFallback,
  BrandLogo,
  TopicEmblem,
} from './BrandLogo';

interface SpeciesDetailViewProps {
  species: SpeciesRecord;
  capturedImage?: string;
  singleImageOnly?: boolean;
  arboretumWhatsApp: string;
  onBack: () => void;
}

interface GeoCoords {
  lat: number;
  lng: number;
}

/**
 * Tela de Resultado fiel à Página 7 do PDF APP - SEMENTIA adaptada ao tema escuro:
 * - Cabeçalho SementIA + selo "ESPÉCIE IDENTIFICADA" em verde folha
 * - Título da espécie + família botânica
 * - Foto + botão "MAIS IMAGENS" ao lado da Ficha Técnica tabular em verde floresta escuro
 * - Bloco "CARACTERÍSTICAS DA PLANTA"
 * - Bloco inferior "INFORMAR A LOCALIZAÇÃO DA ESPÉCIE" (CLIQUE AQUI + Programa Arboretum)
 */
export const SpeciesDetailView: React.FC<SpeciesDetailViewProps> = ({
  species,
  capturedImage,
  singleImageOnly = false,
  arboretumWhatsApp,
  onBack,
}) => {
  const allImages = useMemo(() => {
    if (singleImageOnly && capturedImage) {
      return [{ src: capturedImage, caption: `Semente registrada · ${species.popularName}` }];
    }
    const list: { src: string; caption: string }[] = [];
    if (capturedImage) {
      list.push({ src: capturedImage, caption: 'Foto registrada' });
    }
    if (!singleImageOnly) {
      species.images.forEach((img, idx) => {
        if (img !== capturedImage) {
          list.push({
            src: img,
            caption: `Referência ${idx + 1} · ${species.popularName}`,
          });
        }
      });
    }
    return list;
  }, [capturedImage, singleImageOnly, species.images, species.popularName]);

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});

  const [coords, setCoords] = useState<GeoCoords | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationNote, setLocationNote] = useState('');
  const [locationError, setLocationError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const handleGetLocation = () => {
    setLocationError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError('GPS indisponível neste aparelho. Digite a localidade abaixo.');
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setLocating(false);
      },
      () => {
        setLocating(false);
        setLocationError('Não foi possível obter o GPS agora. Informe a localidade abaixo.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const whatsappMessage = useMemo(() => {
    const dateStr = new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date());

    const lines = [
      'Olá, Programa Arboretum! Registro pelo aplicativo SementIA:',
      '',
      `Espécie: ${species.scientificName} – ${species.popularName} (${species.family})`,
      `Fonte: ${species.databaseSource}`,
      `Data: ${dateStr}`,
    ];

    if (coords) {
      const latStr = coords.lat.toFixed(6);
      const lngStr = coords.lng.toFixed(6);
      lines.push(`GPS: ${latStr}, ${lngStr}`);
      lines.push(`Mapa: https://maps.google.com/?q=${latStr},${lngStr}`);
    }
    if (locationNote.trim()) {
      lines.push(`Localidade: ${locationNote.trim()}`);
      if (!coords) {
        lines.push(`Mapa: https://maps.google.com/?q=${encodeURIComponent(locationNote.trim())}`);
      }
    }

    return lines.join('\n');
  }, [species, coords, locationNote]);

  const whatsappUrl = useMemo(() => {
    const cleaned = arboretumWhatsApp.replace(/\D/g, '');
    const digits =
      !cleaned || cleaned === '5573999000000'
        ? DEFAULT_ARBORETUM_WHATSAPP
        : cleaned;
    return `https://wa.me/${digits}?text=${encodeURIComponent(whatsappMessage)}`;
  }, [arboretumWhatsApp, whatsappMessage]);

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopiedMsg(true);
      window.setTimeout(() => setCopiedMsg(false), 2200);
    } catch {
      // Clipboard may be restricted
    }
  };

  const fichaTecnica = [
    { label: 'Nome científico', value: species.scientificName, italic: true, icon: Leaf },
    { label: 'Nome popular', value: species.popularName, icon: Tag },
    { label: 'Família botânica', value: species.family, icon: GitBranch },
    { label: 'Gênero', value: species.genus, italic: true, icon: Layers },
    { label: 'Tipo de planta', value: species.plantType, icon: Trees },
    { label: 'Origem', value: species.origin, icon: Globe2 },
    { label: 'Ambiente', value: species.environment, icon: Mountain },
    { label: 'Reprodução', value: species.reproduction, icon: Sprout },
  ];

  const caracteristicas = [
    { label: 'Altura', value: species.height },
    { label: 'Folhas', value: species.leaves },
    { label: 'Flores', value: species.flowers },
    { label: 'Floração', value: species.flowering },
    { label: 'Frutos', value: species.fruits },
    { label: 'Sementes', value: species.seeds },
  ];

  const activeImg = allImages[selectedIndex];

  return (
    <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-safe pb-28">
      {/* Compact Header Card with Back + SementIA Logo */}
      <header className="mt-2 rounded-[24px] bg-[#1C201B]/95 border-2 border-[#5E4533] px-3 sm:px-4 py-3 flex items-center justify-between gap-2 shadow-md">
        <button
          type="button"
          onClick={onBack}
          className="min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-xl bg-[#281E17] border border-[#5E4533] text-[#F7F6F2] hover:border-[#5BC13B] transition-colors cursor-pointer"
          aria-label="Voltar"
        >
          <ArrowLeft className="w-5 h-5 text-[#5BC13B]" />
        </button>

        <BrandLogo compact centered />

        <div className="w-[44px] shrink-0" aria-hidden="true" />
      </header>

      {/* "ESPÉCIE IDENTIFICADA" Banner (PDF Page 7 Green Accent) */}
      <div className="mt-4 text-center">
        <p className="font-display text-lg sm:text-2xl font-extrabold tracking-[0.14em] text-[#6BD148] uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
          Espécie identificada
        </p>
        <p className="mt-1 text-xs text-[#E2D8CA]">
          Fonte exclusiva · {species.databaseSource || 'Banco de PDFs de Referência'}
        </p>
      </div>

      {/* Species Title Card */}
      <section className="mt-3 rounded-[22px] bg-[#1C201B]/95 border-2 border-[#5E4533] px-5 py-3.5 text-center shadow-md">
        <h1 className="font-display text-base sm:text-xl font-extrabold tracking-[0.02em] text-[#EFE6D9] uppercase leading-snug text-balance">
          <span className="italic">{species.scientificName}</span> – {species.popularName} ({species.family})
        </h1>
      </section>

      {/* 2-Column Split: Photo + MAIS IMAGENS | Tabular Ficha Técnica (PDF Page 7) */}
      <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        {/* Left: Image Card */}
        <div className="md:col-span-5 rounded-[24px] bg-[#1C201B]/95 border-2 border-[#5E4533] p-3.5 flex flex-col justify-between shadow-md">
          <div>
            <div className="aspect-[4/3] w-full rounded-2xl overflow-hidden bg-[#121713] border border-[#3D2E22]">
              {activeImg && !brokenImages[selectedIndex] ? (
                <img
                  src={activeImg.src}
                  alt={activeImg.caption}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const fallbackCover = getOfficialSpeciesCover(
                      species.id,
                      species.scientificName
                    );
                    if (
                      fallbackCover &&
                      e.currentTarget.dataset.fallbackApplied !== 'true' &&
                      e.currentTarget.src !== fallbackCover
                    ) {
                      e.currentTarget.dataset.fallbackApplied = 'true';
                      e.currentTarget.src = fallbackCover;
                    } else {
                      setBrokenImages((prev) => ({ ...prev, [selectedIndex]: true }));
                    }
                  }}
                  className="w-full h-full object-cover"
                />
              ) : (
                <BotanicalImageFallback
                  title={species.popularName}
                  subtitle={species.scientificName}
                />
              )}
            </div>

            {!singleImageOnly && allImages.length > 1 && (
              <div className="mt-2.5 flex items-center gap-2 overflow-x-auto">
                {allImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`w-14 h-10 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                      selectedIndex === idx ? 'border-[#5BC13B]' : 'border-transparent opacity-60'
                    }`}
                    aria-label={`Ver imagem ${idx + 1}`}
                  >
                    <img
                      src={img.src}
                      alt={img.caption}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {!singleImageOnly && (
            <button
              type="button"
              onClick={() => setShowGalleryModal(true)}
              className="mt-3.5 w-full min-h-[44px] px-4 py-2 rounded-full bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs tracking-[0.08em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Images className="w-4 h-4" />
              <span>Mais imagens</span>
            </button>
          )}
        </div>

        {/* Right: Tabular Ficha Técnica matching PDF Page 7 */}
        <section
          aria-label="Ficha técnica"
          className="md:col-span-7 rounded-[24px] bg-[#1C201B]/95 border-2 border-[#5E4533] p-3.5 overflow-hidden flex flex-col justify-center shadow-md"
        >
          <div className="rounded-2xl overflow-hidden border border-[#3B6435] divide-y divide-[#2F3B2D]">
            {fichaTecnica.map((row) => {
              const RowIcon = row.icon;
              return (
                <div
                  key={row.label}
                  className="grid grid-cols-12 items-stretch text-xs sm:text-[13px]"
                >
                  <div className="col-span-5 bg-[#255A23] px-3 py-2 flex items-center gap-2 font-semibold text-[#F7F6F2]">
                    <RowIcon className="w-3.5 h-3.5 text-[#8CE05F] shrink-0" aria-hidden="true" />
                    <span className="truncate">{row.label}</span>
                  </div>
                  <div
                    className={`col-span-7 bg-[#151A16] px-3 py-2 text-[#F7F6F2] leading-snug flex items-center ${
                      row.italic ? 'italic' : ''
                    }`}
                  >
                    {row.value || 'Não disponível no banco de PDFs'}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* LAUDO DE VERIFICAÇÃO — IDENTIFICAÇÃO BOTÂNICA */}
      {(species.morphologicalJustification ||
        species.differentialComparison ||
        species.pdfEvidence ||
        species.catalogStatus ||
        species.seedTable) && (() => {
        const scientificDisplay = species.verificationResult || species.scientificName;
        const visualAnalysis = species.morphologicalJustification || species.pdfEvidence;

        return (
          <section
            aria-labelledby="heading-verificacao-pdf"
            className="mt-4 rounded-[24px] bg-[#1C201B]/95 border-2 border-[#3B6435] p-5 sm:p-6 shadow-md"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#2F3B2D]">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#6BD148]" aria-hidden="true" />
                <h2
                  id="heading-verificacao-pdf"
                  className="font-display text-sm sm:text-base font-extrabold tracking-[0.06em] text-[#EFE6D9] uppercase"
                >
                  Identificação da semente
                </h2>
              </div>
            </div>

            <dl className="mt-3.5 space-y-2.5 text-xs sm:text-sm leading-relaxed">
              <div>
                <dt className="inline font-bold text-[#EFE6D9]">Espécie identificada: </dt>
                <dd className="inline text-[#6BD148] font-semibold">
                  {species.popularName ? `${species.popularName} (` : ''}
                  <span className="italic">{scientificDisplay}</span>
                  {species.popularName ? ')' : ''}
                </dd>
              </div>
              {visualAnalysis && (
                <div className="rounded-2xl bg-[#151A16] border border-[#3B6435] p-3.5 sm:p-4">
                  <dt className="font-display text-xs font-extrabold tracking-[0.07em] text-[#8CE05F] uppercase mb-1">
                    Justificativa (Cor, Tamanho e Formato)
                  </dt>
                  <dd className="text-xs sm:text-sm text-[#F4F3EE]/92 leading-relaxed">
                    {visualAnalysis}
                  </dd>
                </div>
              )}
            </dl>

          {/* Tabela Única de Características da Semente (mesma estrutura para todas as espécies) */}
          <div className="mt-4">
            <h3 className="font-display text-xs font-extrabold tracking-[0.07em] text-[#8CE05F] uppercase mb-2">
              Tabela de características da semente
            </h3>
            <div className="rounded-2xl overflow-hidden border border-[#3B6435] divide-y divide-[#2F3B2D]">
              {[
                {
                  label: 'Origem',
                  value: species.seedTable?.origin || species.origin,
                },
                {
                  label: 'Ambiente',
                  value: species.seedTable?.environment || species.environment,
                },
                {
                  label: 'Formato / Contorno',
                  value: species.seedTable?.shapeContour || species.seeds,
                },
                {
                  label: 'Proporção',
                  value: species.seedTable?.proportion,
                },
                {
                  label: 'Espessura / Ângulo',
                  value: species.seedTable?.thicknessAngle,
                },
                {
                  label: 'Cor',
                  value: species.seedTable?.color,
                },
                {
                  label: 'Brilho / Textura',
                  value: species.seedTable?.glossTexture,
                },
                {
                  label: 'Estruturas associadas',
                  value: species.seedTable?.associatedStructures,
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="grid grid-cols-12 items-stretch text-xs sm:text-[13px]"
                >
                  <div className="col-span-5 sm:col-span-4 bg-[#255A23] px-3 py-2 flex items-center font-semibold text-[#F7F6F2]">
                    <span>{row.label}</span>
                  </div>
                  <div className="col-span-7 sm:col-span-8 bg-[#151A16] px-3 py-2 text-[#F7F6F2] leading-snug flex items-center">
                    {row.value || 'Não consta na base consultada'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {species.limitations &&
            species.limitations !== 'Nenhuma limitação relevante.' && (
              <dl className="mt-4 space-y-2.5 text-xs sm:text-sm leading-relaxed">
                <div>
                  <dt className="inline font-bold text-[#EFE6D9]">Observações: </dt>
                  <dd className="inline text-[#E2D8CA]/90">{species.limitations}</dd>
                </div>
              </dl>
            )}
          </section>
        );
      })()}

      {/* GALERIA DE CONFIRMAÇÃO VISUAL (IMAGENS DO BANCO DE DADOS DA ESPÉCIE IDENTIFICADA) */}
      {species.images && species.images.length > 0 && (
        <section
          aria-labelledby="heading-galeria-banco"
          className="mt-4 rounded-[24px] bg-[#1A1D19] border border-[#3B6435] p-5 sm:p-6 shadow-md"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#2F3B2D]">
            <div className="flex items-center gap-2">
              <Images className="w-4 h-4 text-[#6BD148]" aria-hidden="true" />
              <h2
                id="heading-galeria-banco"
                className="font-display text-sm sm:text-base font-extrabold tracking-[0.06em] text-[#EAE1D5] uppercase"
              >
                Imagens do banco de dados ({species.images.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowGalleryModal(true)}
              className="text-xs font-semibold text-[#6BD148] hover:text-[#8CE05F] underline underline-offset-2 cursor-pointer"
            >
              Ver todas em tela cheia
            </button>
          </div>
          <p className="mt-2 text-xs text-[#D5CBBF]">
            Compare visualmente sua foto com os registros oficiais de{' '}
            <span className="italic text-[#EFE6D9]">{species.scientificName}</span> cadastrados no
            banco de dados do aplicativo.
          </p>
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {species.images.slice(0, 12).map((src, idx) => (
              <button
                key={`${src}-${idx}`}
                type="button"
                onClick={() => setShowGalleryModal(true)}
                className="group relative rounded-xl overflow-hidden border border-[#433326] hover:border-[#6BD148] bg-[#111311] aspect-square cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#6BD148]"
                aria-label={`Ampliar imagem ${idx + 1} de ${species.popularName}`}
              >
                <img
                  src={src}
                  alt={`${species.popularName} (${species.scientificName}) — referência ${idx + 1}`}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                />
              </button>
            ))}
          </div>
          {species.images.length > 12 && (
            <button
              type="button"
              onClick={() => setShowGalleryModal(true)}
              className="mt-3 w-full min-h-[42px] rounded-xl bg-[#255A23]/40 hover:bg-[#255A23]/65 border border-[#3B6435] text-xs font-bold text-[#EFE6D9] transition-colors cursor-pointer"
            >
              Ver todas as {species.images.length} imagens cadastradas no banco
            </button>
          )}
        </section>
      )}

      {/* CARACTERÍSTICAS DA PLANTA (PDF Page 7) */}
      <section
        aria-labelledby="heading-caracteristicas"
        className="mt-4 rounded-[24px] bg-[#1A1D19] border border-[#433326] p-5 sm:p-6"
      >
        <div className="flex items-center gap-2 pb-2.5 border-b border-[#2E251D]">
          <Flower2 className="w-4 h-4 text-[#55B237]" aria-hidden="true" />
          <h2
            id="heading-caracteristicas"
            className="font-display text-sm sm:text-base font-extrabold tracking-[0.06em] text-[#EAE1D5] uppercase"
          >
            Características da planta
          </h2>
        </div>

        <dl className="mt-3.5 space-y-2.5 text-sm leading-relaxed">
          {caracteristicas.map((item) => (
            <div key={item.label}>
              <dt className="inline font-bold text-[#EAE1D5]">{item.label}: </dt>
              <dd className="inline text-[#F4F3EE]/88">
                {item.value || 'Não disponível no banco de PDFs.'}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* INFORMAR A LOCALIZAÇÃO DA ESPÉCIE (PDF Page 7 WhatsApp + Programa Arboretum Block) */}
      <section aria-labelledby="whatsapp-location-heading" className="mt-5">
        <h2
          id="whatsapp-location-heading"
          className="text-center font-display text-sm sm:text-base font-extrabold tracking-[0.08em] text-[#F4F3EE] uppercase mb-3"
        >
          Informar a localização da espécie
        </h2>

        <div className="rounded-[28px] bg-[#1A1D19] border border-[#433326] p-3.5 sm:p-4 space-y-3">
          {/* Primary PDF-Style Row: Green WhatsApp CLIQUE AQUI + Programa Arboretum */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-h-[54px] px-5 py-2.5 rounded-full bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-base sm:text-lg tracking-[0.06em] uppercase flex items-center justify-center gap-3 transition-colors"
            >
              <span className="w-9 h-9 rounded-full bg-[#111311]/15 flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5 stroke-[2.4]" />
              </span>
              <span>Clique aqui</span>
            </a>

            <div className="flex items-center justify-center gap-2.5 px-3 py-1 shrink-0">
              <TopicEmblem topicId="arboretum" className="w-11 h-11 shrink-0" />
              <div className="leading-tight">
                <p className="font-display font-bold text-xs text-[#EAE1D5]">
                  Programa Arboretum
                </p>
                <p className="text-[10px] text-[#D5CBBF]/75">
                  Conservação e Restauração
                </p>
              </div>
            </div>
          </div>

          {/* Optional GPS + Reference Input */}
          <div className="pt-2.5 border-t border-[#2E251D] flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleGetLocation}
              disabled={locating}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#221B15] border border-[#433326] hover:border-[#55B237] text-[#F4F3EE] text-xs font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <LocateFixed className="w-4 h-4 text-[#55B237]" />
              <span>
                {locating
                  ? 'Capturando GPS...'
                  : coords
                    ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
                    : 'Anexar GPS'}
              </span>
            </button>

            <input
              type="text"
              value={locationNote}
              onChange={(e) => setLocationNote(e.target.value)}
              placeholder="Localidade ou observação (opcional)"
              aria-label="Localidade ou observação"
              className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-[#111311] border border-[#433326] text-xs text-[#F4F3EE] placeholder:text-[#D5CBBF]/50 focus:border-[#55B237] focus:outline-none"
            />

            <button
              type="button"
              onClick={() => void handleCopyMessage()}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#111311] border border-[#433326] hover:border-[#55B237] text-[#D5CBBF] hover:text-[#F4F3EE] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {copiedMsg ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#55B237]" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>

          {locationError && (
            <p className="text-xs text-[#F8B4AD]">{locationError}</p>
          )}
        </div>
      </section>

      {/* Modal: Mais Imagens */}
      {showGalleryModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-xs p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mais-imagens-title"
        >
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl bg-[#1A1D19] border border-[#433326] p-5 sm:p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#2E251D]">
              <div>
                <h3
                  id="mais-imagens-title"
                  className="font-display text-lg font-bold text-[#F4F3EE]"
                >
                  Mais imagens — {species.popularName}
                </h3>
                <p className="text-xs italic text-[#D5CBBF] mt-0.5">
                  {species.scientificName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGalleryModal(false)}
                className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-[#D5CBBF] hover:bg-[#221B15] cursor-pointer"
                aria-label="Fechar galeria"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {allImages.length > 0 ? (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {allImages.map((img, idx) => (
                  <figure
                    key={idx}
                    className="rounded-2xl overflow-hidden border border-[#433326] bg-[#111311]"
                  >
                    <img
                      src={img.src}
                      alt={img.caption}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/3] object-cover"
                    />
                    <figcaption className="px-3 py-2 text-xs text-[#D5CBBF]">
                      {img.caption}
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#D5CBBF]">
                Nenhuma imagem adicional disponível no banco de PDFs de referência para esta
                espécie.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
