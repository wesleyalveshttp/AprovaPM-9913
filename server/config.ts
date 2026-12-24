import dotenv from 'dotenv';

dotenv.config();

export type AiProviderType = 'gemini' | 'openai';

const rawProvider = (process.env.AI_PROVIDER || 'gemini').trim().toLowerCase();
const aiProvider: AiProviderType = rawProvider === 'openai' ? 'openai' : 'gemini';

const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
const openaiApiKey = (process.env.OPENAI_API_KEY || '').trim();
const hasRealGeminiKey =
  geminiApiKey.length > 0 && geminiApiKey !== 'MY_GEMINI_API_KEY';
const hasRealOpenaiKey = openaiApiKey.length > 0;

export const serverConfig = {
  port: Number(process.env.PORT || 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  supabaseUrl: (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim(),
  supabaseAnonKey: (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim(),
  supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
  aiProvider,
  geminiApiKey: hasRealGeminiKey ? geminiApiKey : '',
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-helium').trim(),
  openaiApiKey: hasRealOpenaiKey ? openaiApiKey : '',
  openaiModel: (process.env.OPENAI_MODEL || 'gpt-4.1-mini').trim(),
  aiDailyLimit: Math.max(1, Number(process.env.AI_DAILY_LIMIT || 120)),
};

export function getPublicConfigStatus() {
  const supabaseConfigured = Boolean(
    serverConfig.supabaseUrl &&
      serverConfig.supabaseAnonKey &&
      serverConfig.supabaseUrl.startsWith('http'),
  );
  const geminiConfigured = Boolean(serverConfig.geminiApiKey);
  const openaiConfigured = Boolean(serverConfig.openaiApiKey);
  const aiConfigured =
    serverConfig.aiProvider === 'openai' ? openaiConfigured : geminiConfigured;
  const aiModel =
    serverConfig.aiProvider === 'openai'
      ? serverConfig.openaiModel
      : serverConfig.geminiModel;

  return {
    supabaseConfigured,
    adminEmailConfigured: Boolean(serverConfig.adminEmail),
    aiProvider: serverConfig.aiProvider,
    aiModel,
    aiConfigured,
    geminiConfigured,
    openaiConfigured,
    aiDailyLimit: serverConfig.aiDailyLimit,
  };
}
