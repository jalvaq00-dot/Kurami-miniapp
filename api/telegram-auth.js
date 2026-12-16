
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

  const expectedHash = Buffer.from(receivedHash, 'hex');

  if (!timingSafeEqual(calculatedHash, expectedHash)) {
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

function createSupabase() {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;

  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error('Server configuration incomplete');
  }

  return createClient(
    SUPABASE_URL,
    SUPABASE_SECRET_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    }
  );
}

const PROFILE_FIELDS = [
  'player_id',
  'telegram_id',
  'auth_user_id',
  'username',
  'first_name',
  'last_name',
  'photo_url',
  'display_name',
  'nickname',
  'specialty',
  'bio',
  'role',
  'created_at',
  'updated_at'
].join(', ');

async function authenticateTelegram(req, res, supabase) {
  const { TELEGRAM_BOT_TOKEN } = process.env;

  if (!TELEGRAM_BOT_TOKEN) {
    return res.status(500).json({
      error: 'Telegram authentication is not configured'
    });
  }

  const initData = req.body?.initData;

  if (typeof initData !== 'string' || initData.length > 10000) {
    return res.status(400).json({
      error: 'Invalid Telegram data'
    });
  }

  const user = verifyTelegram(initData, TELEGRAM_BOT_TOKEN);

  if (
    !user ||
    !Number.isSafeInteger(user.id) ||
    user.id <= 0 ||
    typeof user.first_name !== 'string'
  ) {
    return res.status(401).json({
      error: 'Telegram verification failed'
    });
  }

  const profileData = {
    telegram_id: user.id,
    username: user.username ?? null,
    first_name: user.first_name,
    last_name: user.last_name ?? null,
    photo_url: user.photo_url ?? null,
    updated_at: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from('profiles')
    .upsert(profileData, {
      onConflict: 'telegram_id'
    })
    .select(PROFILE_FIELDS)
    .single();

  if (error) {
    console.error('Telegram profile operation failed:', error.message);

    return res.status(500).json({
      error: 'Profile operation failed'
    });
  }

  return res.status(200).json({
    success: true,
    method: 'telegram',
    profile: data
  });
}


async function authenticateWeb(req, res, supabase) {
  const authorization = req.headers.authorization || '';
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match) {
    return res.status(401).json({
      error: 'Authentication required'
    });
  }

  const { data: authData, error: authError } =
    await supabase.auth.getUser(match[1]);

  if (authError || !authData.user) {
    return res.status(401).json({
      error: 'Invalid or expired session'
    });
  }

  const authUserId = authData.user.id;

  // Buscar primero el perfil creado automáticamente
  // mediante el trigger de Supabase Auth.
  const { data: directProfile, error: directError } = await supabase
    .from('profiles')
    .select(PROFILE_FIELDS)
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  if (directError) {
    console.error('Profile lookup failed:', directError.message);

    return res.status(500).json({
      error: 'Could not load profile'
    });
  }

  if (directProfile) {
    return res.status(200).json({
      success: true,
      method: 'web',
      linked: directProfile.telegram_id !== null,
      profile: directProfile
    });
  }

  // Compatibilidad con vinculaciones anteriores.
   const { data: link, error: linkError } = await supabase
    .from('account_links')
    .select('telegram_id')
    .eq('user_id', authUserId)
    .maybeSingle();

  if (linkError) {
    console.error('Account link lookup failed:', linkError.message);

    return res.status(500).json({
      error: 'Could not verify account link'
    });
  }

  if (link) {
    const { data: linkedProfile, error: profileError } = await supabase
      .from('profiles')
      .select(PROFILE_FIELDS)
      .eq('telegram_id', link.telegram_id)
      .maybeSingle();

    if (profileError || !linkedProfile) {
      console.error(
        'Linked profile lookup failed:',
        profileError?.message
      );

      return res.status(500).json({
        error: 'Could not load linked profile'
      });
    }

    const { data: updatedProfile, error: updateError } =
      await supabase
        .from('profiles')
        .update({
          auth_user_id: authUserId,
          updated_at: new Date().toISOString()
        })
        .eq('telegram_id', link.telegram_id)
        .is('auth_user_id', null)
        .select(PROFILE_FIELDS)
        .maybeSingle();

    if (updateError) {
      console.error(
        'Account identity linking failed:',
        updateError.message
      );

      return res.status(500).json({
        error: 'Could not link account identity'
      });
    }

    let finalProfile = updatedProfile;

    if (!finalProfile) {
      const { data: existingProfile, error: existingError } =
        await supabase
          .from('profiles')
          .select(PROFILE_FIELDS)
          .eq('telegram_id', link.telegram_id)
          .maybeSingle();

      if (existingError || !existingProfile) {
        return res.status(500).json({
          error: 'Could not verify linked profile'
        });
      }

      if (existingProfile.auth_user_id !== authUserId) {
        return res.status(409).json({
          error: 'This player profile is already linked to another account'
        });
      }

      finalProfile = existingProfile;
    }

    return res.status(200).json({
      success: true,
      method: 'web',
      linked: true,
      profile: finalProfile
    });
  }

  return res.status(200).json({
    success: true,
    method: 'web',
    linked: false,
    profile: null
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  try {
    const supabase = createSupabase();

    if (typeof req.body?.initData === 'string') {
      return await authenticateTelegram(req, res, supabase);
    }

    return await authenticateWeb(req, res, supabase);

  } catch (error) {
    console.error('Authentication error:', error.message);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
}
