// Los 4 reinos elementales del mapa. Cada reino es un nivel con sus propios incidentes.
export const REALMS = [
  { id: 'aire', name: 'Reino del Aire', subtitle: 'Nubes de Phishing', emoji: '🌪️', color: '#a9dcf5', story: 'Correos falsos y contraseñas que vuelan con el viento.' },
  { id: 'tierra', name: 'Reino de la Tierra', subtitle: 'Servidores Profundos', emoji: '🪨', color: '#a8ecd4', story: 'Buckets abiertos y tablas sin muros (RLS).' },
  { id: 'agua', name: 'Reino del Agua', subtitle: 'Ríos de Datos', emoji: '🌊', color: '#c9b6f2', story: 'Inputs que se cuelan como agua: inyecciones y XSS.' },
  { id: 'fuego', name: 'Reino del Fuego', subtitle: 'Volcán de Secretos', emoji: '🔥', color: '#f7c59f', story: 'Claves filtradas y paquetes envenenados. El jefe final.' },
]

export const loadProgress = () => {
  try { return JSON.parse(localStorage.getItem('dis-progress')) ?? [] } catch { return [] }
}
export const saveProgress = (p) => localStorage.setItem('dis-progress', JSON.stringify(p))

// Un reino está desbloqueado si es el primero o si el anterior está completado.
export const isUnlocked = (progress, i) => i === 0 || progress.includes(REALMS[i - 1].id)
