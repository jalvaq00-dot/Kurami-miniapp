
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

function verifyTelegram(initData, botToken) {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get('hash');

  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    return null;
  }

  const authDate = Number(params.get('auth_date'));

  if (!authDate || Date.now() / 1000 - authDate > 86400) {
    return null;
  }

  const dataCheckString = [...params.entries()]
    .filter(([key]) => key !== 'hash')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  const secretKey = createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const calculatedHash = createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest();

  const receivedBuffer = Buffer.from(receivedHash, 'hex');

  if (
    receivedBuffer.length !== calculatedHash.length ||
    !timingSafeEqual(receivedBuffer, calculatedHash)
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
  tournamentId,
  matchId,
  action,
  player1Score,
  player2Score
} = req.body || {};

const hasTournamentId = typeof tournamentId === 'string';
const hasMatchId = typeof matchId === 'string';

if (
  !initData ||
  (!hasTournamentId && !hasMatchId) ||
  (hasTournamentId && !/^[0-9a-f-]{36}$/i.test(tournamentId)) ||
  (hasMatchId && !/^[0-9a-f-]{36}$/i.test(matchId))
) {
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
      SUPABASE_SECRET_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false
        }
      }
    );

    // Comprobar que el usuario existe.
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('telegram_id, role')
      .eq('telegram_id', user.id)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({
        error: 'Profile not found'
      });
    }
    // Registrar el resultado enviado por un jugador.
if (action === 'submit_result' || action === 'judge_result') {
  if (
    !matchId ||
    !Number.isInteger(player1Score) ||
    !Number.isInteger(player2Score) ||
    player1Score < 0 ||
    player1Score > 3 ||
    player2Score < 0 ||
    player2Score > 3
  ) {
    return res.status(400).json({
      error: 'Invalid match result data'
    });
  }

  // Solo admin y staff pueden resolver resultados.
  if (
    action === 'judge_result' &&
    !['admin', 'staff'].includes(profile.role)
  ) {
    return res.status(403).json({
      error: 'Administrator or staff access required'
    });
  }

  const functionName =
    action === 'judge_result'
      ? 'judge_tournament_match_result'
      : 'submit_tournament_match_result';

  const { data: result, error: resultError } =
    await supabase.rpc(functionName, {
      p_match_id: matchId,
      p_actor_id: user.id,
      p_player1_score: player1Score,
      p_player2_score: player2Score
    });

  if (resultError) {
    console.error('Match result submission error:', resultError);

    return res.status(400).json({
      error: resultError.message || 'Could not submit match result'
    });
  }

  return res.status(200).json({
    success: true,
    result
  });
}
    // Resolver el torneo a partir del enfrentamiento, si corresponde.
let resolvedTournamentId = tournamentId || null;

    // Iniciar un enfrentamiento con horario confirmado.
if (action === 'start_match') {
  if (!matchId) {
    return res.status(400).json({
      error: 'Match ID required'
    });
  }

  const { data: startedMatch, error: startError } =
    await supabase.rpc('start_tournament_match', {
      p_match_id: matchId,
      p_actor_id: user.id
    });

  if (startError) {
    console.error('Start match error:', startError);

    return res.status(400).json({
      error: startError.message || 'Could not start match'
    });
  }

  return res.status(200).json({
    success: true,
    match: startedMatch
  });
}

if (matchId) {
  const { data: requestedMatch, error: requestedMatchError } =
    await supabase
      .from('tournament_matches')
      .select('id, tournament_id, player1_telegram_id, player2_telegram_id')
.eq('id', matchId)
      .maybeSingle();

  if (requestedMatchError) {
    throw requestedMatchError;
  }

  if (!requestedMatch) {
    return res.status(404).json({
      error: 'Match not found'
    });
  }

   if (
    resolvedTournamentId &&
    resolvedTournamentId !== requestedMatch.tournament_id
  ) {
    return res.status(400).json({
      error: 'Match does not belong to tournament'
    });
  }

  // Los jugadores solo pueden abrir sus propios enfrentamientos.
  if (
    !['admin', 'staff'].includes(profile.role) &&
    String(requestedMatch.player1_telegram_id) !== String(user.id) &&
    String(requestedMatch.player2_telegram_id) !== String(user.id)
  ) {
    return res.status(403).json({
      error: 'You cannot access this match'
    });
  }

  resolvedTournamentId = requestedMatch.tournament_id;
}

    // Comprobar que el torneo existe.
    const { data: tournament, error: tournamentError } = await supabase
      .from('tournaments')
      .select('id, name, pairing_system, current_round, total_rounds')
     .eq('id', resolvedTournamentId)
      .single();

    if (tournamentError || !tournament) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    // Solo pueden consultar el sorteo sus participantes aprobados
    // o abandonados, además del administrador y el staff.
    if (!['admin', 'staff'].includes(profile.role)) {
      const { data: registration, error: registrationError } =
        await supabase
          .from('tournament_registrations')
          .select('status')
         .eq('tournament_id', resolvedTournamentId)
          .eq('telegram_id', user.id)
          .maybeSingle();

      if (
        registrationError ||
        !registration ||
        !['approved', 'dropped'].includes(registration.status)
      ) {
        return res.status(403).json({
          error: 'Tournament participant access required'
        });
      }
    }

    // Obtener jornadas.
    const { data: rounds, error: roundsError } = await supabase
      .from('tournament_rounds')
      .select('*')
     .eq('tournament_id', resolvedTournamentId)
      .order('round_number', { ascending: true });

    if (roundsError) {
      throw roundsError;
    }

        // Obtener enfrentamientos.
    let matchesQuery = supabase
      .from('tournament_matches')
      .select('*')
      .eq('tournament_id', resolvedTournamentId);

    // Los jugadores solo reciben sus propios enfrentamientos.
    if (!['admin', 'staff'].includes(profile.role)) {
      matchesQuery = matchesQuery.or(
        `player1_telegram_id.eq.${user.id},player2_telegram_id.eq.${user.id}`
      );
    }

    const { data: matches, error: matchesError } = await matchesQuery
      .order('round_number', { ascending: true })
      .order('pairing_number', { ascending: true });

    if (matchesError) {
      throw matchesError;
    }

      // Obtener BYEs.
    let byesQuery = supabase
      .from('tournament_byes')
      .select('*')
      .eq('tournament_id', resolvedTournamentId);

    // Los jugadores solo reciben sus propios BYEs.
    if (!['admin', 'staff'].includes(profile.role)) {
      byesQuery = byesQuery.eq('telegram_id', user.id);
    }

    const { data: byes, error: byesError } = await byesQuery
      .order('round_number', { ascending: true });

    if (byesError) {
      throw byesError;
    }

    // Recuperar los perfiles de todos los participantes del sorteo.
    const participantIds = new Set();

    for (const match of matches || []) {
      participantIds.add(String(match.player1_telegram_id));
      participantIds.add(String(match.player2_telegram_id));
    }

    for (const bye of byes || []) {
      participantIds.add(String(bye.telegram_id));
    }

    const ids = [...participantIds];

    let profiles = [];

    if (ids.length > 0) {
      const { data: profileData, error: profilesError } = await supabase
        .from('profiles')
        .select('telegram_id, nickname, display_name, first_name, username, photo_url')
        .in('telegram_id', ids);

      if (profilesError) {
        throw profilesError;
      }

      profiles = profileData || [];
    }

    return res.status(200).json({
      success: true,
      tournament,
      rounds: rounds || [],
      matches: matches || [],
      byes: byes || [],
      profiles
    });

  } catch (error) {
    console.error('Tournament matches error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
}
