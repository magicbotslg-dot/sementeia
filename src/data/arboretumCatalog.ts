import type { DatabaseSourceConfig, SpeciesRecord } from '../types/species';

export const DEFAULT_ARBORETUM_WHATSAPP = '5573999558214';

export const DEFAULT_DATABASE_SOURCES: DatabaseSourceConfig[] = [
  {
    id: 'arboretum',
    name: 'Programa Arboretum',
    description:
      'Base prioritária configurável para receber os registros oficiais de espécies da Hiléia Baiana.',
    priority: 'primary',
    enabled: true,
    url: 'https://programaarboretum.eco.br',
  },
  {
    id: 'herbaria-br',
    name: 'Herbários Digitais do Brasil (Reflora / SpeciesLink)',
    description:
      'Consulta ampliada automática quando a espécie não é localizada na base conectada do Programa Arboretum.',
    priority: 'fallback',
    enabled: true,
    url: 'https://floradobrasil.jbrj.gov.br',
  },
];

/**
 * O catálogo inicia vazio intencionalmente.
 * As espécies, fichas e imagens serão carregadas quando o banco de dados for fornecido/conectado.
 */
export const ARBORETUM_CATALOG: SpeciesRecord[] = [];
