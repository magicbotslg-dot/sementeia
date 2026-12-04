import React, { useMemo, useState } from 'react';
import { ChevronRight, Database, MessageCircle, Search, X } from 'lucide-react';
import { INFO_TOPICS } from '../data/infoTopics';
import { getSpeciesCoverCandidates } from '../data/officialSpeciesCovers';
import type { InfoTopic, SpeciesRecord } from '../types/species';
import {
  BotanicalImageFallback,
  BrandLogo,
  MagicBotsRobotImage,
  TopicEmblem,
} from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeViewProps {
  catalog: SpeciesRecord[];
  databaseSpeciesCount: number;
  onSelectSpecies: (species: SpeciesRecord) => void;
  onSelectTopic: (topic: InfoTopic) => void;
  onOpenDatabaseTab: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  catalog,
  databaseSpeciesCount,
  onSelectSpecies,
  onSelectTopic,
  onOpenDatabaseTab,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [coverAttemptIndex, setCoverAttemptIndex] = useState<Record<string, number>>({});

  const arboretumTopic = INFO_TOPICS.find((t) => t.id === 'arboretum')!;
  const magicbotsTopic = INFO_TOPICS.find((t) => t.id === 'magicbots')!;
  const fllTopic = INFO_TOPICS.find((t) => t.id === 'fll')!;
  const hileiaTopic = INFO_TOPICS.find((t) => t.id === 'hileia')!;

  const filteredSpecies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const stripAccents = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const qPlain = stripAccents(q);
    const normalizedQ = qPlain
      .replace(/enchinata/g, 'echinata')
      .replace(/macrolobrum/g, 'macrolobium')
      .replace(/talifolium/g, 'latifolium')
      .replace(/comerenba/g, 'comumba');
    return catalog.filter(
      (item) =>
        stripAccents(item.popularName).includes(qPlain) ||
        stripAccents(item.popularName).includes(normalizedQ) ||
        stripAccents(item.scientificName).includes(qPlain) ||
        stripAccents(item.scientificName).includes(normalizedQ) ||
        stripAccents(item.family).includes(qPlain) ||
        stripAccents(item.genus).includes(qPlain) ||
        stripAccents(item.databaseSource).includes(qPlain)
    );
  }, [catalog, searchQuery]);

  const displayedCatalog = showAllCatalog ? catalog : catalog.slice(0, 4);

  return (
    <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 pt-safe pb-28">
      {/* Top Action Strip */}
      <div className="pt-2 pb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onOpenDatabaseTab}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#1D241C]/90 border border-[#4EA832]/50 hover:border-[#6BD148] text-[#F7F6F2] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Abrir aba Banco de Dados"
          >
            <Database className="w-3.5 h-3.5 text-[#5BC13B] shrink-0" />
            <span>Banco de Dados ({databaseSpeciesCount})</span>
          </button>
        </div>

        <a
          href="https://w.app/4kln76"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="fale conosco"
          className="ml-auto inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#4EA832] hover:bg-[#5BC13B] active:scale-[0.98] text-[#111311] text-xs font-extrabold shadow-[0_4px_14px_rgba(78,168,50,0.35)] border border-[#7BE05A]/60 transition-all whitespace-nowrap shrink-0 cursor-pointer"
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>fale conosco</span>
        </a>
      </div>

      {/* Hero Logo Card matching PDF Page 1 adapted to Dark Mode */}
      <header className="rounded-[28px] bg-[#1C201B]/95 border-2 border-[#5E4533] px-5 py-7 sm:py-8 shadow-[0_10px_30px_rgba(0,0,0,0.4)]">
        <div className="flex flex-col items-center">
          <BrandLogo centered />
        </div>

        {/* Clean Integrated Search Bar */}
        <div className="mt-5 max-w-xl mx-auto relative">
          <Search
            className="w-4 h-4 text-[#E2D8CA]/75 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar espécie no banco de dados..."
            aria-label="Buscar espécie cadastrada"
            className="w-full min-h-[46px] pl-11 pr-11 rounded-2xl bg-[#121713] border border-[#5E4533] text-[#F7F6F2] placeholder:text-[#E2D8CA]/55 text-sm focus:border-[#5BC13B] focus:outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#E2D8CA]/75 hover:text-[#F7F6F2] cursor-pointer"
              aria-label="Limpar busca"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Live Search Dropdown */}
        {searchQuery.trim() !== '' && (
          <div className="mt-3 max-w-xl mx-auto rounded-2xl bg-[#121713] border border-[#5E4533] divide-y divide-[#2F251D] overflow-hidden">
            {filteredSpecies.length > 0 ? (
              filteredSpecies.map((species) => (
                <button
                  key={species.id}
                  type="button"
                  onClick={() => onSelectSpecies(species)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#1C201B] transition-colors cursor-pointer min-h-[56px]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-semibold text-sm text-[#F7F6F2] truncate">
                      {species.popularName}
                    </p>
                    <p className="text-xs text-[#E2D8CA]/80 truncate mt-0.5">
                      <span className="italic">{species.scientificName}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{species.family}</span>
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#E2D8CA]/70 shrink-0" />
                </button>
              ))
            ) : (
              <div className="px-4 py-4 text-xs text-[#E2D8CA] leading-relaxed">
                Nenhuma espécie encontrada para “{searchQuery}”. Abra o{' '}
                <button
                  type="button"
                  onClick={onOpenDatabaseTab}
                  className="font-semibold text-[#5BC13B] hover:underline cursor-pointer"
                >
                  Banco de Dados
                </button>{' '}
                ou toque em <strong className="text-[#F7F6F2]">Escanear</strong> para identificar pela foto.
              </div>
            )}
          </div>
        )}
      </header>

      {/* Section: CONHEÇA MAIS SOBRE — Exact PDF Page 1 Layout (3 cards + 1 wide card) */}
      <section aria-labelledby="section-conheca-mais" className="mt-6">
        <h2
          id="section-conheca-mais"
          className="text-center font-display text-sm sm:text-base font-extrabold tracking-[0.16em] text-[#F7F6F2] uppercase mb-3.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
        >
          Conheça mais sobre
        </h2>

        {/* Row 1: 3 Square Cards (Programa Arboretum · MagicBots · BIOGLOW) */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          {/* Programa Arboretum */}
          <button
            type="button"
            onClick={() => onSelectTopic(arboretumTopic)}
            className="group flex flex-col items-center justify-center text-center rounded-3xl bg-[#1C201B]/95 border-2 border-[#5E4533] hover:border-[#5BC13B] hover:bg-[#232922] p-3 sm:p-5 min-h-[132px] sm:min-h-[164px] shadow-md active:scale-[0.98] transition-all cursor-pointer"
          >
            <TopicEmblem
              topicId="arboretum"
              className="w-14 h-14 sm:w-20 sm:h-20 group-hover:scale-105 transition-transform"
            />
            <span className="mt-2 font-display font-extrabold text-[10px] sm:text-xs tracking-[0.04em] text-[#EFE6D9] uppercase leading-tight">
              Programa
              <br />
              Arboretum
            </span>
          </button>

          {/* Liga de Robótica MagicBots — Somente o robô isolado sem fundo */}
          <button
            type="button"
            onClick={() => onSelectTopic(magicbotsTopic)}
            aria-label="Liga de Robótica MagicBots"
            className="group flex flex-col items-center justify-center text-center rounded-3xl bg-[#1C201B]/95 border-2 border-[#5E4533] hover:border-[#5BC13B] hover:bg-[#232922] p-3 sm:p-5 min-h-[132px] sm:min-h-[164px] shadow-md active:scale-[0.98] transition-all cursor-pointer"
          >
            <MagicBotsRobotImage className="w-16 h-16 sm:w-20 sm:h-20 group-hover:scale-105 transition-transform" />
            <span className="mt-2 font-display font-extrabold text-[10px] sm:text-xs tracking-[0.06em] uppercase leading-tight">
              <span className="text-[#F59E0B]">Magic</span>
              <span className="text-[#B983FF]">Bots</span>
            </span>
          </button>

          {/* FIRST LEGO League / BIOGLOW */}
          <button
            type="button"
            onClick={() => onSelectTopic(fllTopic)}
            className="group flex flex-col items-center justify-center text-center rounded-3xl bg-[#1C201B]/95 border-2 border-[#5E4533] hover:border-[#5BC13B] hover:bg-[#232922] p-2.5 sm:p-5 min-h-[132px] sm:min-h-[164px] shadow-md active:scale-[0.98] transition-all cursor-pointer"
          >
            <TopicEmblem
              topicId="fll"
              className="w-full max-w-[106px] sm:max-w-[136px] h-auto group-hover:scale-105 transition-transform"
            />
            <span className="mt-2 font-display font-semibold text-[9.5px] sm:text-[11px] text-[#E2D8CA] leading-tight">
              FLL · 2026/2027
            </span>
          </button>
        </div>

        {/* Row 2: Wide Hiléia Baiana Banner Button matching PDF Page 1 */}
        <button
          type="button"
          onClick={() => onSelectTopic(hileiaTopic)}
          className="mt-3 sm:mt-4 w-full group flex items-center justify-center gap-4 sm:gap-6 rounded-3xl bg-[#1C201B]/95 border-2 border-[#5E4533] hover:border-[#5BC13B] hover:bg-[#232922] px-5 py-3.5 sm:py-4 shadow-md active:scale-[0.99] transition-all cursor-pointer"
        >
          <TopicEmblem
            topicId="hileia"
            className="w-16 h-12 sm:w-20 sm:h-14 shrink-0 group-hover:scale-105 transition-transform"
          />
          <span className="font-display font-extrabold text-xl sm:text-2xl tracking-[0.14em] text-[#EFE6D9] uppercase">
            Hiléia Baiana
          </span>
        </button>
      </section>

      {/* Banco de Dados Central Card */}
      <section aria-labelledby="section-catalogo" className="mt-6">
        <div className="rounded-3xl bg-[#281E17]/95 border-2 border-[#5E4533] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
          <div>
            <h2
              id="section-catalogo"
              className="font-display font-bold text-sm text-[#F7F6F2]"
            >
              Banco de Dados Oficial ({databaseSpeciesCount})
            </h2>
            <p className="text-xs text-[#E2D8CA]/85 mt-0.5">
              Consulte as espécies, pranchas fotográficas e características oficiais cadastradas no SementIA.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDatabaseTab}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs uppercase tracking-wide whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Abrir Banco de Dados</span>
          </button>
        </div>

        {catalog.length > 0 && (
          <div className="mt-4">
            <div className="flex items-baseline justify-between gap-3 mb-3">
              <p className="font-display text-xs font-bold tracking-[0.1em] text-[#F7F6F2] uppercase">
                Espécies no repositório ({catalog.length})
              </p>
              {catalog.length > 4 && (
                <button
                  type="button"
                  onClick={() => setShowAllCatalog((prev) => !prev)}
                  className="min-h-[36px] px-2 text-xs font-semibold text-[#6BD148] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showAllCatalog ? 'Mostrar menos' : `Ver todas (${catalog.length})`}
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {displayedCatalog.map((species) => {
                const coverCandidates = getSpeciesCoverCandidates(
                  species.id,
                  species.scientificName,
                  species.images
                );
                const attemptIdx = coverAttemptIndex[species.id] ?? 0;
                const activeCover = coverCandidates[attemptIdx];

                return (
                  <button
                    key={species.id}
                    type="button"
                    onClick={() => onSelectSpecies(species)}
                    className="group flex flex-col overflow-hidden rounded-3xl bg-[#1C201B]/95 border-2 border-[#5E4533] text-left hover:border-[#5BC13B] active:scale-[0.985] transition-all cursor-pointer"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-[#121713]">
                      {activeCover ? (
                        <img
                          src={activeCover}
                          alt={`${species.popularName} (${species.scientificName})`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setCoverAttemptIndex((prev) => ({
                              ...prev,
                              [species.id]: (prev[species.id] ?? 0) + 1,
                            }))
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <BotanicalImageFallback
                          title={species.popularName}
                          subtitle={species.family}
                        />
                      )}
                    </div>

                    <div className="p-3.5 flex flex-col flex-1 justify-between">
                      <div>
                        <h3 className="font-display font-bold text-sm text-[#F7F6F2] leading-snug line-clamp-1">
                          {species.popularName}
                        </h3>
                        <p className="mt-0.5 text-xs italic text-[#E2D8CA]/80 line-clamp-1">
                          {species.scientificName}
                        </p>
                      </div>
                      <p className="mt-2 pt-2 border-t border-[#3D2E22] text-[11px] text-[#5BC13B] truncate">
                        {species.family}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
