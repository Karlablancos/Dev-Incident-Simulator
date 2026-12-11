// Respaldo local por si la Edge Function no está desplegada todavía.
const culprits = ['Mercurio retrógrado', 'el intern del verano pasado', 'mi gato sobre el teclado', 'el wifi del café', 'el viernes a las 17:59']
const pick = (a) => a[Math.floor(Math.random() * a.length)]

export function localExcuse(player, incident) {
  return `${player}: "No fui yo, fue ${pick(culprits)}. Igual voy a estudiar ${incident?.concept ?? 'seguridad'} hoy."`
}

export function localPostmortem(room, scores, failures) {
  const hero = [...scores].sort((a, b) => b.points - a.points)[0]
  return [
    `POST-MORTEM — Sala ${room}`,
    hero ? `MVP: ${hero.name} (${hero.points} pts)` : '',
    failures.length ? `Causa raíz real: ${[...new Set(failures.map((f) => f.concept))].join(', ')}` : 'Cero incidentes escalados. Sospechoso.',
    'Este post-mortem es blameless. Pero todos sabemos quién fue.',
  ].filter(Boolean).join('\n')
}
