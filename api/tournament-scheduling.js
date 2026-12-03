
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

function validUUID(value) {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

function findAvailabilityMatches(player1Slots, player2Slots, deadline) {
  const SLOT_DURATION = 2 * 60 * 60 * 1000;
  const STEP_DURATION = 30 * 60 * 1000;

  const matches = new Map();

  for (const slot1 of player1Slots) {
    const start1 = Date.parse(slot1.available_from);
    const end1 = Date.parse(slot1.available_until);

    for (const slot2 of player2Slots) {
      const start2 = Date.parse(slot2.available_from);
      const end2 = Date.parse(slot2.available_until);

      const overlapStart = Math.max(start1, start2);
      const overlapEnd = Math.min(end1, end2, deadline);

      if (overlapEnd - overlapStart < SLOT_DURATION) {
        continue;
      }

      let candidateStart =
        Math.ceil(overlapStart / STEP_DURATION) * STEP_DURATION;

      while (candidateStart + SLOT_DURATION <= overlapEnd) {
        const candidateEnd = candidateStart + SLOT_DURATION;

        matches.set(candidateStart, {
          slot_start: new Date(candidateStart).toISOString(),
          slot_end: new Date(candidateEnd).toISOString()
        });

        candidateStart += STEP_DURATION;
      }
    }
  }

  return [...matches.values()].sort(
    (a, b) => Date.parse(a.slot_start) - Date.parse(b.slot_start)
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
  action,
  matchId,
  availabilityFrom,
  availabilityUntil,
  slotStart,
  slotEnd,
  scheduleId,
      staffSlotStart,
staffReason
} = req.body || {};

  const allowedActions = [
  'get_schedule_data',
  'add_availability',
  'find_common_availability',
  'create_schedule_proposal',
  'accept_schedule',
  'reject_schedule',
  'staff_set_schedule'
];
    if (
      !initData ||
      !allowedActions.includes(action) ||
      !validUUID(matchId)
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

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('telegram_id, role')
      .eq('telegram_id', String(user.id))
      .single();

    if (profileError || !profile) {
      return res.status(403).json({
        error: 'Profile not found'
      });
    }

    const { data: match, error: matchError } = await supabase
      .from('tournament_matches')
      .select('*')
      .eq('id', matchId)
      .single();

    if (matchError || !match) {
      return res.status(404).json({
        error: 'Match not found'
      });
    }

    const userId = String(user.id);

    const isPlayer =
      String(match.player1_telegram_id) === userId ||
      String(match.player2_telegram_id) === userId;

    const isStaff = ['admin', 'staff'].includes(profile.role);

    if (!isPlayer && !isStaff) {
      return res.status(403).json({
        error: 'Match access required'
      });
    }
      const { data: tournament, error: tournamentError } = await supabase
      .from('tournaments')
      .select('id, name, status, current_round')
      .eq('id', match.tournament_id)
      .single();

    if (tournamentError || !tournament) {
      return res.status(404).json({
        error: 'Tournament not found'
      });
    }

    const { data: round, error: roundError } = await supabase
      .from('tournament_rounds')
      .select('*')
      .eq('tournament_id', match.tournament_id)
      .eq('round_number', match.round_number)
      .maybeSingle();

        if (roundError) {
      throw roundError;
    }
   
if (action === 'staff_set_schedule') {
  if (!isStaff) {
    return res.status(403).json({
      error: 'Administrator or staff access required'
    });
  }

  const staffStartTime =
    typeof staffSlotStart === 'string'
      ? Date.parse(staffSlotStart)
      : NaN;

  if (
    !Number.isFinite(staffStartTime) ||
    staffStartTime <= Date.now()
  ) {
    return res.status(400).json({
      error: 'Schedule start must be a valid future date'
    });
  }

  if (
    typeof staffReason !== 'string' ||
    staffReason.trim().length < 3
  ) {
    return res.status(400).json({
      error: 'A reason of at least 3 characters is required'
    });
  }

  const { data: result, error: staffScheduleError } =
    await supabase.rpc('staff_set_tournament_match_schedule', {
      p_match_id: matchId,
      p_slot_start: new Date(staffSlotStart).toISOString(),
      p_actor_id: userId,
      p_reason: staffReason.trim()
    });

  if (staffScheduleError) {
    console.error('Staff schedule error:', staffScheduleError);

    return res.status(400).json({
      error: 'Could not set match schedule'
    });
  }

  return res.status(200).json({
    success: true,
    result
  });
}

if (action === 'accept_schedule') {
  if (!isPlayer) {
    return res.status(403).json({
      error: 'Only match participants can accept a schedule'
    });
  }

  if (!validUUID(scheduleId)) {
    return res.status(400).json({
      error: 'Invalid schedule ID'
    });
  }

  const { data: registration, error: registrationError } =
    await supabase
      .from('tournament_registrations')
      .select('status')
      .eq('tournament_id', match.tournament_id)
      .eq('telegram_id', userId)
      .maybeSingle();

  if (registrationError) {
    console.error('Registration lookup error:', registrationError);

    return res.status(500).json({
      error: 'Could not verify registration'
    });
  }

  if (!registration || registration.status !== 'approved') {
    return res.status(403).json({
      error: 'Approved registration required'
    });
  }

  const { data: result, error: acceptError } =
    await supabase.rpc('accept_tournament_match_schedule', {
      p_match_id: matchId,
      p_schedule_id: scheduleId,
      p_actor_id: userId
    });

  if (acceptError) {
    console.error('Schedule acceptance error:', acceptError);

    return res.status(400).json({
      error: acceptError.message || 'Could not accept schedule'
    });
  }

  return res.status(200).json({
    success: true,
    result
  });
}
    
if (action === 'reject_schedule') {
  if (!isPlayer) {
    return res.status(403).json({
      error: 'Only match participants can reject a schedule'
    });
  }

  if (!validUUID(scheduleId)) {
    return res.status(400).json({
      error: 'Invalid schedule ID'
    });
  }

  const { data: registration, error: registrationError } =
    await supabase
      .from('tournament_registrations')
      .select('status')
      .eq('tournament_id', match.tournament_id)
      .eq('telegram_id', userId)
      .maybeSingle();

  if (registrationError) {
    console.error('Registration lookup error:', registrationError);

    return res.status(500).json({
      error: 'Could not verify registration'
    });
  }

  if (!registration || registration.status !== 'approved') {
    return res.status(403).json({
      error: 'Approved registration required'
    });
  }

  const { data: result, error: rejectError } =
    await supabase.rpc('reject_tournament_match_schedule', {
      p_match_id: matchId,
      p_schedule_id: scheduleId,
      p_actor_id: userId
    });

  if (rejectError) {
    console.error('Schedule rejection error:', rejectError);

    return res.status(400).json({
      error: rejectError.message || 'Could not reject schedule'
    });
  }

  return res.status(200).json({
    success: true,
    result
  });
}


  if (action === 'get_schedule_data') {
  const [
    availabilityResult,
    schedulesResult,
    eventsResult
  ] = await Promise.all([
    supabase
      .from('tournament_match_availability')
      .select('*')
      .eq('match_id', matchId)
      .eq('is_active', true)
      .order('available_from', { ascending: true }),

    supabase
      .from('tournament_match_schedules')
      .select('*')
      .eq('match_id', matchId)
      .order('schedule_version', { ascending: false }),

    supabase
      .from('tournament_match_schedule_events')
      .select('*')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true })
  ]);

  if (
    availabilityResult.error ||
    schedulesResult.error ||
    eventsResult.error
  ) {
    console.error('Schedule data loading error:', {
      availability: availabilityResult.error,
      schedules: schedulesResult.error,
      events: eventsResult.error
    });

    return res.status(500).json({
      error: 'Could not load match schedule data'
    });
  }

  return res.status(200).json({
    success: true,
    match,
    tournament,
    round,
    availability: availabilityResult.data || [],
    schedules: schedulesResult.data || [],
    events: eventsResult.data || []
  });
}
        // Registrar disponibilidad individual.
    if (action === 'add_availability') {

      if (!isPlayer) {
        return res.status(403).json({
          error: 'Only match participants can submit availability'
        });
      }

      if (
        match.status !== 'scheduled' ||
        match.result_status !== 'pending' ||
        tournament.status !== 'in_progress'
      ) {
        return res.status(400).json({
          error: 'Match is not available for scheduling'
        });
      }
            const { data: approvedRegistrations, error: registrationsError } =
        await supabase
          .from('tournament_registrations')
          .select('telegram_id')
          .eq('tournament_id', tournament.id)
          .in('telegram_id', [
            match.player1_telegram_id,
            match.player2_telegram_id
          ])
          .eq('status', 'approved');

      if (registrationsError) {
        throw registrationsError;
      }

      const approvedPlayerIds = new Set(
        (approvedRegistrations || []).map(item =>
          String(item.telegram_id)
        )
      );

      if (
        !approvedPlayerIds.has(String(match.player1_telegram_id)) ||
        !approvedPlayerIds.has(String(match.player2_telegram_id))
      ) {
        return res.status(403).json({
          error: 'Both match participants must have approved registrations'
        });
      }

      if (
        !round ||
        round.status !== 'in_progress' ||
        !round.deadline_at
      ) {
        return res.status(400).json({
          error: 'Round deadline is not configured'
        });
      }

      const startTime = Date.parse(availabilityFrom);
      const endTime = Date.parse(availabilityUntil);
      const deadlineTime = Date.parse(round.deadline_at);

      if (
        !Number.isFinite(startTime) ||
        !Number.isFinite(endTime) ||
        !Number.isFinite(deadlineTime) ||
        startTime <= Date.now() ||
        endTime <= startTime ||
        endTime > deadlineTime
      ) {
        return res.status(400).json({
          error: 'Invalid availability range'
        });
      }

      const { data: registration, error: registrationError } =
        await supabase
          .from('tournament_registrations')
          .select('status')
          .eq('tournament_id', match.tournament_id)
          .eq('telegram_id', userId)
          .maybeSingle();

      if (
        registrationError ||
        !registration ||
        registration.status !== 'approved'
      ) {
        return res.status(403).json({
          error: 'Approved registration required'
        });
      }

      const { data: savedAvailability, error: saveError } =
        await supabase
          .from('tournament_match_availability')
          .insert({
            match_id: matchId,
            player_telegram_id: userId,
            available_from: new Date(startTime).toISOString(),
            available_until: new Date(endTime).toISOString()
          })
          .select()
          .single();

      if (saveError) {
        throw saveError;
      }

      return res.status(201).json({
        success: true,
        availability: savedAvailability
      });
    }

    const { data: availability, error: availabilityError } = await supabase
      .from('tournament_match_availability')
      .select('*')
      .eq('match_id', matchId)
      .eq('is_active', true);

    if (availabilityError) {
      throw availabilityError;
    }
        if (action === 'find_common_availability') {

            if (
        tournament.status !== 'in_progress' ||
        !round ||
        !round.deadline_at ||
        round.status !== 'in_progress'
      ) {
        return res.status(400).json({
          error: 'Round deadline is not configured'
        });
      }

      if (match.status !== 'scheduled' || match.result_status !== 'pending') {
        return res.status(400).json({
          error: 'Match is not available for scheduling'
        });
      }
                const { data: approvedRegistrations, error: registrationsError } =
        await supabase
          .from('tournament_registrations')
          .select('telegram_id')
          .eq('tournament_id', tournament.id)
          .in('telegram_id', [
            match.player1_telegram_id,
            match.player2_telegram_id
          ])
          .eq('status', 'approved');

      if (registrationsError) {
        throw registrationsError;
      }

      const approvedPlayerIds = new Set(
        (approvedRegistrations || []).map(item =>
          String(item.telegram_id)
        )
      );

      if (
        !approvedPlayerIds.has(String(match.player1_telegram_id)) ||
        !approvedPlayerIds.has(String(match.player2_telegram_id))
      ) {
        return res.status(403).json({
          error: 'Both match participants must have approved registrations'
        });
      }

      const player1Id = String(match.player1_telegram_id);
      const player2Id = String(match.player2_telegram_id);

      const player1Slots = (availability || []).filter(
        item => String(item.player_telegram_id) === player1Id
      );

      const player2Slots = (availability || []).filter(
        item => String(item.player_telegram_id) === player2Id
      );

      const commonSlots = findAvailabilityMatches(
        player1Slots,
        player2Slots,
        Date.parse(round.deadline_at)
      );

      return res.status(200).json({
        success: true,
        commonSlots
      });
    }
    
    if (action === 'create_schedule_proposal') {

      if (!isPlayer) {
        return res.status(403).json({
          error: 'Only match participants can propose a schedule'
        });
      }

      if (
        match.status !== 'scheduled' ||
        match.result_status !== 'pending' ||
        tournament.status !== 'in_progress' ||
        !round ||
        round.status !== 'in_progress' ||
        !round.deadline_at
      ) {
        return res.status(400).json({
          error: 'Match is not available for scheduling'
        });
      }

      const startTime = Date.parse(slotStart);
      const endTime = Date.parse(slotEnd);
      const deadlineTime = Date.parse(round.deadline_at);

      if (
        !Number.isFinite(startTime) ||
        !Number.isFinite(endTime) ||
        endTime - startTime !== 2 * 60 * 60 * 1000 ||
        startTime <= Date.now() ||
        endTime > deadlineTime
      ) {
        return res.status(400).json({
          error: 'Invalid schedule proposal'
        });
      }

      
      const { data: pendingProposal, error: pendingProposalError } =
        await supabase
          .from('tournament_match_schedules')
          .select('id')
          .eq('match_id', matchId)
          .eq('status', 'proposed')
          .maybeSingle();

      if (pendingProposalError) {
        throw pendingProposalError;
      }

      if (pendingProposal) {
        return res.status(409).json({
          error: 'There is already a schedule proposal awaiting confirmation'
        });
      }

     const { data: latestSchedule, error: latestScheduleError } =
  await supabase
    .from('tournament_match_schedules')
    .select('schedule_version')
    .eq('match_id', matchId)
    .order('schedule_version', { ascending: false })
    .limit(1)
    .maybeSingle();

if (latestScheduleError) {
  throw latestScheduleError;
}

const nextScheduleVersion =
  (latestSchedule?.schedule_version || 0) + 1;

const player1Id = String(match.player1_telegram_id);
      const player2Id = String(match.player2_telegram_id);

      const player1Slots = (availability || []).filter(
        item => String(item.player_telegram_id) === player1Id
      );

      const player2Slots = (availability || []).filter(
        item => String(item.player_telegram_id) === player2Id
      );

      const commonSlots = findAvailabilityMatches(
        player1Slots,
        player2Slots,
        deadlineTime
      );

      const selectedSlot = commonSlots.find(slot =>
        Date.parse(slot.slot_start) === startTime &&
        Date.parse(slot.slot_end) === endTime
      );

      if (!selectedSlot) {
        return res.status(400).json({
          error: 'The proposed time is not a common availability'
        });
      }

      const confirmationFields = {
        player1_confirmed_at:
          userId === player1Id ? new Date().toISOString() : null,
        player2_confirmed_at:
          userId === player2Id ? new Date().toISOString() : null
      };

      const { data: newSchedule, error: scheduleError } =
        await supabase
          .from('tournament_match_schedules')
          .insert({
            match_id: matchId,
            slot_start: selectedSlot.slot_start,
            slot_end: selectedSlot.slot_end,
            status: 'proposed',
            proposed_by: userId,
           schedule_version: nextScheduleVersion,
            ...confirmationFields
          })
          .select()
          .single();

      if (scheduleError) {
        if (scheduleError.code === '23505') {
          return res.status(409).json({
            error: 'An active schedule already exists'
          });
        }

        throw scheduleError;
      }

      const { error: eventError } = await supabase
        .from('tournament_match_schedule_events')
        .insert({
          match_id: matchId,
          schedule_id: newSchedule.id,
          actor_telegram_id: userId,
          event_type: 'schedule_proposed',
                    event_data: {
            slot_start: selectedSlot.slot_start,
            slot_end: selectedSlot.slot_end,
            schedule_version: nextScheduleVersion
          }
        });

      if (eventError) {
        await supabase
          .from('tournament_match_schedules')
          .update({
            status: 'cancelled'
          })
          .eq('id', newSchedule.id);

        throw eventError;
      }

      return res.status(201).json({
        success: true,
        schedule: newSchedule
      });
    }


    const { data: schedules, error: schedulesError } = await supabase
      .from('tournament_match_schedules')
      .select('*')
      .eq('match_id', matchId)
      .in('status', ['proposed', 'confirmed'])
      .order('created_at', { ascending: false });

    if (schedulesError) {
      throw schedulesError;
    }

    const { data: checkins, error: checkinsError } = await supabase
      .from('tournament_match_checkins')
      .select('*')
      .eq('match_id', matchId);

    if (checkinsError) {
      throw checkinsError;
    }

    const { data: scheduleEvents, error: eventsError } = await supabase
      .from('tournament_match_schedule_events')
      .select('*')
      .eq('match_id', matchId)
      .order('created_at', { ascending: true });

    if (eventsError) {
      throw eventsError;
    }

    // Los jugadores solo reciben sus propias disponibilidades.
    // Admin y staff pueden consultar las de ambos.
    const visibleAvailability = isStaff
      ? availability || []
      : (availability || []).filter(
          item => String(item.player_telegram_id) === userId
        );

    return res.status(200).json({
      success: true,
      tournament,
      round,
      match,
      availability: visibleAvailability,
      schedules: schedules || [],
      checkins: checkins || [],
      scheduleEvents: scheduleEvents || []
    });

  } catch (error) {
    console.error('Tournament scheduling error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
}
