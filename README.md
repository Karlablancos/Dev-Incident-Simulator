# 🔥 Dev Incident Simulator

Juego multijugador en vivo para trainees que están aprendiendo ciberseguridad. Aparecen incidentes de seguridad (phishing, SQL injection, una AWS key en GitHub, XSS, bucket público, RLS apagado...). El primero que pulsa **"LO TOMO"** tiene que elegir la respuesta correcta. Si falla, el sistema le genera una **excusa automática**, y al final hay un **post-mortem gracioso** que enseña el concepto real detrás de cada error: qué pasó, cómo prevenirlo y un dato interesante.

<p align="center"><img src="public/mascota.jpg" width="200" alt="Mascota: cuy guardián"/></p>

Con un **mapa de 4 reinos elementales** 🌪️ Aire → 🪨 Tierra → 🌊 Agua → 🔥 Fuego: cada reino es un nivel con sus incidentes. Si el equipo resuelve al menos la mitad, se desbloquea el siguiente reino. El progreso se guarda en el navegador (localStorage) y en Supabase (tabla `progress`).

**Stack:** Vite + React · Supabase (Realtime Broadcast + Presence, Database con RLS, Edge Function) · Vercel

| Función de Supabase | Para qué se usa |
|---|---|
| **Realtime Broadcast** | Sincroniza la sala: incidentes, "lo tomo", respuestas y puntajes en vivo |
| **Realtime Presence** | Lista de jugadores conectados |
| **Database** | Tablas `incidents` (10 incidentes semilla repartidos en 4 reinos), `games`, `scores`, `progress` y la vista `leaderboard` |
| **Edge Function** `postmortem` | Genera excusas y el post-mortem (con plantillas, **no necesita clave de IA**) |

> 💡 Si no configuras Supabase, la app igual funciona en **modo demo local** (un jugador, incidentes del archivo `src/incidents.json`). Si la Edge Function no está desplegada, usa plantillas locales. Así nunca te quedas sin demo.

---

## 1. Correrlo en tu computador (2 min)

Necesitas Node.js 18 o superior.

```bash
npm install
cp .env.example .env.local   # luego pega tus claves de Supabase (paso 2)
npm run dev
```

Se abre solo en http://localhost:5173 (si no, ábrelo a mano o prueba http://127.0.0.1:5173).

### ¿En Windows dice "ready" y vuelve al prompt, y localhost no abre?

1. Asegúrate de estar **dentro de la carpeta del proyecto** (donde está `package.json`) y de haber corrido `npm install` primero.
2. Revisa tu Node con `node -v`: tiene que ser 18 o más (recomendado 20 o 22 LTS).
3. Borra e instala de nuevo: `Remove-Item -Recurse -Force node_modules; npm install; npm run dev`
4. Si la carpeta está dentro de **OneDrive** o tiene caracteres raros (`#`, `&`, tildes), muévela a algo simple como `C:\dev\dev-incident-simulator`.
5. Plan B que siempre funciona: `npm run build` y luego `npm run preview` → abre http://localhost:4173
6. Para ver el error real: `npx vite --debug` y comparte lo que aparezca.

## 2. Crear el proyecto en Supabase (5 min)

1. Entra a https://supabase.com/dashboard → **New project**. Elige nombre y contraseña, región **South America (São Paulo)**.
2. Cuando termine de crearse, ve a **SQL Editor → New query**, pega todo el contenido de `supabase/migrations/20261210000000_init.sql` y pulsa **Run**. Esto crea las tablas, activa RLS y carga los incidentes.
3. Ve a **Project Settings → API** (o el botón **Connect**) y copia:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon / publishable key** → `VITE_SUPABASE_ANON_KEY`
   Pégalas en `.env.local`. ⚠ Nunca uses la `service_role` / secret key en el frontend.
4. Realtime viene activado por defecto. Si no conecta, revisa en **Realtime → Settings** que esté permitido el acceso público a canales.

## 3. Desplegar la Edge Function (5 min, opcional)

Sin esto la app igual funciona (usa plantillas locales), pero así sumas una función más de Supabase a la demo.

**Opción A: desde el dashboard (sin instalar nada)**
1. **Edge Functions → Deploy a new function → Via Editor**.
2. Nómbrala exactamente `postmortem`.
3. Pega el contenido de `supabase/functions/postmortem/index.ts` y pulsa **Deploy**.
4. En la configuración de la función, desactiva **Verify JWT** (o "Enforce JWT verification") para que el juego la pueda llamar sin login.

**Opción B: con la CLI**
```bash
npx supabase login
npx supabase link --project-ref TU_PROJECT_REF
npx supabase functions deploy postmortem --no-verify-jwt
```

## 4. Publicar en Vercel (5 min, primera vez)

1. Sube esta carpeta a un repositorio de GitHub (puede ser público para que otros lo clonen). **No subas `.env.local`** (ya está en `.gitignore`).
2. Entra a https://vercel.com y pulsa **Sign up / Continue with GitHub**.
3. Pulsa **Add New… → Project**, elige tu repositorio y pulsa **Import**.
4. Vercel detecta **Vite** solo. Abre **Environment Variables** y agrega:
   - `VITE_SUPABASE_URL` = tu Project URL
   - `VITE_SUPABASE_ANON_KEY` = tu anon key
5. Pulsa **Deploy**. En ~1 minuto tienes una URL tipo `https://dev-incident-simulator.vercel.app` 🎉
6. Si cambias variables después: **Settings → Environment Variables** y luego **Deployments → ⋯ → Redeploy**.

> Alternativa sin GitHub: `npm i -g vercel` y luego `vercel` dentro de la carpeta (te pide login y agregas las variables con `vercel env add`).

## 5. Cómo se juega (demo de 3 minutos)

1. Una persona pulsa **🚨 Crear War Room** → aparece un código de 4 letras y el link `?room=XXXX`.
2. Los demás abren el link (o ponen el código) desde su celular o compu.
3. El host elige un reino en el **mapa** (al principio solo está abierto 🌪️ Aire).
4. Hay 20 s para que alguien diga **✋ LO TOMO** y 15 s para responder.
   - Correcta: **+100**. Incorrecta o se congela: **−50** + excusa auto-generada.
   - Si nadie lo toma, el incidente escala y cuenta como falla del equipo.
5. Si el equipo resolvió al menos la mitad, el reino queda superado ✓ y se abre el siguiente camino. La mascota avanza en el mapa.
6. Al final de cada reino: **post-mortem** con MVP, premio "Fue el viernes", causa raíz y las lecciones de seguridad de cada error. Los puntajes se guardan en la base y aparecen en el **Hall of Fame** histórico.

## Cómo funciona (para quien lo quiera escalar)

- El **host es la fuente de verdad**: recibe los eventos `claim` y `answer` por Broadcast, decide quién ganó el "lo tomo" (el primero que llega) y transmite el estado completo con el evento `state`. Los demás solo muestran ese estado.
- La respuesta correcta **no se envía** a los jugadores hasta el resultado.
- Toda la lógica está en `src/App.jsx` (≈300 líneas). Los incidentes están en la tabla `incidents` (y una copia de respaldo en `src/incidents.json`).

### Ideas para escalarlo

- **Agregar incidentes o reinos:** inserta filas en `incidents` con su columna `realm` (los reinos están en `src/realms.js`) (o edita `src/incidents.json`). Ideas: SSRF, JWT con `alg: none`, IDOR, dependencias vulnerables, ransomware en el wiki.
- **Excusas con IA:** en la Edge Function, reemplaza las plantillas por una llamada a un modelo de IA (guarda la clave con `supabase secrets set`, nunca en el frontend).
- **Supabase Auth** para perfiles reales y restringir quién escribe puntajes.
- Elegir dificultad por nivel (trainee / junior / senior) y categorías OWASP.

## Suposiciones

- Sala sin login: el nombre es solo un apodo (prototipo de hackatón).
- Las políticas RLS permiten a cualquiera leer incidentes y guardar puntajes. Es intencional para el prototipo; para producción hay que agregar Auth.
- El progreso del mapa lo maneja el host (es su navegador el que desbloquea reinos); cada jugador también guarda los reinos que superó.
- Se supera un reino resolviendo al menos la mitad de sus incidentes.
- Si el host cierra la pestaña, la partida se detiene (el host coordina el juego).
