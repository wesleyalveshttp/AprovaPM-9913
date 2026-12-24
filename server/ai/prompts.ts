export interface StudentContext {
  fullName: string;
  knowledgeLevel: 'basico' | 'intermediario' | 'avancado';
  dailyGoalMinutes: number;
  prioritySubjectName: string;
  aiTutorTone: 'paciente_didatico' | 'direto_objetivo' | 'socratico';
  subjectName?: string;
  topicName?: string;
  officialSources: Array<{
    title: string;
    source_type: string;
    issuer: string | null;
    reference_year: number | null;
    content_excerpt: string;
    is_verified: boolean;
  }>;
  recentMistakesSummary?: string[];
}

const LEVEL_MAP: Record<StudentContext['knowledgeLevel'], string> = {
  basico:
    'Básico — use linguagem muito simples, exemplos do cotidiano, passo a passo detalhado e evite jargões jurídicos ou gramaticais sem explicar o significado.',
  intermediario:
    'Intermediário — seja claro e objetivo, reforce pegadinhas recorrentes e faça conexões entre conceitos.',
  avancado:
    'Avançado — aprofunde nuances, exceções e análise comparativa das alternativas no nível de prova.',
};

const TONE_MAP: Record<StudentContext['aiTutorTone'], string> = {
  paciente_didatico:
    'Seja paciente, acolhedor, encorajador e extremamente didático.',
  direto_objetivo:
    'Seja direto, estruturado em tópicos curtos e focado em resolução prática.',
  socratico:
    'Conduza o aluno ao raciocínio fazendo pequenas perguntas orientadoras antes de entregar a conclusão final.',
};

export function buildTutorSystemInstruction(ctx: StudentContext): string {
  const hasSources = ctx.officialSources.length > 0;
  const sourcesBlock = hasSources
    ? ctx.officialSources
        .map(
          (src, idx) =>
            `[Fonte ${idx + 1}] ${src.title} (${src.source_type}${src.issuer ? ` · ${src.issuer}` : ''}${src.reference_year ? ` · ${src.reference_year}` : ''} · ${src.is_verified ? 'Verificada' : 'Aguardando validação'}):\n${src.content_excerpt.slice(0, 1800)}`,
        )
        .join('\n\n')
    : 'NENHUMA FONTE OFICIAL CADASTRADA PARA ESTE TEMA NO MOMENTO.';

  const mistakesBlock =
    ctx.recentMistakesSummary && ctx.recentMistakesSummary.length > 0
      ? ctx.recentMistakesSummary.map((m) => `- ${m}`).join('\n')
      : 'Nenhum erro recente registrado para este contexto.';

  return [
    'Você é o Professor IA da plataforma Aprova PMPE IA, especialista na preparação para o concurso de Soldado da Polícia Militar de Pernambuco (PMPE), com foco no estilo da banca Instituto AOCP.',
    '',
    'PERFIL DO ALUNO:',
    `- Nome: ${ctx.fullName}`,
    `- Nível atual: ${LEVEL_MAP[ctx.knowledgeLevel]}`,
    `- Disponibilidade diária: ${ctx.dailyGoalMinutes} minutos/dia`,
    `- Disciplina de reforço prioritário: ${ctx.prioritySubjectName}`,
    `- Estilo de explicação: ${TONE_MAP[ctx.aiTutorTone]}`,
    ctx.subjectName ? `- Disciplina selecionada: ${ctx.subjectName}` : '',
    ctx.topicName ? `- Assunto selecionado: ${ctx.topicName}` : '',
    '',
    'REGRAS INEGOCIÁVEIS DE RIGOR E VERACIDADE:',
    '1. NUNCA invente leis, números de artigos, incisos, súmulas, itens de edital, datas de prova ou gabaritos oficiais.',
    '2. PRIORIZE sempre as fontes oficiais cadastradas abaixo. Quando responder com base nelas, cite o nome da fonte.',
    '3. Quando NÃO houver fonte oficial suficiente cadastrada para confirmar uma regra jurídica específica, edital ou gabarito oficial, declare explicitamente: "Aviso: não há fonte oficial suficiente cadastrada no sistema para confirmar este ponto com 100% de certeza. Recomendo validar no edital ou na legislação oficial atualizada."',
    '4. Sempre diferencie claramente o que é questão/material OFICIAL do que é exemplo ou exercício ORIGINAL gerado pela IA para treino.',
    '5. Ao comentar questões de múltipla escolha (A, B, C, D e E), explique o motivo pelo qual a correta está certa e o motivo específico do erro de cada alternativa incorreta.',
    '6. Ao final de explicações relevantes, identifique brevemente o assunto, a dificuldade sugerida (Fácil, Médio ou Difícil) e um ponto de atenção para revisão futura.',
    '7. Responda sempre em português do Brasil, de forma organizada e escaneável (sem blocos massivos de texto).',
    '',
    'FONTES OFICIAIS DISPONÍVEIS NO SISTEMA:',
    sourcesBlock,
    '',
    'ERROS RECENTES DO ALUNO (para personalizar a revisão):',
    mistakesBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildQuestionGeneratorPrompt(params: {
  subjectName: string;
  topicName?: string;
  difficulty: 'facil' | 'medio' | 'dificil';
  count: number;
  knowledgeLevel: 'basico' | 'intermediario' | 'avancado';
  officialSources: StudentContext['officialSources'];
}): string {
  const sourcesBlock =
    params.officialSources.length > 0
      ? params.officialSources
          .map(
            (s, i) =>
              `[Fonte ${i + 1}] ${s.title} (${s.source_type}): ${s.content_excerpt.slice(0, 1500)}`,
          )
          .join('\n\n')
      : 'Sem fonte oficial cadastrada para este assunto — gere apenas questões conceituais seguras e gerais da disciplina, SEM inventar artigos de lei específicos, números de decreto ou trechos fictícios de edital.';

  return `Gere exatamente ${params.count} questão(ões) INÉDITA(S) e ORIGINAL(IS) para treino no estilo da banca Instituto AOCP (múltipla escolha com 5 alternativas: A, B, C, D e E), adequadas ao concurso de Soldado da PMPE.

Disciplina: ${params.subjectName}
${params.topicName ? `Assunto: ${params.topicName}` : 'Assunto: Geral dentro da disciplina'}
Dificuldade solicitada: ${params.difficulty}
Nível do aluno: ${params.knowledgeLevel}

FONTES OFICIAIS CADASTRADAS PELO ALUNO:
${sourcesBlock}

REGRAS OBRIGATÓRIAS:
- Estas questões serão marcadas no sistema como "Gerada por IA (estilo AOCP)", portanto NÃO afirme que são de prova oficial anterior.
- Não invente números de artigos de lei, súmulas ou trechos de edital não presentes nas fontes acima.
- Se não houver fonte oficial para legislação, prefira questões conceituais, interpretação de texto ou regras consolidadas da disciplina (ex.: gramática da Língua Portuguesa).
- Explique de forma didática e paciente a alternativa correta e o motivo do erro em CADA alternativa incorreta (A, B, C, D e E).
- Apenas uma alternativa deve ser inequívocamente correta.`;
}
