import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import type { NextFunction, Request, Response } from 'express';
import { serverConfig } from './config.ts';

export interface AuthenticatedRequest extends Request {
  user?: User;
  supabase?: SupabaseClient;
  accessToken?: string;
}

export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  return createClient(serverConfig.supabaseUrl, serverConfig.supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export function isSupabaseServerReady(): boolean {
  return Boolean(
    serverConfig.supabaseUrl &&
      serverConfig.supabaseAnonKey &&
      serverConfig.supabaseUrl.startsWith('http'),
  );
}

/**
 * Middleware de autenticação real via Supabase Auth JWT.
 * - Exige token Bearer válido em todas as rotas privadas.
 * - Quando ADMIN_EMAIL estiver definido, permite acesso somente a esse e-mail.
 * - Cria um client Supabase com o JWT do usuário para que todas as consultas
 *   respeitem integralmente as políticas RLS do PostgreSQL.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!isSupabaseServerReady()) {
    res.status(503).json({
      error: 'SUPABASE_NOT_CONFIGURED',
      message:
        'O Supabase ainda não foi configurado no servidor. Defina SUPABASE_URL e SUPABASE_ANON_KEY nas variáveis de ambiente.',
    });
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Sessão ausente ou inválida. Faça login novamente.',
    });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Token de autenticação não fornecido.',
    });
    return;
  }

  try {
    const supabase = createUserSupabaseClient(token);
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data?.user) {
      res.status(401).json({
        error: 'INVALID_SESSION',
        message: 'Sua sessão expirou ou é inválida. Faça login novamente.',
      });
      return;
    }

    const userEmail = (data.user.email || '').trim().toLowerCase();

    if (serverConfig.adminEmail && userEmail !== serverConfig.adminEmail) {
      res.status(403).json({
        error: 'FORBIDDEN_USER',
        message:
          'Acesso restrito. Esta plataforma está configurada exclusivamente para o aluno autorizado.',
      });
      return;
    }

    // Garante que o registro em profiles exista com os valores iniciais obrigatórios
    const { data: existingProfile } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', data.user.id)
      .maybeSingle();

    if (!existingProfile) {
      const displayName =
        (typeof data.user.user_metadata?.full_name === 'string' &&
          data.user.user_metadata.full_name.trim()) ||
        (userEmail ? userEmail.split('@')[0] : 'Aluno PMPE');

      await supabase.from('profiles').insert({
        id: data.user.id,
        email: data.user.email,
        full_name: displayName,
        role: serverConfig.adminEmail ? 'owner' : 'student',
        knowledge_level: 'basico',
        daily_goal_minutes: 120,
        daily_question_goal: 20,
        priority_subject_name: 'Língua Portuguesa',
        target_exam: 'PMPE — Soldado',
        exam_board: 'Instituto AOCP',
        ai_tutor_tone: 'paciente_didatico',
      });
    }

    req.user = data.user;
    req.supabase = supabase;
    req.accessToken = token;
    next();
  } catch (err) {
    console.error('[auth] Falha ao validar sessão Supabase:', err);
    res.status(500).json({
      error: 'AUTH_VERIFICATION_FAILED',
      message: 'Não foi possível validar sua sessão no momento.',
    });
  }
}
