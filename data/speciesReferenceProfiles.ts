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
  searchAliases?: string[];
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
    additionalPdfFiles: [
      'Paubrasilia_echinata_Amostras_L4463_L4336.pdf',
      'Paubrasilia_enchinata_pau_brasil.pdf',
    ],
    scientificName: 'Paubrasilia echinata',
    searchAliases: ['Paubrasilia enchinata'],
    popularName: 'Pau-brasil',
    family: 'Fabaceae',
    genus: 'Paubrasilia',
    plantType: 'Árvore (Fabaceae)',
    origin:
      'Nativa e endêmica do Brasil (Nordeste: AL, BA, PB, PE, RN, SE; Sudeste: ES, RJ — Reflora / Flora e Funga do Brasil, JBRJ).',
    environment:
      'Mata Atlântica — Floresta Estacional Semidecidual, Floresta Ombrófila (Pluvial) e Restinga (Reflora / JBRJ).',
    reproduction: 'Por sementes',
    height: '8 a 15 metros (podendo atingir até 20–30 m em floresta primária).',
    leaves:
      'Folhas compostas bipinadas com numerosos folíolos pequenos, oblongos/retangulares-arredondados e densamente alinhados em pares (documentadas em ramos frutificados nas amostras L.4463 e L.4336).',
    flowers:
      'Racemos eretos com flores aromáticas de 5 pétalas amarelas e uma pétala menor com mancha vermelho-alaranjada intensa no centro.',
    flowering: 'Setembro a novembro (frutificação de novembro a janeiro).',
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
    seedMorphologyGuide: `- Referências fotográficas oficiais (incluindo "Paubrasilia enchinata — pau-brasil.pdf" com 3 páginas em vista superior sobre folha A4 branca e o Catálogo de Imagens — Amostras L.4463 e L.4336): sementes registradas em vista superior sobre folha A4 branca/lisa (13 pranchas oficiais incluindo close-ups macro), em papel quadriculado azul (escala direta), em lotes sobre fundo preto, associadas a valvas abertas com acúleos e em registros complementares de campo.
- Formato geral (vista frontal/plana): Achatado a discretamente convexo, contorno oval-arredondado a suborbicular ou levemente cordiforme/assimétrico, mais largo na porção mediana/superior e com pequena projeção ou bico discreto em uma extremidade (ponto de inserção).
- Escala e proporção (papel quadriculado azul — L.4463 e L.4336): Sementes com cerca de 1,1 a 1,5 cm (aprox. 1,1 a 1,5 quadrado grande), largas e compactas.
- Perfil/espessura: Bastante achatado (lenticular/discoidal comprimido) em relação ao diâmetro, com bordas arredondadas e suaves.
- Variação de ângulo, fundo e lote: Em folha A4 branca/lisa (vista superior e macro — Paubrasilia enchinata — pau-brasil.pdf) destaca-se nitidamente o contorno oval-suborbicular/levemente assimétrico, o bico discreto na inserção do hilo, as bordas suaves e o tegumento marrom-escuro a enegrecido/arroxeado fosco a levemente acetinado com finas rugas/estrias; em papel quadriculado azul evidencia contorno discoide e escala; em fundo preto (lotes ou junto a valvas abertas com acúleos) mostra sobreposição de unidades achatadas com ampla variação tonal natural (castanho-claro/bege, alaranjado/ocre, marrom-avermelhado a castanho-escuro).
- Coloração e variação ressecada/escura: Varia de verde-claro (imatura em valvas recém-abertas), bege-acinzentado, castanho-claro, ocre/castanho-avermelhado ou castanho-esverdeado até versão RESSECADA com coloração bem mais escura (marrom-escuro, castanho-enegrecido ou pardo-acinzentado escuro), mantendo o perfil achatado/lenticular, contorno oval-suborbicular a levemente assimétrico, bordas suaves, bico discreto de inserção e superfície fosca a levemente acetinada (frequentemente com finas rugas de ressecamento).`,
    otherPartsDifferentiation: `- Fruto/Vagem e Valvas Abertas (L.4463 e L.4336): Vagem achatada alongada/oblonga com ponta afunilada, densamente coberta por acúleos/espículos (verde quando imatura; marrom/escura quando seca); ao abrir revela duas valvas de interior claro/esverdeado contendo sementes achatadas.
- Ramo/Folhas (L.4463 e L.4336): Folhas compostas bipinadas com numerosos folíolos pequenos, oblongos/retangulares-arredondados alinhados em pares, frequentemente fotografadas junto aos frutos com acúleos e sementes.
- Flor: Cacho de flores amarelas com mancha vermelha/vinho na pétala superior e botões ovoides esverdeados.
- Casca/Tronco e Indivíduo Arbóreo em Campo (L.4463 e L.4336): Tronco acinzentado/pardo com acúleos cônicos/verrucosos e hábito arbóreo em campo; corte revela tecido esverdeado/claro.`,
    differentialDiagnosis:
      'Considerar todo o espectro morfológico documentado em "Paubrasilia enchinata — pau-brasil.pdf" (vista superior sobre folha A4 branca), nas amostras L.4463 e L.4336 e nas demais pranchas de referência: desde sementes verdes imaturas em valvas abertas com acúleos e sementes maduras castanho-claras/alaranjadas/avermelhadas em papel quadriculado ou fundo preto até a variação ressecada e escura (marrom-escura/enegrecida com finas rugas sobre folha A4 branca), sempre mantendo o contorno oval-arredondado/suborbicular achatado e o bico de inserção. Não confundir com sementes alongadas e estreitas (Melanoxylon brauna), sementes reniformes estreitas com reentrância hilar lateral (Dalbergia nigra), sementes ovoides muito espessas e túrgidas com pleurograma (Enterolobium contortisiliquum / E. glaziovii) nem com sementes muito maiores/encorpadas com endocarpo alado (Schizolobium parahyba).',
    authorizedSources: [
      'Paubrasilia enchinata — pau-brasil.pdf (3 páginas · sementes em vista superior sobre fundo claro/A4 — Base prioritária local)',
      'Catálogo de Imagens — Amostras L.4463 e L.4336 (Paubrasilia_echinata_Amostras_L4463_L4336.pdf — Base prioritária local)',
      'Paubrasilia_echinata.pdf (Banco primário de PDFs do projeto)',
      'Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
      'speciesLink / ++speciesLink network (https://specieslink.net/search/)',
      'Reflora / Flora e Funga do Brasil (https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do)',
    ],
    plates: [
      {
        part: 'Semente (grade azul · sementes inteiras e cotilédones)',
        caption:
          'Sementes inteiras e cotilédones amarelados em papel quadriculado azul — Paubrasilia echinata (capa oficial)',
        url: '/assets/reference/paubrasilia_echinata/semente_grade.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/semente_grade.jpg',
        visionFilePath: 'public/assets/reference/paubrasilia_echinata/vision_semente_grade.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · folha A4 branca · pág. 1 / foto 2)',
        caption:
          'Sementes de pau-brasil em vista superior sobre folha A4 branca — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 1)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_02.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_02.jpg',
        visionFilePath: 'public/assets/reference/paubrasilia_echinata/vision_a4_enchinata_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (close-up superior · folha A4 branca · pág. 2 / foto 1)',
        caption:
          'Close-up superior de sementes em folha A4 branca evidenciando contorno oval-suborbicular e bico de inserção — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 2)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_05.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_05.jpg',
        visionFilePath: 'public/assets/reference/paubrasilia_echinata/vision_a4_enchinata_05.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (macro superior · folha A4 branca · pág. 3 / foto 4)',
        caption:
          'Detalhe macro em fundo claro/A4 destacando tegumento marrom-escuro fosco/finamente rugoso, bordas suaves e bico hilar — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 3)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_12.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_12.jpg',
        visionFilePath: 'public/assets/reference/paubrasilia_echinata/vision_a4_enchinata_12.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (alinhamento vertical · folha A4 branca · pág. 1 / foto 1)',
        caption:
          'Quatro sementes alinhadas em vista superior sobre folha A4 branca — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 1)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_01.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_01.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (vista superior ampla · folha A4 branca · pág. 1 / foto 3)',
        caption:
          'Sementes espaçadas em vista superior sobre folha A4 branca — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 1)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_03.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_03.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (vista superior · folha A4 branca · pág. 1 / foto 4)',
        caption:
          'Sementes distribuídas sobre folha A4 branca evidenciando silhueta achatada — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 1)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_04.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_04.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (arranjo 2×2 · folha A4 branca · pág. 2 / foto 2)',
        caption:
          'Quatro sementes em arranjo 2×2 sobre folha A4 branca — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 2)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_06.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_06.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (agrupamento central · folha A4 branca · pág. 2 / foto 3)',
        caption:
          'Sementes agrupadas ao centro em folha A4 branca — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 2)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_07.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_07.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (arranjo em arco · folha A4 branca · pág. 2 / foto 4)',
        caption:
          'Quatro sementes em arco sobre folha A4 branca — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 2)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_08.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_08.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (vista superior · folha A4 branca · pág. 3 / foto 1)',
        caption:
          'Sementes espalhadas sobre folha A4 branca — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 3)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_09.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_09.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (alinhamento horizontal · folha A4 branca · pág. 3 / foto 2)',
        caption:
          'Quatro sementes alinhadas horizontalmente sobre folha A4 branca — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 3)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_10.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_10.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (macro horizontal · fundo claro/A4 · pág. 3 / foto 3)',
        caption:
          'Detalhe macro em fundo claro/A4 mostrando estrias finas e contorno oval-suborbicular — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 3)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_11.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_11.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (macro superior · fundo claro/A4 · pág. 3 / foto 5)',
        caption:
          'Close-up superior em fundo claro/A4 evidenciando tegumento escuro fosco e ápice pontiagudo discreto — Paubrasilia echinata (Paubrasilia enchinata — pau-brasil.pdf · pág. 3)',
        url: '/assets/reference/paubrasilia_echinata/a4_enchinata_13.jpg',
        filePath: 'public/assets/reference/paubrasilia_echinata/a4_enchinata_13.jpg',
        sendToVision: false,
      },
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
    height: '15 a 25 metros.',
    leaves:
      'Folhas compostas com folíolos maiores, largos e ovais-lanceolados, bem mais amplos e espaçados que os folíolos minúsculos de Paubrasilia echinata.',
    flowers:
      'Panículas terminais amplas com flores amarelas vistosas e cálice ferrugíneo-aveludado.',
    flowering: 'Janeiro a abril (frutificação de maio a setembro).',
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
    height: '20 a 35 metros.',
    leaves:
      'Folhas bipinadas com folíolos muito estreitos, lineares/alongados e finos, formando ramificações delicadas.',
    flowers: 'Pequenas, brancas a esverdeadas, reunidas em capítulos globosos axilares.',
    flowering: 'Setembro a dezembro (frutificação de junho a setembro).',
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
    additionalPdfFiles: [
      'Enterolobium_glaziovii_Amostras_L4341_L4760.pdf',
      'Enterolobium_glaziovii_Orelha_de_macaco.pdf',
      'Orelha_de_macaco_Enterolobium_glaziovii.pdf',
    ],
    scientificName: 'Enterolobium glaziovii',
    searchAliases: ['Orelha de macaco'],
    popularName: 'Orelha-de-macaco / Orelha-de-mararo',
    family: 'Fabaceae',
    genus: 'Enterolobium',
    plantType: 'Árvore (Fabaceae)',
    origin:
      'Nativa e endêmica do Brasil (BA, ES, MG, RJ — Reflora / Flora e Funga do Brasil, JBRJ).',
    environment: 'Mata Atlântica — Floresta Ombrófila (Reflora / JBRJ).',
    reproduction: 'Por sementes',
    height: '15 a 30 metros.',
    leaves:
      'Folhas bipinadas com pinas longas e folíolos muito numerosos, lineares, estreitos e paralelos (aspecto plumoso/delicado), inseridos em ramos acinzentados/pardos (documentados com fruto verde imaturo nas amostras L.4341 / L.4760).',
    flowers:
      'Pequenas, esbranquiçadas a creme-esverdeadas, agrupadas em capítulos globosos pedunculados.',
    flowering: 'Outubro a janeiro (frutificação de junho a setembro).',
    fruits:
      'Fruto lenhoso espesso, recurvado/reniforme (em forma de orelha/rim fechado): verde-claro com manchas acastanhadas quando imaturo (preso ao ramo bipinado) e escuro (marrom-enegrecido a castanho-arroxeado) quando maduro/seco, com superfície externa fortemente tuberculada/verrucosa e profundamente rugosa (documentado em papel quadriculado e fundo escuro nas amostras L.4341 / L.4760).',
    seeds:
      'Oval-oblonga a estreito-elíptica ou levemente obovada, visivelmente menor e mais estreita que Enterolobium contortisiliquum (~0,9 a 1,2 cm em papel quadriculado — amostras L.4341, L.4760 e L.4866, além das fotos em fundo claro/A4 de "Enterolobium glaziovii — Orelha de macaco.pdf"), de contorno regular e extremidades arredondadas (uma ocasionalmente levemente mais afilada); perfil túrgido/abaulado e espesso em proporção ao tamanho reduzido (nunca achatada como moeda); tegumento liso e fortemente lustroso/brilhante variando do caramelo/âmbar-alaranjado vivo (amostra L.4341) ao castanho-amarelado, castanho-claro, ocre, mel/dourado-amarronzado, castanho-escuro ou oliva-acinzentado (amostra L.4760 e registros sobre folha branca), frequentemente com linha/pleurograma ovalado nítido na face lateral.',
    bark: 'Não consta nos PDFs de referência',
    seedTable: {
      origin:
        'Nativa e endêmica do Brasil (BA, ES, MG, RJ — Reflora / Flora e Funga do Brasil, JBRJ).',
      environment: 'Mata Atlântica — Floresta Ombrófila (Reflora / JBRJ).',
      shapeContour:
        'Oval-oblongo a elíptico ou levemente obovado de contorno contínuo (SEM cava profunda de rim), frequentemente com pequena projeção/saliência discreta em uma extremidade (hilo/base — evidenciado nas amostras L.4341, L.4760, nos registros A4 e em Orelha_de_macaco_Enterolobium_glaziovii.pdf).',
      proportion:
        'Porte visivelmente menor e mais estreito que Enterolobium contortisiliquum (~0,9 a 1,2 cm, cerca de 1 quadrado grande no papel milimetrado azul — amostras L.4341 e L.4760).',
      thicknessAngle:
        'Túrgida/abaulada e espessa em proporção ao porte reduzido (pequeno grão ovalado/cilíndrico-comprimido, nunca achatada como moeda), uniforme sobre folha branca/A4, em grade ou em pilha densa sobre fundo preto.',
      color:
        'Marrom-castanha/ferrugínea mais clara e quente (frequentemente com centro/face mais escuro delimitado pelo pleurograma ovalado e bordas mais claras), além de âmbar-alaranjado/caramelo-dourado vivo (amostra L.4341), castanho-amarelado, castanho-claro, ocre ou mel/dourado-amarronzado (ocasionalmente com centro acinzentado/oliva na amostra L.4760).',
      glossTexture:
        'Tegumento mais liso com brilho acetinado/moderado a fortemente lustroso/polido.',
      associatedStructures:
        'Fruto lenhoso recurvado/reniforme (verde imaturo com manchas pardas no ramo; marrom-arroxeado/escuro e fortemente tuberculado/rugoso quando seco em papel quadriculado) e folhas bipinadas plumosas com numerosos folíolos lineares (amostras L.4341 e L.4760).',
    },
    seedMorphologyGuide: `- Referências fotográficas oficiais (incluindo "Orelha_de_macaco_Enterolobium_glaziovii.pdf" com 10 fotos em folha branca/clara, os registros diretos A4 de sementes marrom-castanhas brilhantes com centro mais escuro/pleurograma, "Enterolobium glaziovii — Orelha de macaco.pdf" e o Registro Fotográfico de Amostras — Amostras L.4341 e L.4760): sementes pequenas, lisas, ovaladas a elípticas/oblongas de contorno contínuo (sem cava profunda de rim), frequentemente com pequena projeção/saliência discreta em uma extremidade, cor marrom-castanha/ferrugínea mais clara e quente com centro/face mais escuro e bordas mais claras em folha branca/A4, grade 4×4 sobre papel quadriculado azul (L.4341 em tom âmbar-alaranjado/caramelo vivo; L.4760 em tom ocre/castanho-claro/oliva), lote denso em fundo preto (L.4760) e registros complementares de fruto maduro, fruto verde imaturo e ramo foliar.
- Formato geral (vista frontal/plana): Oval-oblongo a elíptico ou levemente obovado de contorno contínuo (SEM cava profunda reniforme), frequentemente com pequena projeção/saliência discreta em uma extremidade; visivelmente menor e mais estreito que as sementes de Enterolobium contortisiliquum.
- Escala e proporção (especialmente em papel milimetrado azul — L.4341 e L.4760): Porte visivelmente reduzido e estreito (aprox. 0,9 a 1,2 cm, ocupando cerca de 1 quadrado grande do papel milimetrado azul).
- Perfil/espessura: Túrgido/abaulado e espesso em proporção ao seu tamanho reduzido (pequeno grão ovalado/cilíndrico-comprimido, nunca achatado como moeda).
- Variação de ângulo, fundo e lote: Sobre folha branca/A4 evidencia nitidamente a silhueta oval-oblonga/elíptica contínua com pequena ponta/saliência discreta em uma extremidade, o brilho acetinado/lustroso do tegumento marrom-castanho/ferrugíneo quente e o centro levemente mais escuro delimitado pelo pleurograma ovalado com bordas mais claras; de cima em grade exibe formato oval-alongado compacto; em pilha densa no fundo preto (L.4760) mantém aspecto de grãos pequenos, cheinhos, lustrosos e uniformes.
- Coloração e superfície: Tegumento mais liso com brilho acetinado/moderado a fortemente lustroso, abrangendo marrom-castanho/ferrugíneo quente com centro mais escuro e bordas mais claras (Orelha_de_macaco_Enterolobium_glaziovii.pdf e registros sobre folha branca A4), caramelo/âmbar-alaranjado vivo (L.4341), castanho-amarelado, castanho-claro, ocre, mel/dourado-amarronzado ou castanho-escuro com centro acinzentado/oliva (L.4760, L.4866 e pranchas A4).`,
    otherPartsDifferentiation: `- Fruto / Vagem (L.4341 / L.4760 e PDF principal): Fruto lenhoso espesso, recurvado/reniforme (em forma de orelha/rim fechado): verde-claro com manchas pardas quando imaturo no ramo, tornando-se escuro (marrom-enegrecido a castanho-arroxeado) com superfície fortemente tuberculada/verrucosa e profundamente rugosa quando seco.
- Ramo e Folhas (L.4341 / L.4760): Folhas bipinadas com pinas longas e folíolos muito numerosos, lineares, estreitos e paralelos (aspecto plumoso/delicado), inseridos em ramos acinzentados/pardos.`,
    differentialDiagnosis:
      'Considerar as variações documentadas em "Orelha_de_macaco_Enterolobium_glaziovii.pdf" (10 fotos em folha branca), nos registros diretos A4 (sementes pequenas, lisas, ovaladas/elípticas, marrom-castanhas/ferrugíneas quentes com centro mais escuro/pleurograma e bordas mais claras), em "Enterolobium glaziovii — Orelha de macaco.pdf", nas amostras L.4341 (caramelo/âmbar-alaranjado vivo em papel quadriculado) e L.4760 (ocre/castanho-claro/oliva em papel quadriculado e fundo preto), além da amostra L.4866. Diferencia-se nitidamente de Dalbergia nigra por ser ovalada a elíptica/oblonga de contorno contínuo (SEM cava profunda de rim), mais abaulada, de cor marrom-castanha/ferrugínea mais clara e quente (com centro mais escuro e bordas mais claras) e superfície mais lisa com brilho acetinado/moderado a forte (contra sementes achatadas reniformes marrom-escuras a quase pretas/arroxeadas e mais foscas/onduladas de D. nigra). Diferencia-se diretamente de Enterolobium contortisiliquum pelo porte visivelmente menor e mais estreito (~1 quadrado grande no papel milimetrado azul, contra ~1,5 em E. contortisiliquum), pela coloração castanho-ferrugínea/âmbar-mel lustrosa com pleurograma ovalado nítido e pelo fruto fortemente tuberculado/verrucoso. Contrastar também com sementes discoides achatadas (Paubrasilia echinata), sementes grandes profundamente sulcadas/enrugadas (Macrolobium latifolium), sementes estreitas/alongadas castanho-escuras estriadas (Melanoxylon brauna) e sementes grandes com endocarpo alado (Schizolobium parahyba).',
    authorizedSources: [
      'Orelha_de_macaco_Enterolobium_glaziovii.pdf (3 páginas · 10 fotos oficiais de sementes ovaladas/elípticas marrom-castanhas/ferrugíneas com centro mais escuro e brilho acetinado sobre folha branca — Base prioritária local)',
      'Registros fotográficos diretos de Enterolobium glaziovii (4 fotos sobre folha branca A4 — sementes pequenas marrom-castanhas brilhantes com centro mais escuro/pleurograma · Base oficial sementIA)',
      'Enterolobium glaziovii — Orelha de macaco.pdf (1 página · 4 fotos de sementes em vista superior sobre fundo claro/folha branca — Base prioritária local)',
      'Registro Fotográfico de Amostras — Enterolobium glaziovii (Enterolobium_glaziovii_Amostras_L4341_L4760.pdf — Amostras L.4341 e L.4760 · Base prioritária local)',
      'Enterolobium_glaziovii.pdf (Banco primário de PDFs do projeto)',
      'Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
      'speciesLink / ++speciesLink network (https://specieslink.net/search/)',
      'Reflora / Flora e Funga do Brasil (https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do)',
    ],
    plates: [
      {
        part: 'Semente (papel quadriculado azul · Amostra L.4341)',
        caption:
          'Sementes em papel quadriculado azul milimetrado (variação âmbar/caramelo) — Enterolobium glaziovii (capa oficial · Amostra L.4341)',
        url: '/assets/reference/enterolobium_glaziovii/catalogo_01_L4341_sementes_papel_quad.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/catalogo_01_L4341_sementes_papel_quad.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_glaziovii/vision_catalogo_L4341_sementes_quad.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (marrom-castanha brilhante com pleurograma · folha branca A4 · foto 1)',
        caption:
          'Sementes pequenas, lisas, ovaladas/elípticas, marrom-castanhas brilhantes com centro levemente mais escuro/pleurograma sobre folha branca — Enterolobium glaziovii (registro oficial 1)',
        url: '/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_01.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_01.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_glaziovii/vision_a4_castanho_brilhante_01.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (marrom-castanha brilhante com pleurograma · folha branca A4 · foto 2)',
        caption:
          'Grupo de sementes pequenas lisas, ovaladas/elípticas marrom-castanhas brilhantes com centro mais escuro/pleurograma sobre folha branca — Enterolobium glaziovii (registro oficial 2)',
        url: '/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_02.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_02.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_glaziovii/vision_a4_castanho_brilhante_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (marrom-castanha brilhante espaçadas · folha branca A4 · foto 3)',
        caption:
          'Sementes pequenas ovaladas/elípticas marrom-castanhas brilhantes com pleurograma central escuro espaçadas sobre folha branca — Enterolobium glaziovii (registro oficial 3)',
        url: '/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_03.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_03.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_glaziovii/vision_a4_castanho_brilhante_03.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (close-up marrom-castanha brilhante com pleurograma · folha branca A4 · foto 4)',
        caption:
          'Close-up superior de sementes pequenas lisas ovaladas/elípticas marrom-castanhas brilhantes destacando brilho e pleurograma escuro central — Enterolobium glaziovii (registro oficial 4)',
        url: '/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_04.jpg',
        filePath:
          'public/assets/reference/enterolobium_glaziovii/a4_castanho_brilhante_04.jpg',
        visionFilePath:
          'public/assets/reference/enterolobium_glaziovii/vision_a4_castanho_brilhante_04.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · folha branca · foto 1)',
        caption:
          'Sementes ovaladas/elípticas marrom-castanhas/ferrugíneas com centro mais escuro, bordas claras e pequena ponta discreta sobre folha branca — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 1)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_01.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_01.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_01.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · folha branca · foto 2)',
        caption:
          'Sementes ovaladas/elípticas marrom-castanhas espaçadas sobre folha branca evidenciando contorno contínuo e brilho acetinado — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 2)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_02.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_02.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · folha branca · foto 3)',
        caption:
          'Sementes ovaladas/elípticas marrom-castanhas com pleurograma central escuro sob iluminação suave em folha branca — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 3)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_03.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_03.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_03.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · folha branca · foto 4)',
        caption:
          'Sementes ovaladas/elípticas castanho-ferrugíneas de brilho acetinado sobre folha branca — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 4)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_04.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_04.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_04.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · agrupamento central · foto 5)',
        caption:
          'Grupo de sementes ovaladas/elípticas marrom-castanhas com pequena saliência discreta em uma extremidade — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 5)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_05.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_05.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_05.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · folha branca · foto 6)',
        caption:
          'Sementes dispersas marrom-castanhas brilhantes de contorno contínuo sobre folha branca — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 6)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_06.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_06.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_06.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · folha branca · foto 7)',
        caption:
          'Conjunto compacto de sementes ovaladas marrom-castanhas sobre folha branca — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 7)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_07.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_07.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_07.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · vista oblíqua com sombra · foto 8)',
        caption:
          'Vista oblíqua com iluminação direcional e sombra destacando volume abaulado e brilho acetinado — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 8)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_08.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_08.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_08.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · vista oblíqua · foto 9)',
        caption:
          'Sementes ovaladas marrom-castanhas sob luz lateral destacando brilho e bordas mais claras — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 9)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_09.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_09.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_09.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Orelha-de-macaco · vista superior com sombra · foto 10)',
        caption:
          'Sementes ovaladas/elípticas marrom-castanhas quentes sobre folha branca com leve sombra — Enterolobium glaziovii (Orelha_de_macaco_Enterolobium_glaziovii.pdf · foto 10)',
        url: '/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_10.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/pdf_orelha_macaco_10.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_pdf_orelha_macaco_10.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (close-up superior · folha branca/A4 · foto 3)',
        caption:
          'Close-up superior de sementes castanho-amareladas/escuras lustrosas com pleurograma ovalado sobre folha branca — Enterolobium glaziovii (Enterolobium glaziovii — Orelha de macaco.pdf · foto 3)',
        url: '/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_03.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_03.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_a4_orelha_macaco_03.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · folha branca/A4 · foto 2)',
        caption:
          'Grupo de sementes em vista superior sobre folha A4 branca evidenciando porte compacto e tons caramelo/castanho — Enterolobium glaziovii (Enterolobium glaziovii — Orelha de macaco.pdf · foto 2)',
        url: '/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_02.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_02.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_a4_orelha_macaco_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · folha branca/A4 · foto 1)',
        caption:
          'Sementes castanho-amareladas a escuras espaçadas sobre folha branca — Enterolobium glaziovii (Enterolobium glaziovii — Orelha de macaco.pdf · foto 1)',
        url: '/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_01.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_01.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_a4_orelha_macaco_01.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior vertical · folha branca/A4 · foto 4)',
        caption:
          'Sementes distribuídas sobre folha branca em vista superior vertical — Enterolobium glaziovii (Enterolobium glaziovii — Orelha de macaco.pdf · foto 4)',
        url: '/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_04.jpg',
        filePath: 'public/assets/reference/enterolobium_glaziovii/a4_orelha_macaco_04.jpg',
        visionFilePath: 'public/assets/reference/enterolobium_glaziovii/vision_a4_orelha_macaco_04.jpg',
        sendToVision: false,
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
    height: '20 a 35 metros.',
    leaves: 'Não consta nos PDFs de referência',
    flowers:
      'Grandes, amarelo-ouro brilhante, dispostas em longos racemos terminais vistosos (ocorrem com a copa sem folhas).',
    flowering: 'Agosto a novembro (frutificação de dezembro a março).',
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
  {
    id: 'macrolobium-latifolium',
    pdfFile: 'Macrolobium_latifolium.pdf',
    additionalPdfFiles: ['Macrolobrum_talifolium_Oleo_de_comerenba.pdf'],
    scientificName: 'Macrolobium latifolium',
    searchAliases: [
      'Macrolobrum talifolium',
      'Óleo de comerenbá',
      'oleo de comerenba',
      'óleo-comumbá',
      'oleo-comumba',
      'comumbá',
      'comumba',
    ],
    popularName: 'Óleo-comumbá / Comumbá / Óleo de comerenbá',
    family: 'Fabaceae',
    genus: 'Macrolobium',
    plantType: 'Árvore (Fabaceae · subfamília Detarioideae)',
    origin:
      'Nativa e endêmica do Brasil (Programa Arboretum / Flora e Funga do Brasil — Reflora / JBRJ).',
    environment:
      'Mata Atlântica — Floresta Ombrófila Densa, Floresta Estacional Semidecidual e Restinga (Programa Arboretum / Reflora).',
    reproduction: 'Por sementes',
    height: '5 a 25 metros (média de 10 a 20 m na Mata Atlântica / Hileia Baiana).',
    leaves:
      'Compostas paripinadas unijugadas (apenas 1 par de folíolos opostos grandes, elípticos a obovados, assimétricos na base, coriáceos e verde-escuros brilhantes).',
    flowers:
      'Racemos axilares ou terminais curtos; flores com 1 pétala branca a creme-esverdeada e 3 estames longos e exsertos de coloração avermelhada a rosada.',
    flowering: 'Principalmente de novembro a março (frutificação de março a julho).',
    fruits:
      'Vagens/legumes alongados e achatados, com extremidades levemente arredondadas ou assimétricas e curvatura discreta, de coloração amarelada, ocre ou amarelo-esverdeada/acastanhada nas partes secas e abertas, com valvas e cavidades internas para as sementes.',
    seeds:
      'Sementes grandes e achatadas (comprimidas lateralmente), com contorno variando entre orbicular (arredondado), ovalado e sub-reniforme/oblongo; tegumento (casca) de textura coriácea a sublenhosa, fortemente rugosa, sulcada e enrugada de forma irregular por toda a superfície, apresentando bordas ligeiramente espessadas e lisas (sem pleurograma); coloração marrom-escura a castanho-avermelhada opaca, expondo interior/cotilédones amarelo-intensos a amarelo-vivos quando partidas ao meio.',
    bark: 'Tronco acinzentado a pardo-escuro (Mata Atlântica / Hileia Baiana — Flora e Funga do Brasil / Reflora).',
    seedTable: {
      origin:
        'Nativa e endêmica do Brasil (Reflora / Flora e Funga do Brasil — JBRJ / Programa Arboretum).',
      environment:
        'Mata Atlântica (Floresta Ombrófila Densa, Floresta Estacional Semidecidual e Restinga).',
      shapeContour:
        'Sementes achatadas (comprimidas lateralmente), com contorno variando entre orbicular (arredondado), ovalado e sub-reniforme/oblongo no mesmo lote, apresentando bordas contínuas ligeiramente espessadas e lisas; quando partida ao meio, exibe cotilédones/interior de coloração amarelo-intensa a amarelo-viva.',
      proportion:
        'Semente grande e larga (~2,0 a 3,5 cm de comprimento por ~1,8 a 3,0 cm de largura), significativamente maior e mais achatada que Paubrasilia echinata.',
      thicknessAngle:
        'Fortemente achatada (comprimida lateralmente / laminar-discoide), com espessura reduzida em vista lateral/de perfil e bordas ligeiramente espessadas e lisas em vista superior (plano zenital).',
      color:
        'Marrom-escura a castanho-avermelhada opaca na casca externa (variando conforme iluminação e fundo), com interior/cotilédones amarelo-intensos a amarelo-vivos quando expostos.',
      glossTexture:
        'Tegumento (casca) de textura coriácea a sublenhosa, opaca, fortemente rugosa, sulcada e enrugada de forma irregular por toda a superfície, com bordas ligeiramente espessadas e lisas; sem pleurograma.',
      associatedStructures:
        'Frutos/vagens alongados e achatados, com extremidades levemente arredondadas ou assimétricas e curvatura discreta, de coloração amarelada, ocre ou amarelo-esverdeada/acastanhada nas partes secas e abertas, exibindo valvas e cavidades internas onde ficam alojadas as sementes; folhas compostas paripinadas unijugadas (1 par de folíolos grandes e coriáceos).',
    },
    seedMorphologyGuide: `- Referências fotográficas padrão (Fabaceae · subfamília Detarioideae, incluindo "Macrolobrum talifolium — Óleo de comerenbá.pdf" com 3 fotos em vista superior sobre fundo branco/claro): pranchas em alta resolução com três sementes isoladas sobre fundo branco liso em vista superior (plano zenital), evidenciando o relevo rugoso/enrugado do tegumento e a variação de contorno entre indivíduos do mesmo lote, além do Registro Fotográfico de Sementes e Frutos (Lote 4149 / Matriz 03-058 / 03-171) em malha quadriculada azul, fundo preto/escuro com sementes partidas ao meio e frutos/valvas abertas.
- Formato e contorno (vista superior / plano zenital): Sementes achatadas (comprimidas lateralmente), com contorno variando entre orbicular (arredondado), ovalado e sub-reniforme/oblongo no mesmo lote; quando partida ao meio, expõe cotilédones circulares/ovais de coloração amarelo-intensa a amarelo-viva.
- Tegumento (casca) — TRAÇO DIAGNÓSTICO PRINCIPAL: Textura coriácea a sublenhosa, fortemente rugosa, sulcada e enrugada de forma irregular por toda a superfície (sulcos e nervuras profundas/reticuladas), apresentando bordas ligeiramente espessadas e lisas; ausência total de pleurograma.
- Escala e proporção: Semente grande e larga (~2,0 a 3,5 cm de comprimento por ~1,8 a 3,0 cm de largura), ocupando ~2 a 3,5 quadrados grandes na malha azul — significativamente maior e mais achatada que Paubrasilia echinata.
- Coloração: Marrom-escura a castanho-avermelhada opaca na casca externa (evidenciada tanto sobre fundo branco liso quanto em malha azul e fundo preto), com interior/cotilédones amarelo-intensos a amarelo-vivos quando expostos.`,
    otherPartsDifferentiation: `- Fruto / Vagem e Valvas: Vagens/legumes alongados e achatados, com extremidades levemente arredondadas ou assimétricas e curvatura discreta, de coloração amarelada, ocre ou amarelo-esverdeada/acastanhada nas partes secas e abertas, exibindo valvas e cavidades internas onde ficam alojadas as sementes.
- Ramo e Folhas: Folhas compostas paripinadas unijugadas (apenas 1 par de folíolos opostos grandes, elípticos a obovados, assimétricos na base, coriáceos e verde-escuros brilhantes).
- Flores: Racemos axilares ou terminais curtos; flores com 1 pétala branca a creme-esverdeada e 3 estames longos e exsertos de coloração avermelhada a rosada.`,
    differentialDiagnosis:
      'Avaliar ponto a ponto contorno (orbicular, ovalado ou sub-reniforme/oblongo), achatamento (compressão lateral com bordas ligeiramente espessadas e lisas), coloração (marrom-escura a castanho-avermelhada opaca) e, principalmente, o padrão de rugosidade coriácea a sublenhosa fortemente sulcada e enrugada de forma irregular por toda a superfície (sem pleurograma). Diferencia-se claramente de Paubrasilia echinata (menor ~1,1–1,5 cm, superfície quase lisa ou apenas com finas rugas superficiais de ressecamento e pequeno bico de inserção), de Schizolobium parahyba (mais espessa/encorpada e lisa, sem rugosidade profunda irregular e associada a endocarpo alado), de Melanoxylon brauna (mais estreita/alongada e acetinada) e de Enterolobium spp. (muito menores, espessas/túrgidas e lisas/lustrosas com pleurograma).',
    authorizedSources: [
      'Macrolobrum talifolium — Óleo de comerenbá.pdf (1 página · 3 fotos de sementes escuras rugosas/enrugadas em vista superior sobre fundo branco/claro — Base prioritária local)',
      'Pranchas Zenitais de Referência Padrão — Macrolobium latifolium (Fabaceae · Detarioideae · Fundo branco liso)',
      'Registro Fotográfico de Sementes e Frutos — Macrolobium latifolium (Macrolobium_latifolium.pdf — Lote 4149 / Matriz 03-058 · Base prioritária local)',
      'Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
      'speciesLink / ++speciesLink network (https://specieslink.net/search/)',
      'Reflora / Flora e Funga do Brasil (https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do)',
    ],
    plates: [
      {
        part: 'Semente (vista frontal e lateral/perfil · malha azul)',
        caption:
          'Sementes em malha quadriculada azul (vistas frontal e de perfil evidenciando rugas radiais e espessura laminar) — Macrolobium latifolium (Registro p. 1)',
        url: '/assets/reference/macrolobium_latifolium/01_sementes_grade_perfil.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/01_sementes_grade_perfil.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_01_sementes_grade_perfil.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · fundo branco/claro · foto 2)',
        caption:
          'Três sementes escuras fortemente rugosas/enrugadas sobre fundo branco — Macrolobium latifolium (Macrolobrum talifolium — Óleo de comerenbá.pdf · foto 2)',
        url: '/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_02.jpg',
        filePath: 'public/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_02.jpg',
        visionFilePath: 'public/assets/reference/macrolobium_latifolium/vision_a4_oleo_comerenba_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · fundo branco/claro · foto 3)',
        caption:
          'Close-up superior de sementes rugosas com bordas lisas espessadas sobre fundo branco — Macrolobium latifolium (Macrolobrum talifolium — Óleo de comerenbá.pdf · foto 3)',
        url: '/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_03.jpg',
        filePath: 'public/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_03.jpg',
        visionFilePath: 'public/assets/reference/macrolobium_latifolium/vision_a4_oleo_comerenba_03.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · fundo branco/claro · foto 1)',
        caption:
          'Três sementes isoladas (contornos orbicular, ovalado e sub-reniforme) sobre fundo branco — Macrolobium latifolium (Macrolobrum talifolium — Óleo de comerenbá.pdf · foto 1)',
        url: '/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_01.jpg',
        filePath: 'public/assets/reference/macrolobium_latifolium/a4_oleo_comerenba_01.jpg',
        visionFilePath: 'public/assets/reference/macrolobium_latifolium/vision_a4_oleo_comerenba_01.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (referência zenital · fundo branco liso · exemplar 1)',
        caption:
          'Três sementes em plano zenital sobre fundo branco liso (contornos orbicular, ovalado e sub-reniforme/oblongo, tegumento fortemente sulcado com bordas ligeiramente espessadas e lisas) — Macrolobium latifolium',
        url: '/assets/reference/macrolobium_latifolium/zenital_fundo_branco_01.jpg',
        filePath: 'public/assets/reference/macrolobium_latifolium/zenital_fundo_branco_01.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_zenital_fundo_branco_01.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (referência zenital · fundo branco liso · detalhe de relevo e cor)',
        caption:
          'Três sementes em vista superior sobre fundo branco evidenciando coloração marrom-escura a castanho-avermelhada opaca, rugosidade irregular profunda e bordas lisas — Macrolobium latifolium',
        url: '/assets/reference/macrolobium_latifolium/zenital_fundo_branco_02.jpg',
        filePath: 'public/assets/reference/macrolobium_latifolium/zenital_fundo_branco_02.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_zenital_fundo_branco_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (referência zenital · fundo branco liso · variação de contorno)',
        caption:
          'Três sementes isoladas em vista superior sobre fundo branco (variação orbicular, ovalada e sub-reniforme/oblonga do mesmo lote) — Macrolobium latifolium',
        url: '/assets/reference/macrolobium_latifolium/zenital_fundo_branco_03.jpg',
        filePath: 'public/assets/reference/macrolobium_latifolium/zenital_fundo_branco_03.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_zenital_fundo_branco_03.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (referência zenital · fundo branco liso · close-up de sulcos)',
        caption:
          'Close-up zenital de três sementes sobre fundo branco destacando textura coriácea a sublenhosa fortemente enrugada/sulcada e bordas ligeiramente espessadas e lisas — Macrolobium latifolium',
        url: '/assets/reference/macrolobium_latifolium/zenital_fundo_branco_04.jpg',
        filePath: 'public/assets/reference/macrolobium_latifolium/zenital_fundo_branco_04.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_zenital_fundo_branco_04.jpg',
        sendToVision: true,
      },
      {
        part: 'Sementes e frutos/valvas abertas (fundo preto)',
        caption:
          'Sementes e frutos/vagens fechados e abertos com cavidades internas em fundo preto — Macrolobium latifolium (Registro p. 1)',
        url: '/assets/reference/macrolobium_latifolium/02_sementes_frutos_valvas_fundo_preto.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/02_sementes_frutos_valvas_fundo_preto.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_02_sementes_frutos_valvas_fundo_preto.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (lote com etiqueta L.4149 e cotilédone amarelo · fundo preto)',
        caption:
          'Lote de sementes com etiqueta L.4149 (Matriz 03-058) e semente partida revelando cotilédone amarelo em fundo preto — Macrolobium latifolium (Registro p. 2)',
        url: '/assets/reference/macrolobium_latifolium/11_lote_sementes_etiqueta_L4149_fundo_preto.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/11_lote_sementes_etiqueta_L4149_fundo_preto.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_11_lote_sementes_etiqueta_L4149_fundo_preto.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente partida ao meio (cotilédones amarelo-vivos · malha azul)',
        caption:
          'Semente partida ao meio expondo cotilédones amarelo-vivos e sementes íntegras em malha quadriculada azul — Macrolobium latifolium (Registro p. 3)',
        url: '/assets/reference/macrolobium_latifolium/19_semente_partida_cotiledones_amarelos_grade.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/19_semente_partida_cotiledones_amarelos_grade.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_19_semente_partida_cotiledones_amarelos_grade.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (grade 2×4 em malha quadriculada azul)',
        caption:
          'Sementes em grade 2×4 sobre malha quadriculada azul (escala e variação de contorno) — Macrolobium latifolium (Registro p. 2)',
        url: '/assets/reference/macrolobium_latifolium/12_sementes_grade_2x4.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/12_sementes_grade_2x4.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_12_sementes_grade_2x4.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (close-up escuro em fundo branco / A4)',
        caption:
          'Detalhe de sementes castanho-escuras com rugas e sulcos radiais pronunciados em fundo claro/branco (A4) — Macrolobium latifolium (Registro p. 4)',
        url: '/assets/reference/macrolobium_latifolium/21_sementes_escuras_fundo_branco_detalhe.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/21_sementes_escuras_fundo_branco_detalhe.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_21_sementes_escuras_fundo_branco_detalhe.jpg',
        sendToVision: true,
      },
      {
        part: 'Fruto / Vagem e valvas abertas (malha azul)',
        caption:
          'Frutos/vagens alongados achatados e valva aberta de coloração amarelada/ocre em malha quadriculada azul — Macrolobium latifolium (Registro p. 1)',
        url: '/assets/reference/macrolobium_latifolium/06_frutos_valvas_abertas_grade.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/06_frutos_valvas_abertas_grade.jpg',
        visionFilePath:
          'public/assets/reference/macrolobium_latifolium/vision_06_frutos_valvas_abertas_grade.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (5 unidades em malha azul · vista A)',
        caption:
          'Sementes dispostas em malha quadriculada azul sobre fundo escuro (vista A) — Macrolobium latifolium (Registro p. 1)',
        url: '/assets/reference/macrolobium_latifolium/03_sementes_grade_azul_5un_a.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/03_sementes_grade_azul_5un_a.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (5 unidades em malha azul · vista B)',
        caption:
          'Sementes dispostas em malha quadriculada azul sobre fundo escuro (vista B) — Macrolobium latifolium (Registro p. 1)',
        url: '/assets/reference/macrolobium_latifolium/04_sementes_grade_azul_5un_b.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/04_sementes_grade_azul_5un_b.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto / Vagem inteiro (malha azul)',
        caption:
          'Fruto/vagem alongado e achatado amarelado/ocráceo em malha quadriculada azul — Macrolobium latifolium (Registro p. 1)',
        url: '/assets/reference/macrolobium_latifolium/05_fruto_vagem_grade_azul_a.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/05_fruto_vagem_grade_azul_a.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto / Vagem (vista diagonal · malha azul)',
        caption:
          'Fruto/vagem em vista diagonal sobre malha quadriculada azul — Macrolobium latifolium (Registro p. 2)',
        url: '/assets/reference/macrolobium_latifolium/07_fruto_vagem_diagonal_grade.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/07_fruto_vagem_diagonal_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto / Vagem (vista oblíqua · malha azul)',
        caption:
          'Fruto/vagem em vista oblíqua evidenciando espessura achatada em malha quadriculada azul — Macrolobium latifolium (Registro p. 2)',
        url: '/assets/reference/macrolobium_latifolium/08_fruto_vagem_obliquo_grade.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/08_fruto_vagem_obliquo_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto / Vagem (vista lateral horizontal · malha azul)',
        caption:
          'Fruto/vagem em posição horizontal sobre malha quadriculada azul — Macrolobium latifolium (Registro p. 2)',
        url: '/assets/reference/macrolobium_latifolium/09_fruto_vagem_horizontal_grade.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/09_fruto_vagem_horizontal_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Fruto, semente e valva aberta (malha azul)',
        caption:
          'Fruto inteiro, semente isolada e valva aberta sobre malha quadriculada azul — Macrolobium latifolium (Registro p. 2)',
        url: '/assets/reference/macrolobium_latifolium/10_fruto_semente_valva_grade.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/10_fruto_semente_valva_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (aglomerado em malha azul)',
        caption:
          'Conjunto de sementes sobrepostas em malha quadriculada azul — Macrolobium latifolium (Registro p. 2)',
        url: '/assets/reference/macrolobium_latifolium/13_sementes_aglomerado_grade.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/13_sementes_aglomerado_grade.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (grade 2×3 em malha azul)',
        caption:
          'Sementes em grade 2×3 sobre malha quadriculada azul — Macrolobium latifolium (Registro p. 2)',
        url: '/assets/reference/macrolobium_latifolium/14_sementes_grade_2x3.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/14_sementes_grade_2x3.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (lote L.4149 com cotilédones · fundo preto)',
        caption:
          'Lote de sementes L.4149 com cotilédones amarelos expostos em fundo preto (vista A) — Macrolobium latifolium (Registro p. 3)',
        url: '/assets/reference/macrolobium_latifolium/15_lote_etiqueta_L4149_cotiledones_a.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/15_lote_etiqueta_L4149_cotiledones_a.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente e cotilédones amarelos (macro · fundo preto A)',
        caption:
          'Close-up de sementes rugosas e cotilédones amarelo-intensos em fundo preto (vista A) — Macrolobium latifolium (Registro p. 3)',
        url: '/assets/reference/macrolobium_latifolium/16_sementes_cotiledones_amarelos_macro_a.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/16_sementes_cotiledones_amarelos_macro_a.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente e cotilédones amarelos (macro · fundo preto B)',
        caption:
          'Close-up de sementes rugosas e metades de cotilédone amarelo-vivo lado a lado em fundo preto (vista B) — Macrolobium latifolium (Registro p. 3)',
        url: '/assets/reference/macrolobium_latifolium/17_sementes_cotiledones_amarelos_macro_b.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/17_sementes_cotiledones_amarelos_macro_b.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (lote L.4149 com cotilédones · fundo preto B)',
        caption:
          'Lote de sementes L.4149 com etiqueta e cotilédones amarelos ao centro em fundo preto (vista B) — Macrolobium latifolium (Registro p. 3)',
        url: '/assets/reference/macrolobium_latifolium/18_lote_etiqueta_L4149_cotiledones_b.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/18_lote_etiqueta_L4149_cotiledones_b.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (grade com etiqueta 03-171 · malha azul)',
        caption:
          'Sementes em malha quadriculada azul com etiqueta de matriz 03-171 — Macrolobium latifolium (Registro p. 3)',
        url: '/assets/reference/macrolobium_latifolium/20_sementes_grade_etiqueta_03_171.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/20_sementes_grade_etiqueta_03_171.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (fundo claro/branco A4 · variação de contorno A)',
        caption:
          'Três sementes (contornos orbicular, ovalado e levemente reniforme/curvo) em fundo claro/branco (A4 · foto A) — Macrolobium latifolium (Registro p. 4)',
        url: '/assets/reference/macrolobium_latifolium/22_sementes_escuras_fundo_branco_a.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/22_sementes_escuras_fundo_branco_a.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (fundo claro/branco A4 · variação de contorno B)',
        caption:
          'Sementes castanho-escuras com rugosidade radial em fundo claro/branco (A4 · foto B) — Macrolobium latifolium (Registro p. 4)',
        url: '/assets/reference/macrolobium_latifolium/23_sementes_escuras_fundo_branco_b.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/23_sementes_escuras_fundo_branco_b.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (fundo claro/branco A4 · variação de contorno C)',
        caption:
          'Sementes castanho-escuras em fundo claro/branco (A4 · foto C) — Macrolobium latifolium (Registro p. 4)',
        url: '/assets/reference/macrolobium_latifolium/24_sementes_escuras_fundo_branco_c.jpg',
        filePath:
          'public/assets/reference/macrolobium_latifolium/24_sementes_escuras_fundo_branco_c.jpg',
        sendToVision: false,
      },
    ],
  },
  {
    id: 'dalbergia-nigra',
    pdfFile: 'Dalbergia_nigra.pdf',
    additionalPdfFiles: [
      'Dalbergia_nigra_jacaranda_da_bahia.pdf',
      'Jacaranda_da_bahia_Dalbergia_nigra.pdf',
    ],
    scientificName: 'Dalbergia nigra',
    searchAliases: ['jacarandá da bahia', 'jacaranda da bahia'],
    popularName: 'Jacarandá-da-Bahia',
    family: 'Fabaceae',
    genus: 'Dalbergia',
    plantType: 'Árvore (Fabaceae)',
    origin:
      'Nativa e endêmica do Brasil, com ocorrência na Mata Atlântica (incluindo o Sul da Bahia / Hileia Baiana) (Programa Arboretum / Flora e Funga do Brasil — Reflora / JBRJ).',
    environment:
      'Mata Atlântica — Floresta Ombrófila Densa e Floresta Estacional Semidecidual (Programa Arboretum / Reflora).',
    reproduction: 'Por sementes',
    height:
      '15 a 25 metros (podendo variar conforme o ambiente e estágio sucessional na Mata Atlântica / Hileia Baiana).',
    leaves:
      'Compostas com folíolos oblongos a elípticos, dispostos ao longo da raque e ramos jovens, de consistência cartácea a coriácea e coloração verde-clara a verde-escura.',
    flowers:
      'Pequenas, de coloração branca a creme-esbranquiçada, agrupadas em inflorescências ramificadas ao longo dos ramos.',
    flowering:
      'Principalmente entre outubro e janeiro (com frutificação concentrada entre junho e setembro).',
    fruits:
      'Alongados, estreitos e achatados, de extremidades afiladas a arredondadas e coloração castanho-clara, acinzentada ou castanho-escura/avermelhada quando maduros/secos.',
    seeds:
      'Pequenas, achatadas, reniformes a oblongo-elípticas, de cor castanho-escura, marrom-avermelhada ou pardo-escura, com tegumento liso a levemente estriado/rugoso e sem pleurograma.',
    bark: 'Tronco acinzentado a pardo-escuro fissurado (Mata Atlântica / Hileia Baiana — Flora e Funga do Brasil / Reflora).',
    seedTable: {
      origin:
        'Nativa e endêmica do Brasil (Reflora / Flora e Funga do Brasil — JBRJ / Programa Arboretum).',
      environment:
        'Mata Atlântica (Floresta Ombrófila Densa e Floresta Estacional Semidecidual).',
      shapeContour:
        'Achatado e nitidamente reniforme (formato de rim/meia-lua/gancho com curvatura côncava pronunciada de um lado na região do hilo e lado oposto convexo), extremidades arredondadas e contorno curvo característico.',
      proportion:
        'Semente pequena e estreita/alongada em comparação às sementes grandes/discóides ou globosas de outras Fabaceae do catálogo, exibindo dimensões compactas na grade milimetrada/quadriculada e sobre folha branca.',
      thicknessAngle:
        'Achatada e comprimida lateralmente, com espessura reduzida e perfil fino quando observada de lado ou em grupo.',
      color:
        'Marrom-escura a quase preta/arroxeada-escura (com reflexos marrom-avermelhados escuros sob luz), podendo variar a pardo-acinzentada escura conforme iluminação e fundo (malha azul, fundo escuro ou folha branca).',
      glossTexture:
        'Superfície mais fosca a levemente rugosa/ondulada ou finamente estriada (menos lisa/vitrificada que Enterolobium), fina a moderadamente rígida e SEM pleurograma.',
      associatedStructures:
        'Frutos/vagens alongados, estreitos e achatados (samaróides/legumes indeiscentes), de coloração castanho-clara, acinzentada ou castanho-escura/avermelhada; ramos com folhas compostas de numerosos folíolos oblongos a elípticos e flores pequenas brancas/creme.',
    },
    seedMorphologyGuide: `- Referências fotográficas oficiais ("Jacaranda_da_bahia_Dalbergia_nigra.pdf" com 10 fotos de sementes achatadas nitidamente reniformes sobre folha branca, "Dalbergia nigra — jacarandá da bahia.pdf" com 4 fotos sobre folha branca, Dalbergia_nigra.pdf e pranchas em fundo branco/claro): sementes pequenas, achatadas e nitidamente reniformes (formato de rim/meia-lua/gancho com cava côncava pronunciada de um lado e dorso convexo do outro), de cor marrom-escura a quase preta/arroxeada-escura (com reflexos marrom-avermelhados escuros sob luz), superfície mais fosca a levemente rugosa/ondulada e sem pleurograma, além de grades milimetradas sobre papel quadriculado azul (grades 5×5, 6×5, 5×6 e 4×4), lotes densos sobre fundo preto, frutos/vagens alongados achatados, ramos com flores pequenas brancas/creme e ramos frutíferos com folhas compostas.
- Formato e contorno: Achatado e nitidamente reniforme (formato de rim/meia-lua/gancho com cava côncava bem marcada na região do hilo e lado oposto convexo), extremidades arredondadas e contorno curvo inconfundível.
- Escala e proporção: Semente pequena e estreita/alongada em comparação às sementes grandes/discóides ou globosas de outras Fabaceae do catálogo, exibindo dimensões compactas na grade milimetrada/quadriculada azul e sobre fundo branco/claro.
- Perfil/espessura: Achatada e comprimida lateralmente, com espessura reduzida e perfil fino quando observada de lado ou em grupo.
- Coloração e superfície: Marrom-escura a quase preta/arroxeada-escura (com reflexos marrom-avermelhados escuros sob luz), podendo variar a pardo-acinzentada escura conforme iluminação e fundo; superfície mais fosca a levemente rugosa/ondulada ou finamente estriada, sem pleurograma.`,
    otherPartsDifferentiation: `- Frutos / Vagens (samaróides): Alongados, estreitos e achatados (legumes indeiscentes/samaróides), de extremidades afiladas a arredondadas e coloração castanho-clara, acinzentada ou castanho-escura/avermelhada quando maduros/secos (ou amarelados/esverdeados quando imaturos no ramo).
- Ramos e Folhas: Compostas com numerosos folíolos oblongos a elípticos, dispostos ao longo da raque e ramos jovens, de consistência cartácea a coriácea e coloração verde-clara a verde-escura.
- Flores: Pequenas, de coloração branca a creme-esbranquiçada, agrupadas em inflorescências ramificadas ao longo dos ramos com folhas jovens.`,
    differentialDiagnosis:
      'Diferencia-se nitidamente de Enterolobium glaziovii por ser achatada e fortemente reniforme (formato de rim/meia-lua com cava côncava pronunciada de um lado e dorso convexo do outro), de cor marrom-escura a quase preta/arroxeada-escura (com reflexos marrom-avermelhados escuros sob luz) e superfície mais fosca a levemente rugosa/ondulada SEM pleurograma (enquanto E. glaziovii é ovalada a elíptica/oblonga de contorno contínuo sem cava de rim, mais abaulada, marrom-castanha/ferrugínea mais clara e quente com centro escuro e bordas claras e textura mais lisa com brilho acetinado/moderado). Diferencia-se também claramente de Macrolobium latifolium (muito maior ~2,0–3,5 cm, orbicular/ovalada e com tegumento coriáceo profundamente sulcado/enrugado), de Paubrasilia echinata (lenticular/suborbicular mais larga com pequeno bico de inserção e vagens com acúleos), de Enterolobium contortisiliquum (túrgida/bojuda com pleurograma ovalado), de Schizolobium parahyba (semente grande/encorpada associada a endocarpo alado em gota) e de Melanoxylon brauna (mais encorpada/alongada, oblongo-clavada acetinada com invólucro papiráceo alado).',
    authorizedSources: [
      'Jacaranda_da_bahia_Dalbergia_nigra.pdf (3 páginas · 10 fotos oficiais de sementes achatadas nitidamente reniformes marrom-escuras a quase pretas/arroxeadas sobre folha branca — Base prioritária local)',
      'Dalbergia nigra — jacarandá da bahia.pdf (1 página · 4 fotos de sementes escuras reniformes/curvadas em vista superior sobre fundo claro/folha branca — Base prioritária local)',
      'Dalbergia_nigra.pdf (Registro fotográfico oficial de flores, ramos/folhas, frutos/vagens e sementes — Base prioritária local)',
      'Pranchas Zenitais de Sementes em Fundo Branco/Claro — Dalbergia nigra (Jacarandá-da-Bahia · Base prioritária local)',
      'Programa Arboretum / Jabot JBRJ (https://arbo.jbrj.gov.br/v2/consulta.php#RESULTADO)',
      'speciesLink / ++speciesLink network (https://specieslink.net/search/)',
      'Reflora / Flora e Funga do Brasil (https://reflora.jbrj.gov.br/reflora/PrincipalUC/PrincipalUC.do)',
    ],
    plates: [
      {
        part: 'Semente (grade 5×5 sobre papel quadriculado azul)',
        caption:
          'Sementes pequenas, achatadas e reniformes em grade 5×5 sobre malha quadriculada azul — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/01_sementes_grade_5x5_azul_a.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/01_sementes_grade_5x5_azul_a.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_01_sementes_grade_5x5_azul_a.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · agrupamento em folha branca · foto 1)',
        caption:
          'Sementes achatadas e nitidamente reniformes (formato de rim/meia-lua com cava côncava marcada), marrom-escuras a quase pretas/arroxeadas com superfície fosca/ondulada sobre folha branca — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 1)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_01.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_01.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_01.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · vista aberta em folha branca · foto 2)',
        caption:
          'Sementes pequenas reniformes escuras espaçadas sobre folha branca evidenciando curvatura côncava em gancho/rim — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 2)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_02.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_02.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · grupo denso em folha branca · foto 3)',
        caption:
          'Agrupamento de sementes achatadas reniformes marrom-escuras a quase pretas com reflexos marrom-avermelhados escuros sobre folha branca — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 3)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_03.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_03.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_03.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · unidades isoladas · foto 4)',
        caption:
          'Sementes isoladas achatadas reniformes marrom-escuras/arroxeadas sobre folha branca destacando cava côncava do hilo — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 4)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_04.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_04.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_04.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · folha branca · foto 5)',
        caption:
          'Conjunto de sementes achatadas reniformes marrom-escuras a quase pretas com contorno em rim sobre folha branca — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 5)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_05.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_05.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_05.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · folha branca · foto 6)',
        caption:
          'Sementes achatadas reniformes distribuídas sobre folha branca evidenciando formato de meia-lua/rim — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 6)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_06.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_06.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_06.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · folha branca · foto 7)',
        caption:
          'Sementes reniformes escuras com reflexos marrom-avermelhados sob luz em folha branca — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 7)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_07.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_07.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_07.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · close-up em folha branca · foto 8)',
        caption:
          'Close-up superior de sementes reniformes marrom-escuras a arroxeadas com superfície fosca/levemente ondulada sobre folha branca — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 8)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_08.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_08.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_08.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · folha branca · foto 9)',
        caption:
          'Sementes pequenas reniformes em vista superior sobre folha branca — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 9)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_09.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_09.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_09.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (PDF oficial Jacarandá-da-bahia · unidades espaçadas · foto 10)',
        caption:
          'Sementes achatadas reniformes isoladas marrom-escuras/arroxeadas sobre folha branca — Dalbergia nigra (Jacaranda_da_bahia_Dalbergia_nigra.pdf · foto 10)',
        url: '/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_10.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/pdf_jacaranda_bahia_10.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_pdf_jacaranda_bahia_10.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (vista superior · folha branca/A4 · foto 1)',
        caption:
          'Sementes escuras reniformes/curvadas com reentrância hilar nítida sobre folha branca — Dalbergia nigra (Dalbergia nigra — jacarandá da bahia.pdf · foto 1)',
        url: '/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_01.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_01.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_a4_jacaranda_bahia_01.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · folha branca/A4 · foto 2)',
        caption:
          'Sementes escuras reniformes/curvadas espaçadas sobre fundo claro/folha branca — Dalbergia nigra (Dalbergia nigra — jacarandá da bahia.pdf · foto 2)',
        url: '/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_02.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_02.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_a4_jacaranda_bahia_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior ampla · folha branca/A4 · foto 3)',
        caption:
          'Sementes pequenas reniformes em vista superior aberta sobre folha branca — Dalbergia nigra (Dalbergia nigra — jacarandá da bahia.pdf · foto 3)',
        url: '/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_03.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_03.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_a4_jacaranda_bahia_03.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (agrupamento central · folha branca/A4 · foto 4)',
        caption:
          'Grupo de sementes castanho-escuras/avermelhadas reniformes sobre folha A4 branca — Dalbergia nigra (Dalbergia nigra — jacarandá da bahia.pdf · foto 4)',
        url: '/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_04.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/a4_jacaranda_bahia_04.jpg',
        visionFilePath: 'public/assets/reference/dalbergia_nigra/vision_a4_jacaranda_bahia_04.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (vista superior · fundo branco/claro · arranjo 1)',
        caption:
          'Sementes pequenas, achatadas e reniformes/curvas de cor castanho-escura a marrom-avermelhada sobre fundo branco/claro (arranjo 1) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/fundo_branco_01.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/fundo_branco_01.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_fundo_branco_01.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · fundo branco/claro · arranjo 2)',
        caption:
          'Sementes pequenas, achatadas e reniformes/curvas com superfície lisa a levemente estriada/acetinada e sem pleurograma sobre fundo branco/claro (arranjo 2) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/fundo_branco_02.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/fundo_branco_02.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_fundo_branco_02.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · fundo branco/claro · arranjo 3)',
        caption:
          'Sementes achatadas reniformes castanho-escuras a marrom-avermelhadas evidenciando reentrância hilar sobre fundo branco/claro (arranjo 3) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/fundo_branco_03.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/fundo_branco_03.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_fundo_branco_03.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · fundo branco/claro · arranjo 4)',
        caption:
          'Grupo de sementes pequenas, achatadas e reniformes/curvas de tegumento liso a acetinado sobre fundo branco/claro (arranjo 4) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/fundo_branco_04.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/fundo_branco_04.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_fundo_branco_04.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (vista superior · fundo branco/claro · arranjo 5)',
        caption:
          'Conjunto agrupado de sementes pequenas, achatadas e reniformes/curvas castanho-escuras a marrom-avermelhadas sobre fundo branco/claro (arranjo 5) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/fundo_branco_05.jpg',
        filePath: 'public/assets/reference/dalbergia_nigra/fundo_branco_05.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_fundo_branco_05.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (lote em pilha sobre fundo preto)',
        caption:
          'Lote denso de sementes pequenas, achatadas e reniformes sobre fundo preto — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/02_sementes_lote_fundo_preto_a.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/02_sementes_lote_fundo_preto_a.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_02_sementes_lote_fundo_preto_a.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (grade 6×5 sobre papel quadriculado azul)',
        caption:
          'Sementes em grade 6×5 sobre malha quadriculada azul evidenciando escala compacta e contorno reniforme — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/03_sementes_grade_6x5_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/03_sementes_grade_6x5_azul.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_03_sementes_grade_6x5_azul.jpg',
        sendToVision: true,
      },
      {
        part: 'Frutos/vagens achatados e sementes (papel quadriculado azul)',
        caption:
          'Frutos/vagens alongados achatados (samaróides) ao lado de sementes pequenas reniformes em malha azul — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/04_frutos_e_sementes_grade_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/04_frutos_e_sementes_grade_azul.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_04_frutos_e_sementes_grade_azul.jpg',
        sendToVision: true,
      },
      {
        part: 'Frutos/vagens e lote de sementes (fundo preto)',
        caption:
          'Conjunto de frutos/vagens alongados achatados e sementes reniformes sobre fundo preto — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/05_frutos_e_sementes_fundo_preto.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/05_frutos_e_sementes_fundo_preto.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_05_frutos_e_sementes_fundo_preto.jpg',
        sendToVision: true,
      },
      {
        part: 'Frutos/vagens samaróides (grade 18 unidades · malha azul)',
        caption:
          'Frutos/vagens alongados, estreitos e achatados em grade sobre malha quadriculada azul — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/06_frutos_vagens_grade_18un_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/06_frutos_vagens_grade_18un_azul.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_06_frutos_vagens_grade_18un_azul.jpg',
        sendToVision: true,
      },
      {
        part: 'Flores brancas/creme e ramo com folhas compostas',
        caption:
          'Inflorescências com flores pequenas brancas/creme em ramo jovem com folhas compostas — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/07_flores_brancas_ramo_folhas.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/07_flores_brancas_ramo_folhas.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_07_flores_brancas_ramo_folhas.jpg',
        sendToVision: true,
      },
      {
        part: 'Ramo foliar com folíolos oblongos/elípticos e frutos maduros',
        caption:
          'Ramo com folhas compostas de folíolos oblongos a elípticos e frutos alongados achatados em fundo escuro — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/08_ramo_foliar_frutos_maduros_fundo_preto.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/08_ramo_foliar_frutos_maduros_fundo_preto.jpg',
        visionFilePath:
          'public/assets/reference/dalbergia_nigra/vision_08_ramo_foliar_frutos_maduros_fundo_preto.jpg',
        sendToVision: true,
      },
      {
        part: 'Semente (grade vertical 5×6 · malha azul)',
        caption:
          'Sementes em grade vertical 5×6 sobre malha quadriculada azul — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/09_sementes_grade_5x6_vertical_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/09_sementes_grade_5x6_vertical_azul.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (grade 5×5 · lote B · malha azul)',
        caption:
          'Sementes achatadas reniformes em grade 5×5 sobre malha quadriculada azul (lote B) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/10_sementes_grade_5x5_azul_b.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/10_sementes_grade_5x5_azul_b.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (grade vertical 4×4 · variação pardo-acinzentada/escura)',
        caption:
          'Sementes em grade vertical 4×4 evidenciando variação de tonalidade castanho-escura a pardo-acinzentada — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/11_sementes_grade_4x4_vertical_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/11_sementes_grade_4x4_vertical_azul.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (grade horizontal 4×4 · malha azul)',
        caption:
          'Sementes em grade horizontal 4×4 sobre malha quadriculada azul — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/12_sementes_grade_4x4_horizontal_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/12_sementes_grade_4x4_horizontal_azul.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (grade 5×5 · lote C · malha azul)',
        caption:
          'Sementes achatadas e reniformes em grade 5×5 sobre malha quadriculada azul (lote C) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/13_sementes_grade_5x5_azul_c.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/13_sementes_grade_5x5_azul_c.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (lote em fundo preto · vista B)',
        caption:
          'Close-up de lote de sementes achatadas e reniformes sobre fundo preto (vista B) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/14_sementes_lote_fundo_preto_b.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/14_sementes_lote_fundo_preto_b.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (grade vertical 5×5 · malha azul)',
        caption:
          'Sementes em grade vertical 5×5 sobre malha quadriculada azul — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/15_sementes_grade_5x5_vertical_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/15_sementes_grade_5x5_vertical_azul.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo florido com folhas compostas (fundo preto)',
        caption:
          'Ramo com inflorescências de flores pequenas brancas/creme e folhas compostas sobre fundo preto — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/16_ramo_florido_fundo_preto.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/16_ramo_florido_fundo_preto.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo florido com folhas compostas (fundo azul)',
        caption:
          'Ramo com flores pequenas esbranquiçadas/creme e folíolos oblongos/elípticos sobre fundo azul — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/17_ramo_florido_fundo_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/17_ramo_florido_fundo_azul.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo foliar com frutos jovens (fundo preto)',
        caption:
          'Ramo com folhas compostas de numerosos folíolos oblongos/elípticos e frutos achatados imaturos em fundo preto — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/18_ramo_foliar_foliolos_frutos_imaturos_preto.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/18_ramo_foliar_foliolos_frutos_imaturos_preto.jpg',
        sendToVision: false,
      },
      {
        part: 'Ramo frutífero com folhas compostas (malha azul)',
        caption:
          'Ramo com folhas compostas e frutos/vagens alongados achatados sobre malha quadriculada azul — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/19_ramo_foliar_frutos_grade_azul.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/19_ramo_foliar_frutos_grade_azul.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (lote em fundo preto · vista C)',
        caption:
          'Lote de sementes castanho-escuras e achatadas sobre fundo preto (vista C) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/20_sementes_lote_fundo_preto_c.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/20_sementes_lote_fundo_preto_c.jpg',
        sendToVision: false,
      },
      {
        part: 'Semente (lote em fundo preto · variação marrom-avermelhada)',
        caption:
          'Lote de sementes marrom-avermelhadas, achatadas e reniformes sobre fundo preto (vista D) — Dalbergia nigra',
        url: '/assets/reference/dalbergia_nigra/21_sementes_lote_fundo_preto_d.jpg',
        filePath:
          'public/assets/reference/dalbergia_nigra/21_sementes_lote_fundo_preto_d.jpg',
        sendToVision: false,
      },
    ],
  },
];




