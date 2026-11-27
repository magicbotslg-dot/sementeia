import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { GalleryEntry } from '../types/species';
import { formatRecordDate } from '../utils/storage';
import {
  BotanicalImageFallback,
  CameraLeafIcon,
  SeedSproutIcon,
} from './BrandLogo';

interface GalleryViewProps {
  accountDisplayName: string;
  entries: GalleryEntry[];
  onOpenEntry: (entry: GalleryEntry) => void;
  onRemoveEntry: (entryId: string) => void;
  onGoToScan: () => void;
}

/**
 * Aba "Minha Galeria" — estritamente separada do "Banco de Dados" e isolada por conta:
 * Exibe APENAS as sementes efetivamente registradas por esta conta após envio
 * de imagem e verificação, contendo somente:
 *   1) Nome da semente/espécie registrada
 *   2) Informações sobre a semente (origem, ambiente e características)
 *   3) Apenas UMA (1) imagem representativa por semente
 */
export const GalleryView: React.FC<GalleryViewProps> = ({
  accountDisplayName,
  entries,
  onOpenEntry,
  onRemoveEntry,
  onGoToScan,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Enforce strictly registered entries with a real user image
  const registeredSeeds = entries.filter(
    (entry) => entry.sourceType === 'scanned' && Boolean(entry.capturedImage)
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-safe pb-28">
      <header className="pt-4 pb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-2xl bg-[#1C201B]/95 border-2 border-[#5E4533] flex items-center justify-center shrink-0">
            <SeedSproutIcon className="w-7 h-7" />
          </span>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-[0.04em] text-[#F7F6F2] uppercase drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
              Minha Galeria
            </h1>
            <p className="text-xs text-[#E2D8CA]/90 mt-0.5 tabular-nums">
              {registeredSeeds.length === 0
                ? `Caixa isolada de ${accountDisplayName} · Sementes registradas após verificação`
                : `Caixa isolada de ${accountDisplayName} · ${registeredSeeds.length} ${
                    registeredSeeds.length === 1
                      ? 'semente registrada'
                      : 'sementes registradas'
                  } · 1 imagem por semente`}
            </p>
          </div>
        </div>
      </header>

      {registeredSeeds.length === 0 ? (
        <div className="rounded-[28px] bg-[#1C201B]/95 border-2 border-[#5E4533] p-8 sm:p-10 text-center max-w-lg mx-auto mt-4 shadow-lg">
          <div className="w-16 h-16 mx-auto rounded-full bg-[#4A3525] border-2 border-[#C9B39B] flex items-center justify-center">
            <CameraLeafIcon className="w-9 h-8" />
          </div>
          <h2 className="mt-4 font-display text-lg font-bold text-[#F4F3EE]">
            Nenhuma semente registrada ainda
          </h2>
          <p className="mt-1.5 text-sm text-[#D5CBBF]/85 leading-relaxed">
            A Minha Galeria exibe exclusivamente as sementes que você registrar enviando uma foto em Escanear (com nome, informações da semente e 1 imagem por semente).
          </p>
          <button
            type="button"
            onClick={onGoToScan}
            className="mt-5 inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-2.5 rounded-full bg-[#4EA832] hover:bg-[#3F8E27] text-[#111311] font-display font-extrabold text-xs uppercase tracking-[0.08em] transition-colors cursor-pointer"
          >
            <span>Escanear semente</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {registeredSeeds.map((entry) => {
            // Strictly ONE representative image (user-registered photo)
            const singleImage = entry.capturedImage!;
            const imgFailed = brokenImages[entry.entryId];
            const isConfirming = confirmDeleteId === entry.entryId;
            const seedOrigin = entry.species.seedTable?.origin || entry.species.origin;
            const seedEnv =
              entry.species.seedTable?.environment || entry.species.environment;
            const seedTraits =
              entry.species.seedTable?.shapeContour || entry.species.seeds;

            return (
              <article
                key={entry.entryId}
                className="flex flex-col overflow-hidden rounded-3xl bg-[#1A1D19] border border-[#433326] hover:border-[#55B237] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenEntry(entry)}
                  className="text-left flex-1 flex flex-col cursor-pointer"
                >
                  {/* 1 Single Representative Seed Photo */}
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#111311]">
                    {!imgFailed ? (
                      <img
                        src={singleImage}
                        alt={`${entry.species.popularName} (${entry.species.scientificName})`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [entry.entryId]: true,
                          }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <BotanicalImageFallback
                        title={entry.species.popularName}
                        subtitle={entry.species.scientificName}
                      />
                    )}
                  </div>

                  {/* Seed Name + Seed Information */}
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h2 className="font-display font-bold text-base text-[#F7F6F2] leading-snug">
                        {entry.species.popularName}
                      </h2>
                      <p className="mt-0.5 text-xs italic text-[#8CE05F]">
                        {entry.species.scientificName}
                      </p>

                      <dl className="mt-3 space-y-1.5 text-xs leading-relaxed text-[#E2D8CA]">
                        <div className="line-clamp-2">
                          <dt className="inline font-semibold text-[#EFE6D9]">Origem: </dt>
                          <dd className="inline">{seedOrigin}</dd>
                        </div>
                        <div className="line-clamp-2">
                          <dt className="inline font-semibold text-[#EFE6D9]">Ambiente: </dt>
                          <dd className="inline">{seedEnv}</dd>
                        </div>
                        <div className="line-clamp-2">
                          <dt className="inline font-semibold text-[#EFE6D9]">Semente: </dt>
                          <dd className="inline">{seedTraits}</dd>
                        </div>
                      </dl>
                    </div>

                    <p className="text-[11px] text-[#D5CBBF]/75 tabular-nums">
                      Registrada em {formatRecordDate(entry.timestamp)}
                    </p>
                  </div>
                </button>

                <div className="px-4 py-2.5 border-t border-[#2E251D] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenEntry(entry)}
                    className="text-xs font-semibold text-[#6BD148] hover:underline cursor-pointer"
                  >
                    Ver ficha completa
                  </button>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onRemoveEntry(entry.entryId);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#991B1B] text-[#F4F3EE] text-[11px] font-semibold cursor-pointer"
                      >
                        Remover
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 rounded-lg bg-[#221B15] border border-[#433326] text-[#F4F3EE] text-[11px] font-semibold cursor-pointer"
                      >
                        Não
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(entry.entryId)}
                      className="min-w-[36px] min-h-[36px] -mr-1.5 flex items-center justify-center rounded-lg text-[#D5CBBF]/70 hover:text-[#F8B4AD] hover:bg-[#221B15] transition-colors cursor-pointer"
                      aria-label={`Remover ${entry.species.popularName} da Minha Galeria`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
