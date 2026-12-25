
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

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

if (
  (!hasTournamentId && !hasMatchId) ||
  (hasTournamentId && !uuidPattern.test(tournamentId)) ||
  (hasMatchId && !uuidPattern.test(matchId))
) {
  return res.status(400).json({
    error: 'Invalid request'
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

let profile = null;
let profileError = null;

// AUTENTICACIÓN TELEGRAM
if (typeof initData === 'string' && initData.length > 0) {
  if (initData.length > 10000) {
    return res.status(401).json({
      error: 'Invalid Telegram data'
    });
  }

  const user = verifyTelegram(initData, TELEGRAM_BOT_TOKEN);

  if (!user || !Number.isSafeInteger(user.id)) {
    return res.status(401).json({
      error: 'Invalid Telegram authentication'
    });
  }

  const result = await supabase
    .from('profiles')
    .select('player_id, telegram_id, role')
    .eq('telegram_id', user.id)
    .single();

  profile = result.data;
  profileError = result.error;

// AUTENTICACIÓN WEB
} else {
  const authorization = req.headers.authorization || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);

  if (!tokenMatch) {
    return res.status(401).json({
      error: 'Authentication required'
    });
  }

  const {
    data: { user: authUser },
    error: authError
  } = await supabase.auth.getUser(tokenMatch[1]);

  if (authError || !authUser) {
    return res.status(401).json({
      error: 'Invalid or expired session'
    });
  }

  const result = await supabase
    .from('profiles')
    .select('player_id, telegram_id, role')
    .eq('auth_user_id', authUser.id)
    .single();

  profile = result.data;
  profileError = result.error;
}

if (profileError || !profile?.player_id) {
  return res.status(403).json({
    error: 'Profile not found'
  });
}

    // Las acciones de escritura todavía utilizan las RPC antiguas.
if (
  action === 'submit_result' ||
  action === 'judge_result' ||
  action === 'start_match'
) {
  return res.status(409).json({
    error: 'Esta acción está pendiente de migración a player_id'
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
     .select('id, tournament_id, player1_id, player2_id')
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
  requestedMatch.player1_id !== profile.player_id &&
  requestedMatch.player2_id !== profile.player_id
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
          .eq('player_id', profile.player_id)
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
    `player1_id.eq.${profile.player_id},player2_id.eq.${profile.player_id}`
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
  byesQuery = byesQuery.eq('player_id', profile.player_id);
}
    const { data: byes, error: byesError } = await byesQuery
      .order('round_number', { ascending: true });

    if (byesError) {
      throw byesError;
    }

    // Recuperar los perfiles de todos los participantes del sorteo.
const participantIds = new Set();

for (const match of matches || []) {
  if (match.player1_id) participantIds.add(match.player1_id);
  if (match.player2_id) participantIds.add(match.player2_id);
}

for (const bye of byes || []) {
  if (bye.player_id) participantIds.add(bye.player_id);
}

const ids = [...participantIds];

let profiles = [];

if (ids.length > 0) {
  const { data: profileData, error: profilesError } =
    await supabase
      .from('profiles')
      .select(
        'player_id, telegram_id, nickname, display_name, first_name, username, photo_url'
      )
      .in('player_id', ids);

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
