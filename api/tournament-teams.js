
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function verifyTelegram(initData, botToken) {
  if (
    typeof initData !== 'string' ||
    !initData ||
    !botToken
  ) {
    return null;
  }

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

  const receivedBuffer = Buffer.from(receivedHash, 'hex');

  if (
    receivedBuffer.length !== calculatedHash.length ||
    !timingSafeEqual(calculatedHash, receivedBuffer)
  ) {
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

    if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
      return res.status(500).json({
        error: 'Server configuration incomplete'
      });
    }

    const {
      initData = '',
      action,
      tournamentId,
      matchId,
      teamOwnerPlayerId,
      teamPaste,
      teamData
    } = req.body || {};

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

    // ==========================================
    // AUTENTICACIÓN TELEGRAM O CHROME
    // ==========================================

    let profile = null;

    if (typeof initData === 'string' && initData.length > 0) {
      if (initData.length > 10000) {
        return res.status(400).json({
          error: 'Invalid Telegram data'
        });
      }

      const telegramUser = verifyTelegram(
        initData,
        TELEGRAM_BOT_TOKEN
      );

      if (
        !telegramUser ||
        !Number.isSafeInteger(telegramUser.id)
      ) {
        return res.status(401).json({
          error: 'Telegram verification failed'
        });
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('player_id, telegram_id, role')
        .eq('telegram_id', telegramUser.id)
        .maybeSingle();

      if (error || !data) {
        return res.status(403).json({
          error: 'Authenticated profile required'
        });
      }

      profile = data;
    } else {
      const authorization = req.headers.authorization || '';
      const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);

      if (!tokenMatch) {
        return res.status(401).json({
          error: 'Authentication required'
        });
      }

      const token = tokenMatch[1];

      const {
        data: { user },
        error: userError
      } = await supabase.auth.getUser(token);

      if (userError || !user) {
        return res.status(401).json({
          error: 'Invalid authentication session'
        });
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('player_id, telegram_id, role')
        .eq('auth_user_id', user.id)
        .maybeSingle();

      if (error || !data) {
        return res.status(403).json({
          error: 'Authenticated profile required'
        });
      }

      profile = data;
    }

    if (!profile.player_id) {
      return res.status(403).json({
        error: 'Player profile ID required'
      });
    }

    const isJudge = ['admin', 'staff'].includes(profile.role);

    // ==========================================
    // VALIDAR TORNEO
    // ==========================================

    if (!UUID_REGEX.test(tournamentId || '')) {
      return res.status(400).json({
        error: 'Invalid tournament ID'
      });
    }

    const { data: tournament, error: tournamentError } =
      await supabase
        .from('tournaments')
        .select('id, status, team_policy')
        .eq('id', tournamentId)
        .maybeSingle();

    if (tournamentError || !tournament) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    if (
      !['tournament_locked', 'per_match'].includes(
        tournament.team_policy
      )
    ) {
      return res.status(400).json({
        error: 'Invalid tournament team policy'
      });
    }

    // El inicio de partidas se gestiona desde tournament-matches.
    if (action === 'start_match') {
      return res.status(400).json({
        error: 'Use the tournament-matches endpoint to start matches'
      });
    }

    // ==========================================
    // GUARDAR EQUIPO
    // ==========================================

    if (action === 'save_team') {
      if (
        typeof teamPaste !== 'string' ||
        !teamPaste.trim() ||
        teamPaste.length > 20000
      ) {
        return res.status(400).json({
          error: 'Invalid team text'
        });
      }

      if (
        !teamData ||
        typeof teamData !== 'object' ||
        Array.isArray(teamData) ||
        !Array.isArray(teamData.pokemon) ||
        teamData.pokemon.length < 1 ||
        teamData.pokemon.length > 6
      ) {
        return res.status(400).json({
          error: 'Invalid structured team data'
        });
      }

      if (!['planned', 'in_progress'].includes(tournament.status)) {
        return res.status(403).json({
          error: 'Tournament is not accepting team changes'
        });
      }

      // Comprobar inscripción aprobada usando player_id.
      const { data: registration, error: registrationError } =
        await supabase
          .from('tournament_registrations')
          .select('id')
          .eq('tournament_id', tournamentId)
          .eq('player_id', profile.player_id)
          .eq('status', 'approved')
          .maybeSingle();

      if (registrationError || !registration) {
        return res.status(403).json({
          error: 'Approved tournament registration required'
        });
      }

      let teamMatchId = null;

      if (tournament.team_policy === 'per_match') {
        if (!UUID_REGEX.test(matchId || '')) {
          return res.status(400).json({
            error: 'A valid match ID is required'
          });
        }

        const { data: match, error: matchError } =
          await supabase
            .from('tournament_matches')
            .select('id, player1_id, player2_id, status, started_at')
            .eq('id', matchId)
            .eq('tournament_id', tournamentId)
            .maybeSingle();

        if (matchError || !match) {
          return res.status(403).json({
            error: 'Match access denied'
          });
        }

        const isParticipant =
          match.player1_id === profile.player_id ||
          match.player2_id === profile.player_id;

        if (!isParticipant) {
          return res.status(403).json({
            error: 'You are not a participant in this match'
          });
        }

        if (match.started_at || match.status !== 'scheduled') {
          return res.status(403).json({
            error: 'Team is locked for this match'
          });
        }

        teamMatchId = match.id;
      } else {
        // Un solo equipo para todo el torneo.
        if (matchId) {
          return res.status(400).json({
            error: 'This tournament uses a general team'
          });
        }

        // No permitir cambios después de que el jugador
        // haya comenzado alguno de sus enfrentamientos.
        const { data: startedMatches, error: matchesError } =
          await supabase
            .from('tournament_matches')
            .select('id')
            .eq('tournament_id', tournamentId)
            .or(
              `player1_id.eq.${profile.player_id},player2_id.eq.${profile.player_id}`
            )
            .not('started_at', 'is', null)
            .limit(1);

        if (matchesError) {
          return res.status(500).json({
            error: 'Could not verify match status'
          });
        }

        if (startedMatches?.length) {
          return res.status(403).json({
            error: 'Tournament team is locked'
          });
        }
      }

      // Guardar mediante la RPC SECURITY DEFINER.
      const { data: savedTeam, error: saveError } =
        await supabase.rpc(
          'save_tournament_team_by_player',
          {
            p_tournament_id: tournamentId,
            p_player_id: profile.player_id,
            p_team_paste: teamPaste.trim(),
            p_team_data: teamData,
            p_match_id: teamMatchId
          }
        );

      if (saveError || !savedTeam?.success) {
        console.error(
          'Team save failed:',
          saveError?.message || savedTeam
        );

        return res.status(409).json({
          error: saveError?.message ||
            'Could not save team. It may already be locked.'
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Team saved successfully',
        teamId: savedTeam.team_id,
        pokemonCount: savedTeam.pokemon_count,
        locked: savedTeam.locked
      });
    }

    // ==========================================
    // CONSULTAR EQUIPO CON PERMISOS OTS
    // ==========================================

    if (action === 'get_team') {
      if (!UUID_REGEX.test(teamOwnerPlayerId || '')) {
        return res.status(400).json({
          error: 'Invalid team owner'
        });
      }

      const isOwner =
        teamOwnerPlayerId === profile.player_id;

      if (tournament.team_policy === 'per_match') {
        if (!UUID_REGEX.test(matchId || '')) {
          return res.status(400).json({
            error: 'Match ID required for this tournament'
          });
        }
      }

      // El propietario y los jueces pueden consultar el equipo.
      // El rival solo puede hacerlo después de comenzar el combate.
      if (!isOwner && !isJudge) {
        if (!UUID_REGEX.test(matchId || '')) {
          return res.status(403).json({
            error: 'Match authorization required'
          });
        }

        const { data: match, error: matchError } =
          await supabase
            .from('tournament_matches')
            .select(
              'id, player1_id, player2_id, status, started_at'
            )
            .eq('id', matchId)
            .eq('tournament_id', tournamentId)
            .maybeSingle();

        if (matchError || !match) {
          return res.status(403).json({
            error: 'Match access denied'
          });
        }

        const isParticipant =
          (
            match.player1_id === profile.player_id &&
            match.player2_id === teamOwnerPlayerId
          ) ||
          (
            match.player2_id === profile.player_id &&
            match.player1_id === teamOwnerPlayerId
          );

        if (!isParticipant) {
          return res.status(403).json({
            error: 'You are not a participant in this match'
          });
        }

        const matchStarted =
          Boolean(match.started_at) ||
          ['in_progress', 'completed'].includes(match.status);

        if (!matchStarted) {
          return res.status(403).json({
            error: 'Opponent team is private until the match starts'
          });
        }
      }

      // Buscar equipo por el identificador canónico del jugador.
      let teamQuery = supabase
        .from('tournament_teams')
        .select(
          'id, tournament_id, player_id, match_id, team_paste, team_data, created_at, updated_at, locked_at'
        )
        .eq('tournament_id', tournamentId)
        .eq('player_id', teamOwnerPlayerId);

      if (tournament.team_policy === 'per_match') {
        teamQuery = teamQuery.eq('match_id', matchId);
      } else {
        teamQuery = teamQuery.is('match_id', null);
      }

      const { data: team, error: teamError } =
        await teamQuery.maybeSingle();

      if (teamError) {
        console.error('Team load failed:', teamError.message);

        return res.status(500).json({
          error: 'Could not load team'
        });
      }

      if (!team) {
        return res.status(404).json({
          error: 'Team not found'
        });
      }

      return res.status(200).json({
        success: true,
        team
      });
    }

    return res.status(400).json({
      error: 'Unknown action'
    });

  } catch (error) {
    console.error('Tournament teams API error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
}
