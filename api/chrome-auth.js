
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;

    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
      return res.status(500).json({
        error: 'Server configuration incomplete'
      });
    }

    const authorization = req.headers.authorization || '';
    const match = authorization.match(/^Bearer (.+)$/i);

    if (!match) {
      return res.status(401).json({
        error: 'Authentication required'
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

    const { data: authData, error: authError } =
      await supabase.auth.getUser(match[1]);

    if (authError || !authData.user) {
      return res.status(401).json({
        error: 'Invalid or expired session'
      });
    }

    const { data: link, error: linkError } = await supabase
      .from('account_links')
      .select('telegram_id')
      .eq('user_id', authData.user.id)
      .maybeSingle();

    if (linkError) {
      console.error('Account link query failed:', linkError.message);
      return res.status(500).json({
        error: 'Could not verify account link'
      });
    }

    if (!link) {
      return res.status(200).json({
        success: true,
        linked: false,
        profile: null
      });
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select(
        'telegram_id, username, first_name, last_name, photo_url, display_name, nickname, specialty, bio, role'
      )
      .eq('telegram_id', link.telegram_id)
      .single();

    if (profileError || !profile) {
      console.error('Linked profile query failed:', profileError?.message);
      return res.status(500).json({
        error: 'Could not load linked profile'
      });
    }

    return res.status(200).json({
      success: true,
      linked: true,
      profile
    });

  } catch (error) {
    console.error('Chrome authentication error:', error.message);
    return res.status(500).json({
      error: 'Internal server error'
    });
  }
}
