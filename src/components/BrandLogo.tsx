import React from 'react';
import type { InfoTopic } from '../types/species';

export const MAGICBOTS_ROBOT_IMAGE = '/magicbots-robot.png';

interface BrandLogoProps {
  compact?: boolean;
  centered?: boolean;
  showSubtitle?: boolean;
}

/**
 * Logotipo SementIA com tipografia limpa, nítida e alinhada, aplicando exatamente
 * as cores da imagem de referência:
 * - "Sement" e subtítulo "IDENTIFICADOR DE ESPÉCIES DA HILEIA BAIANA": #2B251B
 * - "IA": #328436
 * - Semente atrás do "A": #282318
 * - Caule e broto de 3 folhas em dois tons: #188D01 e #54AC3F
 * Inserido em placa sutil off-white (#E9E8E7) para máxima nitidez no tema escuro.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  compact = false,
  centered = false,
  showSubtitle = true,
}) => {
  return (
    <div
      className={`inline-flex flex-col max-w-full ${
        centered ? 'items-center text-center' : 'items-start text-left'
      } rounded-[20px] bg-[#E9E8E7] border border-[#5E4533]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_6px_18px_rgba(0,0,0,0.34)] select-none ${
        compact
          ? 'px-3 sm:px-4 pt-3.5 pb-2'
          : 'px-5 sm:px-8 pt-7 sm:pt-9 pb-4 sm:pb-5'
      }`}
    >
      {/* Container alinhado exatamente à largura do wordmark */}
      <div className="inline-flex flex-col items-stretch">
        {/* Linha principal: Sement + IA alinhados na mesma linha de base */}
        <div className="relative inline-flex items-baseline justify-center leading-[0.86]">
          <span
            className={`font-display font-extrabold tracking-[-0.03em] text-[#2B251B] antialiased ${
              compact
                ? 'text-[1.45rem] sm:text-[1.75rem]'
                : 'text-[2.45rem] sm:text-[3.35rem]'
            }`}
            style={{ fontFeatureSettings: '"kern" 1' }}
          >
            Sement
          </span>

          <span
            className={`relative font-logo font-black tracking-[-0.045em] text-[#328436] inline-flex items-baseline antialiased ${
              compact
                ? 'text-[1.66rem] sm:text-[2rem] ml-[0.5px]'
                : 'text-[2.82rem] sm:text-[3.82rem] ml-[1px]'
            }`}
          >
            <span className="relative z-10">I</span>
            <span className="relative inline-block">
              {/* Semente marrom-escura (#282318) posicionada atrás do "A" */}
              <svg
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
                className={`pointer-events-none absolute z-0 ${
                  compact
                    ? 'w-[25px] h-[25px] sm:w-[29px] sm:h-[29px] left-[2px] bottom-[1px]'
                    : 'w-[44px] h-[44px] sm:w-[58px] sm:h-[58px] left-[3px] sm:left-[4px] bottom-[1px] sm:bottom-[2px]'
                }`}
              >
                <ellipse
                  cx="33"
                  cy="35"
                  rx="17"
                  ry="23"
                  transform="rotate(28 33 35)"
                  fill="#282318"
                />
              </svg>

              {/* Broto de 3 folhas em dois tons (#188D01 / #54AC3F) saindo atrás do "A" */}
              <svg
                viewBox="0 0 76 86"
                fill="none"
                aria-hidden="true"
                className={`pointer-events-none absolute z-0 ${
                  compact
                    ? 'w-[30px] h-[34px] sm:w-[36px] sm:h-[40px] -top-[19px] -right-[9px] sm:-top-[22px] sm:-right-[11px]'
                    : 'w-[50px] h-[56px] sm:w-[66px] sm:h-[74px] -top-[32px] -right-[14px] sm:-top-[42px] sm:-right-[18px]'
                }`}
              >
                {/* Caule fino e orgânico saindo do topo da semente */}
                <path
                  d="M44 82C49 69 49 55 44 43C39 32 41 21 51 11"
                  stroke="#188D01"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                {/* Folha superior direita (ápice) — duas tonalidades */}
                <path
                  d="M46 27C41 16 48 6 65 4C59 17 53 24 46 27Z"
                  fill="#54AC3F"
                />
                <path
                  d="M46 27C55 24 63 17 65 4C56 12 50 19 46 27Z"
                  fill="#188D01"
                />
                {/* Folha esquerda superior — duas tonalidades */}
                <path
                  d="M41 37C29 36 19 29 14 18C27 17 37 23 41 37Z"
                  fill="#188D01"
                />
                <path
                  d="M41 37C31 39 20 32 14 18C24 25 32 32 41 37Z"
                  fill="#54AC3F"
                />
                {/* Folha inferior direita — duas tonalidades */}
                <path
                  d="M45 54C47 43 56 36 72 37C66 47 56 54 45 54Z"
                  fill="#54AC3F"
                />
                <path
                  d="M45 54C56 57 67 49 72 37C61 44 53 49 45 54Z"
                  fill="#188D01"
                />
              </svg>

              <span className="relative z-10">A</span>
            </span>
          </span>
        </div>

        {/* Subtítulo nítido, alinhado e exatamente na mesma cor #2B251B */}
        {showSubtitle && (
          <p
            className={`font-logo font-bold text-[#2B251B] uppercase leading-none whitespace-nowrap antialiased ${
              compact
                ? 'mt-1.5 text-[6.4px] sm:text-[7.6px] tracking-[0.042em]'
                : 'mt-2 sm:mt-2.5 text-[9.4px] sm:text-[13px] tracking-[0.058em]'
            }`}
          >
            Identificador de Espécies da Hileia Baiana
          </p>
        )}
      </div>
    </div>
  );
};

/**
 * Mascote robô isolado da Liga de Robótica MagicBots em PNG com fundo transparente.
 */
export const MagicBotsRobotImage: React.FC<{
  className?: string;
}> = ({ className = 'w-full h-full' }) => (
  <img
    src={MAGICBOTS_ROBOT_IMAGE}
    alt="Robô mascote da Liga de Robótica MagicBots"
    referrerPolicy="no-referrer"
    className={`object-contain select-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] ${className}`}
  />
);

/**
 * Ícone de câmera com folha verde no centro (usado na barra inferior e na mira da tela Escanear do PDF)
 */
export const CameraLeafIcon: React.FC<{ className?: string }> = ({
  className = 'w-8 h-8',
}) => (
  <svg viewBox="0 0 48 40" fill="none" className={className} aria-hidden="true">
    <path
      d="M15 9L18 4H30L33 9H40C42.2 9 44 10.8 44 13V32C44 34.2 42.2 36 40 36H8C5.8 36 4 34.2 4 32V13C4 10.8 5.8 9 8 9H15Z"
      stroke="#F7F6F2"
      strokeWidth="2.8"
      strokeLinejoin="round"
    />
    <circle cx="37.5" cy="15.5" r="2" fill="#F7F6F2" />
    <circle cx="24" cy="23" r="8.5" fill="#F7F6F2" />
    <path
      d="M20.5 27C20.5 21.5 24 18 28.5 18C28.5 22.8 25.4 27 20.5 27Z"
      fill="#4EA832"
    />
    <path
      d="M20.8 26.7L26.2 20.8"
      stroke="#1A1F1B"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
  </svg>
);

/**
 * Ícone de semente germinando broto (usado no botão Minha Galeria do PDF)
 */
export const SeedSproutIcon: React.FC<{ className?: string }> = ({
  className = 'w-7 h-7',
}) => (
  <svg viewBox="0 0 40 40" fill="none" className={className} aria-hidden="true">
    <ellipse
      cx="14.5"
      cy="28"
      rx="7.5"
      ry="5.5"
      transform="rotate(-18 14.5 28)"
      fill="#7B583E"
      stroke="#E2D8CA"
      strokeWidth="1.4"
    />
    <path
      d="M19 25C22 21 24 16 25 10"
      stroke="#55B237"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <path
      d="M24 16C19 16 15.5 13 15 9C19.5 8.5 23 11.5 24 16Z"
      fill="#4EA832"
    />
    <path
      d="M25 13C29.5 13 33.5 10.5 34.5 6.5C30 6.5 26 9 25 13Z"
      fill="#6BD148"
    />
  </svg>
);

/**
 * Emblemas fiéis à identidade visual das páginas 1–5 do PDF adaptados ao modo escuro.
 */
export const TopicEmblem: React.FC<{
  topicId: InfoTopic['id'];
  className?: string;
}> = ({ topicId, className = 'w-16 h-16' }) => {
  if (topicId === 'arboretum') {
    const dots = [
      { cx: 48, cy: 14, r: 3.4, c: '#4EA832' },
      { cx: 36, cy: 17, r: 3.2, c: '#2E7D32' },
      { cx: 60, cy: 17, r: 3.2, c: '#6BD148' },
      { cx: 26, cy: 24, r: 3.1, c: '#55B237' },
      { cx: 70, cy: 24, r: 3.1, c: '#2E7D32' },
      { cx: 20, cy: 35, r: 3.2, c: '#3C8625' },
      { cx: 76, cy: 35, r: 3.2, c: '#55B237' },
      { cx: 19, cy: 48, r: 3.1, c: '#6BD148' },
      { cx: 77, cy: 48, r: 3.1, c: '#2E7D32' },
      { cx: 23, cy: 60, r: 3, c: '#2E7D32' },
      { cx: 73, cy: 60, r: 3, c: '#4EA832' },
      { cx: 31, cy: 70, r: 2.8, c: '#55B237' },
      { cx: 65, cy: 70, r: 2.8, c: '#3C8625' },
      { cx: 48, cy: 24, r: 2.8, c: '#6BD148' },
      { cx: 37, cy: 28, r: 2.7, c: '#4EA832' },
      { cx: 59, cy: 28, r: 2.7, c: '#3C8625' },
      { cx: 30, cy: 38, r: 2.7, c: '#2E7D32' },
      { cx: 66, cy: 38, r: 2.7, c: '#55B237' },
      { cx: 29, cy: 50, r: 2.6, c: '#4EA832' },
      { cx: 67, cy: 50, r: 2.6, c: '#6BD148' },
      { cx: 36, cy: 60, r: 2.4, c: '#3C8625' },
      { cx: 60, cy: 60, r: 2.4, c: '#2E7D32' },
      { cx: 48, cy: 34, r: 2.3, c: '#4EA832' },
      { cx: 40, cy: 42, r: 2.2, c: '#6BD148' },
      { cx: 56, cy: 42, r: 2.2, c: '#55B237' },
    ];

    return (
      <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
        {dots.map((d, idx) => (
          <circle key={idx} cx={d.cx} cy={d.cy} r={d.r} fill={d.c} />
        ))}
        <path
          d="M48 80C48 68 48 56 48 44M48 56C43 50 38 46 34 42M48 52C53 46 58 43 62 40M41 80C45 77 51 77 55 80"
          stroke="#D7C3AE"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (topicId === 'magicbots') {
    return <MagicBotsRobotImage className={className} />;
  }

  if (topicId === 'fll') {
    return (
      <svg viewBox="0 0 116 78" fill="none" className={className} aria-hidden="true">
        <rect
          x="3"
          y="3"
          width="110"
          height="72"
          rx="10"
          fill="#223A1E"
          stroke="#6BD148"
          strokeWidth="2"
        />
        <rect x="3" y="3" width="38" height="36" rx="8" fill="#2E6B27" />
        <path
          d="M14 29C14 19 20 12 31 12C31 22 24 29 14 29Z"
          fill="#8CE05F"
        />
        <path d="M16 27L26 17" stroke="#133617" strokeWidth="1.6" strokeLinecap="round" />
        <rect x="41" y="3" width="72" height="36" rx="6" fill="#3B3527" />
        <text
          x="50"
          y="20"
          fill="#EFE6D9"
          fontSize="7.5"
          fontWeight="700"
          fontFamily="Outfit, sans-serif"
        >
          FIRST LEGO
        </text>
        <text
          x="50"
          y="30"
          fill="#EFE6D9"
          fontSize="7.5"
          fontWeight="700"
          fontFamily="Outfit, sans-serif"
        >
          LEAGUE
        </text>
        <line x1="3" y1="40" x2="113" y2="40" stroke="#6BD148" strokeOpacity="0.6" strokeWidth="1.5" />
        <text
          x="58"
          y="63"
          textAnchor="middle"
          fill="#F7F6F2"
          fontSize="16.5"
          fontWeight="800"
          letterSpacing="0.06em"
          fontFamily="Outfit, sans-serif"
        >
          BIOGLOW
        </text>
      </svg>
    );
  }

  // hileia — 3 árvores nativas da Mata Atlântica
  return (
    <svg viewBox="0 0 108 78" fill="none" className={className} aria-hidden="true">
      <path d="M26 70V42M54 70V34M82 70V44" stroke="#9B7250" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M54 50L44 40M54 46L64 38" stroke="#9B7250" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="26" cy="36" r="15" fill="#3C8625" />
      <circle cx="82" cy="38" r="14" fill="#4EA832" />
      <circle cx="54" cy="26" r="19" fill="#5BC13B" />
      <circle cx="42" cy="30" r="11" fill="#4EA832" />
      <circle cx="67" cy="31" r="11" fill="#3C8625" />
    </svg>
  );
};

/**
 * Fundo estrutural fiel às cores do PDF APP - SEMENTIA adaptado ao tema escuro:
 * - Metade superior em verde floresta escuro rico (#1E5324 -> #133617)
 * - Metade inferior com as 3 camadas orgânicas de solo em marrom-terra do PDF
 *   (#504238 -> #3E2F23 -> #2B1D13)
 */
export const SoilWavesBackdrop: React.FC = () => (
  <div
    className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    aria-hidden="true"
  >
    {/* Deep PDF forest-green upper atmosphere */}
    <div
      className="absolute inset-0"
      style={{
        background:
          'linear-gradient(180deg, #1E5424 0%, #17411C 44%, #133417 65%, #1E1712 100%)',
      }}
    />

    {/* Signature 3-layer organic earth-brown hills from the PDF */}
    <div className="absolute inset-x-0 bottom-0 h-[46vh]">
      <svg
        viewBox="0 0 1440 400"
        preserveAspectRatio="none"
        className="w-full h-full"
      >
        {/* Camada 1: Marrom-acinzentado terroso do PDF em tom escuro */}
        <path
          d="M0,92 C160,35 310,128 510,82 C720,34 910,122 1140,70 C1285,38 1375,78 1440,60 L1440,400 L0,400 Z"
          fill="#4F4238"
        />
        {/* Camada 2: Marrom-madeira intermediário */}
        <path
          d="M0,188 C210,132 400,224 645,168 C890,112 1095,208 1325,156 C1382,144 1416,154 1440,162 L1440,400 L0,400 Z"
          fill="#3E2F23"
        />
        {/* Camada 3: Marrom-terra escuro da base (como no rodapé do PDF) */}
        <path
          d="M0,278 C255,228 475,314 765,264 C1030,218 1235,294 1440,254 L1440,400 L0,400 Z"
          fill="#2B1D13"
        />
      </svg>
    </div>
  </div>
);

interface BotanicalFallbackProps {
  title: string;
  subtitle?: string;
  className?: string;
}

export const BotanicalImageFallback: React.FC<BotanicalFallbackProps> = ({
  title,
  subtitle,
  className = 'w-full h-full',
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#162818] via-[#211B15] to-[#1A341C] p-4 text-center ${className}`}
    >
      <SeedSproutIcon className="w-12 h-12 mb-2" />
      <span className="font-display font-semibold text-sm text-[#F7F6F2] line-clamp-1">
        {title}
      </span>
      {subtitle && (
        <span className="text-[11px] italic text-[#E2D8CA] line-clamp-1 mt-0.5">
          {subtitle}
        </span>
      )}
    </div>
  );
};
