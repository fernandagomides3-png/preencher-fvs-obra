/**
 * Dados de referência: obra piloto e serviços/critérios conforme os documentos
 * FVS.09E V02 e FVS.13 V02. Os textos de metodologia e tolerância são reproduzidos
 * sem alteração de valores. NÃO editar tolerâncias aqui sem validação técnica.
 */

export const OBRA_PILOTO = {
  codigo: "OBRA-PILOTO",
  nome: "Obra Piloto",
  torre: "Torre 1",
  pavimentos: 10,
  apartamentosPorPavimento: 3,
};

export type CriterioSeed = {
  ordem: number;
  nome: string;
  tipo: string;
  metodologia: string;
  tolerancia: string;
  toleranciaMaxMm?: number;
  toleranciaComparavel?: boolean;
  requerMedicao?: boolean;
  notaValidacao?: string;
};

export type ServicoSeed = {
  codigo: string;
  descricao: string;
  sinonimos: string;
  criterios: CriterioSeed[];
};

const NAO_ESPECIFICADA = "Não especificada no documento.";

export const SERVICOS: ServicoSeed[] = [
  {
    codigo: "FVS.09E V02",
    descricao: "Revestimento de parede em cerâmica, porcelanatos ou similares",
    sinonimos:
      "revestimento, revestimento de parede, cerâmica, ceramica, porcelanato, azulejo, assentamento de cerâmica, FVS 09E, FVS.09E",
    criterios: [
      {
        ordem: 1,
        nome: "Condições para início de serviço",
        tipo: "Condições de início",
        metodologia:
          "- Revestimento base (reboco/emboço) concluído com cura mínima de 14 dias antes do início da aplicação do revestimento cerâmico.\n" +
          "- Instalações elétricas, hidráulicas e de gás devidamente executadas e finalizadas.\n" +
          "- Verificar se a superfície da base está limpa, isenta de poeira, óleo, resíduos soltos ou quaisquer partículas que comprometam a aderência.",
        tolerancia: NAO_ESPECIFICADA,
      },
      {
        ordem: 2,
        nome: "Lote",
        tipo: "Verificações",
        metodologia:
          "Verificar, antes e durante a execução, se todos os revestimentos aplicados em um mesmo ambiente pertencem ao mesmo lote de fabricação, garantindo uniformidade de tonalidade e características.",
        tolerancia: NAO_ESPECIFICADA,
      },
      {
        ordem: 3,
        nome: "Argamassa colante",
        tipo: "Verificações",
        metodologia: "Verificar o tempo de utilização da argamassa, conforme recomendações do fabricante.",
        tolerancia: NAO_ESPECIFICADA,
      },
      {
        ordem: 4,
        nome: "Alinhamento e Paginação",
        tipo: "Verificações",
        metodologia: "Verificar visualmente o alinhamento e a paginação do revestimento, conforme projeto.",
        tolerancia: "3 mm a cada 2 m.",
        toleranciaMaxMm: 3,
        toleranciaComparavel: true,
        requerMedicao: true,
      },
      {
        ordem: 5,
        nome: "Cobertura do Tardoz (Aderência)",
        tipo: "Verificações",
        metodologia:
          "Verificar a aplicação do sistema de dupla camada de argamassa colante para peças cerâmicas com área igual ou superior a 900 cm², assegurando, durante a execução, que a argamassa seja aplicada simultaneamente no tardoz da peça e na base (emboço), garantindo a cobertura adequada.",
        tolerancia: "1 mm a cada 2 m.",
        toleranciaMaxMm: 1,
        // Valor mantido conforme o documento; comparação automática bloqueada até validação técnica.
        toleranciaComparavel: false,
        notaValidacao:
          "Tolerância mantida conforme o documento de referência. A aplicação prática deste parâmetro ao critério de cobertura do tardoz requer validação técnica do administrador; o sistema não compara medições automaticamente para este critério.",
      },
      {
        ordem: 6,
        nome: "Junta de Assentamento",
        tipo: "Verificações",
        metodologia:
          "Realizar inspeção visual ao término da instalação do revestimento e antes da aplicação do rejunte, verificando a uniformidade das juntas, o alinhamento e o acabamento dos cantos das peças.",
        tolerancia: "1 mm a cada 2 m.",
        toleranciaMaxMm: 1,
        toleranciaComparavel: true,
        requerMedicao: true,
      },
      {
        ordem: 7,
        nome: "Planeza",
        tipo: "Verificações",
        metodologia:
          "Verificar a planicidade do revestimento utilizando régua de alumínio de 2 m, admitindo-se irregularidades de até 3 mm.",
        tolerancia: "3 mm para régua de 2 m.",
        toleranciaMaxMm: 3,
        toleranciaComparavel: true,
        requerMedicao: true,
      },
      {
        ordem: 8,
        nome: "Desnível",
        tipo: "Verificações",
        metodologia: "Verificar o desnível (ressalto) entre peças, respeitando a tolerância máxima de 1 mm.",
        tolerancia: "1 mm.",
        toleranciaMaxMm: 1,
        toleranciaComparavel: true,
        requerMedicao: true,
      },
      {
        ordem: 9,
        nome: "Teste de percussão",
        tipo: "Verificações",
        metodologia:
          "Verificar, após 72 horas da conclusão do assentamento, a presença de som cavo nas placas cerâmicas por meio de percussão leve com instrumento que não provoque danos ou riscos ao revestimento. As peças devem apresentar som uniforme, indicando adequada aderência ao substrato.",
        tolerancia: NAO_ESPECIFICADA,
      },
      {
        ordem: 10,
        nome: "Acabamento",
        tipo: "Condições de início",
        metodologia: "Verificar a ausência de trincas, fissuras e manchas.",
        tolerancia: NAO_ESPECIFICADA,
        notaValidacao: "Tipo 'Condições de início' conforme classificação apresentada no documento.",
      },
      {
        ordem: 11,
        nome: "Separação dos resíduos, Limpeza e Terminalidade",
        tipo: "Verificações",
        metodologia:
          "Verificar a conclusão total dos trabalhos, a organização, a separação dos resíduos, a limpeza do local e a limpeza dos equipamentos e das ferramentas.",
        tolerancia: NAO_ESPECIFICADA,
      },
    ],
  },
  {
    codigo: "FVS.13 V02",
    descricao: "Instalação de bancadas",
    sinonimos: "bancada, bancadas, instalação de bancada, pia, tampo, FVS 13, FVS.13",
    criterios: [
      {
        ordem: 1,
        nome: "Condições para início de serviço",
        tipo: "Condições de início",
        metodologia: "- Revestimento de parede deve estar concluído.\n- Instalações hidráulicas concluídas.",
        tolerancia: NAO_ESPECIFICADA,
      },
      {
        ordem: 2,
        nome: "Dimensões",
        tipo: "Verificações",
        metodologia: "Verificar com trena se as dimensões estão conforme detalhamento de projeto.",
        tolerancia: NAO_ESPECIFICADA,
        requerMedicao: true,
      },
      {
        ordem: 3,
        nome: "Nivelamento, alinhamento e fixação do conjunto",
        tipo: "Verificações",
        metodologia:
          "Verificar o nivelamento da bancada com nível de bolha e checar a fixação dos parafusos do suporte na parede.",
        tolerancia: "Mais ou menos 5 mm (± 5 mm).",
        toleranciaMaxMm: 5,
        toleranciaComparavel: true,
        requerMedicao: true,
      },
      {
        ordem: 4,
        nome: "Aspecto final da bancada",
        tipo: "Verificações",
        metodologia: "Verificar a limpeza das juntas, aplicação da massa plástica ou silicone nas juntas.",
        tolerancia: NAO_ESPECIFICADA,
      },
      {
        ordem: 5,
        nome: "Separação dos resíduos, Limpeza e Terminalidade",
        tipo: "Verificações",
        metodologia:
          "Verificar a conclusão total dos trabalhos, a organização, a separação dos resíduos, limpeza do local e limpeza dos equipamentos e das ferramentas.",
        tolerancia: NAO_ESPECIFICADA,
      },
    ],
  },
];
