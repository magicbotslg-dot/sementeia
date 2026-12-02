import React from 'react';
import { Database, Home, Users } from 'lucide-react';
import type { ActiveTab } from '../types/species';
import { CameraLeafIcon, SeedSproutIcon } from './BrandLogo';

interface BottomNavProps {
  activeTab: ActiveTab;
  galleryCount: number;
  isOwner: boolean;
  onSelectTab: (tab: ActiveTab) => void;
}

/**
 * Barra inferior fixa:
 * Início · Escanear · Banco de Dados · Minha Galeria (+ Usuários exclusivamente para o Dono)
 */
export const BottomNav: React.FC<BottomNavProps> = React.memo(
  ({ activeTab, galleryCount, isOwner, onSelectTab }) => {
    return (
      <nav
        aria-label="Navegação principal"
        className="fixed bottom-0 left-0 right-0 z-40 px-2.5 sm:px-6 pb-safe pt-1 pointer-events-none"
      >
        <div
          className={`pointer-events-auto mx-auto max-w-2xl rounded-3xl bg-[#241B14]/95 backdrop-blur-md border-2 border-[#5E4533] shadow-[0_-6px_26px_rgba(0,0,0,0.5)] grid ${
            isOwner ? 'grid-cols-5' : 'grid-cols-4'
          } items-center h-[68px] px-1.5`}
        >
          {/* INÍCIO */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex flex-col items-center justify-center min-h-[48px] rounded-2xl transition-colors cursor-pointer group"
            aria-current={activeTab === 'home' ? 'page' : undefined}
          >
            <span
              className={`w-9 h-8 rounded-xl border-2 flex items-center justify-center transition-colors ${
                activeTab === 'home'
                  ? 'border-[#5BC13B] bg-[#255D24]/60'
                  : 'border-[#7D5C43] bg-[#19140F] group-hover:border-[#A07B5B]'
              }`}
            >
              <Home
                className={`w-4 h-4 ${
                  activeTab === 'home'
                    ? 'text-[#6BD148] stroke-[2.5]'
                    : 'text-[#55B237] stroke-[2.2]'
                }`}
              />
            </span>
            <span
              className={`mt-1 font-display text-[9px] sm:text-[10px] tracking-[0.04em] uppercase leading-none whitespace-nowrap ${
                activeTab === 'home' ? 'font-bold text-[#F7F6F2]' : 'font-semibold text-[#E2D8CA]/80'
              }`}
            >
              Início
            </span>
          </button>

          {/* ESCANEAR */}
          <button
            type="button"
            onClick={() => onSelectTab('scan')}
            className="flex flex-col items-center justify-center min-h-[48px] rounded-2xl transition-colors cursor-pointer group"
            aria-label="Escanear semente, folha ou flor"
            aria-current={activeTab === 'scan' ? 'page' : undefined}
          >
            <span
              className={`w-10 h-8 rounded-xl border-2 flex items-center justify-center transition-colors ${
                activeTab === 'scan'
                  ? 'border-[#6BD148] bg-[#255D24]'
                  : 'border-[#C9B39B] bg-[#4A3525] group-hover:bg-[#5A412E]'
              }`}
            >
              <CameraLeafIcon className="w-6 h-5" />
            </span>
            <span
              className={`mt-1 font-display text-[9px] sm:text-[10px] tracking-[0.04em] uppercase leading-none whitespace-nowrap ${
                activeTab === 'scan' ? 'font-bold text-[#6BD148]' : 'font-semibold text-[#F7F6F2]'
              }`}
            >
              Escanear
            </span>
          </button>

          {/* BANCO DE DADOS */}
          <button
            type="button"
            onClick={() => onSelectTab('database')}
            className="flex flex-col items-center justify-center min-h-[48px] rounded-2xl transition-colors cursor-pointer group"
            aria-current={activeTab === 'database' ? 'page' : undefined}
          >
            <span
              className={`w-9 h-8 rounded-xl border-2 flex items-center justify-center transition-colors ${
                activeTab === 'database'
                  ? 'border-[#5BC13B] bg-[#255D24]/60'
                  : 'border-[#7D5C43] bg-[#19140F] group-hover:border-[#A07B5B]'
              }`}
            >
              <Database
                className={`w-4 h-4 ${
                  activeTab === 'database'
                    ? 'text-[#6BD148] stroke-[2.5]'
                    : 'text-[#55B237] stroke-[2.2]'
                }`}
              />
            </span>
            <span
              className={`mt-1 font-display text-[9px] sm:text-[10px] tracking-[0.03em] uppercase leading-none whitespace-nowrap ${
                activeTab === 'database'
                  ? 'font-bold text-[#F7F6F2]'
                  : 'font-semibold text-[#E2D8CA]/80'
              }`}
            >
              Banco
            </span>
          </button>

          {/* MINHA GALERIA */}
          <button
            type="button"
            onClick={() => onSelectTab('gallery')}
            className="flex flex-col items-center justify-center min-h-[48px] rounded-2xl transition-colors cursor-pointer group"
            aria-current={activeTab === 'gallery' ? 'page' : undefined}
          >
            <span
              className={`w-9 h-8 rounded-xl border-2 flex items-center justify-center transition-colors ${
                activeTab === 'gallery'
                  ? 'border-[#5BC13B] bg-[#255D24]/60'
                  : 'border-[#7D5C43] bg-[#19140F] group-hover:border-[#A07B5B]'
              }`}
            >
              <SeedSproutIcon className="w-6 h-6" />
            </span>
            <span
              className={`mt-1 font-display text-[9px] sm:text-[10px] tracking-[0.03em] uppercase leading-none whitespace-nowrap ${
                activeTab === 'gallery'
                  ? 'font-bold text-[#F7F6F2]'
                  : 'font-semibold text-[#E2D8CA]/80'
              }`}
            >
              Galeria{galleryCount > 0 ? ` (${galleryCount})` : ''}
            </span>
          </button>

          {/* USUÁRIOS — RENDERIZAÇÃO CONDICIONAL ESTRITA (APENAS DONO) */}
          {isOwner && (
            <button
              type="button"
              onClick={() => onSelectTab('users')}
              className="flex flex-col items-center justify-center min-h-[48px] rounded-2xl transition-colors cursor-pointer group"
              aria-current={activeTab === 'users' ? 'page' : undefined}
            >
              <span
                className={`w-9 h-8 rounded-xl border-2 flex items-center justify-center transition-colors ${
                  activeTab === 'users'
                    ? 'border-[#D99B26] bg-[#D99B26]/25'
                    : 'border-[#7D5C43] bg-[#19140F] group-hover:border-[#D99B26]/80'
                }`}
              >
                <Users
                  className={`w-4 h-4 ${
                    activeTab === 'users'
                      ? 'text-[#F6D086] stroke-[2.5]'
                      : 'text-[#D99B26] stroke-[2.2]'
                  }`}
                />
              </span>
              <span
                className={`mt-1 font-display text-[9px] sm:text-[10px] tracking-[0.03em] uppercase leading-none whitespace-nowrap ${
                  activeTab === 'users'
                    ? 'font-bold text-[#F6D086]'
                    : 'font-semibold text-[#E2D8CA]/80'
                }`}
              >
                Usuários
              </span>
            </button>
          )}
        </div>
      </nav>
    );
  }
);

BottomNav.displayName = 'BottomNav';
