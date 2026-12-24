import { GoogleGenAI } from '@google/genai';
import { serverConfig, type AiProviderType } from '../config.ts';

export interface AiChatMessageInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiCompletionResult {
  text: string;
  provider: AiProviderType;
  model: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface GeneratedQuestionPayload {
  statement: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_e: string;
  correct_option: 'A' | 'B' | 'C' | 'D' | 'E';
  explanation: string;
  options_explanation: {
    A: string;
    B: string;
    C: string;
    D: string;
    E: string;
  };
  difficulty: 'facil' | 'medio' | 'dificil';
}

export class AiProviderError extends Error {
  code: string;
  statusCode: number;

  constructor(code: string, message: string, statusCode = 500) {
    super(message);
    this.name = 'AiProviderError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

let cachedGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!serverConfig.geminiApiKey) {
    throw new AiProviderError(
      'AI_KEY_MISSING',
      'A chave do provedor Gemini (GEMINI_API_KEY) não está configurada no servidor.',
      503,
    );
  }
  if (!cachedGeminiClient) {
    cachedGeminiClient = new GoogleGenAI({
      apiKey: serverConfig.geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiClient;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function mapProviderError(error: unknown, provider: AiProviderType): AiProviderError {
  if (error instanceof AiProviderError) return error;

  const rawMsg =
    error instanceof Error ? error.message : String(error || 'Erro desconhecido');
  const lower = rawMsg.toLowerCase();

  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new AiProviderError(
      'AI_RATE_LIMIT',
      `Limite de requisições ou cota atingido no provedor ${provider.toUpperCase()}. Aguarde alguns instantes e tente novamente.`,
      429,
    );
  }

  if (
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied')
  ) {
    return new AiProviderError(
      'AI_AUTH_ERROR',
      `Credencial inválida ou sem permissão no provedor ${provider.toUpperCase()}. Verifique a configuração no painel de segredos.`,
      502,
    );
  }

  if (lower.includes('404') || lower.includes('not_found')) {
    return new AiProviderError(
      'AI_MODEL_NOT_FOUND',
      `Modelo configurado não encontrado no provedor ${provider.toUpperCase()}. Verifique a variável de modelo.`,
      502,
    );
  }

  return new AiProviderError(
    'AI_UPSTREAM_ERROR',
    `Não foi possível obter resposta do provedor ${provider.toUpperCase()}. Tente novamente em instantes.`,
    502,
  );
}

async function runGeminiChat(params: {
  systemInstruction: string;
  history: AiChatMessageInput[];
  jsonSchema?: Record<string, unknown>;
}): Promise<AiCompletionResult> {
  const ai = getGeminiClient();

  const inputBlocks =
    params.history.length === 1 && params.history[0].role === 'user'
      ? params.history[0].content
      : params.history.map((msg) => ({
          type: msg.role === 'user' ? ('user_input' as const) : ('model_output' as const),
          content: [{ type: 'text' as const, text: msg.content }],
        }));

  const interaction = await ai.interactions.create({
    model: serverConfig.geminiModel,
    input: inputBlocks,
    system_instruction: params.systemInstruction,
    store: false,
    ...(params.jsonSchema
      ? {
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.jsonSchema,
          },
        }
      : {}),
  });

  const text = interaction.output_text?.trim() || '';
  if (!text) {
    throw new AiProviderError(
      'AI_EMPTY_RESPONSE',
      'O modelo não retornou conteúdo para esta solicitação.',
      502,
    );
  }

  const promptSource =
    params.systemInstruction + params.history.map((h) => h.content).join(' ');
  const usage = (interaction as unknown as {
    usage?: {
      total_input_tokens?: number;
      total_output_tokens?: number;
      total_tokens?: number;
    };
  }).usage;

  const promptTokens = usage?.total_input_tokens ?? estimateTokens(promptSource);
  const completionTokens = usage?.total_output_tokens ?? estimateTokens(text);
  const totalTokens = usage?.total_tokens ?? promptTokens + completionTokens;

  return {
    text,
    provider: 'gemini',
    model: serverConfig.geminiModel,
    promptTokens,
    completionTokens,
    totalTokens,
  };
}

async function runOpenAiChat(params: {
  systemInstruction: string;
  history: AiChatMessageInput[];
  expectJson?: boolean;
}): Promise<AiCompletionResult> {
  if (!serverConfig.openaiApiKey) {
    throw new AiProviderError(
      'AI_KEY_MISSING',
      'A chave do provedor OpenAI (OPENAI_API_KEY) não está configurada no servidor.',
      503,
    );
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${serverConfig.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: serverConfig.openaiModel,
      messages: [
        { role: 'system', content: params.systemInstruction },
        ...params.history.map((m) => ({ role: m.role, content: m.content })),
      ],
      ...(params.expectJson ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`OpenAI HTTP ${response.status}: ${errText.slice(0, 300)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  };

  const text = data.choices?.[0]?.message?.content?.trim() || '';
  if (!text) {
    throw new AiProviderError(
      'AI_EMPTY_RESPONSE',
      'O modelo OpenAI não retornou conteúdo para esta solicitação.',
      502,
    );
  }

  const promptTokens =
    data.usage?.prompt_tokens ??
    estimateTokens(params.systemInstruction + params.history.map((h) => h.content).join(' '));
  const completionTokens = data.usage?.completion_tokens ?? estimateTokens(text);
  const totalTokens = data.usage?.total_tokens ?? promptTokens + completionTokens;

  return {
    text,
    provider: 'openai',
    model: serverConfig.openaiModel,
    promptTokens,
    completionTokens,
    totalTokens,
  };
}

export async function generateTutorReply(params: {
  systemInstruction: string;
  history: AiChatMessageInput[];
}): Promise<AiCompletionResult> {
  const provider = serverConfig.aiProvider;
  try {
    if (provider === 'openai') {
      return await runOpenAiChat(params);
    }
    return await runGeminiChat(params);
  } catch (error) {
    console.error(`[ai:${provider}] Erro na conversa:`, error);
    throw mapProviderError(error, provider);
  }
}

const QUESTIONS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          statement: { type: 'string' },
          option_a: { type: 'string' },
          option_b: { type: 'string' },
          option_c: { type: 'string' },
          option_d: { type: 'string' },
          option_e: { type: 'string' },
          correct_option: { type: 'string', enum: ['A', 'B', 'C', 'D', 'E'] },
          explanation: { type: 'string' },
          options_explanation: {
            type: 'object',
            properties: {
              A: { type: 'string' },
              B: { type: 'string' },
              C: { type: 'string' },
              D: { type: 'string' },
              E: { type: 'string' },
            },
            required: ['A', 'B', 'C', 'D', 'E'],
          },
          difficulty: { type: 'string', enum: ['facil', 'medio', 'dificil'] },
        },
        required: [
          'statement',
          'option_a',
          'option_b',
          'option_c',
          'option_d',
          'option_e',
          'correct_option',
          'explanation',
          'options_explanation',
          'difficulty',
        ],
      },
    },
  },
  required: ['questions'],
};

export async function generateStructuredQuestions(params: {
  systemInstruction: string;
  prompt: string;
}): Promise<{
  questions: GeneratedQuestionPayload[];
  meta: Omit<AiCompletionResult, 'text'>;
}> {
  const provider = serverConfig.aiProvider;
  try {
    const result =
      provider === 'openai'
        ? await runOpenAiChat({
            systemInstruction:
              params.systemInstruction +
              '\nResponda EXCLUSIVAMENTE em JSON no formato: {"questions":[{"statement":"...","option_a":"...","option_b":"...","option_c":"...","option_d":"...","option_e":"...","correct_option":"A","explanation":"...","options_explanation":{"A":"...","B":"...","C":"...","D":"...","E":"..."},"difficulty":"medio"}]}',
            history: [{ role: 'user', content: params.prompt }],
            expectJson: true,
          })
        : await runGeminiChat({
            systemInstruction: params.systemInstruction,
            history: [{ role: 'user', content: params.prompt }],
            jsonSchema: QUESTIONS_JSON_SCHEMA,
          });

    const parsed = JSON.parse(result.text) as { questions?: GeneratedQuestionPayload[] };
    const questions = Array.isArray(parsed.questions) ? parsed.questions : [];
    if (questions.length === 0) {
      throw new AiProviderError(
        'AI_INVALID_JSON',
        'Não foi possível gerar questões válidas. Tente ajustar o tema e tentar novamente.',
        502,
      );
    }

    return {
      questions,
      meta: {
        provider: result.provider,
        model: result.model,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        totalTokens: result.totalTokens,
      },
    };
  } catch (error) {
    console.error(`[ai:${provider}] Erro ao gerar questões:`, error);
    throw mapProviderError(error, provider);
  }
}
