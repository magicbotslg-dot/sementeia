import React from 'react';
import { ArrowLeft } from 'lucide-react';
import type { InfoTopic } from '../types/species';
import { BrandLogo, MagicBotsRobotImage, TopicEmblem } from './BrandLogo';

interface InfoDetailViewProps {
  topic: InfoTopic;
  onBack: () => void;
}

/**
 * Tela explicativa fiel às Páginas 2, 3, 4 e 5 do PDF APP - SEMENTIA adaptada ao tema escuro.
 */
export const InfoDetailView: React.FC<InfoDetailViewProps> = ({
  topic,
  onBack,
}) => {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 pt-safe pb-28">
      {/* Compact Back Button */}
      <div className="pt-2 pb-3 flex items-center">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#1C201B]/95 border-2 border-[#5E4533] hover:border-[#5BC13B] text-[#F7F6F2] text-xs font-semibold transition-colors cursor-pointer"
          aria-label="Voltar para o início"
        >
          <ArrowLeft className="w-4 h-4 text-[#5BC13B]" />
          <span>Voltar</span>
        </button>
      </div>

      {/* Top Title Card (Pages 2–5 Header) */}
      <header className="rounded-[24px] bg-[#1C201B]/95 border-2 border-[#5E4533] px-5 py-4 flex items-center justify-center gap-4 shadow-md">
        {topic.id === 'magicbots' ? (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-5">
            <MagicBotsRobotImage className="w-20 h-24 sm:w-24 sm:h-28 shrink-0" />
            <div className="text-center sm:text-left">
              <p className="font-display text-[11px] font-bold tracking-[0.14em] text-[#E2D8CA] uppercase">
                Liga de Robótica
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-[0.04em] uppercase leading-tight">
                <span className="text-[#F59E0B]">Magic</span>
                <span className="text-[#B983FF]">Bots</span>
              </h1>
              <p className="mt-1 text-[11px] font-bold tracking-[0.06em] text-[#5BC13B] uppercase">
                Escola SESI Maria Odília Teixeira
              </p>
            </div>
          </div>
        ) : (
          <>
            <TopicEmblem
              topicId={topic.id}
              className={
                topic.id === 'fll'
                  ? 'w-32 h-auto shrink-0'
                  : 'w-14 h-14 sm:w-16 sm:h-16 shrink-0'
              }
            />
            {topic.id !== 'fll' && (
              <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-[0.06em] text-[#EFE6D9] uppercase leading-tight">
                {topic.title}
              </h1>
            )}
          </>
        )}
      </header>

      {/* Main Content Card (Pages 2–5 Body + Bottom SementIA Logo) */}
      <article className="mt-4 rounded-[28px] bg-[#1C201B]/95 border-2 border-[#5E4533] px-6 py-7 sm:px-8 sm:py-8 shadow-lg">
        <div className="space-y-5 text-[15.5px] sm:text-base leading-[1.72] text-[#F7F6F2]/94">
          {topic.id === 'arboretum' ? (
            <p>
              O <strong className="text-[#EFE6D9]">Programa Arboretum</strong> é uma iniciativa
              voltada à conservação da biodiversidade e à restauração da Mata Atlântica,
              especialmente na região da Hiléia Baiana, no extremo sul da Bahia. Entre suas
              ações, destaca-se a{' '}
              <strong className="text-[#6BD148] underline decoration-[#5BC13B]/80 underline-offset-4">
                Rede de Coleta de Sementes
              </strong>
              ,{' '}
              <strong className="text-[#EFE6D9]">
                que envolve coletores e comunidades locais na identificação de árvores matrizes e
                na coleta de sementes de espécies nativas, destinadas à produção de mudas e ao
                reflorestamento.
              </strong>{' '}
              Além de contribuir para a recuperação de áreas degradadas e a preservação de
              espécies ameaçadas, o programa promove pesquisas científicas, educação ambiental e
              geração de renda para as comunidades envolvidas.
            </p>
          ) : topic.id === 'magicbots' ? (
            <>
              <p>
                A <strong className="text-[#EFE6D9]">MagicBots</strong> é uma equipe de robótica da
                Escola SESI Maria Odília Teixeira, de Teixeira de Freitas (BA), participante da{' '}
                <strong className="text-[#EFE6D9]">FIRST LEGO League Challenge (FLL)</strong>.
              </p>
              <p>
                Na temporada BIOGLOW 2026/2027, a equipe desenvolve o{' '}
                <strong className="text-[#6BD148]">SementIA</strong>, um projeto de inovação
                realizado em parceria com o Programa Arboretum, que propõe a criação de um
                aplicativo com inteligência artificial para auxiliar na identificação de sementes
                de espécies nativas da Hiléia Baiana. A iniciativa busca facilitar o trabalho dos
                coletores de sementes, contribuir para a{' '}
                <strong className="text-[#EFE6D9]">
                  restauração da Mata Atlântica e fortalecer a conservação da biodiversidade
                </strong>{' '}
                da região.
              </p>
            </>
          ) : topic.id === 'fll' ? (
            <>
              <p>
                A <strong className="text-[#EFE6D9]">FIRST LEGO League Challenge (FLL)</strong> é
                uma competição internacional de robótica educacional que estimula a ciência, a
                tecnologia e a inovação. As equipes participam de dois grandes desafios: o Desafio
                do Robô, no qual constroem e programam robôs LEGO para cumprir missões, e o Projeto
                de Inovação, em que desenvolvem soluções para problemas reais.
              </p>
              <p>
                A competição também valoriza o trabalho em equipe, a inclusão e a cooperação por
                meio dos Core Values. Na temporada{' '}
                <strong className="text-[#6BD148]">BIOGLOW 2026/2027</strong>, os estudantes são
                incentivados a explorar a biodiversidade e desenvolver soluções que contribuam para
                a preservação da natureza.
              </p>
            </>
          ) : (
            <>
              <p>
                A <strong className="text-[#EFE6D9]">Hiléia Baiana</strong>, localizada no extremo
                sul da Bahia, é uma região da Mata Atlântica rica em biodiversidade. Ao longo dos
                anos, o desmatamento provocado pela exploração de madeira, pela agropecuária e pela
                expansão das atividades humanas reduziu parte de sua vegetação nativa, ameaçando
                espécies e prejudicando o equilíbrio ambiental.
              </p>
              <p>
                A preservação e o reflorestamento são fundamentais para proteger essa riqueza
                natural. O plantio de árvores nativas, a coleta de sementes e a recuperação de
                áreas degradadas ajudam a restaurar as florestas, proteger os recursos hídricos e
                garantir a sobrevivência de diversas espécies para as futuras gerações.
              </p>
            </>
          )}
        </div>

        {/* Bottom SementIA signature logo matching Pages 2–5 */}
        <div className="mt-8 pt-6 border-t border-[#3D2E22] flex justify-center">
          <BrandLogo compact centered />
        </div>
      </article>
    </div>
  );
};
