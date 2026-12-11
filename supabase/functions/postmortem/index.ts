// Supabase Edge Function: genera excusas y post-mortems graciosos (sin IA, con plantillas).
// POST { type: "excuse", player, incident: { title, concept } }  -> { excuse }
// POST { type: "postmortem", room, scores: [...], failures: [...] } -> { text }

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const pick = <T>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];

const culprits = [
  "Mercurio retrógrado", "el intern del verano pasado", "un rayo cósmico que cambió un bit",
  "ChatGPT (yo le pregunté a otro)", "el wifi del café", "mi gato caminando sobre el teclado",
  "el viernes a las 17:59", "un deploy que 'era solo un cambio de CSS'", "la documentación (no existía)",
  "el compañero que dijo 'en mi máquina funciona'",
];
const excuseTemplates = [
  "Técnicamente no fui yo, fue {culprit}. Igual voy a leer sobre {concept} esta noche. Lo prometo.",
  "Estaba en una daily que duró 2 horas. Además, {culprit}. ¿{concept}? Sí, lo vimos en un curso... creo.",
  "No es un bug, es un feature de {concept} no documentado. La culpa es de {culprit}.",
  "Tenía todo bajo control hasta que intervino {culprit}. Lección aprendida: {concept} no se arregla con fe.",
  "Yo lo testeé en producción, que es el ambiente más realista. {culprit} hizo el resto.",
  "Según mis cálculos, esto es 100% culpa de {culprit}. Próximo sprint: aprender {concept} de verdad.",
];

function excuse(player: string, incident: { title?: string; concept?: string }) {
  return pick(excuseTemplates)
    .replace("{culprit}", pick(culprits))
    .replace("{concept}", incident?.concept ?? "seguridad")
    .replace(/^/, `${player || "El trainee"}: "`) + `"`;
}

function postmortem(room: string, scores: Array<{ name: string; points: number; resolved: number; failed: number }>, failures: Array<{ player: string; title: string; concept: string }>) {
  const sorted = [...(scores ?? [])].sort((a, b) => b.points - a.points);
  const hero = sorted[0];
  const villain = [...sorted].sort((a, b) => b.failed - a.failed)[0];
  const lines: string[] = [];
  lines.push(`POST-MORTEM #${Math.floor(Math.random() * 9000) + 1000} — Sala ${room}`);
  lines.push(`Estado: ${failures.length === 0 ? "Milagrosamente estable ✨" : failures.length < 3 ? "Producción sobrevivió (con cicatrices)" : "Producción en llamas 🔥 (pero aprendimos)"}`);
  if (hero) lines.push(`MVP de la guardia: ${hero.name} con ${hero.points} pts. Se ganó un café y la próxima guardia nocturna.`);
  if (villain && villain.failed > 0) lines.push(`Premio "Fue el viernes": ${villain.name}, ${villain.failed} incidente(s) escalado(s).`);
  if (failures.length) {
    lines.push(`Causa raíz: ${pick(culprits)}. Causa raíz real: ${[...new Set(failures.map((f) => f.concept))].join(", ")}.`);
  }
  lines.push(`Acciones: 1) Leer el OWASP Top 10. 2) Nunca más 'git add .' a ciegas. 3) Pedir perdón en #general.`);
  lines.push(`Este post-mortem es blameless. Pero todos sabemos quién fue.`);
  return lines.join("\n");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const result = body.type === "postmortem"
      ? { text: postmortem(body.room ?? "???", body.scores ?? [], body.failures ?? []) }
      : { excuse: excuse(body.player, body.incident) };
    return new Response(JSON.stringify(result), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
