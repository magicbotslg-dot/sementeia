export interface ReferencePlate {
  part: string;
  caption: string;
  url: string;
  filePath: string;
  visionFilePath?: string;
  sendToVision: boolean;
}

export interface SeedCharacteristicsTable {
  origin: string;
  environment: string;
  shapeContour: string;
  proportion: string;
  thicknessAngle: string;
  color: string;
  glossTexture: string;
  associatedStructures: string;
}

export interface ReferenceSpeciesProfile {
  id: string;
  pdfFile: string;
  additionalPdfFiles?: string[];
  scientificName: string;
  popularName: string;
  family: string;
  genus: string;
  plantType: string;
  origin: string;
  environment: string;
  reproduction: string;
  height: string;
  leaves: string;
  flowers: string;
  flowering: string;
  fruits: string;
  seeds: string;
  bark: string;
  seedTable: SeedCharacteristicsTable;
  seedMorphologyGuide: string;
  otherPartsDifferentiation: string;
  differentialDiagnosis: string;
  authorizedSources: string[];
  plates: ReferencePlate[];
}

/**
 * Registro estruturado de referência vinculado exclusivamente aos PDFs enviados no projeto.
 * ATENÇÃO: Estes perfis servem apenas como banco de referência para verificação visual
 * no servidor — nenhum item entra no acervo/catálogo do usuário (Minha Galeria)
 * sem o envio prévio de uma imagem e confirmação morfológica completa.
 */
export const REFERENCE_SPECIES_PROFILES: ReferenceSpeciesProfile[] = [
  {
    id: 'paubrasilia-echinata',
    pdfFile: 'Paubrasilia_echinata.pdf',
    additionalPdfFiles: ['Paubrasilia_echinata_Amostras_L4463_L4336.pdf'],
    scientificName: 'Paubrasilia echinata',
    popularName: 'Pau-brasil',
    family: 'Fabaceae',
    genus: 'Paubrasilia',
    plantType: 'Árvore (Fabaceae)',
    origin:
      'Nativa e endêmica do Brasil (Nordeste: AL, BA, PB, PE, RN, SE; Sudeste: ES, RJ — Reflora / Flora e Funga do Brasil, JBRJ).',
    environment:
      'Mata Atlântica — Floresta Estacional Semidecidual, Floresta Ombrófila (Pluvial) e Restinga (Reflora / JBRJ).',
    reproduction: 'Por sementes',
    height: 'Não consta nos PDFs de referência',
    leaves:
      'Folhas compostas bipinadas com numerosos folíolos pequenos, oblongos/retangulares-arredondados e densamente alinhados em pares (documentadas em ramos frutificados nas amostras L.4463 e L.4336).',
    flowers:
      'Inflorescência em cacho com flores amarelas e mancha vermelha/vinho marcante na pétala superior, acompanhada de botões ovoides esverdeados.',
    flowering: 'Não consta nos PDFs de referência',
    fruits:
      'Vagem achatada, alongada/oblonga a obovado-oblíqua com ponta afunilada, densamente coberta por acúleos/espículos (verde quando imatura; marrom/escura seca quando madura, abrindo-se em duas valvas com face interna clara/bege ou esverdeada e sementes aderidas — amostras L.4463 e L.4336).',
    seeds:
      'Achatada a discretamente convexa (lenticular/discoidal comprimida), contorno oval-arredondado a suborbicular ou levemente cordiforme/assimétrico, com pequena projeção/bico discreto na inserção e bordas arredondadas suaves (~1,1 a 1,5 cm em papel quadriculado — amostras L.4463 e L.4336); coloração variável do verde-claro/amarelo-esverdeado (imaturo), bege-amarelado, castanho-claro, castanho-avermelhado e marrom-acinzentado até a variação ressecada de coloração mais escura (marrom-escuro, castanho-enegrecido ou acinzentado-escuro), com superfície fosca a levemente acetinada e finas rugas superficiais quando ressecada.',
    bark: 'Tronco acinzentado/pardo com acúleos/protuberâncias cônicas ou verrucosas e indivíduo arbóreo registrado em campo (amostras L.4463 e L.4336); raspagem/corte revela tecido esverdeado/claro.',
    seedTable: {
      origin:
        'Nativa e endêmica do Brasil (AL, BA, PB, PE, RN, SE, ES, RJ — Reflora / JBRJ).',
      environment:
        'Mata Atlântica — Floresta Estacional Semidecidual, Floresta Ombrófila (Pluvial) e Restinga (Reflora / JBRJ).',
      shapeContour:
        'Oval-arredondado a suborbicular ou levemente cordiforme/assimétrico, com bordas arredondadas suaves e pequena projeção/bico discreto na inserção (evidenciado em grade milimetrada e fundo preto — amostras L.4463 e L.4336).',
      proportion:
        'Larga e compacta em vista frontal (~1,1 a 1,5 cm em papel milimetrado azul, comprimento e largura próximos, aspecto discoide), mais ampla na porção mediana/superior.',
      thicknessAngle:
        'Bastante achatada a discretamente convexa (lenticular/discoidal comprimida), mantendo baixa espessura evidente de perfil, inclinada, em lotes no fundo preto ou junto às valvas abertas.',
      color:
        'Verde-claro/amarelo-esverdeado (imatura), bege-acinzentado, castanho-claro, marrom-avermelhado ou castanho-esverdeado, até marrom-escuro, castanho-enegrecido ou acinzentado-escuro na variação ressecada.',
      glossTexture:
        'Superfície fosca a levemente acetinada, com sutis variações tonais/estrias radiais discretas e finas rugas superficiais na variação ressecada.',
      associatedStructures:
        'Vagem achatada com acúleos/espículos (verde imatura ou seca marrom), valvas abertas expondo sementes, ramos foliares bipinados com folíolos pequenos, flores amarelas com mancha vinho, casca com acúleos e indivíduo arbóreo em campo (amostras L.4463 e L.4336).',
    },
    seedMorphologyGuide: `- Referências fotográficas oficiais (incluindo Catálogo de Imagens — Amostras L.4463 e L.4336): sementes registradas em papel quadriculado azul (escala direta), em lotes sobre fundo preto, associadas a valvas abertas com acúleos e em registros complementares de campo.
- Formato geral (vista frontal/plana): Achatado a discretamente convexo, contorno oval-arredondado a suborbicular ou levemente cordiforme/assimétrico, mais largo na porção mediana/superior e com pequena projeção ou bico discreto em uma extremidade (ponto de inserção).
- Escala e proporção (papel quadriculado azul — L.4463 e L.4336): Sementes com cerca de 1,1 a 1,5 cm (aprox. 1,1 a 1,5 quadrado grande), largas e compactas.
- Perfil/espessura: Bastante achatado (lenticular/discoidal comprimido) em relação ao diâmetro, com bordas arredondadas e suaves.
- Variação de ângulo, fundo e lote: Em papel quadriculado azul evidencia contorno discoide e escala; em fundo preto (lotes ou junto a valvas abertas com acúleos) mostra sobreposição de unidades achatadas com ampla variação tonal natural (castanho-claro/bege, alaranjado/ocre, marrom-avermelhado a castanho-escuro); em pequeno grupo sobre folha A4 branca preserva o contorno discoide/suborbicular e o bico de inserção.
- Coloração e variação ressecada/escura: Varia de verde-claro (imatura em valvas recém-abertas), bege-acinzentado, castanho-claro, ocre/castanho-avermelhado ou castanho-esverdeado até versão RESSECADA com coloração bem mais escura (marrom-escuro, castanho-enegrecido ou pardo-acinzentado escuro), mantendo o perfil achatado/lenticular, contorno oval-suborbicular a levemente assimétrico, bordas suaves, bico discreto de inserção e superfície fosca a levemente acetinada (frequentemente com finas rugas de ressecamento).`,
    otherPartsDifferentiation: `- Fruto/Vagem e Valvas Abertas (L.4463 e L.4336): Vagem achatada alongada/oblonga com ponta afunilada, densamente coberta por acúleos/espículos (verde quando imatura; marrom/escura quando seca); ao abrir revela duas valvas de interior claro/esverdeado contendo sementes achatadas.
- Ramo/Folhas (L.4463 e L.4336): Folhas compostas bipinadas com numerosos folíolos pequenos, oblongos/retangulares-arredondados alinhados em pares, frequentemente fotografadas junto aos frutos com acúleos e sementes.
- Flor: Cacho de flores amarelas com mancha vermelha/vinho na pétala superior e botões ovoides esverdeados.
- Casca/Tronco e Indivíduo Arbóreo em Campo (L.4463 e L.4336): Tronco acinzentado/pardo com acúleos cônicos/verrucosos e hábito arbóreo em campo; corte revela tecido esverdeado/claro.`,
    differentialDiagnosis:
      'Considerar todo o espectro morfológico documentado nas amostras L.4463 e L.4336 e nas pranchas de referência: desde sementes verdes imaturas em valvas abertas com acúleos e sementes maduras castanho-claras/alaranjadas/avermelhadas em papel quadriculado ou fundo preto até a variação ressecada e escura (marrom-escura/enegrecida com finas rugas), sempre mantendo o contorno oval-arredondado/suborbicular achatado e o bico de inserção. Não confundir com sementes alongadas e estreitas (Melanoxylon brauna), sementes ovoides muito espessas e túrgidas (Enterolobium contortisiliquum / E. glaziovii) nem com sementes muito maiores/encorpadas com endocarpo alado (Schizolobium parahyba).',
    authorizedSources: [
      'Catálogo de Imagens — Amostras L.4463 e L.4336 (Paubrasilia_echinata_Amostras_L4463_L4336.pdf — Base prioritária local)',
      'Paubrasilia_echinata.pdf (Banco primário de PDFs do projeto)',
      'Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
      'speciesLink / ++speciesLink network (https://specieslink.net/search/)',
      'Reflora / Flora e Funga do Brasil (https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do)',
    ],
    plates: [
      {
        part: 'Semente (papel quadriculado · Amostras L.4463 / L.4336)',
        caption:
          'Sementes de pau-brasil em papel quadriculado — Paubrasilia echinata (Catálogo p. 1 / Amostras L.4463 e L.4336 · img 1)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_01_sementes_grade_L4463_L4336.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_01_sementes_grade_L4463_L4336.jpg',
        visionFilePath:
          'public/assets/reference/paubrasilia_echinata/vision_catalogo_sementes_grade_01.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente e valvas abertas com acúleos (fundo preto · Amostras L.4463 / L.4336)',
        caption:
          'Sementes e valvas abertas com acúleos em fundo preto — Paubrasilia echinata (Catálogo p. 1 / Amostras L.4463 e L.4336 · img 2)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_02_valvas_aculeos_sementes_fundo_preto.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_02_valvas_aculeos_sementes_fundo_preto.jpg',
        visionFilePath:
          'public/assets/reference/paubrasilia_echinata/vision_catalogo_valvas_sementes_preto.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (lote em fundo preto · Amostras L.4463 / L.4336)',
        caption:
          'Lote de sementes em fundo preto (vista superior) — Paubrasilia echinata (Catálogo p. 2 / Amostras L.4463 e L.4336 · img 3)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_03_lote_sementes_fundo_preto_a.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_03_lote_sementes_fundo_preto_a.jpg',
        visionFilePath:
          'public/assets/reference/paubrasilia_echinata/vision_catalogo_lote_preto.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (lote em fundo preto — vista oblíqua · Amostras L.4463 / L.4336)',
        caption:
          'Lote de sementes em fundo preto (vista lateral/oblíqua) — Paubrasilia echinata (Catálogo p. 2 / Amostras L.4463 e L.4336 · img 4)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_04_lote_sementes_fundo_preto_b.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_04_lote_sementes_fundo_preto_b.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (papel quadriculado — tons castanho-escuros · Amostras L.4463 / L.4336)',
        caption:
          'Sementes em papel quadriculado (tons castanhos e escuros) — Paubrasilia echinata (Catálogo p. 3 / Amostras L.4463 e L.4336 · img 5)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_05_sementes_grade_castanho_escuro.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_05_sementes_grade_castanho_escuro.jpg',
        visionFilePath:
          'public/assets/reference/paubrasilia_echinata/vision_catalogo_sementes_grade_05.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (papel quadriculado — variação castanho-alaranjada · Amostras L.4463 / L.4336)',
        caption:
          'Sementes em papel quadriculado (variação castanho-clara/alaranjada) — Paubrasilia echinata (Catálogo p. 3 / Amostras L.4463 e L.4336 · img 6)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_06_sementes_grade_claras_mistas.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_06_sementes_grade_claras_mistas.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (papel quadriculado — variação tonal madura · Amostras L.4463 / L.4336)',
        caption:
          'Sementes em papel quadriculado (variação tonal e contorno) — Paubrasilia echinata (Catálogo p. 4 / Amostras L.4463 e L.4336 · img 7)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_07_sementes_grade_variacao_tonal.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_07_sementes_grade_variacao_tonal.jpg',
        sendToVision: false,
      },
      {
        part: 'Frutos com acúleos e sementes imaturas (papel quadriculado · L.4463 / L.4336)',
        caption:
          'Frutos com acúleos e sementes verdes de pau-brasil — Paubrasilia echinata (Catálogo p. 4 / Amostras L.4463 e L.4336 · img 8)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_08_frutos_sementes_imaturos_grade.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_08_frutos_sementes_imaturos_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Valvas abertas e sementes imaturas (papel quadriculado · L.4463 / L.4336)',
        caption:
          'Valvas abertas e sementes verdes de pau-brasil — Paubrasilia echinata (Catálogo p. 5 / Amostras L.4463 e L.4336 · img 9)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_09_valvas_abertas_sementes_verdes_grade.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_09_valvas_abertas_sementes_verdes_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo foliar, frutos com acúleos e sementes (fundo escuro · L.4463 / L.4336)',
        caption:
          'Ramo foliar, frutos e sementes de pau-brasil — Paubrasilia echinata (Catálogo p. 5 / Amostras L.4463 e L.4336 · img 10)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_10_ramo_foliar_frutos_sementes_fundo_escuro.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_10_ramo_foliar_frutos_sementes_fundo_escuro.jpg',
        sendToVision: false,
      },
      {
        part: 'Frutos verdes e secos com acúleos (papel quadriculado · L.4463 / L.4336)',
        caption:
          'Frutos verdes e secos de pau-brasil em papel quadriculado — Paubrasilia echinata (Catálogo pp. 6–7 / Amostras L.4463 e L.4336 · imgs 11/13)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_11_frutos_verdes_secos_grade.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_11_frutos_verdes_secos_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Frutos imaturos com acúleos (papel quadriculado · L.4463 / L.4336)',
        caption:
          'Frutos imaturos de pau-brasil em papel quadriculado — Paubrasilia echinata (Catálogo p. 6 / Amostras L.4463 e L.4336 · img 12)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_12_frutos_imaturos_aculeos_grade.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_12_frutos_imaturos_aculeos_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Vagens com acúleos (papel quadriculado · L.4463 / L.4336)',
        caption:
          'Vagens de pau-brasil com acúleos em papel quadriculado — Paubrasilia echinata (Catálogo p. 7 / Amostras L.4463 e L.4336 · img 14)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_14_vagens_aculeos_grade.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_14_vagens_aculeos_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Indivíduo arbóreo em campo (Amostras L.4463 / L.4336)',
        caption:
          'Indivíduo arbóreo de pau-brasil em campo — Paubrasilia echinata (Catálogo p. 8 / Amostras L.4463 e L.4336 · img 15)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_15_individuo_arboreo_campo.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_15_individuo_arboreo_campo.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo com frutos e sementes (fundo preto / campo · L.4463 / L.4336)',
        caption:
          'Ramo com frutos e sementes de pau-brasil em fundo preto — Paubrasilia echinata (Catálogo p. 9 / Amostras L.4463 e L.4336 · img 16)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_16_ramo_frutos_sementes_fundo_preto.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_16_ramo_frutos_sementes_fundo_preto.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo frutificado e sementes (papel quadriculado · L.4463 / L.4336)',
        caption:
          'Ramo frutificado e sementes de pau-brasil em papel quadriculado — Paubrasilia echinata (Catálogo p. 10 / Amostras L.4463 e L.4336 · img 17)',
        url: '/assets/reference/paubrasilia_echinata/catalogo_17_ramo_frutificado_sementes_grade.jpg',
        filePath:
          'public/assets/reference/paubrasilia_echinata/catalogo_17_ramo_frutificado_sementes_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (lote em pilha)',
        caption: 'Sementes em lote — Paubrasilia echinata (PDF p. 11 / 07-030.JPG)',
        url: '/assets/reference/paubrasilia_echinata/semente_lote.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_lote.jpg',
        visionFilePath: 'public/assets/reference/paubrasilia_echinata/vision_semente_lote.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (grade / variações de maturação)',
        caption: 'Sementes em grade — Paubrasilia echinata (PDF p. 12 / DSC_0490.JPG)',
        url: '/assets/reference/paubrasilia_echinata/semente_grade.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_grade.jpg',
        visionFilePath: 'public/assets/reference/paubrasilia_echinata/vision_semente_grade.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (lote em fundo claro)',
        caption: 'Sementes em lote (fundo claro) — Paubrasilia echinata (referência adicional)',
        url: '/assets/reference/paubrasilia_echinata/semente_lote_fundo_claro.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_lote_fundo_claro.jpg',
        visionFilePath:
          'public/assets/reference/paubrasilia_echinata/vision_semente_lote_fundo_claro.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente ressecada/escura (detalhe superior)',
        caption:
          'Sementes ressecadas e escuras — Paubrasilia echinata (variação escurecida · foto 2)',
        url: '/assets/reference/paubrasilia_echinata/semente_ressecada_02.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_ressecada_02.jpg',
        visionFilePath:
          'public/assets/reference/paubrasilia_echinata/vision_semente_ressecada.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente ressecada/escura (vista oblíqua)',
        caption:
          'Sementes ressecadas e escuras — Paubrasilia echinata (variação escurecida · foto 1)',
        url: '/assets/reference/paubrasilia_echinata/semente_ressecada_01.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_ressecada_01.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente ressecada/escura (vista superior ampla)',
        caption:
          'Sementes ressecadas e escuras — Paubrasilia echinata (variação escurecida · foto 3)',
        url: '/assets/reference/paubrasilia_echinata/semente_ressecada_03.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_ressecada_03.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente ressecada/escura (sombra lateral)',
        caption:
          'Sementes ressecadas e escuras — Paubrasilia echinata (variação escurecida · foto 4)',
        url: '/assets/reference/paubrasilia_echinata/semente_ressecada_04.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_ressecada_04.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente ressecada/escura (iluminação quente)',
        caption:
          'Sementes ressecadas e escuras — Paubrasilia echinata (variação escurecida · foto 5)',
        url: '/assets/reference/paubrasilia_echinata/semente_ressecada_05.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_ressecada_05.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente ressecada/escura (vista afastada)',
        caption:
          'Sementes ressecadas e escuras — Paubrasilia echinata (variação escurecida · foto 6)',
        url: '/assets/reference/paubrasilia_echinata/semente_ressecada_06.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_ressecada_06.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente ressecada/escura (close-up de textura)',
        caption:
          'Sementes ressecadas e escuras — Paubrasilia echinata (variação escurecida · foto 7)',
        url: '/assets/reference/paubrasilia_echinata/semente_ressecada_07.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_ressecada_07.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto / Vagem com espículos',
        caption: 'Frutos/vagens e sementes — Paubrasilia echinata (PDF p. 5 / DSC_5485.JPG)',
        url: '/assets/reference/paubrasilia_echinata/fruto.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/fruto.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo e folhas bipinadas',
        caption: 'Ramo com folhas bipinadas e frutos — Paubrasilia echinata (PDF p. 6 / DSC_5489.JPG)',
        url: '/assets/reference/paubrasilia_echinata/ramo.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/ramo.jpg',
        sendToVision: false,
      },
      {
        part: 'Flor',
        caption: 'Inflorescência e flores — Paubrasilia echinata (PDF p. 2 / DSC_8289.JPG)',
        url: '/assets/reference/paubrasilia_echinata/flor.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/flor.jpg',
        sendToVision: false,
      },
      {
        part: 'Casca / Tronco',
        caption: 'Casca com acúleos — Paubrasilia echinata (PDF p. 1 / IMG_1258.JPG)',
        url: '/assets/reference/paubrasilia_echinata/casca.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/casca.jpg',
        sendToVision: false,
      },
    ],
  },
  {
    id: 'melanoxylon-brauna',
    pdfFile: 'Melanoxylon_brauna.pdf',
    scientificName: 'Melanoxylon brauna',
    popularName: 'Braúna',
    family: 'Fabaceae',
    genus: 'Melanoxylon',
    plantType: 'Árvore (Fabaceae)',
    origin:
      'Nativa do Brasil (Programa Arboretum / Flora e Funga do Brasil — Reflora / JBRJ).',
    environment:
      'Mata Atlântica, Cerrado e Caatinga — Floresta Estacional Decidual, Floresta Estacional Semidecidual e Floresta Ombrófila (Pluvial) (Programa Arboretum / Reflora).',
    reproduction: 'Por sementes',
    height: 'Não consta nos PDFs de referência',
    leaves:
      'Folhas compostas com folíolos maiores, largos e ovais-lanceolados, bem mais amplos e espaçados que os folíolos minúsculos de Paubrasilia echinata.',
    flowers: 'Não consta nos PDFs de referência',
    flowering: 'Não consta nos PDFs de referência',
    fruits:
      'Vagem achatada, lenhosa-fibrosa, de contorno ondulado/constrito ou curvo, verde/amarronzada externamente e bege-parda por dentro quando aberta, com divisões internas.',
    seeds:
      'Alongada, elíptico-oblonga a levemente reniforme/curva ou clavado-assimétrica (comprimento claramente maior que a largura, uma lateral levemente convexa e a outra mais reta ou discretamente côncava/inflexa, extremidades arredondadas ou levemente afiladas); moderadamente achatada a levemente abaulada; coloração marrom-avermelhada, castanho-escura a pardo-acinzentada, brilho discreto a moderado (acetinado/lustroso) e finas rugas ou estrias longitudinais/irregulares. Não confundir com as asas/invólucros papiráceos bege-amarelados.',
    bark: 'Casca profundamente fissurada/escamosa longitudinalmente, acinzentada/amarronzada com placas verticais e manchas claras; corte exposto pode mostrar madeira/alburno amarelado.',
    seedTable: {
      origin: 'Nativa do Brasil (Programa Arboretum / Reflora — JBRJ).',
      environment:
        'Mata Atlântica, Cerrado e Caatinga — Floresta Estacional Decidual, Floresta Estacional Semidecidual e Floresta Ombrófila (Pluvial).',
      shapeContour:
        'Alongado, elíptico-oblongo a levemente reniforme/curvo ou clavado-assimétrico; uma lateral levemente convexa e a oposta mais reta ou discretamente côncava/inflexa.',
      proportion:
        'Estreita e alongada, com comprimento claramente maior que a largura em qualquer ângulo ou rotação.',
      thicknessAngle:
        'Moderadamente achatada a levemente abaulada/comprimida, mantendo espessura uniforme e discreta de perfil e em pilha.',
      color: 'Marrom-avermelhada, castanho-escura a pardo-acinzentada.',
      glossTexture:
        'Brilho discreto a moderado (acetinado/lustroso), com finas rugas ou estrias longitudinais/irregulares no tegumento.',
      associatedStructures:
        'Asas/invólucros papiráceos bege-amarelados/palha (NÃO confundir com a semente); vagem achatada lenhosa-fibrosa com divisões internas; folhas com folíolos largos ovais-lanceolados; casca fissurada.',
    },
    seedMorphologyGuide: `- Formato geral (vista frontal/plana): Alongado, elíptico-oblongo a levemente reniforme/curvo ou clavado-assimétrico, com comprimento claramente maior que a largura, uma lateral levemente convexa e a outra mais reta ou discretamente côncava/inflexa, e extremidades arredondadas ou levemente afiladas.
- Perfil/espessura: Moderadamente achatado a levemente abaulado/comprimido, mantendo silhueta estreita e alongada tanto de frente quanto inclinado.
- Variação de ângulo e lote: Em qualquer rotação preserva a proporção estreita e alongada; de perfil mostra espessura uniforme e discreta; em pilha forma aglomerado de unidades alongadas.
- Coloração e superfície: Marrom-avermelhada, castanho-escura a pardo-acinzentada, com brilho discreto a moderado (acetinado/lustroso) e finas rugas ou estrias longitudinais/irregulares.
- ATENÇÃO CRÍTICA (não confundir asa com semente): Em frutos secos/abertos aparecem lâminas alongadas, finas e papiráceas de cor bege-amarelada/palha (asas/invólucros). A semente é apenas a unidade menor, mais espessa e marrom-avermelhada/escura.`,
    otherPartsDifferentiation: `- Fruto/Vagem: Vagem achatada, lenhosa-fibrosa, de contorno ondulado/constrito ou curvo, verde/amarronzada externamente e bege-parda por dentro quando aberta, com divisões internas.
- Asas/Invólucros: Lâminas alongadas, finas e papiráceas de cor bege-amarelada/palha — NÃO são a semente.
- Ramo/Folhas: Folhas compostas com folíolos maiores, largos e ovais-lanceolados, bem mais amplos e espaçados que os folíolos minúsculos de Paubrasilia echinata.
- Casca/Tronco: Casca profundamente fissurada/escamosa longitudinalmente, acinzentada/amarronzada com placas verticais e manchas claras; corte exposto pode mostrar madeira/alburno amarelado.`,
    differentialDiagnosis:
      'Não confundir com sementes arredondadas/discoides (Paubrasilia echinata) nem com sementes ovais largas e robustas (Schizolobium parahyba). Separar rigorosamente a semente marrom-avermelhada/escura das asas/invólucros papiráceos bege-amarelados.',
    authorizedSources: [
      'Melanoxylon_brauna.pdf (Banco exclusivo de PDFs do projeto)',
      'Programa Arboretum (https://programaarboretum.eco.br)',
      'speciesLink (https://specieslink.net/search/)',
      'Jabot / JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
    ],
    plates: [
      {
        part: 'Semente (grade individual)',
        caption: 'Sementes em grade — Melanoxylon brauna (PDF p. 11 / DSC_8202.JPG)',
        url: '/assets/reference/melanoxylon_brauna/semente_grade.jpg',
        filePath: 'public/assets/reference/melanoxylon_brauna/semente_grade.jpg',
        visionFilePath: 'public/assets/reference/melanoxylon_brauna/vision_semente_grade.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (macro em pilha)',
        caption: 'Sementes em detalhe macro — Melanoxylon brauna (PDF p. 10 / DSC_8181.JPG)',
        url: '/assets/reference/melanoxylon_brauna/semente_macro.jpg',
        filePath: 'public/assets/reference/melanoxylon_brauna/semente_macro.jpg',
        visionFilePath: 'public/assets/reference/melanoxylon_brauna/vision_semente_macro.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente vs. asas/invólucros papiráceos',
        caption: 'Sementes e asas bege-amareladas — Melanoxylon brauna (PDF p. 8 / DSC_7454.JPG)',
        url: '/assets/reference/melanoxylon_brauna/semente_e_asas.jpg',
        filePath: 'public/assets/reference/melanoxylon_brauna/semente_e_asas.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto / Vagem aberta com divisões internas',
        caption: 'Fruto aberto, asas e sementes — Melanoxylon brauna (PDF p. 6 / DSC_7447.JPG)',
        url: '/assets/reference/melanoxylon_brauna/fruto_aberto.jpg',
        filePath: 'public/assets/reference/melanoxylon_brauna/fruto_aberto.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo e folhas',
        caption: 'Ramo com folhas compostas e frutos — Melanoxylon brauna (PDF p. 7 / DSCN2400.JPG)',
        url: '/assets/reference/melanoxylon_brauna/ramo.jpg',
        filePath: 'public/assets/reference/melanoxylon_brauna/ramo.jpg',
        sendToVision: false,
      },
      {
        part: 'Casca / Tronco fissurado',
        caption: 'Casca fissurada com alburno amarelado — Melanoxylon brauna (PDF p. 4)',
        url: '/assets/reference/melanoxylon_brauna/casca.jpg',
        filePath: 'public/assets/reference/melanoxylon_brauna/casca.jpg',
        sendToVision: false,
      },
    ],
  },
  {
    id: 'enterolobium-contortisiliquum',
    pdfFile: 'Enterolobium_contortisiliquum.pdf',
    scientificName: 'Enterolobium contortisiliquum',
    popularName: 'Tamboril / Orelha-de-negro',
    family: 'Fabaceae',
    genus: 'Enterolobium',
    plantType: 'Árvore (Fabaceae)',
    origin:
      'Nativa do Brasil, não endêmica (Reflora / Flora e Funga do Brasil — JBRJ).',
    environment:
      'Mata Atlântica, Cerrado, Caatinga, Pampa e Pantanal — Caatinga (stricto sensu), Cerrado (lato sensu), Floresta Ciliar/Galeria, Floresta Estacional Semidecidual e Floresta Ombrófila (Reflora / JBRJ).',
    reproduction: 'Por sementes',
    height: 'Não consta nos PDFs de referência',
    leaves:
      'Folhas bipinadas com folíolos muito estreitos, lineares/alongados e finos, formando ramificações delicadas.',
    flowers: 'Não consta nos PDFs de referência',
    flowering: 'Não consta nos PDFs de referência',
    fruits:
      'Fruto lenhoso espesso, escuro (preto-amarronzado/castanho-escuro), encurvado/contorcido em forma de orelha ou anel incompleto, com superfície relativamente lisa a levemente ondulada (sem verrugas globosas densas).',
    seeds:
      'Oval-elíptica a oblongo-arredondada, com contorno liso, contínuo e simétrico a levemente assimétrico e extremidades arredondadas (podendo apresentar pequeno resíduo fibroso ou cicatriz de inserção em uma ponta); perfil espesso, túrgido/abaulado e encorpado (aspecto ovoide/elipsoide comprimido, bem mais volumoso que sementes discoides); coloração castanho-escura, marrom-avermelhada ou marrom-amarelada/ocre, superfície lisa a levemente acetinada e frequentemente borda/faixa lateral de tonalidade contrastante.',
    bark: 'Não consta nos PDFs de referência',
    seedTable: {
      origin: 'Nativa do Brasil, não endêmica (Reflora / Flora e Funga do Brasil — JBRJ).',
      environment:
        'Mata Atlântica, Cerrado, Caatinga, Pampa e Pantanal — Caatinga, Cerrado, Floresta Ciliar/Galeria, Floresta Estacional Semidecidual e Floresta Ombrófila.',
      shapeContour:
        'Oval-elíptico a oblongo-arredondado, contorno liso, contínuo e simétrico a levemente assimétrico, com extremidades arredondadas e possível pequeno resíduo fibroso/funículo em uma ponta.',
      proportion:
        'Semente maior, mais larga e bojuda que Enterolobium glaziovii (~1,4 a 1,7 cm, cerca de 1,5 quadrado grande no papel milimetrado).',
      thicknessAngle:
        'Espessa, túrgida/abaulada e encorpada (ovoide/elipsoide comprimido), exibindo volume pronunciado de perfil, em ângulo oblíquo ou em pilha.',
      color:
        'Castanho-escuro, marrom-avermelhado, pardo-acinzentado ou marrom-amarelado/ocre-escuro, frequentemente com borda/faixa lateral de tonalidade contrastante.',
      glossTexture:
        'Superfície lisa a levemente acetinada (menos vitrificada/mel-claro que Enterolobium glaziovii).',
      associatedStructures:
        'Fruto lenhoso espesso, escuro, curvo em forma de orelha/anel incompleto com superfície lisa a levemente ondulada (sem verrugas densas); folhas bipinadas com folíolos estreitos.',
    },
    seedMorphologyGuide: `- Formato geral (vista frontal/plana): Oval-elíptico a oblongo-arredondado, com contorno liso, contínuo e simétrico a levemente assimétrico, com extremidades arredondadas (podendo haver pequeno resíduo fibroso/funículo ou cicatriz de inserção em uma ponta).
- Escala e proporção (especialmente em papel milimetrado): Sementes claramente maiores e mais largas/bojudas que Enterolobium glaziovii (aprox. 1,4 a 1,7 cm de comprimento, ocupando cerca de 1,5 quadrado grande do papel milimetrado).
- Perfil/espessura: Espesso, túrgido/abaulado e encorpado (aspecto ovoide/elipsoide comprimido, bem mais volumoso que sementes discoides).
- Variação de ângulo e lote: De cima exibe contorno oval/elíptico bem definido; de lado ou em ângulo oblíquo evidencia volume pronunciado; em pilha apresenta grãos compactos, lisos, encorpados e predominantemente escuros (castanho-avermelhado a marrom-escuro/acinzentado).
- Coloração e superfície: Castanho-escuro, marrom-avermelhado, pardo-acinzentado ou marrom-amarelado/ocre-escuro, com superfície lisa a levemente acetinada (menos vitrificada/mel-claro que E. glaziovii) e frequentemente borda/faixa lateral de tonalidade contrastante.`,
    otherPartsDifferentiation: `- Fruto / Vagem: Fruto lenhoso espesso, escuro (preto-amarronzado/castanho-escuro), encurvado/contorcido em forma de orelha ou anel incompleto, com superfície relativamente lisa a levemente ondulada (sem verrugas globosas densas).
- Ramo e Folhas: Folhas bipinadas com folíolos muito estreitos, lineares/alongados e finos, formando ramificações delicadas.`,
    differentialDiagnosis:
      'Em comparação direta a Enterolobium glaziovii (ambas possuem pranchas em grade 4x4 sobre papel milimetrado azul), Enterolobium contortisiliquum apresenta sementes visivelmente maiores e mais largas (~1,5 quadrado grande do papel milimetrado), tonalidade mais escura/castanho-avermelhada a pardo-acinzentada, menos lustrosa/mel-claro, e frutos com superfície bem menos tuberculada/verrucosa. Diferenciar também de sementes muito achatadas/discoides (Paubrasilia echinata) e de sementes estreitas e alongadas/levemente curvas com rugas/estrias finas (Melanoxylon brauna).',
    authorizedSources: [
      'Enterolobium_contortisiliquum.pdf (Banco exclusivo de PDFs do projeto)',
      'Programa Arboretum (https://programaarboretum.eco.br)',
      'speciesLink (https://specieslink.net/search/)',
      'Jabot / JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
    ],
    plates: [
      {
        part: 'Semente (grade sobre papel milimetrado)',
        caption: 'Sementes em grade — Enterolobium contortisiliquum (PDF p. 5 / L.4823)',
        url: '/assets/reference/enterolobium_contortisiliquum/semente_grade.jpg',
        filePath: 'public/assets/reference/enterolobium_contortisiliquum/semente_grade.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_contortisiliquum/vision_semente_grade.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (lote em pilha)',
        caption: 'Sementes em lote — Enterolobium contortisiliquum (PDF p. 4 / L.4823)',
        url: '/assets/reference/enterolobium_contortisiliquum/semente_lote.jpg',
        filePath: 'public/assets/reference/enterolobium_contortisiliquum/semente_lote.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_contortisiliquum/vision_semente_lote.jpg',
        sendToVision: true,
      },
      {
        part: 'Frutos e sementes juntos',
        caption: 'Frutos lenhosos e sementes — Enterolobium contortisiliquum (PDF p. 1 / L.5034)',
        url: '/assets/reference/enterolobium_contortisiliquum/frutos_e_sementes.jpg',
        filePath: 'public/assets/reference/enterolobium_contortisiliquum/frutos_e_sementes.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto / Vagem em forma de orelha',
        caption: 'Frutos lenhosos curvos — Enterolobium contortisiliquum (PDF p. 6 / L.5034)',
        url: '/assets/reference/enterolobium_contortisiliquum/fruto.jpg',
        filePath: 'public/assets/reference/enterolobium_contortisiliquum/fruto.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto em papel milimetrado',
        caption: 'Frutos em escala — Enterolobium contortisiliquum (PDF p. 8 / L.5034)',
        url: '/assets/reference/enterolobium_contortisiliquum/fruto_escala.jpg',
        filePath: 'public/assets/reference/enterolobium_contortisiliquum/fruto_escala.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo e folhas bipinadas',
        caption: 'Ramo com folhas bipinadas e frutos — Enterolobium contortisiliquum (PDF p. 2)',
        url: '/assets/reference/enterolobium_contortisiliquum/ramo.jpg',
        filePath: 'public/assets/reference/enterolobium_contortisiliquum/ramo.jpg',
        sendToVision: false,
      },
    ],
  },
  {
    id: 'enterolobium-glaziovii',
    pdfFile: 'Enterolobium_glaziovii.pdf',
    additionalPdfFiles: ['Enterolobium_glaziovii_Amostras_L4341_L4760.pdf'],
    scientificName: 'Enterolobium glaziovii',
    popularName: 'Orelha-de-macaco / Orelha-de-mararo',
    family: 'Fabaceae',
    genus: 'Enterolobium',
    plantType: 'Árvore (Fabaceae)',
    origin:
      'Nativa e endêmica do Brasil (BA, ES, MG, RJ — Reflora / Flora e Funga do Brasil, JBRJ).',
    environment: 'Mata Atlântica — Floresta Ombrófila (Reflora / JBRJ).',
    reproduction: 'Por sementes',
    height: 'Não consta nos PDFs de referência',
    leaves:
      'Folhas bipinadas com pinas longas e folíolos muito numerosos, lineares, estreitos e paralelos (aspecto plumoso/delicado), inseridos em ramos acinzentados/pardos (documentados com fruto verde imaturo nas amostras L.4341 / L.4760).',
    flowers: 'Não consta nos PDFs de referência',
    flowering: 'Não consta nos PDFs de referência',
    fruits:
      'Fruto lenhoso espesso, recurvado/reniforme (em forma de orelha/rim fechado): verde-claro com manchas acastanhadas quando imaturo (preso ao ramo bipinado) e escuro (marrom-enegrecido a castanho-arroxeado) quando maduro/seco, com superfície externa fortemente tuberculada/verrucosa e profundamente rugosa (documentado em papel quadriculado e fundo escuro nas amostras L.4341 / L.4760).',
    seeds:
      'Oval-oblonga a estreito-elíptica ou levemente obovada, visivelmente menor e mais estreita que Enterolobium contortisiliquum (~0,9 a 1,2 cm em papel quadriculado — amostras L.4341, L.4760 e L.4866), de contorno regular e extremidades arredondadas (uma ocasionalmente levemente mais afilada); perfil túrgido/abaulado e espesso em proporção ao tamanho reduzido (nunca achatada como moeda); tegumento liso e fortemente lustroso/brilhante variando do caramelo/âmbar-alaranjado vivo (amostra L.4341) ao castanho-claro, marrom-amarelado, ocre, mel/dourado-amarronzado ou oliva-acinzentado (amostra L.4760 em grade e lote em fundo preto), frequentemente com linha/pleurograma ovalado nítido na face lateral.',
    bark: 'Não consta nos PDFs de referência',
    seedTable: {
      origin:
        'Nativa e endêmica do Brasil (BA, ES, MG, RJ — Reflora / Flora e Funga do Brasil, JBRJ).',
      environment: 'Mata Atlântica — Floresta Ombrófila (Reflora / JBRJ).',
      shapeContour:
        'Oval-oblongo a estreito-elíptico ou levemente obovado, contorno regular com extremidades arredondadas (uma ocasionalmente mais afilada — evidenciado nas amostras L.4341 e L.4760).',
      proportion:
        'Porte visivelmente menor e mais estreito que Enterolobium contortisiliquum (~0,9 a 1,2 cm, cerca de 1 quadrado grande no papel milimetrado azul — amostras L.4341 e L.4760).',
      thicknessAngle:
        'Túrgida/abaulada e espessa em proporção ao porte reduzido (pequeno grão ovalado/cilíndrico-comprimido, nunca achatada como moeda), uniforme em grade ou em pilha densa sobre fundo preto.',
      color:
        'Âmbar-alaranjado/caramelo-dourado vivo (amostra L.4341), castanho-claro, marrom-amarelado, ocre ou mel/dourado-amarronzado (ocasionalmente com centro acinzentado/oliva na amostra L.4760), com pleurograma ovalado nítido na face lateral.',
      glossTexture: 'Tegumento muito liso e fortemente lustroso/brilhante.',
      associatedStructures:
        'Fruto lenhoso recurvado/reniforme (verde imaturo com manchas pardas no ramo; marrom-arroxeado/escuro e fortemente tuberculado/rugoso quando seco em papel quadriculado) e folhas bipinadas plumosas com numerosos folíolos lineares (amostras L.4341 e L.4760).',
    },
    seedMorphologyGuide: `- Referências fotográficas oficiais (incluindo Registro Fotográfico de Amostras — Enterolobium glaziovii · Amostras L.4341 e L.4760): sementes em grade 4×4 sobre papel quadriculado azul (L.4341 em tom âmbar-alaranjado/caramelo vivo; L.4760 em tom ocre/castanho-claro/oliva), lote denso em fundo preto (L.4760) e registros complementares de fruto maduro, fruto verde imaturo e ramo foliar.
- Formato geral (vista frontal/plana): Oval-oblongo a estreito-elíptico ou levemente obovado, visivelmente menor e mais estreito que as sementes de Enterolobium contortisiliquum, com contorno regular e extremidades arredondadas (uma delas ocasionalmente levemente mais afilada).
- Escala e proporção (especialmente em papel milimetrado azul — L.4341 e L.4760): Porte visivelmente reduzido e estreito (aprox. 0,9 a 1,2 cm, ocupando cerca de 1 quadrado grande do papel milimetrado azul).
- Perfil/espessura: Túrgido/abaulado e espesso em proporção ao seu tamanho reduzido (pequeno grão ovalado/cilíndrico-comprimido, nunca achatado como moeda).
- Variação de ângulo, fundo e lote: De cima em grade exibe formato oval-alongado compacto; em pilha densa no fundo preto (L.4760) mantém aspecto de grãos pequenos, cheinhos, lustrosos e uniformes em tons mel/castanho-claro/oliva.
- Coloração e superfície: Tegumento muito liso e fortemente lustroso/brilhante, abrangendo desde tons vivos de caramelo/âmbar-alaranjado (L.4341) até castanho-claro, marrom-amarelado, ocre ou mel/dourado-amarronzado com centro mais acinzentado/esverdeado-oliva (L.4760 e L.4866), frequentemente com linha/pleurograma ovalado nítido na face lateral.`,
    otherPartsDifferentiation: `- Fruto / Vagem (L.4341 / L.4760 e PDF principal): Fruto lenhoso espesso, recurvado/reniforme (em forma de orelha/rim fechado): verde-claro com manchas pardas quando imaturo no ramo, tornando-se escuro (marrom-enegrecido a castanho-arroxeado) com superfície fortemente tuberculada/verrucosa e profundamente rugosa quando seco.
- Ramo e Folhas (L.4341 / L.4760): Folhas bipinadas com pinas longas e folíolos muito numerosos, lineares, estreitos e paralelos (aspecto plumoso/delicado), inseridos em ramos acinzentados/pardos.`,
    differentialDiagnosis:
      'Considerar as variações documentadas nas amostras L.4341 (sementes caramelo/âmbar-alaranjado vivo em papel quadriculado) e L.4760 (sementes ocre/castanho-claro/oliva em papel quadriculado e fundo preto), além da amostra L.4866. Diferencia-se diretamente de Enterolobium contortisiliquum pelo porte visivelmente menor e mais estreito (~1 quadrado grande no papel milimetrado azul, contra ~1,5 em E. contortisiliquum), pela coloração mais clara/âmbar-mel e superfície fortemente lustrosa das sementes com pleurograma ovalado nítido, além do fruto fortemente tuberculado/verrucoso e profundamente rugoso. Também contrastar claramente com sementes discoides achatadas (Paubrasilia echinata), sementes estreitas/alongadas castanho-escuras com rugas/estrias finas (Melanoxylon brauna) e sementes grandes/encorpadas com endocarpo alado (Schizolobium parahyba).',
    authorizedSources: [
      'Registro Fotográfico de Amostras — Enterolobium glaziovii (Enterolobium_glaziovii_Amostras_L4341_L4760.pdf — Amostras L.4341 e L.4760 · Base prioritária local)',
      'Enterolobium_glaziovii.pdf (Banco primário de PDFs do projeto)',
      'Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
      'speciesLink / ++speciesLink network (https://specieslink.net/search/)',
      'Reflora / Flora e Funga do Brasil (https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do)',
    ],
    plates: [
      {
        part: 'Semente (papel quadriculado · Amostra L.4341)',
        caption:
          'Sementes em papel quadriculado (variação âmbar/caramelo) — Enterolobium glaziovii (Amostra L.4341 · Registro p. 3)',
        url: '/assets/reference/enterolobium_glaziovii/catalogo_01_L4341_sementes_papel_quad.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/catalogo_01_L4341_sementes_papel_quad.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_glaziovii/vision_catalogo_L4341_sementes_quad.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (papel quadriculado · Amostra L.4760)',
        caption:
          'Sementes em papel quadriculado (tons castanho-claro/ocre/oliva) — Enterolobium glaziovii (Amostra L.4760 · Registro p. 4)',
        url: '/assets/reference/enterolobium_glaziovii/catalogo_02_L4760_sementes_papel_quad.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/catalogo_02_L4760_sementes_papel_quad.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_glaziovii/vision_catalogo_L4760_sementes_quad.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (lote em fundo preto · Amostra L.4760)',
        caption:
          'Lote de sementes em fundo preto — Enterolobium glaziovii (Amostra L.4760 · Registro p. 3)',
        url: '/assets/reference/enterolobium_glaziovii/catalogo_03_L4760_sementes_fundo_preto.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/catalogo_03_L4760_sementes_fundo_preto.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_glaziovii/vision_catalogo_L4760_sementes_preto.jpg',
        sendToVision: true,
      },
      {
        part: 'Fruto maduro seco em papel quadriculado (Amostras L.4341 / L.4760)',
        caption:
          'Fruto reniforme lenhoso e rugoso em papel quadriculado — Enterolobium glaziovii (Registro p. 2 · Amostras L.4341 / L.4760)',
        url: '/assets/reference/enterolobium_glaziovii/catalogo_04_fruto_seco_papel_quad.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/catalogo_04_fruto_seco_papel_quad.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo foliar bipinado com fruto verde imaturo (Amostras L.4341 / L.4760)',
        caption:
          'Ramo foliar bipinado plumoso com fruto imaturo em fundo escuro — Enterolobium glaziovii (Registro p. 1 · Amostras L.4341 / L.4760)',
        url: '/assets/reference/enterolobium_glaziovii/catalogo_05_ramo_foliar_fruto_imaturo.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/catalogo_05_ramo_foliar_fruto_imaturo.jpg',
        sendToVision: false,
      },
      {
        part: 'Detalhe de fruto verde imaturo e folhas bipinadas (Amostras L.4341 / L.4760)',
        caption:
          'Close-up de fruto imaturo recurvado no ramo foliar — Enterolobium glaziovii (Registro p. 2 · Amostras L.4341 / L.4760)',
        url: '/assets/reference/enterolobium_glaziovii/catalogo_06_fruto_imaturo_detalhe_ramo.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/catalogo_06_fruto_imaturo_detalhe_ramo.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (grade sobre papel milimetrado)',
        caption: 'Sementes em grade — Enterolobium glaziovii (PDF p. 6 / L.4866)',
        url: '/assets/reference/enterolobium_glaziovii/semente_grade.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/semente_grade.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_semente_grade.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (lote em pilha)',
        caption: 'Sementes em lote — Enterolobium glaziovii (PDF p. 5 / L.4866)',
        url: '/assets/reference/enterolobium_glaziovii/semente_lote.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/semente_lote.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_semente_lote.jpg',
        sendToVision: true,
      },
      {
        part: 'Frutos verrucosos e sementes em escala',
        caption: 'Frutos tuberculados e sementes — Enterolobium glaziovii (PDF p. 2 / DSC_6997.JPG)',
        url: '/assets/reference/enterolobium_glaziovii/fruto_e_sementes.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/fruto_e_sementes.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto e sementes com etiqueta',
        caption: 'Fruto reniforme verrucoso e sementes — Enterolobium glaziovii (PDF p. 1 / DSC_6991.JPG)',
        url: '/assets/reference/enterolobium_glaziovii/fruto_etiqueta.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/fruto_etiqueta.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo e folhas bipinadas em escala',
        caption: 'Ramo com folhas bipinadas plumosas e fruto — Enterolobium glaziovii (PDF p. 3 / DSC_2406.JPG)',
        url: '/assets/reference/enterolobium_glaziovii/ramo_escala.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/ramo_escala.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo e folhas bipinadas',
        caption: 'Ramo com folhas bipinadas em fundo escuro — Enterolobium glaziovii (PDF p. 4 / DSC_2409.JPG)',
        url: '/assets/reference/enterolobium_glaziovii/ramo.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/ramo.jpg',
        sendToVision: false,
      },
    ],
  },
  {
    id: 'schizolobium-parahyba',
    pdfFile: 'Schizolobium_parahyba.pdf',
    scientificName: 'Schizolobium parahyba',
    popularName: 'Guapuruvu / Ficheira',
    family: 'Fabaceae',
    genus: 'Schizolobium',
    plantType: 'Árvore (Fabaceae)',
    origin:
      'Nativa do Brasil, não endêmica (Nordeste, Sudeste e Sul: BA, ES, MG, RJ, SP, PR, SC, RS — Reflora / Flora e Funga do Brasil, JBRJ).',
    environment:
      'Mata Atlântica e Amazônia — Floresta Ombrófila Densa (Pluvial), Floresta Estacional Semidecidual e Decidual, Floresta de Terra Firme e Matas Ciliares (Reflora / JBRJ).',
    reproduction: 'Por sementes',
    height: 'Não consta nos PDFs de referência',
    leaves: 'Não consta nos PDFs de referência',
    flowers: 'Não consta nos PDFs de referência',
    flowering: 'Não consta nos PDFs de referência',
    fruits:
      'Fruto associado a endocarpo alado/estrutura dispersora alongada em forma de gota ou espátula (bege, cinza ou marrom-escuro craquelado), que envolve/acompanha a semente e não deve ser confundido com a semente propriamente dita.',
    seeds:
      'Oval-elíptica larga a obovado-arredondada, de grande porte, achatada a moderadamente comprimida mas firme e encorpada; coloração em tons de bege-amarelado, ocre-claro, marrom-acinzentado ou castanho-escuro, com superfície lisa a finamente fosca/acetinada; frequentemente associada a endocarpo alado/estrutura dispersora alongada em forma de gota/espátula (bege, cinza ou marrom-escuro craquelado), que não deve ser confundida com a semente.',
    bark: 'Não consta nos PDFs de referência',
    seedTable: {
      origin:
        'Nativa do Brasil, não endêmica (BA, ES, MG, RJ, SP, PR, SC, RS — Reflora / Flora e Funga do Brasil, JBRJ).',
      environment:
        'Mata Atlântica e Amazônia — Floresta Ombrófila Densa, Floresta Estacional Semidecidual/Decidual, Terra Firme e Matas Ciliares (Reflora / JBRJ).',
      shapeContour:
        'Oval-elíptico largo a obovado-arredondado, de contorno regular e grande porte.',
      proportion:
        'Semente de grande porte, ampla e bem maior que as demais sementes do banco principal (visivelmente mais larga e comprida que Paubrasilia echinata, Melanoxylon brauna e Enterolobium spp.).',
      thicknessAngle:
        'Achatada a moderadamente comprimida, porém firme e encorpada em vista frontal, lateral ou inclinada.',
      color: 'Bege-amarelado, ocre-claro, marrom-acinzentado ou castanho-escuro.',
      glossTexture: 'Superfície lisa a finamente fosca/acetinada.',
      associatedStructures:
        'Endocarpo alado / estrutura dispersora alongada em forma de gota ou espátula (bege, cinza ou marrom-escuro craquelado) — NÃO confundir essa estrutura alada com a semente.',
    },
    seedMorphologyGuide: `- Formato geral (vista frontal/plana): Oval-elíptico largo a obovado-arredondado, de grande porte e contorno contínuo.
- Perfil/espessura: Achatada a moderadamente comprimida, porém firme e encorpada (mais robusta que Paubrasilia echinata e menos túrgida/cilíndrica que Enterolobium spp.).
- Coloração e superfície: Tons de bege-amarelado, ocre-claro, marrom-acinzentado ou castanho-escuro, com superfície lisa a finamente fosca/acetinada.
- ATENÇÃO CRÍTICA (separação de estrutura dispersora): Frequentemente associada a endocarpo alado / estrutura dispersora alongada em forma de gota ou espátula (bege, cinza ou marrom-escuro craquelado), que NÃO deve ser confundida com a semente.`,
    otherPartsDifferentiation: `- Endocarpo alado / Estrutura dispersora: Lâmina alongada em forma de gota/espátula (bege, cinza ou marrom-escuro craquelado) — separar claramente da semente oval-elíptica larga.`,
    differentialDiagnosis:
      'Diferencia-se das demais espécies do banco principal pelo grande porte da semente oval-elíptica larga a obovado-arredondada, firme/encorpada e moderadamente comprimida, além da associação característica com o endocarpo alado em forma de gota/espátula. Não confundir com sementes muito menores e mais finas/discoides (Paubrasilia echinata), estreitas e alongadas com rugas/estrias (Melanoxylon brauna) ou ovoides pequenas/túrgidas (Enterolobium contortisiliquum / E. glaziovii).',
    authorizedSources: [
      'Banco principal do projeto SementIA (perfil morfológico de referência — aguardando pranchas PDF dedicadas)',
      'Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
      'speciesLink / ++speciesLink network (https://specieslink.net/search/)',
      'Reflora / Flora e Funga do Brasil (https://reflora.jbrj.gov.br)',
    ],
    plates: [],
  },
];



