
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { sendTelegramMessage } from '../lib/telegram-notify.js';

function validCronSecret(req) {
  const expected = process.env.CRON_SECRET;
  const authorization = req.headers.authorization || '';

  if (!expected || !authorization.startsWith('Bearer ')) {
    return false;
  }

  const received = Buffer.from(authorization.slice(7));
  const configured = Buffer.from(expected);

  return (
    received.length === configured.length &&
    timingSafeEqual(received, configured)
  );
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  if (!validCronSecret(req)) {
    return res.status(401).json({
      error: 'Unauthorized'
    });
  }

  try {
    const {
      SUPABASE_URL,
      SUPABASE_SECRET_KEY
    } = process.env;

    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
      return res.status(500).json({
        error: 'Server configuration error'
      });
    }
    const supabase = createClient(
      SUPABASE_URL,
      SUPABASE_SECRET_KEY
    );
    
const { data: generatedCount, error: generationError } =
  await supabase.rpc(
    'generate_tournament_round_deadline_notifications_by_player'
  );

if (generationError) {
  console.error(
    'Error generating round deadline notifications:',
    generationError
  );

  return res.status(500).json({
    error: 'Could not generate round deadline notifications'
  });
}

console.log(
  'Round deadline notifications generated:',
  generatedCount
);

    const { data: pending, error: pendingError } = await supabase
      .from('tournament_notifications')
      .select('id')
      .eq('status', 'pending')
      .lte('scheduled_for', new Date().toISOString())
      .order('scheduled_for', { ascending: true })
      .limit(20);

    if (pendingError) {
      throw pendingError;
    }

    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const item of pending || []) {
      const workerId = `cron:${randomUUID()}`;

      const { data: claimed, error: claimError } =
        await supabase.rpc('claim_tournament_notification', {
          p_notification_id: item.id,
          p_worker_id: workerId
        });

      if (claimError) {
        console.error('Claim error:', claimError);
        failed++;
        continue;
      }

      const notification = claimed?.[0];

      if (!notification) {
        skipped++;
        continue;
      }

      try {
        const { data: recipient, error: recipientError } =
          await supabase
            .from('profiles')
            .select('telegram_id')
            .eq(
              'telegram_id',
              String(notification.recipient_telegram_id)
            )
            .maybeSingle();

        if (recipientError) {
          throw recipientError;
        }

        if (!recipient) {
          throw new Error('Notification recipient not found');
        }

        const message = notification.payload?.message;

        if (
          typeof message !== 'string' ||
          message.trim().length === 0 ||
          message.length > 4000
        ) {
          throw new Error('Invalid notification message');
        }

        await sendTelegramMessage(
          recipient.telegram_id,
          message
        );

        const { data: updated, error: updateError } =
          await supabase
            .from('tournament_notifications')
            .update({
              status: 'sent',
              sent_at: new Date().toISOString(),
              last_error: null,
              locked_at: null,
              locked_by: null
            })
            .eq('id', notification.id)
            .eq('status', 'pending')
            .eq('locked_by', workerId)
            .select('id')
            .maybeSingle();

        if (updateError || !updated) {
          throw new Error(
            'Message sent, but notification status update failed'
          );
        }

        sent++;

      } catch (sendError) {
        console.error(
          'Notification delivery error:',
          notification.id,
          sendError
        );

        const permanentlyFailed = notification.attempts >= 5;

        const { error: releaseError } = await supabase
          .from('tournament_notifications')
          .update({
            status: permanentlyFailed ? 'failed' : 'pending',
            last_error: String(
              sendError.message || sendError
            ).slice(0, 1000),
            locked_at: null,
            locked_by: null
          })
          .eq('id', notification.id)
          .eq('status', 'pending')
          .eq('locked_by', workerId);

        if (releaseError) {
          console.error('Notification release error:', releaseError);
        }

        failed++;
      }
    }

    return res.status(200).json({
      success: true,
      processed: sent + failed + skipped,
      sent,
      failed,
      skipped
    });

  } catch (error) {
    console.error('Notification worker error:', error);

    return res.status(500).json({
      error: 'Notification worker failed'
    });
  }
}
