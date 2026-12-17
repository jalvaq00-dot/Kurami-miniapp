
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

const {
  initData,
  action,
  tournament,
  tournamentId,
  registrationId,
  decision,
  confirmationText,
  roundNumber,
  durationDays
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

let operator = null;
let operatorError = null;
let user = null;

// AUTENTICACIÓN TELEGRAM
if (typeof initData === 'string' && initData.length > 0) {
  if (
    initData.length > 10000 ||
    !TELEGRAM_BOT_TOKEN
  ) {
    return res.status(401).json({
      error: 'Invalid Telegram data'
    });
  }

  user = verifyTelegram(initData, TELEGRAM_BOT_TOKEN);

  if (!user || !Number.isSafeInteger(user.id)) {
    return res.status(401).json({
      error: 'Telegram verification failed'
    });
  }

  const result = await supabase
    .from('profiles')
    .select('player_id, telegram_id, auth_user_id, role')
    .eq('telegram_id', user.id)
    .single();

  operator = result.data;
  operatorError = result.error;

// AUTENTICACIÓN WEB CON SUPABASE
} else {
  const authorization = req.headers.authorization || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);

  if (!tokenMatch) {
    return res.status(401).json({
      error: 'Authentication required'
    });
  }

  const accessToken = tokenMatch[1];

  const {
    data: { user: authUser },
    error: authError
  } = await supabase.auth.getUser(accessToken);

  if (authError || !authUser) {
    return res.status(401).json({
      error: 'Invalid or expired session'
    });
  }

  const result = await supabase
    .from('profiles')
    .select('player_id, telegram_id, auth_user_id, role')
    .eq('auth_user_id', authUser.id)
    .single();

  operator = result.data;
  operatorError = result.error;
}

if (operatorError || !operator) {
  return res.status(403).json({
    error: 'Authenticated profile required'
  });
}
const playerAllowedActions = [
  'list_tournaments',
  'register_for_tournament',
  'withdraw_registration',
  'drop_from_tournament'
];

if (
  !playerAllowedActions.includes(action) &&
  !['admin', 'staff'].includes(operator.role)
) {
  return res.status(403).json({
    error: 'Administrator or staff access required'
  });
}
    // Mantenimiento destructivo: exclusivo de administradores.
if (
  ['delete_tournament', 'reset_tournament_data'].includes(action) &&
  operator.role !== 'admin'
) {
  return res.status(403).json({
    error: 'Administrator access required'
  });
}

if (
  action === 'register_for_tournament' &&
  !['admin', 'staff', 'player'].includes(operator.role)
) {
  return res.status(403).json({
    error: 'Player access required'
  });
}
    // ==========================================
// MANTENIMIENTO DE TORNEOS
// ==========================================

const validTournamentId =
  typeof tournamentId === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tournamentId);

if (action === 'start_tournament_round') {
  if (!['admin', 'staff'].includes(operator.role)) {
    return res.status(403).json({
      error: 'Administrator or staff access required'
    });
  }

  const parsedRoundNumber = Number(roundNumber);
  const parsedDurationDays = Number(durationDays);

  if (
    !validTournamentId ||
    !Number.isInteger(parsedRoundNumber) ||
    parsedRoundNumber < 1 ||
    !Number.isInteger(parsedDurationDays) ||
    parsedDurationDays < 1 ||
    parsedDurationDays > 30
  ) {
    return res.status(400).json({
      error: 'Invalid tournament, round or duration'
    });
  }

  const { data: openedRound, error: openError } =
    await supabase.rpc('start_tournament_round', {
      p_tournament_id: tournamentId,
      p_round_number: parsedRoundNumber,
      p_duration_days: parsedDurationDays,
      p_actor_id: user.id
    });

  if (openError) {
    console.error('Round activation error:', openError);

    return res.status(400).json({
      error: openError.message || 'Could not open tournament round'
    });
  }

  return res.status(200).json({
    success: true,
    round: openedRound
  });
}
    
if (action === 'complete_tournament_round') {
  if (!['admin', 'staff'].includes(operator.role)) {
    return res.status(403).json({
      error: 'Administrator or staff access required'
    });
  }

  const parsedRoundNumber = Number(roundNumber);

  if (
    !validTournamentId ||
    !Number.isInteger(parsedRoundNumber) ||
    parsedRoundNumber < 1
  ) {
    return res.status(400).json({
      error: 'Invalid tournament or round'
    });
  }

  const { data: completedRound, error: completeError } =
    await supabase.rpc('complete_tournament_round', {
      p_tournament_id: tournamentId,
      p_round_number: parsedRoundNumber,
      p_actor_id: user.id
    });

  if (completeError) {
    console.error('Round completion error:', completeError);

    return res.status(400).json({
      error: completeError.message || 'Could not complete tournament round'
    });
  }

  return res.status(200).json({
    success: true,
    round: completedRound
  });
}


// CANCELAR TORNEO: ADMIN Y STAFF
if (action === 'cancel_tournament') {
  if (!['admin', 'staff'].includes(operator.role)) {
    return res.status(403).json({
      error: 'Administrator or staff access required'
    });
  }

  if (!validTournamentId || confirmationText !== 'CANCELAR TORNEO') {
    return res.status(400).json({
      error: 'Invalid tournament ID or confirmation'
    });
  }

    const { data: updated, error: updateError } =
    await supabase.rpc('cancel_tournament_safely', {
      p_tournament_id: tournamentId
    });

  if (updateError) {
    console.error('Tournament cancellation error:', updateError);

    return res.status(500).json({
      error: 'Could not cancel tournament'
    });
  }

  const cancelledTournament = updated?.[0];

  if (!cancelledTournament) {
    return res.status(404).json({
      error: 'Tournament not found or already cancelled'
    });
  }

    return res.status(200).json({
    success: true,
    tournament: {
      id: cancelledTournament.id,
      name: cancelledTournament.name,
      status: cancelledTournament.status,
      registration_enabled: cancelledTournament.registration_enabled
    }
  });
}

// ELIMINAR TORNEO: SOLO ADMIN
if (action === 'delete_tournament') {
  if (operator.role !== 'admin') {
    return res.status(403).json({
      error: 'Administrator access required'
    });
  }

  if (!validTournamentId || confirmationText !== 'ELIMINAR TORNEO') {
    return res.status(400).json({
      error: 'Invalid tournament ID or confirmation'
    });
  }

  const { data: deleted, error: deleteError } = await supabase
    .from('tournaments')
    .delete()
    .eq('id', tournamentId)
    .select('id')
    .maybeSingle();

  if (deleteError) throw deleteError;

  if (!deleted) {
    return res.status(404).json({
      error: 'Tournament not found'
    });
  }

  return res.status(200).json({
    success: true,
    deletedTournamentId: deleted.id
  });
}
    // REINICIAR TODOS LOS TORNEOS: SOLO ADMIN
if (action === 'reset_tournament_data') {
  if (operator.role !== 'admin') {
    return res.status(403).json({
      error: 'Administrator access required'
    });
  }

  if (
    confirmationText !==
    'REINICIAR TODOS LOS TORNEOS'
  ) {
    return res.status(400).json({
      error: 'Invalid reset confirmation'
    });
  }

  const { count, error: resetError } = await supabase
    .from('tournaments')
    .delete({ count: 'exact' })
    .not('id', 'is', null);

  if (resetError) {
    console.error('Tournament reset failed:', resetError);

    return res.status(500).json({
      error: 'Could not reset tournament data'
    });
  }

  return res.status(200).json({
    success: true,
    deletedTournaments: count || 0
  });
}

    // CREAR TORNEO
   
if (action === 'create_tournament') {
  const {
    name,
    game,
    format,
    starts_at,
    registration_opens_at,
    registration_closes_at,
    max_participants,
    pairing_system = 'league',
    league_legs = 1,
    swiss_rounds_mode = 'auto',
    swiss_rounds = null
  } = tournament || {};

  if (
    typeof name !== 'string' ||
    typeof game !== 'string' ||
    !name.trim() ||
    !game.trim() ||
    name.trim().length > 100 ||
    game.trim().length > 60
  ) {
    return res.status(400).json({
      error: 'Invalid tournament name or game'
    });
  }

  if (
    format !== undefined &&
    format !== null &&
    (typeof format !== 'string' || format.length > 80)
  ) {
    return res.status(400).json({
      error: 'Invalid tournament format'
    });
  }

  // Validar modalidad de enfrentamientos
  if (!['league', 'swiss'].includes(pairing_system)) {
    return res.status(400).json({
      error: 'Invalid pairing system'
    });
  }

  // Validar vueltas de liga
  if (![1, 2].includes(league_legs)) {
    return res.status(400).json({
      error: 'League legs must be 1 or 2'
    });
  }

  // Validar configuración suiza
  if (!['auto', 'manual'].includes(swiss_rounds_mode)) {
    return res.status(400).json({
      error: 'Invalid Swiss rounds mode'
    });
  }

  if (
    swiss_rounds_mode === 'manual' &&
    (
      !Number.isSafeInteger(swiss_rounds) ||
      swiss_rounds < 1 ||
      swiss_rounds > 20
    )
  ) {
    return res.status(400).json({
      error: 'Manual Swiss rounds must be between 1 and 20'
    });
  }

  if (
    swiss_rounds_mode === 'auto' &&
    swiss_rounds !== null
  ) {
    return res.status(400).json({
      error: 'Automatic Swiss rounds must not specify a round count'
    });
  }

  const validDate = (value) =>
    value === undefined ||
    value === null ||
    value === '' ||
    (
      typeof value === 'string' &&
      Number.isFinite(Date.parse(value))
    );

  if (
    !validDate(starts_at) ||
    !validDate(registration_opens_at) ||
    !validDate(registration_closes_at)
  ) {
    return res.status(400).json({
      error: 'Invalid tournament dates'
    });
  }

  if (
    registration_opens_at &&
    registration_closes_at &&
    new Date(registration_opens_at) >= new Date(registration_closes_at)
  ) {
    return res.status(400).json({
      error: 'Registration closing date must be after opening date'
    });
  }

  if (
    max_participants !== undefined &&
    max_participants !== null &&
    (
      !Number.isSafeInteger(max_participants) ||
      max_participants < 2 ||
      max_participants > 1024
    )
  ) {
    return res.status(400).json({
      error: 'Invalid participant limit'
    });
  }

  const { data, error } = await supabase
    .from('tournaments')
    .insert({
      name: name.trim(),
      game: game.trim(),
      format: format?.trim() || null,
      starts_at: starts_at || null,
      registration_opens_at: registration_opens_at || null,
      registration_closes_at: registration_closes_at || null,
      max_participants: max_participants || null,
      registration_enabled: true,
      status: 'planned',

      pairing_system,
      league_legs,
      swiss_rounds_mode,
      swiss_rounds:
        pairing_system === 'swiss' &&
        swiss_rounds_mode === 'manual'
          ? swiss_rounds
          : null,

      current_round: 0,
      total_rounds: null
    })
    .select('*')
    .single();

  if (error) {
    console.error('Tournament creation failed:', error.message);
    return res.status(500).json({
      error: 'Could not create tournament'
    });
  }

  return res.status(201).json({
    success: true,
    tournament: data
  });
}

    // CONSULTAR TORNEOS
   if (action === 'list_tournaments') {
  const { data: tournaments, error } = await supabase
    .from('tournaments')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Tournament list failed:', error.message);
    return res.status(500).json({
      error: 'Could not load tournaments'
    });
  }

  const { data: registrations, error: registrationsError } = await supabase
  .from('tournament_registrations')
  .select('id, tournament_id, status, registered_at')
  .eq('player_id', operator.player_id);

  if (registrationsError) {
    console.error('Player registrations failed:', registrationsError.message);
    return res.status(500).json({
      error: 'Could not load player registrations'
    });
  }

  return res.status(200).json({
    success: true,
    tournaments: tournaments || [],
    registrations: registrations || []
  });
}
    if (action === 'register_for_tournament') {
  if (
    typeof tournamentId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(tournamentId)
  ) {
    return res.status(400).json({
      error: 'Invalid tournament ID'
    });
  }

  const { data: tournament, error: tournamentError } = await supabase
    .from('tournaments')
    .select('*')
    .eq('id', tournamentId)
    .single();

  if (tournamentError || !tournament) {
    return res.status(404).json({
      error: 'Tournament not found'
    });
  }

  if (
    tournament.status !== 'planned' ||
    tournament.registration_enabled === false
  ) {
    return res.status(400).json({
      error: 'Registrations are not available'
    });
  }

  const now = Date.now();

  if (
    tournament.registration_opens_at &&
    now < new Date(tournament.registration_opens_at).getTime()
  ) {
    return res.status(400).json({
      error: 'Registration has not opened yet'
    });
  }

  if (
    tournament.registration_closes_at &&
    now > new Date(tournament.registration_closes_at).getTime()
  ) {
    return res.status(400).json({
      error: 'Registration is closed'
    });
  }

 const { data: existing, error: existingError } = await supabase
  .from('tournament_registrations')
  .select('id, status')
  .eq('tournament_id', tournamentId)
  .eq('player_id', operator.player_id)
  .maybeSingle();

if (existingError) {
  console.error('Registration lookup failed:', existingError.message);

  return res.status(500).json({
    error: 'Could not check existing registration'
  });
}
  if (
  existing &&
  !['withdrawn', 'rejected'].includes(existing.status)
) {
  return res.status(409).json({
    error: existing.status === 'dropped'
      ? 'You cannot re-register after dropping from this tournament'
      : 'You already have a registration for this tournament'
  });
}
  if (existing) {
    const { data, error } = await supabase
      .from('tournament_registrations')
     .update({
  status: 'pending',
  registered_at: new Date().toISOString(),
  reviewed_by: null,
  reviewed_by_player_id: null,
  reviewed_at: null,
  dropped_at: null,
  drop_reason: null,
  updated_at: new Date().toISOString()
})
      .eq('id', existing.id)
      .select()
      .single();

    if (error) {
      console.error('Registration update failed:', error.message);
      return res.status(500).json({
        error: 'Could not register for tournament'
      });
    }

    return res.status(200).json({
      success: true,
      registration: data
    });
  }

 const { data, error } = await supabase
  .from('tournament_registrations')
  .insert({
    tournament_id: tournamentId,
    player_id: operator.player_id,
    telegram_id: operator.telegram_id || null,
    status: 'pending'
  })
  .select()
  .single();
  if (error) {
    console.error('Registration creation failed:', error.message);
    return res.status(500).json({
      error: 'Could not register for tournament'
    });
  }

  return res.status(201).json({
    success: true,
    registration: data
  });
}
    

if (action === 'withdraw_registration') {
  if (
    typeof tournamentId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(tournamentId)
  ) {
    return res.status(400).json({
      error: 'Invalid tournament ID'
    });
  }

  const { data: result, error } = await supabase.rpc(
    'withdraw_tournament_registration',
    {
      p_tournament_id: tournamentId,
      p_participant_id: String(operator.telegram_id),
      p_actor_id: String(operator.telegram_id)
    }
  );

  if (error) {
    console.error('Registration withdrawal failed:', error);

    return res.status(400).json({
      error: error.message || 'Could not withdraw registration'
    });
  }

  return res.status(200).json({
    success: true,
    registration: result.registration
  });
}

if (action === 'drop_from_tournament') {
  if (
    typeof tournamentId !== 'string' ||
    !/^[0-9a-f-]{36}$/i.test(tournamentId)
  ) {
    return res.status(400).json({
      error: 'Invalid tournament ID'
    });
  }

  const dropReason =
    typeof req.body.dropReason === 'string'
      ? req.body.dropReason.trim().slice(0, 500)
      : '';

  const { data: result, error } = await supabase.rpc(
    'drop_tournament_participant',
    {
      p_tournament_id: tournamentId,
      p_participant_id: String(operator.telegram_id),
      p_actor_id: String(operator.telegram_id),
      p_drop_reason: dropReason || null
    }
  );

  if (error) {
    console.error('Tournament DROP failed:', error);

    return res.status(400).json({
      error: error.message || 'Could not drop from tournament'
    });
  }

  return res.status(200).json(result);
}



    // CONSULTAR SOLICITUDES DE INSCRIPCIÓN
    if (action === 'list_registrations') {
      if (
        typeof tournamentId !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(tournamentId)
      ) {
        return res.status(400).json({
          error: 'Invalid tournament ID'
        });
      }

      const { data: registrations, error } = await supabase
        .from('tournament_registrations')
        .select('*')
        .eq('tournament_id', tournamentId)
        .order('registered_at', { ascending: false });

      if (error) {
        console.error('Registration list failed:', error.message);
        return res.status(500).json({
          error: 'Could not load registrations'
        });
      }

      const telegramIds = [
        ...new Set(registrations.map((item) => item.telegram_id))
      ];

      let profiles = [];

      if (telegramIds.length > 0) {
        const { data, error: profilesError } = await supabase
          .from('profiles')
          .select(
            'telegram_id, username, first_name, last_name, photo_url, display_name, nickname, specialty'
          )
          .in('telegram_id', telegramIds);

        if (profilesError) {
          console.error('Registration profiles failed:', profilesError.message);
          return res.status(500).json({
            error: 'Could not load registered players'
          });
        }

        profiles = data || [];
      }

      const profileMap = new Map(
        profiles.map((profile) => [
          String(profile.telegram_id),
          profile
        ])
      );

      const result = registrations.map((registration) => ({
        ...registration,
        player: profileMap.get(String(registration.telegram_id)) || null
      }));

      return res.status(200).json({
        success: true,
        registrations: result
      });
    }

    // APROBAR O RECHAZAR INSCRIPCIÓN
    if (action === 'review_registration') {
      if (
        typeof registrationId !== 'string' ||
        !/^[0-9a-f-]{36}$/i.test(registrationId) ||
        !['approved', 'rejected'].includes(decision)
      ) {
        return res.status(400).json({
          error: 'Invalid registration or decision'
        });
      }

      const { data: registration, error: registrationError } = await supabase
        .from('tournament_registrations')
        .select('id, tournament_id, status')
        .eq('id', registrationId)
        .single();

      if (registrationError || !registration) {
        return res.status(404).json({
          error: 'Registration not found'
        });
      }

      if (registration.status !== 'pending') {
        return res.status(400).json({
          error: 'This registration has already been reviewed'
        });
      }

      if (decision === 'approved') {
        const { data: event, error: eventError } = await supabase
          .from('tournaments')
          .select('id, status, max_participants')
          .eq('id', registration.tournament_id)
          .single();

        if (eventError || !event) {
          return res.status(404).json({
            error: 'Tournament not found'
          });
        }

        if (event.status !== 'planned') {
          return res.status(400).json({
            error: 'This tournament is no longer accepting approvals'
          });
        }

        if (event.max_participants !== null) {
          const { count, error: countError } = await supabase
            .from('tournament_registrations')
            .select('id', { count: 'exact', head: true })
            .eq('tournament_id', registration.tournament_id)
            .eq('status', 'approved');

          if (countError) {
            return res.status(500).json({
              error: 'Could not verify tournament capacity'
            });
          }

          if (count >= event.max_participants) {
            return res.status(400).json({
              error: 'Tournament is full'
            });
          }
        }
      }

           const { data: updated, error: updateError } = await supabase
        .from('tournament_registrations')
        .update({
          status: decision,
          reviewed_by: operator.telegram_id,
          reviewed_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', registrationId)
        .eq('status', 'pending')
        .select('*')
        .maybeSingle();

      if (updateError) {
        console.error('Registration review failed:', updateError);

        return res.status(500).json({
          error: 'Could not review registration'
        });
      }

      if (!updated) {
        return res.status(409).json({
          error: 'Registration has already been reviewed'
        });
      }

      return res.status(200).json({
        success: true,
        registration: updated
      });
    }

    return res.status(400).json({
      error: 'Invalid action'
    });
  } catch (error) {
    console.error('Admin tournaments endpoint error:', error.message);
    return res.status(500).json({
      error: 'Internal server error'
    });
  }
}
