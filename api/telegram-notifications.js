
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { sendTelegramMessage } from './lib/telegram-notify.js';

function verifyTelegram(initData, botToken) {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');

  if (!hash) return null;

  params.delete('hash');

  const authDate = Number(params.get('auth_date'));

  if (
    !Number.isFinite(authDate) ||
    Date.now() / 1000 - authDate > 86400 ||
    authDate > Date.now() / 1000 + 60
  ) {
    return null;
  }

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const calculatedHash = createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest();

  const receivedHash = Buffer.from(hash, 'hex');

  if (
    receivedHash.length !== calculatedHash.length ||
    !timingSafeEqual(receivedHash, calculatedHash)
  ) {
    return null;
  }

  try {
    return JSON.parse(params.get('user') || 'null');
  } catch {
    return null;
  }
}

function validUUID(value) {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  try {
    const {
      SUPABASE_URL,
      SUPABASE_SECRET_KEY,
      TELEGRAM_BOT_TOKEN
    } = process.env;

    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !TELEGRAM_BOT_TOKEN) {
      return res.status(500).json({
        error: 'Server configuration error'
      });
    }

    const {
      initData,
      notificationId
    } = req.body || {};

    if (!initData || !validUUID(notificationId)) {
      return res.status(400).json({
        error: 'Invalid request'
      });
    }

    const user = verifyTelegram(initData, TELEGRAM_BOT_TOKEN);

    if (!user?.id) {
      return res.status(401).json({
        error: 'Invalid Telegram authentication'
      });
    }

    const supabase = createClient(
      SUPABASE_URL,
      SUPABASE_SECRET_KEY
    );

    const userId = String(user.id);

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('telegram_id, role')
      .eq('telegram_id', userId)
      .single();

    if (profileError || !profile || !['admin', 'staff'].includes(profile.role)) {
      return res.status(403).json({
        error: 'Administrator or staff access required'
      });
    }

    const { data: notification, error: notificationError } =
      await supabase
        .from('tournament_notifications')
        .select('*')
        .eq('id', notificationId)
        .single();

    if (notificationError || !notification) {
      return res.status(404).json({
        error: 'Notification not found'
      });
    }

    if (notification.status !== 'pending') {
      return res.status(409).json({
        error: 'Notification has already been processed'
      });
    }

    if (new Date(notification.scheduled_for).getTime() > Date.now()) {
      return res.status(409).json({
        error: 'Notification is not due yet'
      });
    }

    const { data: recipient, error: recipientError } = await supabase
      .from('profiles')
      .select('telegram_id')
      .eq('telegram_id', String(notification.recipient_telegram_id))
      .maybeSingle();

    if (recipientError || !recipient) {
      return res.status(404).json({
        error: 'Notification recipient not found'
      });
    }

    const message = notification.payload?.message;

    if (
      typeof message !== 'string' ||
      message.trim().length === 0 ||
      message.length > 4000
    ) {
      return res.status(400).json({
        error: 'Invalid notification message'
      });
    }

    await sendTelegramMessage(
      recipient.telegram_id,
      message
    );

    const { error: updateError } = await supabase
      .from('tournament_notifications')
      .update({
        status: 'sent',
        sent_at: new Date().toISOString(),
        attempts: notification.attempts + 1,
        last_error: null
      })
      .eq('id', notificationId)
      .eq('status', 'pending');

    if (updateError) {
      console.error('Notification update error:', updateError);

      return res.status(500).json({
        error: 'Message sent, but notification status could not be updated'
      });
    }

    return res.status(200).json({
      success: true,
      status: 'sent'
    });

  } catch (error) {
    console.error('Telegram notification error:', error);

    return res.status(500).json({
      error: 'Could not send Telegram notification'
    });
  }
}
