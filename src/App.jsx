
import { useEffect, useState } from 'react';
import { supabase } from './supabase';

const sections = [
  { id: 'inicio', icon: '⌂', label: 'Inicio' },
  { id: 'torneos', icon: '🏆', label: 'Torneos' },
  { id: 'jugadores', icon: '👥', label: 'Jugadores' },
  { id: 'ranking', icon: '📊', label: 'Ranking' },
];

const roleLabels = {
  admin: 'ADMINISTRADOR',
  staff: 'STAFF',
  player: 'JUGADOR',
};

export default function App() {
  const [active, setActive] = useState('inicio');
  const [profile, setProfile] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
    // Autenticación web mediante Supabase.
  const [authMode, setAuthMode] = useState('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');

  const [players, setPlayers] = useState([]);
  const [playersStatus, setPlayersStatus] = useState('idle');
  const [playersError, setPlayersError] = useState('');
  const [search, setSearch] = useState('');

  const [editing, setEditing] = useState(false);
  const [nickname, setNickname] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');

  // Estado del panel de administración.
  const [adminMembers, setAdminMembers] = useState([]);
  const [adminStatus, setAdminStatus] = useState('idle');
  const [adminError, setAdminError] = useState('');
  const [adminMessage, setAdminMessage] = useState('');
  const [adminSearch, setAdminSearch] = useState('');
  const [adminRoleFilter, setAdminRoleFilter] = useState('all');
  const [adminSavingId, setAdminSavingId] = useState(null);
  const [selectedMember, setSelectedMember] = useState(null);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [playerStats, setPlayerStats] = useState([]);
const [statsStatus, setStatsStatus] = useState('idle');
  const [editingMember, setEditingMember] = useState(false);
const [memberNickname, setMemberNickname] = useState('');
const [memberSpecialty, setMemberSpecialty] = useState('');
const [memberBio, setMemberBio] = useState('');
const [memberSaving, setMemberSaving] = useState(false);
const [memberSaveMessage, setMemberSaveMessage] = useState('');

  const tg = window.Telegram?.WebApp;
  const isAdmin = profile?.role === 'admin';
  
  async function handleWebLogin(event) {
    event.preventDefault();

    setAuthLoading(true);
    setAuthError('');
    setAuthMessage('');

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: authEmail.trim(),
        password: authPassword
      });

      if (error) {
        throw error;
      }

      window.location.reload();
    } catch (err) {
      setAuthError(err.message || 'No se pudo iniciar sesión');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleWebRegister(event) {
    event.preventDefault();

    setAuthLoading(true);
    setAuthError('');
    setAuthMessage('');

    try {
      const { error } = await supabase.auth.signUp({
        email: authEmail.trim(),
        password: authPassword,
        options: {
          emailRedirectTo: window.location.origin
        }
      });

      if (error) {
        throw error;
      }

      setAuthMessage(
        'Registro recibido. Revisa tu correo para confirmar la cuenta.'
      );
    } catch (err) {
      setAuthError(err.message || 'No se pudo crear la cuenta');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleWebPasswordRecovery() {
    setAuthLoading(true);
    setAuthError('');
    setAuthMessage('');

    try {
      if (!authEmail.trim()) {
        throw new Error('Introduce primero tu correo electrónico');
      }

      const { error } = await supabase.auth.resetPasswordForEmail(
        authEmail.trim(),
        {
          redirectTo: window.location.origin
        }
      );

      if (error) {
        throw error;
      }

      setAuthMessage(
        'Si existe una cuenta con ese correo, recibirás instrucciones para recuperar la contraseña.'
      );
    } catch (err) {
      setAuthError(err.message || 'No se pudo solicitar la recuperación');
    } finally {
      setAuthLoading(false);
    }
  }


  const navigation = isAdmin
    ? [...sections, { id: 'admin', icon: '🛡️', label: 'Admin' }]
    : sections;


  useEffect(() => {
    let cancelled = false;

    async function authenticate() {
      try {
        let response;
        let result;

        if (tg?.initData) {
          // Acceso desde Telegram.
          tg.ready();
          tg.expand();

          response = await fetch('/api/telegram-auth', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              initData: tg.initData
            })
          });
        } else {
          // Acceso desde Chrome u otro navegador.
          const {
            data: { session },
            error: sessionError
          } = await supabase.auth.getSession();

          if (sessionError) {
            throw sessionError;
          }

          if (!session?.access_token) {
            if (!cancelled) {
              setStatus('login-required');
            }
            return;
          }

          response = await fetch('/api/telegram-auth', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${session.access_token}`
            }
          });
        }

        result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error || 'No se pudo verificar la sesión'
          );
        }

        if (!result.profile) {
          if (!cancelled) {
            setStatus('profile-required');
          }
          return;
        }

        if (!cancelled) {
          setProfile(result.profile);
          setNickname(result.profile.nickname || '');
          setSpecialty(result.profile.specialty || '');
          setBio(result.profile.bio || '');

          if (tg?.initData) {
            const startParam =
              tg.initDataUnsafe?.start_param || '';

            if (startParam.startsWith('match_')) {
              const incomingMatchId = startParam.slice(6);

              if (
                /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(incomingMatchId)
              ) {
                setHighlightedMatchId(incomingMatchId);
              }
            }
          }

          setStatus('authenticated');
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message);
          setStatus('error');
        }
      }
    }

    authenticate();

    return () => {
      cancelled = true;
    };
  }, []);

  // Gestión de torneos
const [tournaments, setTournaments] = useState([]);
  // Visualización de enfrentamientos
const [selectedDrawTournament, setSelectedDrawTournament] = useState(null);
const [tournamentDrawData, setTournamentDrawData] = useState(null);
const [drawLoading, setDrawLoading] = useState(false);
const [drawViewError, setDrawViewError] = useState('');
  const [matchScheduleData, setMatchScheduleData] = useState(null);
const [scheduleLoading, setScheduleLoading] = useState(false);
  const [selectedScheduleMatch, setSelectedScheduleMatch] = useState(null);
  // Gestión de equipos Pokémon
const [teamPaste, setTeamPaste] = useState('');
const [teamData, setTeamData] = useState(null);
const [teamLoading, setTeamLoading] = useState(false);
const [teamSaving, setTeamSaving] = useState(false);
const [teamError, setTeamError] = useState('');
const [teamMessage, setTeamMessage] = useState('');
const [teamEditorMode, setTeamEditorMode] = useState('showdown');
  // Visualización del equipo rival
const [opponentTeamData, setOpponentTeamData] = useState(null);
const [opponentTeamLoading, setOpponentTeamLoading] = useState(false);
const [opponentTeamError, setOpponentTeamError] = useState('');
  const [availabilityFrom, setAvailabilityFrom] = useState('');
const [availabilityUntil, setAvailabilityUntil] = useState('');

const [commonScheduleSlots, setCommonScheduleSlots] = useState([]);
const [selectedCommonSlot, setSelectedCommonSlot] = useState(null);
const [scheduleError, setScheduleError] = useState('');
const [scheduleMessage, setScheduleMessage] = useState('');
const [scheduleActionLoading, setScheduleActionLoading] = useState(false);
  const [highlightedMatchId, setHighlightedMatchId] = useState(null);
const [tournamentsStatus, setTournamentsStatus] = useState('idle');
const [tournamentsError, setTournamentsError] = useState('');
  const [myRegistrations, setMyRegistrations] = useState([]);
const [registeringTournament, setRegisteringTournament] = useState('');
  const [withdrawingTournament, setWithdrawingTournament] = useState(null);
  const [droppingTournament, setDroppingTournament] = useState(null);
  const [generatingDraw, setGeneratingDraw] = useState(null);
const [drawMessage, setDrawMessage] = useState('');
const [drawError, setDrawError] = useState('');
const [registrationMessage, setRegistrationMessage] = useState('');
  const [roundDurationDays, setRoundDurationDays] = useState({});
const [openingRound, setOpeningRound] = useState(null);
const [roundMessage, setRoundMessage] = useState('');
const [roundError, setRoundError] = useState('');
  const [closingRound, setClosingRound] = useState(null);
  const [resultPlayer1Score, setResultPlayer1Score] = useState('');
const [resultPlayer2Score, setResultPlayer2Score] = useState('');
const [resultSubmitting, setResultSubmitting] = useState(false);
  // Mantenimiento de torneos
const [maintenanceTarget, setMaintenanceTarget] = useState(null);
const [maintenanceConfirmText, setMaintenanceConfirmText] = useState('');
const [maintenanceLoading, setMaintenanceLoading] = useState(false);
const [maintenanceError, setMaintenanceError] = useState('');

const [selectedTournament, setSelectedTournament] = useState(null);
const [tournamentRegistrations, setTournamentRegistrations] = useState([]);
const [registrationsStatus, setRegistrationsStatus] = useState('idle');
  const [registrationActionLoading, setRegistrationActionLoading] = useState('');
const [registrationError, setRegistrationError] = useState('');
  // Formulario de creación de torneos
const [showTournamentForm, setShowTournamentForm] = useState(false);
const [tournamentForm, setTournamentForm] = useState({
  name: '',
  game: 'Pokémon Champions',
  format: 'VGC',
  starts_at: '',
  registration_opens_at: '',
  registration_closes_at: '',
  max_participants: '',

  // Configuración de enfrentamientos
  pairing_system: 'league',
  league_legs: 1,
  swiss_rounds_mode: 'auto',
  swiss_rounds: 3
});
const [creatingTournament, setCreatingTournament] = useState(false);
const [createTournamentError, setCreateTournamentError] = useState('');
  const [createTournamentMessage, setCreateTournamentMessage] = useState('');
  async function tournamentApiRequest(payload) {
  const headers = {
    'Content-Type': 'application/json'
  };

  const body = { ...payload };

  if (tg?.initData) {
    body.initData = tg.initData;
  } else {
    const {
      data: { session },
      error: sessionError
    } = await supabase.auth.getSession();

    if (sessionError) {
      throw sessionError;
    }

    if (!session?.access_token) {
      throw new Error(
        'Tu sesión ha caducado. Inicia sesión de nuevo.'
      );
    }

    headers.Authorization = `Bearer ${session.access_token}`;
  }

  return fetch('/api/admin-tournaments', {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
}
  
useEffect(() => {
  if (
    active !== 'torneos' ||
    status !== 'authenticated'
  ) {
    return;
  }

  let cancelled = false;

  async function loadTournaments() {
    setTournamentsStatus('loading');
    setTournamentsError('');

    try {
      const response = await tournamentApiRequest({
        action: 'list_tournaments'
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'No se pudieron cargar los torneos'
        );
      }

      if (!cancelled) {
        setTournaments(result.tournaments || []);
        setMyRegistrations(result.registrations || []);
        setTournamentsStatus('success');
      }
    } catch (error) {
      console.error('Error loading tournaments:', error);

      if (!cancelled) {
        setTournamentsError(error.message);
        setTournamentsStatus('error');
      }
    }
  }

  loadTournaments();

  return () => {
    cancelled = true;
  };
}, [active, status]);

  async function executeTournamentMaintenance() {
  if (!maintenanceTarget || maintenanceLoading) return;

  const { action, tournamentId } = maintenanceTarget;

  const confirmationByAction = {
    cancel_tournament: 'CANCELAR TORNEO',
    delete_tournament: 'ELIMINAR TORNEO',
    reset_tournament_data: 'REINICIAR TODOS LOS TORNEOS'
  };

  const requiredConfirmation = confirmationByAction[action];

  if (
    !requiredConfirmation ||
    maintenanceConfirmText !== requiredConfirmation
  ) {
    setMaintenanceError(
      `Escribe exactamente: ${requiredConfirmation || 'CONFIRMACIÓN INVÁLIDA'}`
    );
    return;
  }

  setMaintenanceLoading(true);
  setMaintenanceError('');

  try {
    const headers = {
  'Content-Type': 'application/json'
};

const body = {
  action,
  tournamentId,
  confirmationText: maintenanceConfirmText
};

if (tg?.initData) {
  body.initData = tg.initData;
} else {
  const {
    data: { session },
    error: sessionError
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (!session?.access_token) {
    throw new Error(
      'Tu sesión ha caducado. Inicia sesión de nuevo.'
    );
  }

  headers.Authorization = `Bearer ${session.access_token}`;
}

const response = await fetch('/api/admin-tournaments', {
  method: 'POST',
  headers,
  body: JSON.stringify(body)
});

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo completar el mantenimiento'
      );
    }

    // La operación se ha completado: cerrar la confirmación.
    setMaintenanceTarget(null);
    setMaintenanceConfirmText('');
    setMaintenanceError('');

    if (
      action === 'delete_tournament' &&
      selectedTournament?.id === tournamentId
    ) {
      setSelectedTournament(null);
      setTournamentRegistrations([]);
    }

    if (action === 'reset_tournament_data') {
      setSelectedTournament(null);
      setTournamentRegistrations([]);
      setSelectedDrawTournament(null);
      setTournamentDrawData(null);
      setMyRegistrations([]);
    }

    // Actualizar la lista de torneos.
    try {
      const refreshHeaders = {
  'Content-Type': 'application/json'
};

const refreshBody = {
  action: 'list_tournaments'
};

if (tg?.initData) {
  refreshBody.initData = tg.initData;
} else {
  const {
    data: { session },
    error: sessionError
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (!session?.access_token) {
    throw new Error(
      'Tu sesión ha caducado. Inicia sesión de nuevo.'
    );
  }

  refreshHeaders.Authorization = `Bearer ${session.access_token}`;
}

const refreshResponse = await fetch('/api/admin-tournaments', {
  method: 'POST',
  headers: refreshHeaders,
  body: JSON.stringify(refreshBody)
});

      const refreshResult = await refreshResponse.json();

      if (!refreshResponse.ok) {
        throw new Error(
          refreshResult.error || 'No se pudo actualizar la lista'
        );
      }

      setTournaments(refreshResult.tournaments || []);
      setMyRegistrations(refreshResult.registrations || []);
      setTournamentsStatus('success');

    } catch (refreshError) {
      console.error(
        'Tournament list refresh error:',
        refreshError
      );
      setTournamentsStatus('error');
    }

  } catch (error) {
    console.error('Tournament maintenance error:', error);
    setMaintenanceError(error.message);

  } finally {
    setMaintenanceLoading(false);
  }
}

 // Cargar el directorio de jugadores.
useEffect(() => {
  if (active !== 'jugadores' || status !== 'authenticated') return;

  let cancelled = false;

  async function loadPlayers() {
    setPlayersStatus('loading');
    setPlayersError('');

    try {
      const headers = {
        'Content-Type': 'application/json'
      };

      const body = {};

      if (tg?.initData) {
        body.initData = tg.initData;
      } else {
        const {
          data: { session },
          error: sessionError
        } = await supabase.auth.getSession();

        if (sessionError) {
          throw sessionError;
        }

        if (!session?.access_token) {
          throw new Error('Tu sesión ha caducado. Inicia sesión de nuevo.');
        }

        headers.Authorization = `Bearer ${session.access_token}`;
      }

      const response = await fetch('/api/players', {
        method: 'POST',
        headers,
        body: JSON.stringify(body)
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'No se pudieron cargar los jugadores');
      }

      if (!cancelled) {
        setPlayers(result.players || []);
        setPlayersStatus('success');
      }
    } catch (err) {
      if (!cancelled) {
        setPlayersError(err.message);
        setPlayersStatus('error');
      }
    }
  }

  loadPlayers();

  return () => {
    cancelled = true;
  };
}, [active, status]);
  


useEffect(() => {
  if (
    (active !== 'jugadores' && active !== 'ranking') ||
    status !== 'authenticated'
  ) {
    return;
  }

  let cancelled = false;

  async function loadPlayerStats() {
    setStatsStatus('loading');

    try {
      const headers = {
        'Content-Type': 'application/json'
      };

      const body = {};

      if (tg?.initData) {
        body.initData = tg.initData;
      } else {
        const {
          data: { session },
          error: sessionError
        } = await supabase.auth.getSession();

        if (sessionError) {
          throw sessionError;
        }

        if (!session?.access_token) {
          throw new Error(
            'Tu sesión ha caducado. Inicia sesión de nuevo.'
          );
        }

        headers.Authorization = `Bearer ${session.access_token}`;
      }

      const response = await fetch('/api/player-stats', {
        method: 'POST',
        headers,
        body: JSON.stringify(body)
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'No se pudieron cargar las estadísticas'
        );
      }

      if (!cancelled) {
        setPlayerStats(result.stats || []);
        setStatsStatus('success');
      }
    } catch (error) {
      console.error('Error loading player stats:', error);

      if (!cancelled) {
        setStatsStatus('error');
      }
    }
  }

  loadPlayerStats();

  return () => {
    cancelled = true;
  };
}, [active, status]);


  // Cargar el panel de administración.
  useEffect(() => {
    if (active !== 'admin' || status !== 'authenticated' || !isAdmin) return;

    let cancelled = false;


async function loadAdminMembers() {
  setAdminStatus('loading');
  setAdminError('');
  setAdminMessage('');

  try {
    const headers = {
      'Content-Type': 'application/json',
    };

    const body = {
      action: 'list',
    };

    if (tg?.initData) {
      body.initData = tg.initData;
    } else {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) {
        throw sessionError;
      }

      if (!session?.access_token) {
        throw new Error(
          'Tu sesión ha caducado. Inicia sesión de nuevo.'
        );
      }

      headers.Authorization = `Bearer ${session.access_token}`;
    }

    const response = await fetch('/api/admin-users', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudieron cargar los miembros'
      );
    }

    if (!cancelled) {
      setAdminMembers(result.players || []);
      setAdminStatus('success');
    }
  } catch (err) {
    if (!cancelled) {
      setAdminError(err.message);
      setAdminStatus('error');
    }
  }
}


    loadAdminMembers();

    return () => {
      cancelled = true;
    };
  }, [active, status, profile?.role]);


async function saveProfile(event) {
  event.preventDefault();
  setSaving(true);
  setSaveMessage('');

  try {
    const headers = {
      'Content-Type': 'application/json'
    };

    let body = {
      nickname,
      specialty,
      bio
    };

    if (tg?.initData) {
      body.initData = tg.initData;
    } else {
      const {
        data: { session },
        error: sessionError
      } = await supabase.auth.getSession();

      if (sessionError) {
        throw sessionError;
      }

      if (!session?.access_token) {
        throw new Error('Tu sesión ha caducado. Inicia sesión de nuevo.');
      }

      headers.Authorization = `Bearer ${session.access_token}`;
    }

    const response = await fetch('/api/profile-update', {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'No se pudo guardar el perfil');
    }

    setProfile(result.profile);
    setNickname(result.profile.nickname || '');
    setSpecialty(result.profile.specialty || '');
    setBio(result.profile.bio || '');
    setEditing(false);
    setSaveMessage('Perfil actualizado correctamente.');

    setPlayers((current) =>
      current.map((player) =>
        player.player_id === result.profile.player_id
          ? { ...player, ...result.profile }
          : player
      )
    );
  } catch (err) {
    setSaveMessage(err.message);
  } finally {
    setSaving(false);
  }
}


  // Cambiar el rol de un miembro desde el servidor.

async function changeMemberRole(member, newRole) {
  if (!isAdmin || !member.player_id || !newRole) return;
  if (member.role === newRole) return;

  setAdminSavingId(member.player_id);
  setAdminMessage('');
  setAdminError('');

  try {
    const headers = {
      'Content-Type': 'application/json'
    };

    const body = {
      action: 'set_role',
      targetPlayerId: member.player_id,
      role: newRole
    };

    if (tg?.initData) {
      body.initData = tg.initData;
    } else {
      const {
        data: { session },
        error: sessionError
      } = await supabase.auth.getSession();

      if (sessionError) throw sessionError;

      if (!session?.access_token) {
        throw new Error('Tu sesión ha caducado. Inicia sesión de nuevo.');
      }

      headers.Authorization = `Bearer ${session.access_token}`;
    }

    const response = await fetch('/api/admin-users', {
      method: 'POST',
      headers,
      body: JSON.stringify(body)
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || 'No se pudo cambiar el rol');
    }

    setAdminMembers((current) =>
      current.map((item) =>
        item.player_id === member.player_id
          ? { ...item, role: result.member.role }
          : item
      )
    );

    setPlayers((current) =>
      current.map((item) =>
        item.player_id === member.player_id
          ? { ...item, role: result.member.role }
          : item
      )
    );

    setAdminMessage(
      `Rol actualizado correctamente para ${member.nickname || member.first_name || 'el miembro'}.`
    );
  } catch (err) {
    setAdminError(err.message);
  } finally {
    setAdminSavingId(null);
  }
}

    function startEditingMember(member) {
    setMemberNickname(member.nickname || '');
    setMemberSpecialty(member.specialty || '');
    setMemberBio(member.bio || '');
    setMemberSaveMessage('');
    setEditingMember(true);
  }
  function closeMemberProfile() {
  setSelectedMember(null);
  setEditingMember(false);
  setMemberNickname('');
  setMemberSpecialty('');
  setMemberBio('');
  setMemberSaveMessage('');
  setMemberSaving(false);
}

  async function saveMemberProfile() {
    if (!isAdmin || !selectedMember || memberSaving) return;

    setMemberSaving(true);
    setMemberSaveMessage('');

    try {
    const headers = {
  'Content-Type': 'application/json'
};

const body = {
  action: 'update_member_profile',
  targetPlayerId: selectedMember.player_id,
  nickname: memberNickname,
  specialty: memberSpecialty,
  bio: memberBio
};

if (tg?.initData) {
  body.initData = tg.initData;
} else {
  const {
    data: { session },
    error: sessionError
  } = await supabase.auth.getSession();

  if (sessionError) throw sessionError;

  if (!session?.access_token) {
    throw new Error('Tu sesión ha caducado. Inicia sesión de nuevo.');
  }

  headers.Authorization = `Bearer ${session.access_token}`;
}

const response = await fetch('/api/admin-users', {
  method: 'POST',
  headers,
  body: JSON.stringify(body)
});

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'No se pudo actualizar el perfil');
      }

     setAdminMembers(current =>
  current.map(member =>
    member.player_id === result.member.player_id
      ? { ...member, ...result.member }
      : member
  )
);

setAdminMembers(current =>
  current.map(member =>
    member.player_id === result.member.player_id
      ? { ...member, ...result.member }
      : member
  )
);

setPlayers(current =>
  current.map(member =>
    member.player_id === result.member.player_id
      ? { ...member, ...result.member }
      : member
  )
);

setSelectedMember(result.member);
      setEditingMember(false);
      setMemberSaveMessage('Perfil actualizado correctamente.');
    } catch (error) {
      setMemberSaveMessage(error.message);
    } finally {
      setMemberSaving(false);
    }
  }

  const name =
    profile?.display_name ||
    profile?.first_name ||
    'Entrenador';

  const filteredPlayers = players.filter((player) => {
    const term = search.toLowerCase().trim();

    const fullName = [
      player.nickname,
      player.display_name,
      player.first_name,
      player.last_name,
      player.username,
    ].filter(Boolean).join(' ').toLowerCase();

    return fullName.includes(term);
  });

  
const filteredAdminMembers = adminMembers.filter((member) => {
  const term = adminSearch.toLowerCase().trim();

  const fullName = [
    member.nickname,
    member.display_name,
    member.first_name,
    member.last_name,
    member.username,
    member.specialty,
    member.role,
  ].filter(Boolean).join(' ').toLowerCase();

  const matchesSearch = fullName.includes(term);
  const matchesRole =
    adminRoleFilter === 'all' || member.role === adminRoleFilter;

  return matchesSearch && matchesRole;
});

const adminStats = {
  total: adminMembers.length,
  admins: adminMembers.filter(m => m.role === 'admin').length,
  staff: adminMembers.filter(m => m.role === 'staff').length,
  players: adminMembers.filter(m => m.role === 'player').length,
};



async function handleCreateTournament(event) {
  event.preventDefault();

  if (creatingTournament) return;

  setCreatingTournament(true);
  setCreateTournamentError('');
  setCreateTournamentMessage('');

  try {
    const response = await tournamentApiRequest({
      action: 'create_tournament',
      tournament: {
        ...tournamentForm,

        starts_at: tournamentForm.starts_at
          ? new Date(tournamentForm.starts_at).toISOString()
          : null,

        registration_opens_at: tournamentForm.registration_opens_at
          ? new Date(tournamentForm.registration_opens_at).toISOString()
          : null,

        registration_closes_at: tournamentForm.registration_closes_at
          ? new Date(tournamentForm.registration_closes_at).toISOString()
          : null,

        max_participants: tournamentForm.max_participants
          ? Number(tournamentForm.max_participants)
          : null,

        league_legs: Number(tournamentForm.league_legs),

        swiss_rounds:
          tournamentForm.pairing_system === 'swiss' &&
          tournamentForm.swiss_rounds_mode === 'manual'
            ? Number(tournamentForm.swiss_rounds)
            : null
      }
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo crear el torneo'
      );
    }

    if (!result.tournament?.id) {
      throw new Error(
        'El servidor no confirmó el torneo creado.'
      );
    }

    setTournaments((previous) => [
      result.tournament,
      ...previous.filter(
        (item) => item.id !== result.tournament.id
      )
    ]);
    setTournamentsStatus('success');
setTournamentsError('');

    setCreateTournamentMessage(
      `El torneo "${result.tournament.name}" se ha creado correctamente.`
    );

    setTournamentForm({
      name: '',
      game: 'Pokémon Champions',
      format: 'VGC',
      starts_at: '',
      registration_opens_at: '',
      registration_closes_at: '',
      max_participants: '',
      pairing_system: 'league',
      league_legs: 1,
      swiss_rounds_mode: 'auto',
      swiss_rounds: 3
    });

  } catch (error) {
    console.error('Tournament creation failed:', error);
    setCreateTournamentError(error.message);

  } finally {
    setCreatingTournament(false);
  }
}

async function loadTournamentRegistrations(tournamentId) {
  setRegistrationsStatus('loading');
  setRegistrationError('');
  setTournamentRegistrations([]);

  try {
   const response = await tournamentApiRequest({
  action: 'list_registrations',
  tournamentId
});

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudieron cargar las inscripciones'
      );
    }

    setTournamentRegistrations(result.registrations || []);
    setRegistrationsStatus('success');

  } catch (error) {
    console.error('Error loading registrations:', error);
    setRegistrationError(error.message);
    setRegistrationsStatus('error');
  }
}
  async function handleReviewRegistration(registrationId, decision) {
  setRegistrationActionLoading(registrationId);
  setRegistrationError('');

  try {
    const response = await tournamentApiRequest({
  action: 'review_registration',
  registrationId,
  decision
});

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo actualizar la inscripción'
      );
    }

    await loadTournamentRegistrations(selectedTournament.id);

  } catch (error) {
    console.error('Registration review failed:', error);
    setRegistrationError(error.message);
  } finally {
    setRegistrationActionLoading('');
  }
}
  async function handleRegisterTournament(tournamentId) {
  setRegisteringTournament(tournamentId);
  setRegistrationMessage('');

  try {
    const response = await tournamentApiRequest({
  action: 'register_for_tournament',
  tournamentId
});

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo completar la inscripción'
      );
    }

    setMyRegistrations((previous) => [
      ...previous.filter(
        (item) => item.tournament_id !== tournamentId
      ),
      result.registration
    ]);

    setRegistrationMessage(
      'Solicitud enviada correctamente. Está pendiente de aprobación.'
    );

  } catch (error) {
    console.error('Tournament registration failed:', error);
    setRegistrationMessage(error.message);
  } finally {
    setRegisteringTournament('');
  }
}
  
async function handleWithdrawRegistration(tournamentId) {
  setWithdrawingTournament(tournamentId);
  setRegistrationMessage('');

  try {
    const response = await tournamentApiRequest({
  action: 'withdraw_registration',
  tournamentId
});
    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error || 'No se pudo retirar la inscripción'
      );
    }

    setMyRegistrations(previous => [
      ...previous.filter(
        registration =>
          registration.tournament_id !== tournamentId
      ),
      data.registration
    ]);

    setRegistrationMessage(
      'Inscripción retirada correctamente.'
    );
  } catch (error) {
    setRegistrationMessage(
      error.message || 'No se pudo retirar la inscripción'
    );
  } finally {
    setWithdrawingTournament(null);
  }
}
  
async function handleDropTournament(tournamentId) {
  const confirmed = window.confirm(
    '¿Estás seguro de que quieres abandonar este torneo? ' +
    'Tu inscripción pasará a DROP y no podrás volver a inscribirte. ' +
    'Tus resultados anteriores se conservarán.'
  );

  if (!confirmed) return;

  setDroppingTournament(tournamentId);
  setRegistrationMessage('');

  try {
   const response = await tournamentApiRequest({
  action: 'drop_from_tournament',
  tournamentId,
  dropReason: ''
});

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error || 'No se pudo abandonar el torneo'
      );
    }

    setMyRegistrations(previous =>
      previous.map(registration =>
        registration.tournament_id === tournamentId
          ? {
              ...registration,
              status: 'dropped',
              dropped_at: new Date().toISOString()
            }
          : registration
      )
    );

    setRegistrationMessage(
      'Has abandonado el torneo correctamente.'
    );
  } catch (error) {
    setRegistrationMessage(
      error.message || 'No se pudo abandonar el torneo'
    );
  } finally {
    setDroppingTournament(null);
  }
}


  
async function handleGenerateDraw(tournament) {
  const confirmed = window.confirm(
    `¿Generar el sorteo de "${tournament.name}"?\n\n` +
    'Esta operación asignará aleatoriamente las semillas ' +
    'y creará los enfrentamientos del torneo. No se podrá repetir.'
  );

  if (!confirmed) return;

  setGeneratingDraw(tournament.id);
  setDrawMessage('');
  setDrawError('');

  try {
   
const headers = {
  'Content-Type': 'application/json'
};

const body = {
  action: 'generate_initial_draw',
  tournamentId: tournament.id
};

if (tg?.initData) {
  body.initData = tg.initData;
} else {
  const {
    data: { session },
    error: sessionError
  } = await supabase.auth.getSession();

  if (sessionError) {
    throw sessionError;
  }

  if (!session?.access_token) {
    throw new Error(
      'Tu sesión ha caducado. Inicia sesión de nuevo.'
    );
  }

  headers.Authorization = `Bearer ${session.access_token}`;
}

const response = await fetch('/api/tournament-pairings', {
  method: 'POST',
  headers,
  body: JSON.stringify(body)
});


    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo generar el sorteo'
      );
    }

    setDrawMessage(
      `Sorteo generado correctamente: ${result.result.rounds_created} ` +
      `jornada(s) creadas.`
    );

    setTournaments((previous) =>
      previous.map((item) =>
        item.id === tournament.id
          ? {
              ...item,
              current_round: result.result.rounds_created,
              total_rounds: result.result.total_rounds
            }
          : item
      )
    );

  } catch (error) {
    console.error('Tournament draw failed:', error);
    setDrawError(error.message);
  } finally {
    setGeneratingDraw(null);
  }
}
  
async function handleStartTournamentRound(tournament, roundNumber) {
  const durationDays = Number(roundDurationDays[tournament.id]);

  if (
    !Number.isInteger(durationDays) ||
    durationDays < 1 ||
    durationDays > 30
  ) {
    setRoundError('Introduce una duración entre 1 y 30 días.');
    setRoundMessage('');
    return;
  }

  const confirmed = window.confirm(
    `¿Abrir la ronda ${roundNumber} de "${tournament.name}"?\n\n` +
    `Duración establecida: ${durationDays} día(s).`
  );

  if (!confirmed) return;

  setOpeningRound(tournament.id);
  setRoundError('');
  setRoundMessage('');

  try {
   const response = await tournamentApiRequest({
  action: 'start_tournament_round',
  tournamentId: tournament.id,
  roundNumber,
  durationDays
});

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo abrir la ronda.'
      );
    }

    setTournaments((previous) =>
      previous.map((item) =>
        item.id === tournament.id
          ? { ...item, status: 'in_progress' }
          : item
      )
    );

    setRoundMessage(
      `Ronda ${roundNumber} abierta correctamente. Plazo: ${durationDays} día(s).`
    );

    setRoundDurationDays((previous) => ({
      ...previous,
      [tournament.id]: ''
    }));

  } catch (error) {
    console.error('Round activation failed:', error);
    setRoundError(error.message);
  } finally {
    setOpeningRound(null);
  }
}

async function handleCompleteTournamentRound(tournament, roundNumber) {
  const confirmed = window.confirm(
    `¿Cerrar la ronda ${roundNumber} de "${tournament.name}"?\n\n` +
    'Se comprobará que todos los enfrentamientos tengan resultados definitivos.'
  );

  if (!confirmed) return;

  setClosingRound(tournament.id);
  setRoundError('');
  setRoundMessage('');

  try {
   const response = await tournamentApiRequest({
  action: 'complete_tournament_round',
  tournamentId: tournament.id,
  roundNumber
});
    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo cerrar la ronda.'
      );
    }

    setRoundMessage(
      `La ronda ${roundNumber} se ha cerrado correctamente.`
    );

  } catch (error) {
    console.error('Round completion failed:', error);
    setRoundError(error.message);
  } finally {
    setClosingRound(null);
  }
}


async function handleViewTournamentDraw(tournament) {
  setSelectedDrawTournament(tournament);
  setTournamentDrawData(null);
  setDrawViewError('');
  setDrawLoading(true);

  try {
    const initData = tg?.initData || '';

    const headers = {
      'Content-Type': 'application/json'
    };

    // Autenticación desde Chrome o navegador web.
    if (!initData) {
      const {
        data: { session },
        error: sessionError
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        throw new Error(
          'Tu sesión ha caducado. Inicia sesión de nuevo.'
        );
      }

      headers.Authorization = `Bearer ${session.access_token}`;
    }

    const response = await fetch('/api/tournament-matches', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        initData,
        tournamentId: tournament.id
      })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error ||
        'No se pudieron cargar los enfrentamientos'
      );
    }

    setTournamentDrawData(result);

if (result.tournament) {
  setSelectedDrawTournament(result.tournament);
}

  } catch (error) {
    console.error('Tournament matches loading failed:', error);
    setDrawViewError(error.message);
  } finally {
    setDrawLoading(false);
  }
}
  
async function loadMatchSchedule(matchId) {
  setScheduleLoading(true);
  setScheduleError('');
  setScheduleMessage('');
  setMatchScheduleData(null);

  try {
    const result = await schedulingApiRequest({
      action: 'get_schedule_data',
      matchId
    });

    setMatchScheduleData(result);
  } catch (error) {
    console.error('Match schedule loading failed:', error);
    setScheduleError(error.message);
  } finally {
    setScheduleLoading(false);
  }
}
  
async function handleStartMatch() {
  if (!selectedScheduleMatch) {
    setScheduleError('No hay ningún enfrentamiento seleccionado.');
    return;
  }

  const confirmed = window.confirm(
    '¿Iniciar este enfrentamiento?'
  );

  if (!confirmed) return;

  setScheduleActionLoading(true);
  setScheduleError('');
  setScheduleMessage('');

  try {
    const headers = {
      'Content-Type': 'application/json'
    };

    const initData = tg?.initData || '';

    if (!initData) {
      const {
        data: { session },
        error: sessionError
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        throw new Error(
          'Tu sesión ha caducado. Inicia sesión de nuevo.'
        );
      }

      headers.Authorization = `Bearer ${session.access_token}`;
    }

    const response = await fetch('/api/tournament-matches', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        initData,
        action: 'start_match',
        matchId: selectedScheduleMatch.id
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data.error || 'No se pudo iniciar el enfrentamiento.'
      );
    }

    const updatedMatch = {
      ...selectedScheduleMatch,
      ...(data.match || {}),
      status: 'in_progress'
    };

    setSelectedScheduleMatch(updatedMatch);

    setTournamentDrawData(previous => ({
      ...previous,
      matches: (previous?.matches || []).map(match =>
        match.id === selectedScheduleMatch.id
          ? { ...match, ...updatedMatch }
          : match
      )
    }));

  setScheduleMessage('¡Enfrentamiento iniciado correctamente!');

// Cargar el equipo rival ahora que el combate está iniciado.
await handleLoadOpponentTeam();

  } catch (error) {
    console.error('Start match failed:', error);
    setScheduleError(error.message);
  } finally {
    setScheduleActionLoading(false);
  }
}

  async function handleSubmitMatchResult(judge = false) {
  if (!selectedScheduleMatch) return;

  const score1 = Number(resultPlayer1Score);
  const score2 = Number(resultPlayer2Score);

  if (
    resultPlayer1Score === '' ||
    resultPlayer2Score === '' ||
    !Number.isInteger(score1) ||
    !Number.isInteger(score2) ||
    score1 < 0 ||
    score1 > 3 ||
    score2 < 0 ||
    score2 > 3 ||
    score1 === score2
  ) {
    setScheduleError('Introduce un resultado válido.');
    return;
  }

  const confirmed = window.confirm(
    judge
      ? '¿Confirmar la resolución administrativa de este resultado?'
      : '¿Enviar este resultado para que lo confirme el rival?'
  );

  if (!confirmed) return;

  setResultSubmitting(true);
  setScheduleError('');
  setScheduleMessage('');

  try {
    const response = await fetch('/api/tournament-matches', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        initData: tg?.initData,
        action: judge ? 'judge_result' : 'submit_result',
        matchId: selectedScheduleMatch.id,
        player1Score: score1,
        player2Score: score2
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'No se pudo enviar el resultado.');
    }

    const result = data.result;
    const finalized = ['confirmed', 'judge_decided'].includes(result.status);

    const updatedFields = finalized
      ? {
          status: 'completed',
          result_status: result.status,
          player1_score: score1,
          player2_score: score2,
          winner_telegram_id: result.winner_telegram_id,
          completed_at: new Date().toISOString()
        }
      : {
          result_status: result.status
        };

    setSelectedScheduleMatch(previous => ({
      ...previous,
      ...updatedFields
    }));

    setTournamentDrawData(previous => ({
      ...previous,
      matches: (previous?.matches || []).map(match =>
        match.id === selectedScheduleMatch.id
          ? { ...match, ...updatedFields }
          : match
      )
    }));

    setResultPlayer1Score('');
    setResultPlayer2Score('');

    if (result.status === 'awaiting_confirmation') {
      setScheduleMessage('Resultado enviado. Está pendiente de confirmación del rival.');
    } else if (result.status === 'disputed') {
      setScheduleMessage('Los resultados no coinciden. El staff deberá resolver la disputa.');
    } else if (result.status === 'confirmed') {
      setScheduleMessage('¡Resultado confirmado por ambos jugadores!');
    } else if (result.status === 'judge_decided') {
      setScheduleMessage('Resultado resuelto por administración.');
    }
  } catch (error) {
    console.error('Match result submission failed:', error);
    setScheduleError(error.message);
  } finally {
    setResultSubmitting(false);
  }
}

async function handleViewIncomingMatch(matchId) {
  setTournamentDrawData(null);
  setDrawViewError('');
  setDrawLoading(true);
  setActive('torneos');

  try {
    const response = await fetch('/api/tournament-matches', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        initData: tg?.initData,
        matchId
      })
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo cargar el enfrentamiento'
      );
    }

    setSelectedDrawTournament(result.tournament);
    setTournamentDrawData(result);
    setHighlightedMatchId(matchId);

  } catch (error) {
    console.error('Incoming match loading failed:', error);
    setDrawViewError(error.message);
  } finally {
    setDrawLoading(false);
  }
}
  useEffect(() => {
  if (
    status !== 'authenticated' ||
    !highlightedMatchId ||
    selectedDrawTournament ||
    drawLoading
  ) {
    return;
  }

  handleViewIncomingMatch(highlightedMatchId);
}, [
  status,
  highlightedMatchId,
  selectedDrawTournament,
  drawLoading
]);
  useEffect(() => {
  if (
    status !== 'authenticated' ||
    !highlightedMatchId ||
    selectedDrawTournament ||
    drawLoading
  ) {
    return;
  }

  handleViewIncomingMatch(highlightedMatchId);
}, [
  status,
  highlightedMatchId,
  selectedDrawTournament,
  drawLoading
]);
useEffect(() => {
  if (
    !selectedScheduleMatch?.id ||
    !selectedDrawTournament?.id ||
    !profile?.player_id
  ) {
    return;
  }

  setOpponentTeamData(null);
  setOpponentTeamError('');

  handleLoadTeam();

  if (
    selectedScheduleMatch.status === 'in_progress' ||
    selectedScheduleMatch.status === 'completed' ||
    selectedScheduleMatch.started_at
  ) {
    handleLoadOpponentTeam();
  }
}, [
  selectedScheduleMatch?.id,
  selectedScheduleMatch?.status,
  selectedScheduleMatch?.started_at,
  selectedDrawTournament?.id,
  profile?.player_id
]);
  
  async function schedulingApiRequest(payload) {
  const headers = {
    'Content-Type': 'application/json'
  };

  const initData = tg?.initData || '';

  if (!initData) {
    const {
      data: { session },
      error
    } = await supabase.auth.getSession();

    if (error || !session?.access_token) {
      throw new Error('Debes iniciar sesión para gestionar los horarios.');
    }

    headers.Authorization = `Bearer ${session.access_token}`;
  }

  const response = await fetch('/api/tournament-scheduling', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...payload,
      initData
    })
  });

  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || 'Error al gestionar los horarios.');
  }

  return result;
}
  async function teamsApiRequest(payload) {
  const headers = {
    'Content-Type': 'application/json'
  };

  const initData = tg?.initData || '';

  if (!initData) {
    const {
      data: { session },
      error
    } = await supabase.auth.getSession();

    if (error || !session?.access_token) {
      throw new Error(
        'Debes iniciar sesión para gestionar tus equipos.'
      );
    }

    headers.Authorization = `Bearer ${session.access_token}`;
  }

  const response = await fetch('/api/tournament-teams', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...payload,
      initData
    })
  });

  const responseText = await response.text();

let result;

try {
  result = JSON.parse(responseText);
} catch (parseError) {
  console.error('Teams API non-JSON response:', {
    status: response.status,
    statusText: response.statusText,
    response: responseText.slice(0, 1000)
  });

  throw new Error(
    `La API de equipos no ha devuelto JSON. HTTP ${response.status}: ${responseText.slice(0, 200)}`
  );
}

  if (!response.ok) {
    throw new Error(
      result.error || 'Error al gestionar el equipo Pokémon.'
    );
  }

  return result;
}
 function parseShowdownTeam(text) {
  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('Introduce un equipo de Pokémon Showdown.');
  }

  const blocks = text
    .trim()
    .split(/\r?\n\s*\r?\n/)
    .map(block => block.trim())
    .filter(Boolean);

  if (blocks.length < 1 || blocks.length > 6) {
    throw new Error('El equipo debe contener entre 1 y 6 Pokémon.');
  }

  const pokemon = blocks.map((block, index) => {
    const lines = block
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);

    let header = lines[0];
    const itemParts = header.split('@');

    if (itemParts.length > 2) {
      throw new Error(`Formato incorrecto en el Pokémon ${index + 1}.`);
    }

    header = itemParts[0].trim();
    const item = itemParts[1]?.trim() || '';

    let gender = '';
    const genderMatch = header.match(/\s+\(([MF])\)\s*$/i);

    if (genderMatch) {
      gender = genderMatch[1].toUpperCase();
      header = header.slice(0, genderMatch.index).trim();
    }

    let nickname = '';
    let species = header;

    const speciesMatch = header.match(/^(.*?)\s+\(([^()]+)\)$/);

    if (speciesMatch) {
      nickname = speciesMatch[1].trim();
      species = speciesMatch[2].trim();
    }

    if (!species) {
      throw new Error(`No se reconoce el Pokémon ${index + 1}.`);
    }

    const pokemonData = {
      species,
      nickname,
      item,
      ability: '',
      level: 50,
      nature: '',
      tera_type: '',
      gender,
      shiny: false,
      evs: {
        hp: 0, atk: 0, def: 0,
        spa: 0, spd: 0, spe: 0
      },
      ivs: {
        hp: 31, atk: 31, def: 31,
        spa: 31, spd: 31, spe: 31
      },
      moves: []
    };

    for (const line of lines.slice(1)) {
      let match;

      if ((match = line.match(/^Ability:\s*(.+)$/i))) {
        pokemonData.ability = match[1].trim();
      } else if ((match = line.match(/^Level:\s*(\d+)$/i))) {
        pokemonData.level = Number(match[1]);
      } else if ((match = line.match(/^Tera Type:\s*(.+)$/i))) {
        pokemonData.tera_type = match[1].trim();
      } else if ((match = line.match(/^EVs:\s*(.+)$/i))) {
        pokemonData.evs = parseShowdownStats(match[1]);
      } else if ((match = line.match(/^IVs:\s*(.+)$/i))) {
        pokemonData.ivs = parseShowdownStats(match[1], 31);
      } else if ((match = line.match(/^(.+?) Nature$/i))) {
        pokemonData.nature = match[1].trim();
      } else if (/^Shiny:\s*Yes$/i.test(line)) {
        pokemonData.shiny = true;
      } else if ((match = line.match(/^Gender:\s*(M|F)$/i))) {
        pokemonData.gender = match[1].toUpperCase();
      } else if (line.startsWith('- ')) {
        pokemonData.moves.push(line.slice(2).trim());
      }
    }

    if (pokemonData.level < 1 || pokemonData.level > 100) {
      throw new Error(`Nivel no válido para ${species}.`);
    }

    if (pokemonData.moves.length > 4) {
      throw new Error(`${species} tiene más de cuatro movimientos.`);
    }

    return pokemonData;
  });

  return {
    schema_version: 1,
    source: 'showdown',
    pokemon
  };
}
function parseShowdownStats(text, defaultValue = 0) {
  const stats = {
    hp: defaultValue,
    atk: defaultValue,
    def: defaultValue,
    spa: defaultValue,
    spd: defaultValue,
    spe: defaultValue
  };

  const statMap = {
    HP: 'hp',
    Atk: 'atk',
    Def: 'def',
    SpA: 'spa',
    SpD: 'spd',
    Spe: 'spe'
  };

  const entries = text.split('/');

  for (const entry of entries) {
    const match = entry.trim().match(/^(\d+)\s+(HP|Atk|Def|SpA|SpD|Spe)$/i);

    if (!match) {
      throw new Error(`Estadística no reconocida: ${entry.trim()}`);
    }

    const key = statMap[
      Object.keys(statMap).find(
        name => name.toLowerCase() === match[2].toLowerCase()
      )
    ];

    if (!key) {
      throw new Error(`Estadística no válida: ${match[2]}`);
    }

    stats[key] = Number(match[1]);
  }

  return stats;
}

  function handleImportShowdownTeam() {
  try {
    setTeamError('');
    setTeamMessage('');

    const parsedTeam = parseShowdownTeam(teamPaste);

    setTeamData(parsedTeam);
    setTeamMessage(
      `Equipo importado correctamente: ${parsedTeam.pokemon.length} Pokémon.`
    );
  } catch (error) {
    setTeamData(null);
    setTeamError(
      error.message || 'No se pudo interpretar el equipo.'
    );
  }
}

function handleClearTeam() {
  setTeamPaste('');
  setTeamData(null);
  setTeamError('');
  setTeamMessage('');
}
async function handleLoadTeam() {
  if (!selectedScheduleMatch?.id || !selectedDrawTournament?.id) {
    return;
  }

  if (!profile?.player_id) {
    setTeamError('No se ha podido identificar tu perfil.');
    return;
  }

  setTeamLoading(true);
  setTeamError('');
  setTeamMessage('');

  try {
    const result = await teamsApiRequest({
      action: 'get_team',
      tournamentId: selectedDrawTournament.id,
      matchId:
        selectedDrawTournament.team_policy === 'per_match'
          ? selectedScheduleMatch.id
          : null,
      teamOwnerPlayerId: profile.player_id
    });

    setTeamPaste(result.team.team_paste || '');
    setTeamData(result.team.team_data || null);

    setTeamMessage('Tu equipo guardado se ha cargado correctamente.');
  } catch (error) {
    if (error.message === 'Team not found') {
      setTeamPaste('');
      setTeamData(null);
      setTeamMessage('Todavía no tienes un equipo guardado.');
    } else {
      setTeamError(
        error.message || 'No se pudo recuperar tu equipo.'
      );
    }
  } finally {
    setTeamLoading(false);
  }
}
  async function handleLoadOpponentTeam() {
  if (
    !selectedScheduleMatch?.id ||
    !selectedDrawTournament?.id ||
    !profile?.player_id
  ) {
    return;
  }

  const match = selectedScheduleMatch;

  let opponentPlayerId = null;

if (match.player1_id === profile.player_id) {
  opponentPlayerId = match.player2_id;
} else if (match.player2_id === profile.player_id) {
  opponentPlayerId = match.player1_id;
} else {
  setOpponentTeamError(
    'No formas parte de este enfrentamiento.'
  );
  return;
}
  if (!opponentPlayerId) {
    setOpponentTeamError('No se ha podido identificar al rival.');
    return;
  }

  setOpponentTeamLoading(true);
  setOpponentTeamError('');
  setOpponentTeamData(null);

  try {
    const result = await teamsApiRequest({
      action: 'get_team',
      tournamentId: selectedDrawTournament.id,

      // Se envía el ID del combate incluso con
      // team_policy tournament_locked.
      matchId: match.id,

      teamOwnerPlayerId: opponentPlayerId
    });

    setOpponentTeamData(result.team.team_data || null);
  } catch (error) {
    if (error.message === 'Team not found') {
      setOpponentTeamError('El rival todavía no tiene un equipo disponible.');
    } else {
      setOpponentTeamError(
        error.message || 'No se pudo cargar el equipo del rival.'
      );
    }
  } finally {
    setOpponentTeamLoading(false);
  }
}
  
  async function handleSaveTeam() {
  if (!selectedScheduleMatch?.id || !selectedDrawTournament?.id) {
    setTeamError('No se ha seleccionado un torneo o enfrentamiento.');
    return;
  }

  if (!teamData || !Array.isArray(teamData.pokemon)) {
    setTeamError('Primero debes importar un equipo válido.');
    return;
  }

  setTeamSaving(true);
  setTeamError('');
  setTeamMessage('');

  try {
    const teamPolicy = selectedDrawTournament.team_policy;

    const payload = {
      action: 'save_team',
      tournamentId: selectedDrawTournament.id,
      matchId: teamPolicy === 'per_match'
        ? selectedScheduleMatch.id
        : null,
      teamPaste: teamPaste.trim(),
      teamData
    };

    const result = await teamsApiRequest(payload);

    setTeamMessage(
      result.message || 'Equipo guardado correctamente.'
    );
  } catch (error) {
    setTeamError(
      error.message || 'No se pudo guardar el equipo.'
    );
  } finally {
    setTeamSaving(false);
  }
}
  
async function handleAddAvailability() {
  if (!selectedScheduleMatch) return;

  if (!availabilityFrom || !availabilityUntil) {
    setScheduleError(
      'Debes indicar el inicio y el final de tu disponibilidad.'
    );
    return;
  }

  if (
    Date.parse(availabilityFrom) <= Date.now() ||
    Date.parse(availabilityUntil) <= Date.parse(availabilityFrom)
  ) {
    setScheduleError('Selecciona un intervalo futuro válido.');
    return;
  }

  setScheduleActionLoading(true);
  setScheduleError('');
  setScheduleMessage('');

  try {
    await schedulingApiRequest({
      action: 'add_availability',
      matchId: selectedScheduleMatch.id,
      availabilityFrom,
      availabilityUntil
    });

    setAvailabilityFrom('');
    setAvailabilityUntil('');

    await loadMatchSchedule(selectedScheduleMatch.id);

    setScheduleMessage('Disponibilidad registrada correctamente.');
  } catch (error) {
    console.error('Add availability failed:', error);
    setScheduleError(error.message);
  } finally {
    setScheduleActionLoading(false);
  }
}
async function handleFindCommonAvailability() {
  if (!selectedScheduleMatch) return;

  setScheduleActionLoading(true);
  setScheduleError('');
  setScheduleMessage('');
  setCommonScheduleSlots([]);
  setSelectedCommonSlot(null);

  try {
    const result = await schedulingApiRequest({
      action: 'find_common_availability',
      matchId: selectedScheduleMatch.id
    });

    setCommonScheduleSlots(result.commonSlots || []);

    if (!result.commonSlots?.length) {
      setScheduleMessage(
        'Todavía no hay horarios coincidentes entre ambos jugadores.'
      );
    } else {
      setScheduleMessage(
        `Se han encontrado ${result.commonSlots.length} horarios coincidentes.`
      );
    }
  } catch (error) {
    console.error('Find common availability failed:', error);
    setScheduleError(error.message);
  } finally {
    setScheduleActionLoading(false);
  }
}
  async function handleCreateScheduleProposal() {
  if (!selectedScheduleMatch || !selectedCommonSlot) {
    setScheduleError('Primero debes seleccionar un horario coincidente.');
    return;
  }

  const startTime = Date.parse(selectedCommonSlot);

  if (!Number.isFinite(startTime) || startTime <= Date.now()) {
    setScheduleError('El horario seleccionado no es válido o ya ha pasado.');
    return;
  }

  const slotStart = new Date(startTime).toISOString();
  const slotEnd = new Date(startTime + 2 * 60 * 60 * 1000).toISOString();

  setScheduleActionLoading(true);
  setScheduleError('');
  setScheduleMessage('');

  try {
    const result = await schedulingApiRequest({
  action: 'create_schedule_proposal',
  matchId: selectedScheduleMatch.id,
  slotStart,
  slotEnd
});

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo enviar la propuesta de horario.'
      );
    }

    setSelectedCommonSlot(null);
    await loadMatchSchedule(selectedScheduleMatch.id);
    setScheduleMessage('Propuesta de horario enviada correctamente.');
  } catch (error) {
    console.error('Create schedule proposal failed:', error);
    setScheduleError(error.message);
  } finally {
    setScheduleActionLoading(false);
  }
}
  async function handleScheduleDecision(action, scheduleId) {
  if (!selectedScheduleMatch || !scheduleId) return;

  setScheduleActionLoading(true);
  setScheduleError('');
  setScheduleMessage('');

  try {
    const result = await schedulingApiRequest({
  action,
  matchId: selectedScheduleMatch.id,
  scheduleId
});

    if (!response.ok) {
      throw new Error(
        result.error || 'No se pudo responder a la propuesta.'
      );
    }

    await loadMatchSchedule(selectedScheduleMatch.id);

    setScheduleMessage(
      action === 'accept_schedule'
        ? 'Has aceptado la propuesta de horario.'
        : 'Has rechazado la propuesta de horario.'
    );
  } catch (error) {
    console.error('Schedule decision failed:', error);
    setScheduleError(error.message);
  } finally {
    setScheduleActionLoading(false);
  }
}

 function getSchedulePlayerName(playerId) {
  if (!playerId) return 'Jugador sin asignar';

  const player = tournamentDrawData?.profiles?.find(
    (item) => String(item.player_id) === String(playerId)
  );

  return (
    player?.nickname ||
    player?.display_name ||
    [player?.first_name, player?.last_name].filter(Boolean).join(' ') ||
    player?.username ||
    `Jugador ${playerId}`
  );
}

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark">K</div>
        <div className="brand-copy">
          <strong>KURAMI <span>E-SPORTS</span></strong>
          <small>AWAKEN THE DRAGON'S SOUL</small>
        </div>
        <div className="online-dot" />
      </header>

      <section className="hero">
        <div className="eyebrow">KURAMI COMMUNITY HUB</div>
        <h1>Bienvenido,<br /><span>{name}</span></h1>
        <p>Tu comunidad competitiva</p>
        <div className="dragon-line">
          KURAMI <b>✦</b> COMPETITIVE POKÉMON
        </div>
      </section>

      <section className="notice">
        {status === 'loading' && (
          <div>
            <strong>Verificando tu cuenta...</strong>
            <p>Conectando con Telegram y Kurami.</p>
          </div>
        )}

        
        {status === 'authenticated' && (
          <div>
            <strong>Cuenta verificada</strong>
            <p>
              Bienvenido a Kurami.
              {profile?.username ? ` Usuario: @${profile.username}` : ''}
            </p>
            <p>Rol: {roleLabels[profile.role] || profile.role}</p>
          </div>
        )}

        {status === 'login-required' && (
          <div className="auth-container">
            <h2>KURAMI E-SPORTS</h2>
            <p>AWAKEN THE DRAGON'S SOUL</p>

            <h3>
              {authMode === 'login'
                ? 'Iniciar sesión'
                : authMode === 'register'
                  ? 'Crear cuenta'
                  : 'Recuperar contraseña'}
            </h3>

            <form
              onSubmit={
                authMode === 'login'
                  ? handleWebLogin
                  : authMode === 'register'
                    ? handleWebRegister
                    : (event) => {
                        event.preventDefault();
                        handleWebPasswordRecovery();
                      }
              }
            >
              <label htmlFor="auth-email">Correo electrónico</label>
              <input
                id="auth-email"
                type="email"
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                autoComplete="email"
                required
              />

              {authMode !== 'recovery' && (
                <>
                  <label htmlFor="auth-password">Contraseña</label>
                  <input
                    id="auth-password"
                    type="password"
                    value={authPassword}
                    onChange={(event) => setAuthPassword(event.target.value)}
                    autoComplete={
                      authMode === 'login'
                        ? 'current-password'
                        : 'new-password'
                    }
                    minLength={6}
                    required
                  />
                </>
              )}

              {authError && (
                <p role="alert">{authError}</p>
              )}

              {authMessage && (
                <p role="status">{authMessage}</p>
              )}

              <button type="submit" disabled={authLoading}>
                {authLoading
                  ? 'PROCESANDO...'
                  : authMode === 'login'
                    ? 'INICIAR SESIÓN'
                    : authMode === 'register'
                      ? 'CREAR CUENTA'
                      : 'ENVIAR RECUPERACIÓN'}
              </button>
            </form>

            <div className="auth-options">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError('');
                  setAuthMessage('');
                }}
              >
                Iniciar sesión
              </button>

              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError('');
                  setAuthMessage('');
                }}
              >
                Crear cuenta
              </button>

              <button
                type="button"
                onClick={() => {
                  setAuthMode('recovery');
                  setAuthError('');
                  setAuthMessage('');
                }}
              >
                ¿Has olvidado tu contraseña?
              </button>
            </div>
          </div>
        )}

        {status === 'profile-required' && (
          <div>
            <strong>Cuenta todavía sin perfil de jugador</strong>
            <p>
              Tu cuenta está autenticada, pero todavía no tiene
              un perfil competitivo de Kurami.
            </p>
          </div>
        )}

        {status === 'telegram-required' && (
          <div>
            <strong>Abre Kurami desde Telegram</strong>
            <p>Utiliza el botón KURAMI E-SPORTS de nuestro bot.</p>
          </div>
        )}

        {status === 'error' && (
          <div>
            <strong>No se pudo verificar tu cuenta</strong>
            <p>{error}</p>
            <button onClick={() => window.location.reload()}>
              Reintentar
            </button>
          </div>
        )}

      </section>

      {active === 'inicio' && (
        <>
          <section className="section-heading">
            <h2>Explora Kurami</h2>
            <span>PLATAFORMA</span>
          </section>

          <div className="feature-grid">
            <Feature icon="🏆" title="Torneos"
              desc="Eventos e inscripciones"
              onClick={() => setActive('torneos')} />

            <Feature icon="👥" title="Jugadores"
              desc="Miembros de Kurami"
              onClick={() => setActive('jugadores')} />

            <Feature icon="📊" title="Rankings"
              desc="Clasificaciones"
              onClick={() => setActive('ranking')} />

            <Feature icon="🐉" title="Pokédex"
              desc="Próximamente" onClick={() => {}} />

            <Feature icon="⚙️" title="Mi perfil"
              desc="Personaliza tu ficha"
              onClick={() => {
                setEditing(true);
                setActive('perfil');
              }} />

            {isAdmin && (
              <Feature icon="🛡️" title="Administración"
                desc="Gestionar miembros y roles"
                onClick={() => setActive('admin')} />
            )}
          </div>

          <section className="notice">
            <span className="notice-icon">✦</span>
            <div>
              <strong>La comunidad Kurami</strong>
              <p>Un espacio para aprender, competir y crecer juntos.</p>
            </div>
          </section>
        </>
      )}

      {active === 'perfil' && (
        <section className="profile-editor">
          <div className="section-heading">
            <h2>Mi perfil</h2>
            <span>CONFIGURACIÓN</span>
          </div>

          <div className="profile-summary">
            <div className="player-avatar">
              {profile?.photo_url
                ? <img src={profile.photo_url} alt="" />
                : <span>{name.charAt(0).toUpperCase()}</span>}
            </div>
            <div>
              <strong>{name}</strong>
              <small>
                {profile?.username ? `@${profile.username}` : 'Miembro Kurami'}
              </small>
              <span className="player-role">
                {profile?.role?.toUpperCase()}
              </span>
            </div>
          </div>

          <form className="profile-form" onSubmit={saveProfile}>
            <label htmlFor="nickname">Nickname competitivo</label>
            <input
              id="nickname"
              maxLength={40}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Tu nombre de jugador"
            />

            <label htmlFor="specialty">Especialidad</label>
            <select
              id="specialty"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
            >
              <option value="">Selecciona tu especialidad</option>
              <option value="VGC">Pokémon VGC</option>
              <option value="TCG">Pokémon TCG</option>
              <option value="Pokémon GO">Pokémon GO</option>
              <option value="Unite">Pokémon UNITE</option>
              <option value="Otros">Otros</option>
            </select>

            <label htmlFor="bio">Biografía</label>
            <textarea
              id="bio"
              maxLength={300}
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Cuéntanos algo sobre ti..."
            />

            <small className="character-count">{bio.length}/300 caracteres</small>

            <div className="role-notice">
              <strong>Rol: {profile?.role}</strong>
              <p>Los roles solo pueden ser modificados por administradores.</p>
            </div>

            <button type="submit" disabled={saving}>
              {saving ? 'Guardando...' : 'Guardar perfil'}
            </button>

            {saveMessage && <p className="save-message">{saveMessage}</p>}
          </form>
        </section>
      )}

      
{active === 'torneos' && (
  <section className="tournaments-section">

    <div className="eyebrow">
      KURAMI E-SPORTS · TOURNAMENT CENTER
    </div>

    <div className="section-heading">
      <h2>TORNEOS</h2>
      <p>Centro de competición Kurami</p>
    </div>

    {['admin', 'staff'].includes(profile?.role) && (
      <div className="tournament-admin-panel">

        <button
          type="button"
          className="primary-button"
          onClick={() => {
            setCreateTournamentError('');
            setShowTournamentForm(!showTournamentForm);
          }}
        >
          {showTournamentForm ? 'CERRAR FORMULARIO' : '+ CREAR TORNEO'}
        </button>

        {showTournamentForm && (
          <form
            className="tournament-form"
            onSubmit={handleCreateTournament}
          >
           
<h3>NUEVO TORNEO</h3>

{/* SISTEMA DE ENFRENTAMIENTOS */}
<label>Sistema de enfrentamientos</label>
<select
  value={tournamentForm.pairing_system}
  onChange={(event) =>
    setTournamentForm({
      ...tournamentForm,
      pairing_system: event.target.value
    })
  }
>
  <option value="league">Liga · Todos contra todos</option>
  <option value="swiss">Sistema suizo</option>
</select>

{/* CONFIGURACIÓN DE LIGA */}
{tournamentForm.pairing_system === 'league' && (
  <>
    <label>Vueltas de la liga</label>
    <select
      value={tournamentForm.league_legs}
      onChange={(event) =>
        setTournamentForm({
          ...tournamentForm,
          league_legs: Number(event.target.value)
        })
      }
    >
      <option value={1}>Una vuelta</option>
      <option value={2}>Ida y vuelta</option>
    </select>
  </>
)}

{/* CONFIGURACIÓN SUIZA */}
{tournamentForm.pairing_system === 'swiss' && (
  <>
    <label>Configuración de rondas</label>
    <select
      value={tournamentForm.swiss_rounds_mode}
      onChange={(event) =>
        setTournamentForm({
          ...tournamentForm,
          swiss_rounds_mode: event.target.value
        })
      }
    >
      <option value="auto">Cálculo automático</option>
      <option value="manual">Establecer manualmente</option>
    </select>

    {tournamentForm.swiss_rounds_mode === 'manual' && (
      <>
        <label>Número de rondas</label>
        <input
          type="number"
          min="1"
          max="20"
          required
          value={tournamentForm.swiss_rounds}
          onChange={(event) =>
            setTournamentForm({
              ...tournamentForm,
              swiss_rounds: event.target.value
            })
          }
        />
      </>
    )}
  </>
)}

<label>Nombre del torneo</label>

            <input
              type="text"
              required
              maxLength={100}
              placeholder="Ej. Kurami Championship"
              value={tournamentForm.name}
              onChange={(event) =>
                setTournamentForm({
                  ...tournamentForm,
                  name: event.target.value
                })
              }
            />

            <label>Videojuego</label>
            <select
              value={tournamentForm.game}
              onChange={(event) =>
                setTournamentForm({
                  ...tournamentForm,
                  game: event.target.value
                })
              }
            >
              <option value="Pokémon Champions">Pokémon Champions</option>
              <option value="Pokémon Escarlata y Púrpura">
                Pokémon Escarlata y Púrpura
              </option>
              <option value="Pokémon GO">Pokémon GO</option>
              <option value="Pokémon TCG">Pokémon TCG</option>
              <option value="Pokémon Unite">Pokémon Unite</option>
            </select>

            <label>Formato</label>
            <select
              value={tournamentForm.format}
              onChange={(event) =>
                setTournamentForm({
                  ...tournamentForm,
                  format: event.target.value
                })
              }
            >
              <option value="VGC">VGC</option>
              <option value="Individual">Individual</option>
              <option value="Dobles">Dobles</option>
              <option value="TCG">TCG</option>
              <option value="Otro">Otro</option>
            </select>

            <label>Fecha de inicio</label>
            <input
              type="datetime-local"
              value={tournamentForm.starts_at}
              onChange={(event) =>
                setTournamentForm({
                  ...tournamentForm,
                  starts_at: event.target.value
                })
              }
            />

            <label>Apertura de inscripciones</label>
            <input
              type="datetime-local"
              value={tournamentForm.registration_opens_at}
              onChange={(event) =>
                setTournamentForm({
                  ...tournamentForm,
                  registration_opens_at: event.target.value
                })
              }
            />

            <label>Cierre de inscripciones</label>
            <input
              type="datetime-local"
              value={tournamentForm.registration_closes_at}
              onChange={(event) =>
                setTournamentForm({
                  ...tournamentForm,
                  registration_closes_at: event.target.value
                })
              }
            />

            <label>Máximo de participantes</label>
            <input
              type="number"
              min="2"
              max="1024"
              placeholder="Sin límite"
              value={tournamentForm.max_participants}
              onChange={(event) =>
                setTournamentForm({
                  ...tournamentForm,
                  max_participants: event.target.value
                })
              }
            />

           {createTournamentError && (
  <p className="tournament-error" role="alert">
    {createTournamentError}
  </p>
)}

{createTournamentMessage && (
  <p className="tournament-success" role="status">
    {createTournamentMessage}
  </p>
)}
            <button
  type="submit"
  className="primary-button"
  disabled={creatingTournament}
>
  {creatingTournament
    ? 'CREANDO TORNEO...'
    : 'PUBLICAR TORNEO'}
</button>
          </form>
        )}

      </div>
    )}

   <div className="tournament-list-heading">
  <h3>COMPETICIONES PUBLICADAS</h3>
</div>

{profile?.role === 'admin' && (
  <div className="tournament-admin-panel">
    <button
      type="button"
      className="secondary-button"
      onClick={() => {
        setMaintenanceTarget({
          action: 'reset_tournament_data',
          tournamentName: 'TODOS LOS TORNEOS'
        });
        setMaintenanceConfirmText('');
        setMaintenanceError('');
      }}
    >
      REINICIAR TODOS LOS TORNEOS
    </button>
    <p className="tournament-message">
      Elimina los torneos y sus datos asociados. Conserva los usuarios y sus roles.
    </p>
  </div>
)}
    {registrationMessage && (
  <div className="registration-feedback">
    <p>{registrationMessage}</p>

    <button
      type="button"
      onClick={() => setRegistrationMessage('')}
      aria-label="Cerrar aviso"
    >
      ✕
    </button>
  </div>
)}

    {tournamentsStatus === 'loading' && (
      <p className="tournament-message">
        Cargando torneos...
      </p>
    )}

    {tournamentsStatus === 'error' && (
      <p className="tournament-error">
        {tournamentsError || 'No se pudieron cargar los torneos.'}
      </p>
    )}

    {tournamentsStatus === 'success' && tournaments.length === 0 && (
      <p className="tournament-message">
        Todavía no hay torneos publicados.
      </p>
    )}


{roundMessage && (
  <p className="tournament-message">
    {roundMessage}
  </p>
)}

{roundError && (
  <p className="tournament-error">
    {roundError}
  </p>
)}

{tournamentsStatus === 'success' && tournaments.length > 0 && (
  <div className="tournament-list">

        {tournaments.map((tournament) => (
          <article
            className="tournament-card"
            key={tournament.id}
          >
            <div className="tournament-card-top">
              <span>{tournament.game}</span>
              <span className="tournament-status">
                {tournament.status === 'planned'
  ? 'PLANIFICADO'
  : (tournament.status || 'SIN ESTADO').toUpperCase()}
              </span>
            </div>

            <h3>{tournament.name}</h3>

            <p>{tournament.format || 'Formato por definir'}</p>

            <div className="tournament-card-details">
              <span>
                {tournament.starts_at
                  ? new Date(tournament.starts_at).toLocaleString('es-ES')
                  : 'Fecha pendiente'}
              </span>

              <span>
                {tournament.max_participants
                  ? `${tournament.max_participants} plazas`
                  : 'Sin límite de plazas'}
              </span>
            </div>
                        {/* MANTENIMIENTO INDIVIDUAL DEL TORNEO */}
            {['admin', 'staff'].includes(profile?.role) &&
              !['cancelled', 'completed'].includes(tournament.status) && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => {
                    setMaintenanceTarget({
                      action: 'cancel_tournament',
                      tournamentId: tournament.id,
                      tournamentName: tournament.name
                    });
                    setMaintenanceConfirmText('');
                    setMaintenanceError('');
                  }}
                >
                  CANCELAR TORNEO
                </button>
              )}

            {profile?.role === 'admin' && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setMaintenanceTarget({
                    action: 'delete_tournament',
                    tournamentId: tournament.id,
                    tournamentName: tournament.name
                  });
                  setMaintenanceConfirmText('');
                  setMaintenanceError('');
                }}
              >
                ELIMINAR TORNEO
              </button>
            )}

           {['admin', 'staff'].includes(profile?.role) && (
  <button
    type="button"
    className="secondary-button"
    onClick={() => {
      setSelectedTournament(tournament);
      loadTournamentRegistrations(tournament.id);
    }}
  >
    GESTIONAR INSCRIPCIONES
  </button>
)}
           
{['admin', 'staff'].includes(profile?.role) &&
  tournament.status === 'planned' && (
    Number(tournament.current_round || 0) === 0 ? (
      <button
        type="button"
        className="primary-button"
        disabled={generatingDraw === tournament.id}
        onClick={() => handleGenerateDraw(tournament)}
      >
        {generatingDraw === tournament.id
          ? 'GENERANDO SORTEO...'
          : 'GENERAR SORTEO'}
      </button>
    ) : (
      <button
        type="button"
        className="primary-button"
        disabled={drawLoading}
        onClick={() => handleViewTournamentDraw(tournament)}
      >
        VER ENFRENTAMIENTOS
      </button>
    )
  )}
            
{['admin', 'staff'].includes(profile?.role) &&
  Number(tournament.current_round || 0) > 0 &&
  ['planned', 'in_progress'].includes(tournament.status) && (
    
<div className="round-management">

  {tournament.status === 'planned' && (
    <>
      <label>
        DURACIÓN DE LA RONDA {tournament.current_round} (DÍAS)
      </label>

      <input
        type="number"
        min="1"
        max="30"
        step="1"
        value={roundDurationDays[tournament.id] ?? ''}
        onChange={(event) => {
          setRoundDurationDays((previous) => ({
            ...previous,
            [tournament.id]: event.target.value
          }));
          setRoundError('');
        }}
        placeholder="Introduce los días"
        disabled={openingRound === tournament.id}
      />

      <button
        type="button"
        className="primary-button"
        disabled={openingRound === tournament.id}
        onClick={() =>
          handleStartTournamentRound(
            tournament,
            Number(tournament.current_round)
          )
        }
      >
        {openingRound === tournament.id
          ? 'ABRIENDO RONDA...'
          : 'ABRIR RONDA'}
      </button>
    </>
  )}

  {tournament.status === 'in_progress' && (
    <button
      type="button"
      className="secondary-button"
      disabled={closingRound === tournament.id}
      onClick={() =>
        handleCompleteTournamentRound(
          tournament,
          Number(tournament.current_round)
        )
      }
    >
      {closingRound === tournament.id
        ? 'CERRANDO RONDA...'
        : 'CERRAR RONDA'}
    </button>
  )}

</div>
)}


{['player', 'admin', 'staff'].includes(profile?.role) &&
 ['planned', 'in_progress'].includes(tournament.status) &&
  Number(tournament.current_round || 0) > 0 &&
  myRegistrations.some(
    (item) =>
      item.tournament_id === tournament.id &&
      ['approved', 'dropped'].includes(item.status)
  ) && (
    <button
      type="button"
      className="primary-button"
      disabled={drawLoading}
      onClick={() => handleViewTournamentDraw(tournament)}
    >
      {drawLoading
        ? 'CARGANDO...'
        : 'MIS ENFRENTAMIENTOS'}
    </button>
  )}


{(() => {
  const registration = myRegistrations.find(
    (item) => item.tournament_id === tournament.id
  );

  const registrationOpen =
    tournament.status === 'planned' &&
    tournament.registration_enabled !== false &&
    (!tournament.registration_opens_at ||
      Date.now() >= new Date(tournament.registration_opens_at).getTime()) &&
    (!tournament.registration_closes_at ||
      Date.now() <= new Date(tournament.registration_closes_at).getTime());

  const canWithdraw =
    tournament.status === 'planned' &&
    Number(tournament.current_round || 0) === 0;

  const withdrawing =
    withdrawingTournament === tournament.id;

  

if (registration?.status === 'dropped') {
  return (
    <button
      type="button"
      className="secondary-button"
      disabled
    >
      ABANDONASTE ESTE TORNEO
    </button>
  );
}

if (
  registration?.status === 'pending' ||
  registration?.status === 'approved'
) {
  return (
    <div className="tournament-registration-actions">
      <button
        type="button"
        className="secondary-button"
        disabled
      >
        {registration.status === 'pending'
          ? 'SOLICITUD PENDIENTE'
          : 'INSCRIPCIÓN APROBADA'}
      </button>

      {canWithdraw && (
        <button
          type="button"
          className="secondary-button"
          disabled={withdrawing}
          onClick={() =>
            handleWithdrawRegistration(tournament.id)
          }
        >
          {withdrawing
            ? 'RETIRANDO...'
            : registration.status === 'pending'
              ? 'RETIRAR SOLICITUD'
              : 'RETIRAR INSCRIPCIÓN'}
        </button>
      )}

      {registration.status === 'approved' &&
        (tournament.status === 'in_progress' ||
          Number(tournament.current_round || 0) > 0) && (
          <button
            type="button"
            className="secondary-button"
            disabled={droppingTournament === tournament.id}
            onClick={() =>
              handleDropTournament(tournament.id)
            }
          >
            {droppingTournament === tournament.id
              ? 'ABANDONANDO...'
              : 'ABANDONAR COMPETICIÓN'}
          </button>
        )}
    </div>
  );
}

return (
  <button
    type="button"
    className="primary-button"
    disabled={
      !registrationOpen ||
      registeringTournament === tournament.id ||
      withdrawing
    }
    onClick={() => handleRegisterTournament(tournament.id)}
  >
    {registeringTournament === tournament.id
      ? 'ENVIANDO...'
      : registrationOpen
        ? registration?.status === 'rejected'
          ? 'VOLVER A SOLICITAR'
          : 'INSCRIBIRME'
        : 'INSCRIPCIONES CERRADAS'}
  </button>
);
})()}

          </article>
        ))}
      </div>
    )}

  </section>
)}
      {/* CONFIRMACIÓN DE MANTENIMIENTO */}
{maintenanceTarget && (
  <div className="admin-modal-overlay">
    <section className="admin-modal tournament-registrations-modal">

      <div className="eyebrow">
        KURAMI E-SPORTS · TOURNAMENT MAINTENANCE
      </div>

      <h2>
        {maintenanceTarget.action === 'cancel_tournament'
          ? 'CANCELAR TORNEO'
          : maintenanceTarget.action === 'delete_tournament'
            ? 'ELIMINAR TORNEO'
            : 'REINICIAR TODOS LOS TORNEOS'}
      </h2>

      <p>
        {maintenanceTarget.action === 'cancel_tournament'
          ? `Se cancelará "${maintenanceTarget.tournamentName}". Se conservará su historial.`
          : maintenanceTarget.action === 'delete_tournament'
            ? `Se eliminará definitivamente "${maintenanceTarget.tournamentName}" junto con sus datos asociados.`
            : 'Se eliminarán todos los torneos y sus datos asociados. Los perfiles y roles de usuario se conservarán.'}
      </p>

      <label>
        Escribe exactamente:
      </label>

      <strong>
        {maintenanceTarget.action === 'cancel_tournament'
          ? 'CANCELAR TORNEO'
          : maintenanceTarget.action === 'delete_tournament'
            ? 'ELIMINAR TORNEO'
            : 'REINICIAR TODOS LOS TORNEOS'}
      </strong>

      <input
        type="text"
        value={maintenanceConfirmText}
        onChange={(event) =>
          setMaintenanceConfirmText(event.target.value)
        }
        placeholder="Escribe el texto de confirmación"
        disabled={maintenanceLoading}
      />

      {maintenanceError && (
        <p className="tournament-error">
          {maintenanceError}
        </p>
      )}

      <button
        type="button"
        className="primary-button"
        disabled={maintenanceLoading}
        onClick={executeTournamentMaintenance}
      >
        {maintenanceLoading
          ? 'PROCESANDO...'
          : 'CONFIRMAR OPERACIÓN'}
      </button>

      <button
        type="button"
        className="secondary-button"
        disabled={maintenanceLoading}
        onClick={() => {
          setMaintenanceTarget(null);
          setMaintenanceConfirmText('');
          setMaintenanceError('');
        }}
      >
        VOLVER SIN CAMBIOS
      </button>

    </section>
  </div>
)}
{selectedTournament && (
  <div className="admin-modal-overlay">
    <section className="admin-modal tournament-registrations-modal">

      <button
        type="button"
        className="admin-modal-close"
        onClick={() => {
          setSelectedTournament(null);
          setTournamentRegistrations([]);
          setRegistrationError('');
          setRegistrationsStatus('idle');
        }}
      >
        ✕
      </button>

      <div className="eyebrow">
        KURAMI E-SPORTS · REGISTRATION MANAGEMENT
      </div>

      <h2>{selectedTournament.name}</h2>

      <p>
        {selectedTournament.game} · {selectedTournament.format || 'Formato por definir'}
      </p>

      <div className="registration-summary">
        <span>Solicitudes recibidas</span>
        <strong>{tournamentRegistrations.length}</strong>
      </div>

      {registrationsStatus === 'loading' && (
        <p className="tournament-message">
          Cargando inscripciones...
        </p>
      )}

      {registrationsStatus === 'error' && (
        <p className="tournament-error">
          {registrationError || 'No se pudieron cargar las inscripciones.'}
        </p>
      )}

      {registrationsStatus === 'success' && tournamentRegistrations.length === 0 && (
        <p className="tournament-message">
          Todavía no hay solicitudes de inscripción.
        </p>
      )}

      {registrationsStatus === 'success' && tournamentRegistrations.length > 0 && (
        <div className="registration-list">
          {tournamentRegistrations.map((registration) => {
            const player = registration.player;

            const playerName =
              player?.nickname ||
              player?.display_name ||
              [player?.first_name, player?.last_name].filter(Boolean).join(' ') ||
              player?.username ||
              'Jugador sin nombre';

            return (
              <article
                className="registration-card"
                key={registration.id}
              >
                <div className="registration-player">
                  {player?.photo_url ? (
                    <img
                      src={player.photo_url}
                      alt=""
                      className="registration-avatar"
                    />
                  ) : (
                    <div className="registration-avatar registration-avatar-placeholder">
                      {playerName.charAt(0).toUpperCase()}
                    </div>
                  )}

                  <div>
                    <strong>{playerName}</strong>
                    <span>
                      {player?.username
                        ? `@${player.username}`
                        : 'Sin nombre de usuario'}
                    </span>
                  </div>
                </div>

                <div className="registration-actions">

  <span className={`registration-status status-${registration.status}`}>
    {registration.status === 'pending'
      ? 'PENDIENTE'
      : registration.status === 'approved'
        ? 'APROBADA'
        : registration.status === 'rejected'
          ? 'RECHAZADA'
          : 'RETIRADA'}
  </span>

  {registration.status === 'pending' && (
    <div className="registration-buttons">

      <button
        type="button"
        className="registration-approve"
        disabled={registrationActionLoading === registration.id}
        onClick={() => handleReviewRegistration(registration.id, 'approved')}
      >
        {registrationActionLoading === registration.id
          ? 'PROCESANDO...'
          : 'APROBAR'}
      </button>

      <button
        type="button"
        className="registration-reject"
        disabled={registrationActionLoading === registration.id}
        onClick={() => handleReviewRegistration(registration.id, 'rejected')}
      >
        RECHAZAR
      </button>

    </div>
  )}

</div>
              </article>
            );
          })}
        </div>
      )}

    </section>
  </div>
)}
      
{selectedDrawTournament && (
  <div className="admin-modal-overlay">
    <section className="admin-modal tournament-draw-modal">

      <button
        type="button"
        className="admin-modal-close"
        onClick={() => {
          setSelectedDrawTournament(null);
          setTournamentDrawData(null);
          setDrawViewError('');
        }}
      >
        ✕
      </button>

      <div className="eyebrow">
        KURAMI E-SPORTS · TOURNAMENT DRAW
      </div>

      <h2>{selectedDrawTournament.name}</h2>

      {drawLoading && (
        <p className="tournament-message">
          Cargando enfrentamientos...
        </p>
      )}

      {drawViewError && (
        <p className="tournament-error">
          {drawViewError}
        </p>
      )}
      {selectedScheduleMatch && (
  <div className="admin-modal-overlay">
    <section className="admin-modal tournament-draw-modal">
      <div className="admin-modal-header">
        <h2>GESTIÓN DE HORARIO</h2>

        <button
          type="button"
          className="modal-close-button"
          onClick={() => {
            setSelectedScheduleMatch(null);
            setMatchScheduleData(null);
            setScheduleError('');
            setScheduleMessage('');
          }}
        >
          ×
        </button>
      </div>

      <div className="admin-modal-content">
        <p>
          <strong>
          {getSchedulePlayerName(selectedScheduleMatch.player1_id)}
          </strong>
          {' VS '}
          <strong>
            {getSchedulePlayerName(selectedScheduleMatch.player2_id)}
          </strong>
        </p>
        <div className="team-management-section">
  <div className="team-management-header">
    <h3>MI EQUIPO POKÉMON</h3>
    <p>
      {selectedDrawTournament?.team_policy === 'per_match'
        ? 'Este equipo será utilizado únicamente en este enfrentamiento.'
        : 'Este equipo será utilizado durante todo el torneo.'}
    </p>
  </div>

  <div className="team-editor-tabs">
    <button
      type="button"
      className={teamEditorMode === 'showdown' ? 'active' : ''}
      onClick={() => setTeamEditorMode('showdown')}
    >
      IMPORTAR SHOWDOWN
    </button>
    <button
      type="button"
      className={teamEditorMode === 'manual' ? 'active' : ''}
      onClick={() => setTeamEditorMode('manual')}
    >
      EDICIÓN MANUAL
    </button>
  </div>

  {teamEditorMode === 'showdown' && (
    <div className="team-showdown-editor">
      <label htmlFor="team-showdown-input">
        PEGA AQUÍ TU EQUIPO DE POKÉMON SHOWDOWN
      </label>

      <textarea
        id="team-showdown-input"
        value={teamPaste}
        onChange={(event) => {
          setTeamPaste(event.target.value);
            setTeamData(null);
          setTeamError('');
          setTeamMessage('');
        }}
        placeholder={`Garchomp @ Clear Amulet
Ability: Rough Skin
Level: 50
Tera Type: Ground
EVs: 4 HP / 252 Atk / 252 Spe
Jolly Nature
- Earthquake
- Dragon Claw
- Rock Slide
- Protect`}
        rows={12}
        maxLength={20000}
      />

      <button
        type="button"
        onClick={handleImportShowdownTeam}
        disabled={!teamPaste.trim() || teamLoading || teamSaving}
      >
        IMPORTAR EQUIPO
      </button>
    </div>
  )}

  {teamEditorMode === 'manual' && (
    <div className="team-manual-editor">
      <p>
        El editor manual se habilitará en la siguiente fase.
        Por ahora puedes importar tu equipo mediante Pokémon Showdown.
      </p>
    </div>
  )}

  {teamData?.pokemon?.length > 0 && (
    <div className="team-preview">
      <h4>EQUIPO IMPORTADO</h4>

      <div className="team-preview-grid">
        {teamData.pokemon.map((pokemon, index) => (
          <div
            className="team-preview-card"
            key={`${pokemon.species}-${index}`}
          >
            <strong>{pokemon.species}</strong>

            {pokemon.nickname && (
              <span>Apodo: {pokemon.nickname}</span>
            )}

            <span>
              Objeto: {pokemon.item || 'Ninguno'}
            </span>

            <span>
              Habilidad: {pokemon.ability || 'No indicada'}
            </span>

            <span>
              Naturaleza: {pokemon.nature || 'No indicada'}
            </span>

            <span>
              Movimientos: {pokemon.moves.length}/4
            </span>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={handleSaveTeam}
        disabled={teamSaving}
      >
        {teamSaving ? 'GUARDANDO EQUIPO...' : 'GUARDAR MI EQUIPO'}
      </button>

      <button
        type="button"
        onClick={handleClearTeam}
        disabled={teamSaving}
      >
        LIMPIAR EQUIPO
      </button>
    </div>
  )}
          {(opponentTeamLoading ||
  opponentTeamError ||
  opponentTeamData?.pokemon?.length > 0) && (
  <div className="team-preview opponent-team-preview">
    <h4>EQUIPO DEL RIVAL</h4>

    {opponentTeamLoading && (
      <p>CARGANDO EQUIPO DEL RIVAL...</p>
    )}

    {opponentTeamError && (
      <div className="team-feedback error">
        {opponentTeamError}
      </div>
    )}

    {opponentTeamData?.pokemon?.length > 0 && (
      <div className="team-preview-grid">
        {opponentTeamData.pokemon.map((pokemon, index) => (
          <div
            className="team-preview-card"
            key={`opponent-${pokemon.species}-${index}`}
          >
            <strong>{pokemon.species}</strong>

            {pokemon.nickname && (
              <span>Apodo: {pokemon.nickname}</span>
            )}

            <span>
              Objeto: {pokemon.item || 'Ninguno'}
            </span>

            <span>
              Habilidad: {pokemon.ability || 'No indicada'}
            </span>

            <span>
              Naturaleza: {pokemon.nature || 'No indicada'}
            </span>

            <span>
              Movimientos: {pokemon.moves?.length || 0}/4
            </span>
          </div>
        ))}
      </div>
    )}
  </div>
)}

  {teamError && (
    <div className="team-feedback error">
      {teamError}
    </div>
  )}

  {teamMessage && (
    <div className="team-feedback success">
      {teamMessage}
    </div>
  )}
</div>
        <h3>REGISTRAR MI DISPONIBILIDAD</h3>

<label>Disponible desde</label>
<input
  type="datetime-local"
  value={availabilityFrom}
  onChange={(event) => setAvailabilityFrom(event.target.value)}
/>

<label>Disponible hasta</label>
<input
  type="datetime-local"
  value={availabilityUntil}
  onChange={(event) => setAvailabilityUntil(event.target.value)}
/>

<button
  type="button"
  className="secondary-button"
  disabled={scheduleActionLoading}
  onClick={handleAddAvailability}
>
  {scheduleActionLoading
    ? 'GUARDANDO...'
    : 'AÑADIR DISPONIBILIDAD'}
</button>
        <button
  type="button"
  className="secondary-button"
  disabled={scheduleActionLoading}
  onClick={handleFindCommonAvailability}
>
  {scheduleActionLoading
    ? 'BUSCANDO...'
    : 'BUSCAR HORARIOS COINCIDENTES'}
</button>

        {scheduleLoading && (
          <p>Consultando disponibilidad y horarios...</p>
        )}

        {scheduleError && (
          <p className="form-error">{scheduleError}</p>
        )}

        {scheduleMessage && (
          <p>{scheduleMessage}</p>
        )}

        {matchScheduleData && (
          <>
 <>
  <h3>DISPONIBILIDAD DE LOS JUGADORES</h3>

  {matchScheduleData.availability.length === 0 ? (
    <p>Todavía no hay disponibilidades registradas.</p>
  ) : (
    matchScheduleData.availability.map((item) => (
      <article key={item.id}>
        <p>
          <strong>
            {getSchedulePlayerName(item.player_id)}
          </strong>
        </p>

        <p>
          Desde: {new Date(item.available_from).toLocaleString('es-ES')}
        </p>

        <p>
          Hasta: {new Date(item.available_until).toLocaleString('es-ES')}
        </p>
      </article>
    ))
  )}

  <h3>HORARIOS COINCIDENTES</h3>

  {commonScheduleSlots.length === 0 ? (
    <p>No hay horarios coincidentes disponibles.</p>
  ) : (
    commonScheduleSlots.map((slot, index) => (
      <article key={slot.start || slot.slot_start || index}>
        <p>
          {new Date(
            slot.start || slot.slot_start
          ).toLocaleString('es-ES')}
        </p>

        <button
          type="button"
          className={
            selectedCommonSlot === (slot.start || slot.slot_start)
              ? 'primary-button'
              : 'secondary-button'
          }
          onClick={() =>
            setSelectedCommonSlot(slot.start || slot.slot_start)
          }
        >
          {selectedCommonSlot === (slot.start || slot.slot_start)
            ? 'HORARIO SELECCIONADO'
            : 'SELECCIONAR HORARIO'}
        </button>
      </article>
    ))
  )}

  <button
    type="button"
    className="primary-button"
    disabled={!selectedCommonSlot || scheduleActionLoading}
    onClick={handleCreateScheduleProposal}
  >
    {scheduleActionLoading
      ? 'ENVIANDO...'
      : 'ENVIAR PROPUESTA AL RIVAL'}
  </button>
</>
            <h3>HORARIOS PROPUESTOS</h3>

            {matchScheduleData.schedules.length === 0 ? (
              <p>Todavía no hay horarios propuestos.</p>
            ) : (
              matchScheduleData.schedules.map((item) => (
  <article key={item.id}>
    <p>
      <strong>
        {new Date(item.slot_start).toLocaleString('es-ES')}
      </strong>
    </p>

    <p>
      Estado: {item.status}
    </p>

    {item.status === 'proposed' && (
      <div className="tournament-registration-actions">
        <button
          type="button"
          className="primary-button"
          disabled={scheduleActionLoading}
          onClick={() =>
            handleScheduleDecision('accept_schedule', item.id)
          }
        >
          ACEPTAR HORARIO
        </button>

        <button
          type="button"
          className="secondary-button"
          disabled={scheduleActionLoading}
          onClick={() =>
            handleScheduleDecision('reject_schedule', item.id)
          }
        >
          RECHAZAR HORARIO
        </button>
      </div>
    )}
  </article>
))
            )}
          </>
        )}
                {selectedScheduleMatch.status === 'scheduled' &&
          matchScheduleData?.schedules?.some(
            (item) => item.status === 'confirmed'
          ) && (
            <button
              type="button"
              className="primary-button"
              disabled={scheduleActionLoading}
              onClick={handleStartMatch}
            >
              {scheduleActionLoading
                ? 'INICIANDO...'
                : 'INICIAR PARTIDA'}
            </button>
          )}
        {selectedScheduleMatch.status === 'in_progress' &&
  ['pending', 'awaiting_confirmation', 'disputed'].includes(
    selectedScheduleMatch.result_status
  ) && (
    <div className="match-result-form">
      <h3>REGISTRAR RESULTADO</h3>

      <p>
        {getSchedulePlayerName(selectedScheduleMatch.player1_id)}
      </p>
      <input
        type="number"
        min="0"
        max="3"
        value={resultPlayer1Score}
        onChange={(event) => setResultPlayer1Score(event.target.value)}
        placeholder="Victorias del jugador 1"
      />

      <p>
        {getSchedulePlayerName(selectedScheduleMatch.player2_id)}
      </p>
      <input
        type="number"
        min="0"
        max="3"
        value={resultPlayer2Score}
        onChange={(event) => setResultPlayer2Score(event.target.value)}
        placeholder="Victorias del jugador 2"
      />

      <button
        type="button"
        disabled={resultSubmitting}
        onClick={() => handleSubmitMatchResult(false)}
      >
        ENVIAR RESULTADO
      </button>

      {['admin', 'staff'].includes(profile?.role) && (
        <button
          type="button"
          disabled={resultSubmitting}
          onClick={() => handleSubmitMatchResult(true)}
        >
          DECIDIR COMO JUEZ
        </button>
      )}
    </div>
  )}

        <button
          type="button"
          className="secondary-button"
          disabled={scheduleLoading}
          onClick={() => loadMatchSchedule(selectedScheduleMatch.id)}
        >
          ACTUALIZAR INFORMACIÓN
        </button>
      </div>
    </section>
  </div>
)}

      {tournamentDrawData && (
        <>
          <p>
            {tournamentDrawData.tournament.pairing_system === 'league'
              ? 'LIGA · TODOS CONTRA TODOS'
              : 'SISTEMA SUIZO'}
          </p>

          {tournamentDrawData.rounds.map((round) => {
            const roundMatches =
              tournamentDrawData.matches.filter(
                (match) =>
                  match.round_number === round.round_number
              );

            const roundByes =
              tournamentDrawData.byes.filter(
                (bye) =>
                  bye.round_number === round.round_number
              );

            function getPlayer(playerId) {
  if (!playerId) return null;

  return tournamentDrawData.profiles.find(
    (player) => String(player.player_id) === String(playerId)
  );
}

function getPlayerName(playerId) {
  if (!playerId) return 'Jugador sin asignar';

  const player = getPlayer(playerId);

  return (
    player?.nickname ||
    player?.display_name ||
    [player?.first_name, player?.last_name].filter(Boolean).join(' ') ||
    player?.username ||
    `Jugador ${playerId}`
  );
}
         
            return (
              <div
                className="tournament-draw-round"
                key={round.id}
              >
                <h3>
                  JORNADA {round.round_number}
                </h3>

                <span className="registration-status">
                  {round.status === 'completed'
                    ? 'FINALIZADA'
                    : round.status === 'in_progress'
                      ? 'EN CURSO'
                      : 'PENDIENTE'}
                </span>

                {roundMatches.length === 0 && (
                  <p>No hay enfrentamientos en esta jornada.</p>
                )}

                {roundMatches.map((match) => (
                 <article
  className={`tournament-match-card ${
    highlightedMatchId === match.id
      ? 'tournament-match-highlighted'
      : ''
  }`}
  key={match.id}
  id={`match-${match.id}`}
>
                    <div>
                      <strong>
                        {getPlayerName(match.player1_id)}
                      </strong>

                      <span>
                        {match.player1_score ?? '—'}
                      </span>
                    </div>

                    <div className="tournament-match-versus">
                      VS
                    </div>

                    <div>
                      <strong>
                        {getPlayerName(match.player2_id)}
                      </strong>

                      <span>
                        {match.player2_score ?? '—'}
                      </span>
                    </div>

                    <small>
                      PARTIDA {match.pairing_number || '—'}
                      {' · '}
                      BO{match.best_of}
                      {' · '}
                      {match.result_status === 'walkover'
                        ? 'VICTORIA POR WALKOVER'
                        : match.result_status === 'confirmed'
                          ? 'RESULTADO CONFIRMADO'
                          : match.result_status === 'disputed'
                            ? 'RESULTADO DISPUTADO'
                            : match.result_status === 'judge_decided'
                              ? 'RESUELTO POR JUEZ'
                              : 'PENDIENTE'}
                    </small>

                   <button
  type="button"
  className="secondary-button"
  onClick={() => {
    setSelectedScheduleMatch(match);
    loadMatchSchedule(match.id);
  }}
>
  GESTIONAR HORARIO
</button>
                  </article>
                ))}

                {roundByes.map((bye) => (
                  <article
                    className="tournament-match-card"
                    key={bye.id}
                  >
                    <strong>
                      {getPlayerName(bye.player_id)}
                    </strong>
                    <span>BYE · DESCANSA ESTA JORNADA</span>
                  </article>
                ))}
              </div>
            );
          })}
        </>
      )}

    </section>
  </div>
)}


      {active === 'jugadores' && (
        <section className="players-section">
          <div className="section-heading">
            <h2>Jugadores Kurami</h2>
            <span>{players.length} MIEMBROS</span>
          </div>

          <input
            className="player-search"
            type="search"
            placeholder="Buscar jugador..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          {playersStatus === 'loading' && (
            <EmptyState icon="👥" title="Cargando jugadores"
              text="Consultando los perfiles de Kurami..." />
          )}

          {playersStatus === 'error' && (
            <EmptyState icon="⚠️" title="Error al cargar jugadores"
              text={playersError} />
          )}

          {playersStatus === 'success' && filteredPlayers.length === 0 && (
            <EmptyState icon="🔎" title="No hay jugadores"
              text={players.length === 0
                ? 'Todavía no hay miembros registrados.'
                : 'No encontramos resultados para tu búsqueda.'} />
          )}

          {playersStatus === 'success' && filteredPlayers.length > 0 && (
            <div className="players-grid">
              {filteredPlayers.map((player, index) => (
                <article
  className="player-card"
  key={player.player_id}
>
  <div className="player-avatar">
                    {player.photo_url
                      ? <img src={player.photo_url} alt="" />
                      : <span>
                          {(player.nickname || player.first_name || 'K')
                            .charAt(0).toUpperCase()}
                        </span>}
                  </div>

                  <div className="player-info">
                    <strong>
                      {player.nickname ||
                        player.display_name ||
                        [player.first_name, player.last_name]
                          .filter(Boolean).join(' ') ||
                        'Jugador Kurami'}
                    </strong>
                    <small>
                      {player.username ? `@${player.username}` : 'Miembro Kurami'}
                    </small>
                    {player.specialty && <small>{player.specialty}</small>}
                    <span className={`player-role role-${player.role}`}>
                      {roleLabels[player.role] || 'JUGADOR'}
                    </span>
                  </div>
                                    <button
                    type="button"
                    className="admin-detail-button"
                    onClick={() => setSelectedPlayer(player)}
                  >
                    Ver perfil completo
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

     
{active === 'ranking' && (
  <section className="ranking-section">

    <div className="eyebrow">
      KURAMI E-SPORTS · COMPETITIVE RANKING
    </div>

    <div className="section-heading">
      <h2>RANKING KURAMI</h2>
      <p>Clasificación competitiva de nuestros jugadores</p>
    </div>

    {statsStatus === 'loading' && (
      <p className="ranking-message">
        Cargando clasificación...
      </p>
    )}

    {statsStatus === 'error' && (
      <p className="ranking-message">
        No se pudo cargar el ranking. Vuelve a intentarlo.
      </p>
    )}

    {statsStatus === 'success' && playerStats.length === 0 && (
      <p className="ranking-message">
        Todavía no hay jugadores registrados.
      </p>
    )}

    {statsStatus === 'success' && playerStats.length > 0 && (
      <div className="ranking-list">

        {playerStats.map((player) => (
          <article
            className="ranking-card"
            key={player.telegram_id}
          >

            <div className="ranking-position">
              #{player.ranking_position}
            </div>

            <div className="player-avatar">
              {player.photo_url ? (
                <img src={player.photo_url} alt="" />
              ) : (
                <span>
                  {(player.nickname || player.first_name || 'K')
                    .charAt(0).toUpperCase()}
                </span>
              )}
            </div>

            <div className="ranking-player-info">
              <strong>
                {player.nickname ||
                  player.display_name ||
                  player.first_name ||
                  'Jugador Kurami'}
              </strong>

              <small>
                {player.specialty || 'Sin especialidad'}
              </small>

              <small>
                {player.wins}V · {player.losses}D · {player.draws}E
              </small>
            </div>

            <div className="ranking-points">
              <strong>
                {Number(player.total_points).toFixed(2)}
              </strong>
              <small>PTS</small>
            </div>

          </article>
        ))}

      </div>
    )}

  </section>
)}


      
{active === 'admin' && (
  <section className="admin-section">

    {!isAdmin && (
      <EmptyState
        icon="🔒"
        title="Acceso restringido"
        text="No tienes permisos para acceder a esta sección."
      />
    )}

    {isAdmin && (
      <>
        <header className="admin-header">
          <div className="eyebrow">KURAMI E-SPORTS · CONTROL CENTER</div>
          <h1>Administración</h1>
          <p>
            Gestiona los miembros, supervisa los roles y administra
            la comunidad Kurami.
          </p>
          <div className="dragon-line">
            AWAKEN THE <b>DRAGON'S SOUL</b>
          </div>
        </header>

        <div className="section-heading">
          <h2>Resumen general</h2>
          <span>COMUNIDAD</span>
        </div>

        <div className="admin-stats">
          <div className="admin-stat">
            <strong>{adminStats.total}</strong>
            <span>Miembros totales</span>
          </div>

          <div className="admin-stat">
            <strong>{adminStats.players}</strong>
            <span>Jugadores</span>
          </div>

          <div className="admin-stat">
            <strong>{adminStats.staff}</strong>
            <span>Staff</span>
          </div>

          <div className="admin-stat">
            <strong>{adminStats.admins}</strong>
            <span>Administradores</span>
          </div>
        </div>

        <div className="section-heading">
          <h2>Miembros registrados</h2>
          <span>{filteredAdminMembers.length} RESULTADOS</span>
        </div>

        <div className="admin-toolbar">
          <input
            className="admin-search"
            type="search"
            placeholder="Buscar por nombre, usuario o especialidad..."
            value={adminSearch}
            onChange={(event) => setAdminSearch(event.target.value)}
          />

          <div className="admin-filters">
            {[
              { id: 'all', label: 'Todos' },
              { id: 'admin', label: 'Administradores' },
              { id: 'staff', label: 'Staff' },
              { id: 'player', label: 'Jugadores' },
            ].map((filter) => (
              <button
                key={filter.id}
                type="button"
                className={
                  adminRoleFilter === filter.id
                    ? 'admin-filter active'
                    : 'admin-filter'
                }
                onClick={() => setAdminRoleFilter(filter.id)}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {adminStatus === 'loading' && (
          <div className="admin-status">
            Cargando miembros de Kurami...
          </div>
        )}

        {adminStatus === 'error' && (
          <div className="admin-error">
            No se pudo cargar el panel: {adminError}
          </div>
        )}

        {adminStatus === 'success' && filteredAdminMembers.length === 0 && (
          <EmptyState
            icon="🔎"
            title="Sin resultados"
            text="No hay miembros que coincidan con los filtros."
          />
        )}

        {adminStatus === 'success' && filteredAdminMembers.length > 0 && (
          <div className="admin-member-list">
            {filteredAdminMembers.map((member) => {
              const memberName =
                member.nickname ||
                member.display_name ||
                [member.first_name, member.last_name]
                  .filter(Boolean).join(' ') ||
                'Miembro Kurami';

             const isCurrentAdmin =
  member.player_id === profile?.player_id;
              return (
                <article
                  className="admin-member"
                  key={member.player_id}
                >
                  <div className="player-avatar">
                    {member.photo_url ? (
                      <img src={member.photo_url} alt="" />
                    ) : (
                      <span>
                        {memberName.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>

                  <div className="admin-member-info">
                    <strong>{memberName}</strong>

                    <small>
                      {member.username
                        ? `@${member.username}`
                        : 'Miembro Kurami'}
                    </small>

                    {member.specialty && (
                      <small>{member.specialty}</small>
                    )}

                    <span className={`player-role role-${member.role}`}>
                      {roleLabels[member.role] || member.role}
                    </span>

                    {isCurrentAdmin ? (
                      <span className="admin-current-label">
                        TU CUENTA · ADMINISTRADOR ACTUAL
                      </span>
                    ) : (
                      <label className="admin-role-wrap">
                        <span>Cambiar permisos</span>

                        <select
                          className="admin-role-control"
                          value={member.role}
                          disabled={adminSavingId === member.player_id}
                          onChange={(event) =>
                            changeMemberRole(member, event.target.value)
                          }
                        >
                          <option value="player">Jugador</option>
                          <option value="staff">Staff</option>
                          <option value="admin">Administrador</option>
                        </select>
                      </label>
                    )}

                                        {adminSavingId === member.player_id && (
                      <small>Actualizando permisos...</small>
                    )}

                    <button
                      type="button"
                      className="admin-detail-button"
                      onClick={() => setSelectedMember(member)}
                    >
                      Ver ficha completa
                    </button>
                  </div>
                 </article>
              );
            })}
          </div>
        )}

        {adminMessage && (
          <div className="admin-message">{adminMessage}</div>
        )}

        {adminError && adminStatus === 'success' && (
          <div className="admin-error">{adminError}</div>
        )}
      </>
    )}
  </section>
)}
      {selectedMember && (
  <div className="admin-modal-overlay">
    <section className="admin-modal public-player-modal">

      <button
        type="button"
        className="admin-modal-close"
        onClick={closeMemberProfile}
      >
        ✕
      </button>

      <div className="eyebrow">KURAMI E-SPORTS · MEMBER PROFILE</div>

      <div className="admin-modal-profile">
        <div className="player-avatar">
          {selectedMember.photo_url ? (
            <img src={selectedMember.photo_url} alt="" />
          ) : (
            <span>
              {(selectedMember.nickname ||
                selectedMember.first_name ||
                'K').charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        
        <h2>
          {selectedMember.nickname ||
            selectedMember.display_name ||
            [selectedMember.first_name, selectedMember.last_name]
              .filter(Boolean).join(' ') ||
            'Miembro Kurami'}
        </h2>

        <span className={`player-role role-${selectedMember.role}`}>
          {roleLabels[selectedMember.role] || selectedMember.role}
        </span>
      </div>
            {editingMember && (
        <div className="admin-modal-details admin-member-editor">
          <div>
            <small>NICKNAME COMPETITIVO</small>
            <input
              type="text"
              maxLength={40}
              value={memberNickname}
              onChange={(event) => setMemberNickname(event.target.value)}
              placeholder="Nickname del jugador"
            />
          </div>

          <div>
            <small>ESPECIALIDAD</small>
            <select
              value={memberSpecialty}
              onChange={(event) => setMemberSpecialty(event.target.value)}
            >
              <option value="">Sin especificar</option>
              <option value="VGC">Pokémon VGC</option>
              <option value="TCG">Pokémon TCG</option>
              <option value="Pokémon GO">Pokémon GO</option>
              <option value="Unite">Pokémon UNITE</option>
              <option value="Otros">Otros</option>
            </select>
          </div>

          <div>
            <small>BIOGRAFÍA</small>
            <textarea
              maxLength={300}
              rows={4}
              value={memberBio}
              onChange={(event) => setMemberBio(event.target.value)}
              placeholder="Biografía del miembro..."
            />
            <small>{memberBio.length}/300 caracteres</small>
          </div>

          {memberSaveMessage && (
            <p className="save-message">{memberSaveMessage}</p>
          )}

          <button
            type="button"
            className="admin-detail-button"
            disabled={memberSaving}
            onClick={saveMemberProfile}
          >
            {memberSaving ? 'Guardando...' : 'Guardar cambios'}
          </button>

          <button
            type="button"
            className="admin-detail-button"
            disabled={memberSaving}
            onClick={() => {
              setEditingMember(false);
              setMemberSaveMessage('');
            }}
          >
            Cancelar edición
          </button>
        </div>
      )}
            {!editingMember && memberSaveMessage && (
        <p className="save-message">{memberSaveMessage}</p>
      )}
      {!editingMember && (
        <div className="admin-modal-details">

          <div>
            <small>USUARIO DE TELEGRAM</small>
            <strong>
              {selectedMember.username
                ? `@${selectedMember.username}`
                : 'No disponible'}
            </strong>
          </div>

          <div>
            <small>NOMBRE</small>
            <strong>
              {[selectedMember.first_name, selectedMember.last_name]
                .filter(Boolean).join(' ') || 'No disponible'}
            </strong>
          </div>

          <div>
            <small>ESPECIALIDAD</small>
            <strong>{selectedMember.specialty || 'Sin especificar'}</strong>
          </div>
 
          <div>
            <small>FECHA DE REGISTRO</small>
            <strong>
              {selectedMember.created_at
                ? new Date(selectedMember.created_at).toLocaleDateString(
                    'es-ES',
                    { day: '2-digit', month: 'long', year: 'numeric' }
                  )
                : 'No disponible'}
            </strong>
          </div>

          <div className="admin-modal-bio">
            <small>BIOGRAFÍA</small>
            <p>
              {selectedMember.bio || 'Este miembro todavía no tiene biografía.'}
            </p>
          </div>

        </div>
      )}

            {!editingMember && (
        <button
          type="button"
          className="admin-detail-button"
          onClick={() => startEditingMember(selectedMember)}
        >
          ✎ Editar perfil
        </button>
      )}

      <button
        type="button"
        className="admin-detail-button"
        onClick={() => {
          setEditingMember(false);
          setSelectedMember(null);
          setMemberSaveMessage('');
        }}
      >
        Cerrar ficha
      </button>

    </section>
  </div>
)}
      
{selectedPlayer && (
  <div className="admin-modal-overlay">
    <section className="admin-modal public-player-modal">

      <button
        type="button"
        className="admin-modal-close"
        onClick={() => setSelectedPlayer(null)}
      >
        ✕
      </button>

      <div className="eyebrow">
        KURAMI E-SPORTS · PLAYER PROFILE
      </div>

      <div className="admin-modal-profile">

        <div className="player-avatar">
          {selectedPlayer.photo_url ? (
            <img src={selectedPlayer.photo_url} alt="" />
          ) : (
            <span>
              {(selectedPlayer.nickname ||
                selectedPlayer.first_name ||
                'K').charAt(0).toUpperCase()}
            </span>
          )}
        </div>

        <h2>
          {selectedPlayer.nickname ||
            selectedPlayer.display_name ||
            [selectedPlayer.first_name, selectedPlayer.last_name]
              .filter(Boolean).join(' ') ||
            'Jugador Kurami'}
        </h2>

        <span className={`player-role role-${selectedPlayer.role}`}>
          {roleLabels[selectedPlayer.role] || 'JUGADOR'}
        </span>

      </div>

      <div className="admin-modal-details">

        <div>
          <small>NOMBRE</small>
          <strong>
            {[selectedPlayer.first_name, selectedPlayer.last_name]
              .filter(Boolean).join(' ') || 'No disponible'}
          </strong>
        </div>

        <div>
          <small>USUARIO DE TELEGRAM</small>
          <strong>
            {selectedPlayer.username
              ? `@${selectedPlayer.username}`
              : 'No disponible'}
          </strong>
        </div>

        <div>
          <small>ESPECIALIDAD</small>
          <strong>
            {selectedPlayer.specialty || 'Sin especificar'}
          </strong>
        </div>

        <div>
          <small>FECHA DE REGISTRO</small>
          <strong>
            {selectedPlayer.created_at
              ? new Date(selectedPlayer.created_at).toLocaleDateString('es-ES')
              : 'No disponible'}
          </strong>
        </div>

        <div className="admin-modal-bio">
          <small>BIOGRAFÍA</small>
          <p>
            {selectedPlayer.bio ||
              'Este jugador todavía no tiene biografía.'}
          </p>
        </div>

      </div>

      {(() => {
        const stats = playerStats.find(
  (item) =>
    String(item.player_id) === String(selectedPlayer.player_id)
);

        return (
          <div className="public-player-stats">
            <div className="eyebrow">
              COMPETITIVE STATISTICS
            </div>

            <div className="admin-modal-details">

              <div>
                <small>TORNEOS JUGADOS</small>
                <strong>{stats?.tournaments_played ?? 0}</strong>
              </div>

              <div>
                <small>VICTORIAS</small>
                <strong>{stats?.wins ?? 0}</strong>
              </div>

              <div>
                <small>DERROTAS</small>
                <strong>{stats?.losses ?? 0}</strong>
              </div>

              <div>
                <small>EMPATES</small>
                <strong>{stats?.draws ?? 0}</strong>
              </div>

              <div>
                <small>PORCENTAJE DE VICTORIAS</small>
                <strong>{stats?.win_rate ?? 0}%</strong>
              </div>

              <div>
                <small>PUNTOS TOTALES</small>
                <strong>{stats?.total_points ?? 0}</strong>
              </div>

              <div>
                <small>MEJOR POSICIÓN</small>
                <strong>{stats?.best_placement ?? 'Sin resultados'}</strong>
              </div>

            </div>
          </div>
        );
      })()}

      <button
        type="button"
        className="admin-detail-button"
        onClick={() => setSelectedPlayer(null)}
      >
        Cerrar perfil
      </button>

    </section>
  </div>
)}


      <nav className="bottom-nav">
        {navigation.map(item => (
          <button
            key={item.id}
            className={active === item.id ? 'nav-item active' : 'nav-item'}
            onClick={() => setActive(item.id)}
          >
            <span className="nav-icon">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <footer>KURAMI E-SPORTS · COMMUNITY HUB</footer>
    </main>
  );
}

function Feature({ icon, title, desc, onClick }) {
  return (
    <button className="feature-card" onClick={onClick}>
      <span className="feature-icon">{icon}</span>
      <strong>{title}</strong>
      <small>{desc}</small>
      <span className="card-arrow">↗</span>
    </button>
  );
}

function EmptyState({ icon, title, text }) {
  return (
    <section className="empty-state">
      <div className="empty-icon">{icon}</div>
      <h2>{title}</h2>
      <p>{text}</p>
      <span className="coming-soon">KURAMI E-SPORTS</span>
    </section>
  );
}
