import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import localIncidents from './incidents.json'
import { localExcuse, localPostmortem } from './fallback'
import { REALMS, loadProgress, saveProgress, isUnlocked } from './realms'

const CLAIM_SECONDS = 20 // tiempo para que alguien diga "lo tomo"
const ANSWER_SECONDS = 15 // tiempo para responder una vez tomado

const randomCode = () => Math.random().toString(36).slice(2, 6).toUpperCase()
const shuffle = (a) => [...a].sort(() => Math.random() - 0.5)

// Llama a la Edge Function; si no existe o falla, usa plantillas locales.
async function callEdge(body, fallback) {
  if (!supabase) return fallback()
  try {
    const { data, error } = await supabase.functions.invoke('postmortem', { body })
    if (error || !data) throw error
    return body.type === 'postmortem' ? data.text : data.excuse
  } catch {
    return fallback()
  }
}

async function loadIncidents(realm) {
  if (supabase) {
    const { data } = await supabase.from('incidents').select('*').eq('realm', realm)
    if (data?.length) return data
  }
  return localIncidents.filter((i) => i.realm === realm)
}

export default function App() {
  const params = new URLSearchParams(location.search)
  const [name, setName] = useState(localStorage.getItem('dis-name') || '')
  const [room, setRoom] = useState(params.get('room') || '')
  const [joined, setJoined] = useState(false)
  const [isHost, setIsHost] = useState(false)
  const [players, setPlayers] = useState([])
  const [game, setGame] = useState({ phase: 'waiting' })
  const [now, setNow] = useState(Date.now())
  const [progress, setProgress] = useState(loadProgress())

  const channelRef = useRef(null)
  const gameRef = useRef(game) // estado autoritativo del host
  const deckRef = useRef([])
  const handlersRef = useRef({})

  // reloj para los timers
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [])

  // ---------- transporte: Supabase Realtime Broadcast (o local en modo demo) ----------
  const send = (event, payload) => {
    if (channelRef.current) channelRef.current.send({ type: 'broadcast', event, payload })
    else handlersRef.current[event]?.(payload) // modo demo
  }

  // El host es la "fuente de verdad": cambia el estado y lo transmite a todos.
  const publish = (next) => {
    gameRef.current = next
    send('state', next)
  }

  // ---------- lógica del host ----------
  const startGame = async (realm) => {
    deckRef.current = shuffle(await loadIncidents(realm))
    let gameId = null
    if (supabase) {
      const { data } = await supabase.from('games').insert({ room_code: room, host_name: name }).select('id').single()
      gameId = data?.id ?? null
    }
    const scores = {}
    players.forEach((p) => (scores[p] = { points: 0, resolved: 0, failed: 0 }))
    publish({ phase: 'waiting', realm, gameId, round: 0, total: deckRef.current.length, scores, failures: [] })
    nextIncident()
  }

  const nextIncident = () => {
    const g = gameRef.current
    if (g.round >= deckRef.current.length) return finishGame()
    const inc = deckRef.current[g.round]
    // Los jugadores no reciben la respuesta correcta hasta el resultado 😉
    const { correct, explanation, prevention, fun_fact, ...publicInc } = inc
    publish({ ...g, phase: 'incident', round: g.round + 1, incident: publicInc, claimedBy: null, deadline: Date.now() + CLAIM_SECONDS * 1000, result: null })
  }

  const ensureScore = (scores, p) => (scores[p] ??= { points: 0, resolved: 0, failed: 0 })

  const resolve = async (player, choice) => {
    const g = gameRef.current
    const inc = deckRef.current[g.round - 1]
    const scores = structuredClone(g.scores)
    const ok = choice === inc.correct
    let excuse = null
    const failures = [...g.failures]
    if (ok) {
      ensureScore(scores, player).points += 100
      ensureScore(scores, player).resolved += 1
    } else {
      const who = player || 'El equipo completo'
      if (player) {
        ensureScore(scores, player).points -= 50
        ensureScore(scores, player).failed += 1
      }
      excuse = await callEdge({ type: 'excuse', player: who, incident: { title: inc.title, concept: inc.concept } }, () => localExcuse(who, inc))
      failures.push({ player: who, id: inc.id, title: inc.title, concept: inc.concept, explanation: inc.explanation, prevention: inc.prevention, fun_fact: inc.fun_fact })
    }
    publish({ ...g, phase: 'result', scores, failures, deadline: null, result: { ok, player, choice, correct: inc.correct, excuse, timeout: choice == null, incident: inc } })
  }

  const finishGame = async () => {
    const g = gameRef.current
    const scoreList = Object.entries(g.scores).map(([n, s]) => ({ name: n, ...s }))
    const text = await callEdge({ type: 'postmortem', room, scores: scoreList, failures: g.failures }, () => localPostmortem(room, scoreList, g.failures))
    if (supabase && g.gameId) {
      await supabase.from('games').update({ postmortem: text }).eq('id', g.gameId)
      await supabase.from('scores').insert(scoreList.map((s) => ({ game_id: g.gameId, player_name: s.name, points: s.points, resolved: s.resolved, failed: s.failed })))
    }
    // Se pasa el reino si el equipo resolvió al menos la mitad de los incidentes
    const resolvedTotal = scoreList.reduce((a, s) => a + s.resolved, 0)
    const passed = resolvedTotal >= Math.ceil(g.total / 2)
    publish({ ...g, phase: 'postmortem', postmortem: text, passed })
  }

  // Al pasar un reino: guardar progreso (localStorage + Supabase si está configurado)
  useEffect(() => {
    if (game.phase !== 'postmortem' || !game.passed || !game.realm) return
    setProgress((prev) => {
      if (prev.includes(game.realm)) return prev
      const next = [...prev, game.realm]
      saveProgress(next)
      return next
    })
    supabase?.from('progress').upsert({ player_name: name, realm: game.realm }, { onConflict: 'player_name,realm', ignoreDuplicates: true }).then(() => {})
  }, [game.phase, game.passed, game.realm])

  // timeouts (solo el host los vigila)
  useEffect(() => {
    if (!isHost) return
    const g = gameRef.current
    if (g.phase === 'incident' && g.deadline && now > g.deadline) {
      gameRef.current = { ...g, deadline: null }
      resolve(g.claimedBy, null)
    }
  }, [now, isHost])

  // handlers de eventos (se actualizan en cada render para ver estado fresco)
  handlersRef.current = {
    state: (s) => setGame(s),
    claim: ({ player }) => {
      if (!isHost) return
      const g = gameRef.current
      if (g.phase !== 'incident' || g.claimedBy) return
      publish({ ...g, claimedBy: player, deadline: Date.now() + ANSWER_SECONDS * 1000 })
    },
    answer: ({ player, choice }) => {
      if (!isHost) return
      const g = gameRef.current
      if (g.phase !== 'incident' || g.claimedBy !== player) return
      gameRef.current = { ...g, deadline: null }
      resolve(player, choice)
    },
    hello: () => isHost && gameRef.current.phase !== 'waiting' && send('state', gameRef.current),
  }

  // ---------- entrar a la sala ----------
  const join = (asHost) => {
    if (!name.trim()) return alert('Pon tu nombre de trainee 🙂')
    const code = asHost ? randomCode() : room.trim().toUpperCase()
    if (!code) return alert('Escribe el código de sala')
    localStorage.setItem('dis-name', name)
    setRoom(code)
    setIsHost(asHost)
    history.replaceState(null, '', `?room=${code}`)

    if (!supabase) {
      setPlayers([name])
      setJoined(true)
      return
    }
    const channel = supabase.channel(`room-${code}`, {
      config: { broadcast: { self: true }, presence: { key: name } },
    })
    ;['state', 'claim', 'answer', 'hello'].forEach((ev) =>
      channel.on('broadcast', { event: ev }, ({ payload }) => handlersRef.current[ev]?.(payload)),
    )
    channel.on('presence', { event: 'sync' }, () => setPlayers(Object.keys(channel.presenceState())))
    channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({ name, at: Date.now() })
        channel.send({ type: 'broadcast', event: 'hello', payload: { player: name } })
      }
    })
    channelRef.current = channel
    setJoined(true)
    // recuperar progreso guardado en Supabase
    supabase.from('progress').select('realm').eq('player_name', name).then(({ data }) => {
      if (!data?.length) return
      setProgress((prev) => {
        const next = [...new Set([...prev, ...data.map((d) => d.realm)])]
        saveProgress(next)
        return next
      })
    })
  }

  useEffect(() => () => channelRef.current?.unsubscribe(), [])

  // ---------- UI ----------
  if (!joined) {
    return (
      <div className="screen center">
        <img src="/mascota.jpg" alt="Mascota: cuy guardián con escudo" className="mascot-big" />
        <h1 className="title">Dev Incident Simulator</h1>
        <p className="tag">Modo trainee · Ciberseguridad · 4 reinos 🌪️🪨🌊🔥</p>
        <p className="muted">Llegan incidentes de seguridad. El primero en decir <b>"LO TOMO"</b> lo resuelve. Si fallas, el sistema te genera una excusa. Al final: post-mortem.</p>
        <input placeholder="tu nombre (ej: trainee_karlet)" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} />
        <button className="big" onClick={() => join(true)}>🚨 Crear War Room</button>
        <div className="row">
          <input placeholder="CÓDIGO" value={room} onChange={(e) => setRoom(e.target.value)} maxLength={4} style={{ width: 120, textTransform: 'uppercase' }} />
          <button onClick={() => join(false)}>Unirme</button>
        </div>
        {!supabase && <p className="warn">⚠ Modo demo local (sin Supabase). Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY para jugar en multijugador.</p>}
      </div>
    )
  }

  const secondsLeft = game.deadline ? Math.max(0, Math.ceil((game.deadline - now) / 1000)) : null
  const totalSecs = game.claimedBy ? ANSWER_SECONDS : CLAIM_SECONDS
  const currentRealm = REALMS.find((r) => r.id === game.realm)
  const scoreRows = Object.entries(game.scores ?? {}).sort((a, b) => b[1].points - a[1].points)

  return (
    <div className="screen">
      <header>
        <span className="brand"><img src="/mascota.jpg" alt="" /> War Room <b className="code">{room}</b></span>
        <span className="muted">{currentRealm ? `${currentRealm.emoji} ${currentRealm.name}` : 'mapa'}{game.round && game.phase !== 'waiting' ? ` · incidente ${game.round}/${game.total}` : ''}</span>
        <span>{isHost ? '👑 host' : '👤'} {name}</span>
      </header>

      <div className="layout">
        <main>
          {game.phase === 'waiting' && (
            <div className="panel center">
              <h2>Elige tu reino, trainee</h2>
              <p className="muted">Comparte el link: <code>{location.href}</code></p>
              <RealmMap progress={progress} isHost={isHost} onPick={startGame} />
              {!isHost && <p className="blink">Esperando que el host elija un reino…</p>}
            </div>
          )}

          {game.phase === 'incident' && (
            <div className={`panel alert ${game.claimedBy ? '' : 'pulsing'}`}>
              <div className="sev">{game.incident.severity} · 🚨 INCIDENTE ACTIVO</div>
              <h2>{game.incident.title}</h2>
              <p>{game.incident.description}</p>
              <div className="timer"><div style={{ width: `${(secondsLeft / totalSecs) * 100}%` }} /></div>
              <p className="muted">{secondsLeft}s {game.claimedBy ? 'para responder' : 'antes de que escale'}</p>

              {!game.claimedBy && <button className="claim" onClick={() => send('claim', { player: name })}>✋ LO TOMO</button>}

              {game.claimedBy && game.claimedBy !== name && <p className="blink">🧑‍💻 {game.claimedBy} lo tomó. Rezando por producción…</p>}

              {game.claimedBy === name && (
                <div className="options">
                  {game.incident.options.map((o, i) => (
                    <button key={i} onClick={() => send('answer', { player: name, choice: i })}>{String.fromCharCode(65 + i)}) {o}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          {game.phase === 'result' && game.result && (
            <div className={`panel ${game.result.ok ? 'ok' : 'alert'}`}>
              <h2>{game.result.ok ? `✅ Resuelto por ${game.result.player} (+100)` : game.result.timeout && !game.result.player ? '💥 Nadie lo tomó. El incidente escaló.' : `💥 ${game.result.player} ${game.result.timeout ? 'se quedó congelado' : 'falló'} (-50)`}</h2>
              <p>Respuesta correcta: <b>{game.result.incident.options[game.result.correct]}</b></p>
              {game.result.excuse && <blockquote>🤖 Excusa auto-generada: {game.result.excuse}</blockquote>}
              <p className="muted">📚 {game.result.incident.concept}: {game.result.incident.explanation}</p>
              {isHost && <button className="big" onClick={nextIncident}>{game.round >= game.total ? '📝 Ver post-mortem' : '⏭ Siguiente incidente'}</button>}
            </div>
          )}

          {game.phase === 'postmortem' && <PostMortem game={game} isHost={isHost} progress={progress} onPick={startGame} />}
        </main>

        <aside className="panel">
          <h3>Guardia ({players.length})</h3>
          {players.map((p) => <div key={p}>● {p}</div>)}
          {scoreRows.length > 0 && (
            <>
              <h3>Puntaje</h3>
              {scoreRows.map(([p, s]) => <div key={p} className="score"><span>{p}</span><b>{s.points}</b></div>)}
            </>
          )}
        </aside>
      </div>
    </div>
  )
}

function RealmMap({ progress, isHost, onPick }) {
  const next = REALMS.findIndex((r) => !progress.includes(r.id))
  const pos = [[12, 72], [37, 28], [63, 72], [88, 28]] // % x, % y de cada reino
  return (
    <div className="map">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="path">
        <path d="M12 72 C 22 72, 25 28, 37 28 S 52 72, 63 72 S 78 28, 88 28" />
      </svg>
      {REALMS.map((r, i) => {
        const unlocked = isUnlocked(progress, i)
        const done = progress.includes(r.id)
        return (
          <button
            key={r.id}
            className={`realm ${done ? 'done' : ''} ${unlocked ? '' : 'locked'}`}
            style={{ left: `${pos[i][0]}%`, top: `${pos[i][1]}%`, background: r.color }}
            disabled={!unlocked || !isHost}
            onClick={() => onPick(r.id)}
            title={r.story}
          >
            {i === next && <img src="/mascota.jpg" alt="" className="you" />}
            <span className="emoji">{unlocked ? r.emoji : '🔒'}</span>
            <b>{r.name}</b>
            <small>{r.subtitle}{done ? ' ✓' : ''}</small>
          </button>
        )
      })}
      {next === -1 && <div className="champion">🏆 ¡Dominaste los 4 reinos! Guardián certificado de producción.</div>}
    </div>
  )
}

function PostMortem({ game, isHost, progress, onPick }) {
  const realm = REALMS.find((r) => r.id === game.realm)
  const [board, setBoard] = useState([])
  useEffect(() => {
    supabase?.from('leaderboard').select('*').limit(5).then(({ data }) => setBoard(data ?? []))
  }, [])
  return (
    <div className="panel">
      <h2>📝 Post-mortem (blameless… más o menos)</h2>
      <div className={`banner ${game.passed ? 'win' : 'lose'}`}>
        {game.passed ? `${realm?.emoji} ¡${realm?.name} superado! Se abre el camino al siguiente reino.` : `${realm?.emoji} El ${realm?.name} resistió. Resuelvan al menos la mitad de los incidentes para avanzar.`}
      </div>
      <pre className="pm">{game.postmortem}</pre>
      {game.failures.length > 0 && <h3>🎓 Lo que aprendimos hoy</h3>}
      {game.failures.map((f, i) => (
        <div key={i} className="lesson">
          <b>{f.title}</b> <span className="muted">— culpable: {f.player}</span>
          <div>🔍 <b>Concepto:</b> {f.concept}</div>
          <div>💡 <b>Qué pasó:</b> {f.explanation}</div>
          <div>🛡 <b>Cómo prevenirlo:</b> {f.prevention}</div>
          <div>🤓 <b>Dato interesanting:</b> {f.fun_fact}</div>
        </div>
      ))}
      {board.length > 0 && (
        <>
          <h3>🏆 Hall of Fame histórico</h3>
          {board.map((b) => <div key={b.player_name} className="score"><span>{b.player_name}</span><b>{b.total_points}</b></div>)}
        </>
      )}
      <h3>🗺 Mapa de reinos</h3>
      <RealmMap progress={progress} isHost={isHost} onPick={onPick} />
    </div>
  )
}
