
export async function sendTelegramMessage(
  telegramId,
  message,
  options = {}
) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;

  if (!botToken) {
    throw new Error('Telegram bot token is not configured');
  }

  if (!telegramId || !message) {
    throw new Error('Telegram recipient and message are required');
  }

  const response = await fetch(
    `https://api.telegram.org/bot${botToken}/sendMessage`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        chat_id: String(telegramId),
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...options
      })
    }
  );

  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(
      result.description || 'Telegram message delivery failed'
    );
  }

  return result.result;
}
