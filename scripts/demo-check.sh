#!/usr/bin/env bash
# Verifica que Frida esté lista para la demo. Uso, desde CruzContigo_Backend/:
#
#   CRUZ_TOKEN=<token> scripts/demo-check.sh
#
# Sin CRUZ_TOKEN pide un código de verificación para DEMO_TELEFONO (lo imprime la terminal de la API).
set -uo pipefail
cd "$(dirname "$0")/.."

leer_env() { grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"'; }
OLLAMA="${FRIDA_LLM_URL:-$(leer_env FRIDA_LLM_URL)}"
OLLAMA="${OLLAMA:-http://localhost:11434}"
MODELO="${FRIDA_LLM_MODELO:-$(leer_env FRIDA_LLM_MODELO)}"
API="${CRUZ_API_URL:-http://localhost:${PORT:-$(leer_env PORT)}}"
API="${API%:}"
LIMITE_MS="${LIMITE_MS:-2000}"

fallas=0
ok()    { printf '  \e[32m✓\e[0m %s\n' "$1"; }
falla() { printf '  \e[31m✗\e[0m %s\n' "$1"; fallas=$((fallas + 1)); }
json()  { node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{const j=JSON.parse(d);console.log(($1)??'')}catch{console.log('')}})"; }

echo "Frida demo-check · modelo $MODELO · Ollama $OLLAMA · API $API"

echo "1. Ollama"
version=$(curl -s -m 3 "$OLLAMA/api/version" | json 'j.version')
if [[ -n "$version" ]]; then ok "responde (versión $version)"; else falla "no responde en $OLLAMA. Inícialo: sudo systemctl start ollama (o: ollama serve)"; fi
if ss -ltn 2>/dev/null | grep -E ':11434\b' | grep -qvE '127\.0\.0\.1|\[::1\]'; then
  falla "Ollama escucha en la red; debe quedar solo en 127.0.0.1"
else
  ok "Ollama solo escucha en localhost"
fi

echo "2. Modelo en la GPU"
# El % viene de Ollama; la VRAM, de nvidia-smi (Ollama no cuenta todo lo que usa Gemma 4).
vram_ollama() { nvidia-smi --query-compute-apps=process_name,used_memory --format=csv,noheader,nounits 2>/dev/null \
  | awk -F', ' '/ollama/ {s += $2} END {printf "%.1f", s / 1024}'; }
estado_gpu() { curl -s -m 3 "$OLLAMA/api/ps" | json "(j.models||[]).filter(m=>m.name==='$MODELO').map(m=>Math.round(100*m.size_vram/m.size)+' $(vram_ollama)').join('')"; }
gpu=$(estado_gpu)
if [[ -z "$gpu" && -n "$version" ]]; then
  echo "  … $MODELO no está cargado; precargando"
  # Mismo num_ctx que frida.service.ts; con otro valor Ollama recarga el modelo en la primera consulta.
  curl -s -m 120 "$OLLAMA/api/generate" -d "{\"model\":\"$MODELO\",\"keep_alive\":\"30m\",\"options\":{\"num_ctx\":8192}}" > /dev/null
  gpu=$(estado_gpu)
fi
if [[ -z "$gpu" ]]; then
  falla "$MODELO no está cargado. ¿Ejecutaste ollama pull $MODELO?"
elif [[ "${gpu%% *}" == "100" ]]; then
  ok "$MODELO cargado 100 % en GPU (${gpu##* } GB de VRAM)"
else
  falla "$MODELO solo ${gpu%% *} % en GPU: cierra programas que usen la GPU (Unity, juegos, navegador con aceleración)"
fi

echo "3. API"
if [[ "$(curl -s -m 3 "$API/salud" | json 'j.estado')" == "ok" ]]; then ok "/salud responde"; else falla "/salud no responde en $API. Inicia la API: npm run dev"; fi

TOKEN="${CRUZ_TOKEN:-}"
if [[ -z "$TOKEN" ]]; then
  telefono="${DEMO_TELEFONO:-5555550100}"
  reto=$(curl -s -m 10 -X POST "$API/auth/phone/request-code" -H 'Content-Type: application/json' \
    -d "{\"phoneNumber\":\"$telefono\"}" | json 'j.challengeId')
  if [[ -n "$reto" ]]; then
    read -rp "  Código para $telefono (míralo en la terminal de la API): " codigo
    TOKEN=$(curl -s -m 10 -X POST "$API/auth/phone/verify-code" -H 'Content-Type: application/json' \
      -d "{\"challengeId\":\"$reto\",\"code\":\"$codigo\"}" | json 'j.token')
  fi
fi
autorizacion=(-H "Authorization: Bearer $TOKEN")

estado=$(curl -s -m 5 "${autorizacion[@]}" "$API/frida/estado" | json 'j.disponible+" "+j.modelo')
if [[ "$estado" == "true $MODELO" ]]; then ok "/frida/estado: disponible con $MODELO"
else falla "/frida/estado respondió «$estado». Revisa el token y FRIDA_LLM_* en .env, y reinicia la API"; fi

echo "4. Interpretación de prueba (límite ${LIMITE_MS} ms)"
for mensaje in '¿Qué medicamentos toma mi mamá hoy?' 'Hoy fue un día pesado, mi papá no quiso comer'; do
  salida=$(curl -s -m 10 -w '\n%{http_code} %{time_total}' -X POST "$API/frida/interpretar" "${autorizacion[@]}" \
    -H 'Content-Type: application/json' -d "{\"ultimoMensaje\":\"$mensaje\"}")
  read -r codigo segundos <<< "$(tail -1 <<< "$salida")"
  ms=$(printf '%.0f' "$(bc -l <<< "$segundos * 1000")")
  intencion=$(head -n -1 <<< "$salida" | json 'j.intencion')
  if [[ "$codigo" == "200" && "$ms" -lt "$LIMITE_MS" ]]; then ok "${ms} ms → $intencion  «$mensaje»"
  else falla "HTTP $codigo en ${ms} ms → ${intencion:-sin respuesta}  «$mensaje»"; fi
done

echo
if [[ "$fallas" -eq 0 ]]; then printf '\e[32mTodo listo para la demo.\e[0m\n'; else printf '\e[31m%d problema(s). Revisa arriba.\e[0m\n' "$fallas"; fi
exit "$fallas"
