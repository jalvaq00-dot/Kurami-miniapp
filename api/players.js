import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function verifyTelegram(initData, botToken) {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');

  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    return null;
  }

  const entries = [...params.entries()]
    .filter(([key]) => key !== 'hash')
    .sort(([a], [b]) => a.localeCompare(b));

  const dataCheckString = entries
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const calculatedHash = createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest();

  if (!timingSafeEqual(calculatedHash, Buffer.from(receivedHash, 'hex'))) {
    return null;
  }

  const authDate = Number(params.get('auth_date'));
  const now = Math.floor(Date.now() / 1000);

  if (
    !Number.isFinite(authDate) ||
    authDate > now + 60 ||
    now - authDate > 86400
  ) {
    return null;
  }

  try {
    return JSON.parse(params.get('user') || 'null');
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const {
      SUPABASE_URL,
      SUPABASE_SECRET_KEY,
      TELEGRAM_BOT_TOKEN
    } = process.env;

    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
      return res.status(500).json({
        error: 'Server configuration incomplete'
      });
    }

    const supabase = createClient(
      SUPABASE_URL,
      SUPABASE_SECRET_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      }
    );

    const initData = req.body?.initData;
    const authorization = req.headers.authorization || '';

    // Autenticación desde Telegram.
    if (typeof initData === 'string' && initData.length > 0) {
      if (!TELEGRAM_BOT_TOKEN) {
        return res.status(500).json({
          error: 'Telegram authentication unavailable'
        });
      }

      const telegramUser = verifyTelegram(
        initData,
        TELEGRAM_BOT_TOKEN
      );

      if (!telegramUser || !Number.isSafeInteger(telegramUser.id)) {
        return res.status(401).json({
          error: 'Telegram verification failed'
        });
      }
    }

    // Autenticación desde Chrome o navegador web.
    else {
      const match = authorization.match(/^Bearer\s+(.+)$/i);

      if (!match) {
        return res.status(401).json({
          error: 'Authentication required'
        });
      }

      const { data, error } = await supabase.auth.getUser(match[1]);

      if (error || !data?.user) {
        return res.status(401).json({
          error: 'Invalid or expired session'
        });
      }
    }

    // Cargar el directorio de jugadores.
    const { data, error } = await supabase
      .from('profiles')
      .select(`
               player_id,
        telegram_id,
        username,
        first_name,
        last_name,
        photo_url,
        display_name,
        nickname,
        specialty,
        bio,
        role,
        created_at
      `)
      .order('first_name', { ascending: true });

    if (error) {
      console.error('Players query failed:', error.message);

      return res.status(500).json({
        error: 'Could not load players'
      });
    }

    return res.status(200).json({
      success: true,
      players: data
    });

  } catch (error) {
    console.error('Players endpoint error:', error.message);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
}
