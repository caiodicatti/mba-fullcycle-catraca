#!/usr/bin/env bash
# Fluxo do avaliador (docs/brief.md, passos 1–17) automatizado com curl.
#
# Uso:
#   bash scripts/evaluator-flow.sh                  # passos 2–16 contra um produto já no ar
#   bash scripts/evaluator-flow.sh --with-lifecycle # também passo 1 (npm run up) e 17 (gates, down, up)
#
# Variáveis: WEB, API (default http://localhost:${APP_PORT:-3000}), KEY (default catraca-partner-key),
#            BURSTS (rajadas do passo 15 em eventos novos, default 5; mínimo 2).
# Gateway no modo padrão (esperas reais: até 5 s e 45 s). Termina com código != 0 se algum passo falhar.
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$ROOT_DIR/.env" ]; then set -a; . "$ROOT_DIR/.env"; set +a; fi

LIFECYCLE=0
[ "${1:-}" = "--with-lifecycle" ] && LIFECYCLE=1

APP_PORT="${APP_PORT:-3000}"
WEB="${WEB:-http://localhost:${APP_PORT}}"
API="${API:-$WEB}"
KEY="${KEY:-${PARTNER_API_KEY:-catraca-partner-key}}"
BURSTS="${BURSTS:-5}"
[ "$BURSTS" -lt 2 ] && BURSTS=2
PROJECT="${COMPOSE_PROJECT_NAME:-catraca}"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
RUN="$(date +%s)$RANDOM"
PASS=0
FAIL=0
FAILED_STEPS=()

# ---------- helpers ----------
log() { printf '%s\n' "$*"; }
ok() { PASS=$((PASS + 1)); log "  PASS  $1"; }
ko() { FAIL=$((FAIL + 1)); FAILED_STEPS+=("$1"); log "  FAIL  $1"; [ -n "${2:-}" ] && log "        evidência: $(printf '%s' "$2" | head -c 600)"; }
check() { # check <desc> <cond-exit-code> [evidence]
  if [ "$2" -eq 0 ]; then ok "$1"; else ko "$1" "${3:-}"; fi
}
step() { log ""; log "== Passo $1"; }
now() { date +%s; }

# JSON field extraction via node (sem jq).
jget() { # jget <json> <js-expr using d>
  node -e 'let d; try { d = JSON.parse(process.argv[1]); } catch { process.exit(2); } const v = (new Function("d", "return (" + process.argv[2] + ")"))(d); if (v === undefined || v === null) process.exit(3); process.stdout.write(typeof v === "object" ? JSON.stringify(v) : String(v));' "$1" "$2"
}

future_local() { node -e 'const d=new Date(Date.now()+Number(process.argv[1])*86400000-3*3600000); process.stdout.write(d.toISOString().slice(0,16));' -- "$1"; }

jar() { printf '%s/%s.jar' "$TMP" "$1"; }

login() { # login <actor> <email> [password]
  rm -f "$(jar "$1")"
  curl -s -o /dev/null -w '%{http_code}' -c "$(jar "$1")" -b "$(jar "$1")" \
    --data-urlencode "email=$2" --data-urlencode "password=${3:-catraca123}" "$WEB/login"
}

web_get() { # web_get <actor|-> <path>  -> body; status in $TMP/status
  local j=()
  [ "$1" != "-" ] && j=(-b "$(jar "$1")" -c "$(jar "$1")")
  curl -s ${j[@]+"${j[@]}"} -o "$TMP/body" -w '%{http_code}' "$WEB$2" >"$TMP/status"
  cat "$TMP/body"
}

web_post() { # web_post <actor> <path> [--data-urlencode k=v ...] -> body; status in $TMP/status; location in $TMP/location
  local a="$1" p="$2"; shift 2
  curl -s -X POST -b "$(jar "$a")" -c "$(jar "$a")" -o "$TMP/body" -D "$TMP/headers" -w '%{http_code}' "$@" "$WEB$p" >"$TMP/status"
  grep -i '^location:' "$TMP/headers" | tr -d '\r' | sed 's/^[Ll]ocation: *//' >"$TMP/location" || true
  cat "$TMP/body"
}
st() { cat "$TMP/status"; }

create_event() { # create_event <actor> <name> <startsAt> <capacity> <price> -> id (or empty)
  web_post "$1" /organizer/events --data-urlencode "name=$2" --data-urlencode "startsAt=$3" \
    --data-urlencode "venue=Bar do Teste" --data-urlencode "capacity=$4" --data-urlencode "price=$5" >/dev/null
  if [ "$(st)" = "303" ]; then sed 's#.*/organizer/events/##' "$TMP/location"; fi
}
edit_event() { # edit_event <actor> <id> <name> <startsAt> <capacity> <price>
  web_post "$1" "/organizer/events/$2" --data-urlencode "name=$3" --data-urlencode "startsAt=$4" \
    --data-urlencode "venue=Bar do Teste" --data-urlencode "capacity=$5" --data-urlencode "price=$6"
}
publish_event() { web_post "$1" "/organizer/events/$2/publish" >/dev/null; st; }

api_events() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
api_event_field() { jget "$(api_events)" "(d.find(e => e.id === '$1') || {})['$2']"; }
api_in_listing() { jget "$(api_events)" "d.some(e => e.id === '$1') ? 'yes' : 'no'"; }
api_buy() { # api_buy <eventId> <card> [email] -> body; status in $TMP/status
  curl -s -o "$TMP/body" -w '%{http_code}' -X POST "$API/api/partner/events/$1/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"${3:-buyer$RANDOM@example.com}\",\"cardNumber\":\"$2\"}" >"$TMP/status"
  cat "$TMP/body"
}
api_ticket() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
ticket_status() { jget "$(api_ticket "$1")" "d.status"; }

wait_ticket() { # wait_ticket <ticketId> <status> <seconds>
  local deadline=$(( $(now) + $3 )) s
  while :; do
    s="$(ticket_status "$1")"
    [ "$s" = "$2" ] && return 0
    [ "$(now)" -ge "$deadline" ] && { log "        (status atual de $1: $s)"; return 1; }
    sleep 0.5
  done
}

panel() { # panel <actor> <eventId> -> "confirmed|pending|checkins|available|revenue|refunded"
  local body; body="$(web_get "$1" "/organizer/events/$2")"
  local out="" k v
  for k in confirmed pending checkins available revenue refunded; do
    v="$(printf '%s' "$body" | tr -d '\n' | grep -o "id=\"panel-$k\"[^>]*>[^<]*" | head -1 | sed 's/.*>//' | sed 's/&nbsp;/ /g; s/^ *//; s/ *$//')"
    out="$out${out:+|}$v"
  done
  printf '%s' "$out"
}
wait_panel() { # wait_panel <actor> <eventId> <expected> <seconds>
  local deadline=$(( $(now) + $4 )) p
  while :; do
    p="$(panel "$1" "$2")"
    [ "$p" = "$3" ] && { printf '%s' "$p"; return 0; }
    [ "$(now)" -ge "$deadline" ] && { printf '%s' "$p"; return 1; }
    sleep 0.5
  done
}

checkin() { # checkin <actor> <eventId> <code> -> result text
  local body; body="$(web_post "$1" "/organizer/events/$2/checkin" --data-urlencode "code=$3")"
  printf '%s' "$body" | tr -d '\n' | grep -o '<p id="checkin-result"[^>]*>[^<]*' | sed 's/.*>//'
}

my_ticket_field() { # my_ticket_field <actor> <eventName> <status|code>
  web_get "$1" /me/tickets | tr -d '\n' | sed 's#<tr #\n<tr #g' | grep 'class="ticket"' | grep "$2" | head -1 |
    grep -o "<td class=\"$3\"[^>]*>[^<]*" | sed 's/.*>//'
}

has() { [ -n "$2" ] && printf '%s' "$1" | grep -qF -- "$2"; }

# ---------- passo 1 ----------
if [ "$LIFECYCLE" = 1 ]; then
  step "1 — subida (npm run up)"
  (cd "$ROOT_DIR" && npm run up >"$TMP/up.log" 2>&1); rc=$?
  check "npm run up retorna 0" "$rc" "$(tail -20 "$TMP/up.log")"
fi
code="$(curl -s -o /dev/null -w '%{http_code}' "$WEB/health")"
[ "$code" = "200" ]; check "GET $WEB/health -> 200 (obtido $code)" $?
if [ "$code" != "200" ]; then log "Produto fora do ar; abortando."; exit 1; fi
[ "$(login A org.a@catraca.dev)" = "303" ]; check "seed: login organizador A" $?
[ "$(login B org.b@catraca.dev)" = "303" ]; check "seed: login organizador B" $?
[ "$(login P participante@catraca.dev)" = "303" ]; check "seed: login participante" $?

NEXT_MONTH="$(future_local 32)"
YESTERDAY="$(future_local -1)"

# ---------- passo 2 ----------
step "2 — rascunho fora da vitrine e da API (R02)"
E1_NAME="E1 Jazz $RUN"
E1="$(create_event A "$E1_NAME" "$NEXT_MONTH" 2 "100,00")"
[ -n "$E1" ]; check "A cria E1 (lotação 2, R\$ 100,00) -> 303 /organizer/events/$E1" $? "status $(st)"
vit="$(web_get - /)"
! has "$vit" "$E1_NAME" && ! has "$vit" "data-event-id=\"$E1\""; check "vitrine (deslogado) não mostra E1 rascunho" $?
[ "$(api_in_listing "$E1")" = "no" ]; check "GET /api/partner/events não lista E1 rascunho" $? "$(api_events)"

# ---------- passo 3 ----------
step "3 — data no passado rejeitada (R01)"
bad="$(create_event A "Ontem $RUN" "$YESTERDAY" 2 "100,00")"
body="$(cat "$TMP/body")"
[ -z "$bad" ] && [ "$(st)" = "422" ] && has "$body" "A data de início precisa estar no futuro"
check "criar com data de ontem -> 422 'A data de início precisa estar no futuro'" $? "status $(st)"

# ---------- passo 4 ----------
step "4 — publicar E1"
[ "$(publish_event A "$E1")" = "303" ]; check "publicar E1 -> 303" $?
vit="$(web_get - /)"
has "$vit" "data-event-id=\"$E1\""; check "vitrine mostra E1" $?
seats="$(api_event_field "$E1" availableSeats)"; price="$(api_event_field "$E1" priceCents)"
[ "$seats" = "2" ] && [ "$price" = "10000" ]; check "API lista E1 com availableSeats 2 e priceCents 10000 (obtido $seats/$price)" $? "$(api_events)"
startsAt="$(api_event_field "$E1" startsAt)"
printf '%s' "$startsAt" | grep -Eq '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(Z|[+-][0-9]{2}:[0-9]{2})$'
check "startsAt em ISO 8601 com offset ($startsAt)" $?

# ---------- passo 5 ----------
step "5 — participante novo compra na vitrine (R06, R08, R09)"
PEMAIL="novo$RUN@example.com"
rm -f "$(jar N)"
web_post N /signup --data-urlencode "name=Participante $RUN" --data-urlencode "email=$PEMAIL" --data-urlencode "password=segredo123" >/dev/null
[ "$(st)" = "303" ]; check "signup de participante novo -> 303" $? "status $(st)"
web_post N "/events/$E1/purchase" --data-urlencode "cardNumber=4000000000000001" >/dev/null
[ "$(st)" = "303" ] || [ "$(st)" = "200" ] || [ "$(st)" = "202" ]; check "compra de E1 na vitrine (cartão ...0001) aceita (HTTP $(st))" $?
s1="$(my_ticket_field N "$E1_NAME" status)"; C1="$(my_ticket_field N "$E1_NAME" code)"
[ "$s1" = "pendente" ]; check "Meus ingressos: E1 aparece 'pendente' (obtido '$s1'), código $C1" $?
deadline=$(( $(now) + 5 )); s1=""
while [ "$(now)" -le "$deadline" ]; do s1="$(my_ticket_field N "$E1_NAME" status)"; [ "$s1" = "confirmado" ] && break; sleep 0.5; done
[ "$s1" = "confirmado" ]; check "em até 5 s, Meus ingressos mostra 'confirmado' (obtido '$s1')" $?
printf '%s' "$C1" | grep -Eq '^[A-Z0-9]{6,}$'; check "código C1 presente ($C1)" $?

# ---------- passo 6 ----------
step "6 — compra pela API com cartão ...0004 (pendente ocupa vaga, R05/R06)"
resp="$(api_buy "$E1" 4000000000000004 t2@example.com)"; T6_AT=$(now)
T2="$(jget "$resp" d.ticketId)"; C2="$(jget "$resp" d.code)"
[ "$(st)" = "202" ] && [ "$(jget "$resp" d.status)" = "pending" ] && [ -n "$T2" ] && [ -n "$C2" ]
check "POST purchases -> 202 pending (T2=$T2, C2=$C2)" $? "$(st) $resp"
seats="$(api_event_field "$E1" availableSeats)"
[ "$seats" = "0" ]; check "E1 com availableSeats 0 (obtido $seats)" $?

# ---------- passo 7 ----------
step "7 — sem vaga: 409 sold_out e 'Ingressos esgotados' (R07)"
resp="$(api_buy "$E1" 4000000000000001)"
[ "$(st)" = "409" ] && [ "$resp" = '{"error":"sold_out"}' ]; check "API compra -> 409 {\"error\":\"sold_out\"}" $? "$(st) $resp"
pg="$(web_get N "/events/$E1")"
has "$pg" "Ingressos esgotados"; check "vitrine (página de E1) exibe 'Ingressos esgotados' para o participante" $?
web_post N "/events/$E1/purchase" --data-urlencode "cardNumber=4000000000000001" >"$TMP/b7"
[ "$(st)" = "409" ] && grep -qF "Ingressos esgotados" "$TMP/b7"; check "tentativa na vitrine -> 409 'Ingressos esgotados'" $? "status $(st)"
[ $(( $(now) - T6_AT )) -lt 30 ]; check "passo 7 concluído antes de 30 s do passo 6 ($(( $(now) - T6_AT )) s)" $?

# ---------- passo 8 ----------
step "8 — após 45 s: T2 declined, vaga liberada (R08)"
wait_s=$(( T6_AT + 45 - $(now) )); [ "$wait_s" -gt 0 ] && { log "  (aguardando ${wait_s}s do gateway lento)"; sleep "$wait_s"; }
t2="$(api_ticket "$T2")"
[ "$(jget "$t2" d.status)" = "declined" ]; check "T2 declined após 45 s" $? "$t2"
[ "$(jget "$t2" "Object.keys(d).sort().join(',')")" = "checkedIn,code,eventId,status,ticketId" ] && [ "$(jget "$t2" d.eventId)" = "$E1" ] && [ "$(jget "$t2" d.checkedIn)" = "false" ]
check "GET tickets/T2 segue o contrato (campos, eventId, checkedIn false)" $? "$t2"
seats="$(api_event_field "$E1" availableSeats)"
[ "$seats" = "1" ]; check "E1 volta a availableSeats 1 (obtido $seats)" $?
resp="$(api_buy "$E1" 4000000000000001)"; T3="$(jget "$resp" d.ticketId)"
[ "$(st)" = "202" ]; check "compra T3 (...0001) -> 202" $? "$resp"
wait_ticket "$T3" confirmed 5; check "T3 confirmed em até 5 s" $?

# ---------- passo 9 ----------
step "9 — lotação e preço (R03), painel (R12)"
edit_event A "$E1" "$E1_NAME" "$NEXT_MONTH" 1 "100,00" >"$TMP/b9"
[ "$(st)" = "422" ] && grep -qF "A lotação não pode ser menor que as vagas ocupadas" "$TMP/b9"
check "reduzir lotação de E1 para 1 -> 422 'A lotação não pode ser menor que as vagas ocupadas'" $? "status $(st)"
edit_event A "$E1" "$E1_NAME" "$NEXT_MONTH" 3 "150,00" >/dev/null
[ "$(st)" = "303" ]; check "preço R\$ 150,00 e lotação 3 -> aceito (303)" $? "status $(st)"
price="$(api_event_field "$E1" priceCents)"
[ "$price" = "15000" ]; check "API mostra priceCents 15000 (obtido $price)" $?
resp="$(api_buy "$E1" 4000000000000001)"; T4="$(jget "$resp" d.ticketId)"
[ "$(st)" = "202" ]; check "compra T4 (...0001) -> 202" $? "$resp"
wait_ticket "$T4" confirmed 5; check "T4 confirmed em até 5 s" $?
p="$(wait_panel A "$E1" "3|0|0|0|R\$ 350,00|0" 3)"
check "painel E1 = Confirmados 3, Pendentes 0, Check-ins 0, Vagas 0, Receita R\$ 350,00, Estornados 0 (obtido $p)" $?
pagehtml="$(web_get A "/organizer/events/$E1")"
for lbl in Confirmados Pendentes Check-ins "Vagas disponíveis" Receita Estornados; do
  has "$pagehtml" "$lbl"; check "painel tem o rótulo '$lbl'" $?
done

# ---------- passo 10 ----------
step "10 — check-in (R10)"
r="$(checkin A "$E1" "$C1")"; [ "$r" = "Entrada liberada" ]; check "C1 -> 'Entrada liberada' (obtido '$r')" $?
r="$(checkin A "$E1" "$C1")"; [ "$r" = "Ingresso já utilizado" ]; check "C1 de novo -> 'Ingresso já utilizado' (obtido '$r')" $?
r="$(checkin A "$E1" "$C2")"; [ "$r" = "Ingresso não confirmado" ]; check "C2 -> 'Ingresso não confirmado' (obtido '$r')" $?
r="$(checkin A "$E1" ZZZZZZZZ)"; [ "$r" = "Ingresso inválido para este evento" ]; check "ZZZZZZZZ -> 'Ingresso inválido para este evento' (obtido '$r')" $?
p="$(panel A "$E1")"
[ "$p" = "3|0|1|0|R\$ 350,00|0" ]; check "painel E1 mostra Check-ins 1 (obtido $p)" $?
MANAGE_URL="/organizer/events/$E1"
has "$(web_get A "$MANAGE_URL")" "$E1_NAME"; check "página de gestão de E1 tem URL própria ($WEB$MANAGE_URL)" $?
[ "$(jget "$(api_ticket "$T3")" d.checkedIn)" = "false" ]; check "T3 (sem check-in) checkedIn false" $?

# ---------- passo 11 ----------
step "11 — isolamento entre organizadores (R13)"
lst="$(web_get B /organizer/events)"
! has "$lst" "$E1_NAME" && ! has "$lst" "$E1"; check "lista de B não mostra E1" $?
pg="$(web_get B "$MANAGE_URL")"; code="$(st)"
! has "$pg" "$E1_NAME" && ! has "$pg" "R\$ 350,00" && ! has "$pg" "$C1" && ! has "$pg" "panel-confirmed"
check "B no endereço de E1 -> sem dados de E1 (HTTP $code)" $?
E2_NAME="E2 Samba $RUN"
E2="$(create_event B "$E2_NAME" "$NEXT_MONTH" 1 "20,00")"
[ -n "$E2" ] && [ "$(publish_event B "$E2")" = "303" ]; check "B cria e publica E2 (lotação 1, R\$ 20,00)" $?
E2API="$(jget "$(api_events)" "(d.find(e => e.name === '$E2_NAME') || {}).id")"
[ "$E2API" = "$E2" ]; check "id de E2 obtido na listagem da API ($E2API)" $?
resp="$(api_buy "$E2API" 4000000000000001)"; C3="$(jget "$resp" d.code)"
[ "$(st)" = "202" ] && [ -n "$C3" ]; check "compra de E2 pela API -> 202 (C3=$C3)" $? "$resp"
pg="$(web_get P "$MANAGE_URL")"; code="$(st)"
! has "$pg" "$E1_NAME" && ! has "$pg" "panel-confirmed"; check "participante da seed no endereço de E1 -> sem dados (HTTP $code)" $?
pg="$(web_get - "$MANAGE_URL")"; code="$(st)"
! has "$pg" "$E1_NAME" && ! has "$pg" "panel-confirmed"; check "visitante no endereço de E1 -> sem dados (HTTP $code)" $?
pg="$(web_get P /organizer/events)"; code="$(st)"
[ "$code" = "403" ] || [ "$code" = "303" ] || [ "$code" = "404" ]; check "participante não acessa a área de organizador (HTTP $code)" $?
r="$(checkin A "$E1" "$C3")"; [ "$r" = "Ingresso inválido para este evento" ]; check "A: C3 no check-in de E1 -> 'Ingresso inválido para este evento' (obtido '$r')" $?

# ---------- passo 12 ----------
step "12 — E3: compras lenta e rápida, cancelamento (R11)"
E3_NAME="E3 Rock $RUN"
E3="$(create_event A "$E3_NAME" "$NEXT_MONTH" 5 "50,00")"
[ -n "$E3" ] && [ "$(publish_event A "$E3")" = "303" ]; check "A cria e publica E3 (lotação 5, R\$ 50,00)" $?
resp="$(api_buy "$E3" 4000000000000003)"; T5_AT=$(now); T5="$(jget "$resp" d.ticketId)"
[ "$(st)" = "202" ]; check "T5 (...0003) -> 202" $? "$resp"
resp="$(api_buy "$E3" 4000000000000001)"; T6="$(jget "$resp" d.ticketId)"; C6="$(jget "$resp" d.code)"
[ "$(st)" = "202" ]; check "T6 (...0001) -> 202 (C6=$C6)" $? "$resp"
wait_ticket "$T6" confirmed 6; check "T6 confirmed" $?
web_post A "/organizer/events/$E3/cancel" >/dev/null; code="$(st)"
elapsed=$(( $(now) - T5_AT ))
{ [ "$code" = "303" ] || [ "$code" = "200" ]; } && [ "$elapsed" -lt 30 ]
check "cancelar E3 (HTTP $code) antes de 30 s da compra de T5 (${elapsed}s)" $?
CANCEL_AT=$(now)

# ---------- passo 13 ----------
step "13 — E3 cancelado: fora da vitrine/API, 404, estorno/cancelamento (R11)"
! has "$(web_get - /)" "data-event-id=\"$E3\""; check "E3 fora da vitrine" $?
[ "$(api_in_listing "$E3")" = "no" ]; check "E3 fora da listagem da API" $?
resp="$(api_buy "$E3" 4000000000000001)"
[ "$(st)" = "404" ] && [ "$resp" = '{"error":"event_not_available"}' ]; check "compra de E3 pela API -> 404 event_not_available" $? "$(st) $resp"
wait_ticket "$T6" refunded $(( CANCEL_AT + 10 - $(now) )); check "T6 refunded em até 10 s" $?
wait_ticket "$T5" cancelled $(( CANCEL_AT + 10 - $(now) )); check "T5 cancelled em até 10 s" $?
pg="$(web_get A "/organizer/events/$E3")"
! has "$pg" 'id="edit-form"'; check "página de gestão de E3 não oferece edição (sem edit-form)" $?
edit_event A "$E3" "$E3_NAME" "$NEXT_MONTH" 9 "50,00" >"$TMP/b13"
[ "$(st)" = "409" ] && grep -qF "Evento cancelado não pode ser editado" "$TMP/b13"; check "POST de edição em E3 -> 409 'Evento cancelado não pode ser editado'" $? "status $(st)"
[ "$(publish_event A "$E3")" != "303" ] && [ "$(api_in_listing "$E3")" = "no" ]; check "E3 não pode ser republicado" $?

# ---------- passo 14 ----------
step "14 — gateway tardio não altera cancelado; check-in e painel de E3"
wait_s=$(( T5_AT + 45 - $(now) )); [ "$wait_s" -gt 0 ] && { log "  (aguardando ${wait_s}s do gateway lento)"; sleep "$wait_s"; }
s="$(ticket_status "$T5")"; [ "$s" = "cancelled" ]; check "45 s após a compra, T5 continua cancelled (obtido $s)" $?
s="$(ticket_status "$T6")"; [ "$s" = "refunded" ]; check "T6 continua refunded (obtido $s)" $?
body="$(web_post A "/organizer/events/$E3/checkin" --data-urlencode "code=$C6")"
r="$(printf '%s' "$body" | tr -d '\n' | grep -o '<p id="checkin-result"[^>]*>[^<]*' | sed 's/.*>//')"
if [ -n "$r" ]; then [ "$r" = "Evento cancelado" ]; else has "$(web_get A "/organizer/events/$E3")" "Evento cancelado"; fi
check "C6 no check-in de E3 -> 'Evento cancelado' (obtido '${r:-<campo substituído>}')" $?
p="$(panel A "$E3")"
[ "$p" = "0|0|0|0|R\$ 0,00|1" ]; check "painel E3 = 0,0,0,0,R\$ 0,00, Estornados 1 (obtido $p)" $?

# ---------- passo 15 ----------
step "15 — concorrência: $BURSTS rajadas de 30 compras em eventos novos (R07)"
for i in $(seq 1 "$BURSTS"); do
  EN="E$((3 + i)) Carga $RUN"
  EV="$(create_event A "$EN" "$NEXT_MONTH" 5 "10,00")"
  [ -n "$EV" ] && publish_event A "$EV" >/dev/null
  out="$(seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$EV/purchases" \
    -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"carga{}@example.com\",\"cardNumber\":\"4000000000000001\"}" | sort | uniq -c | tr -s ' ' | sed 's/^ //' | tr '\n' ';')"
  [ "$out" = "5 202;25 409;" ]; check "rajada $i ($EN): $out" $?
  p="$(wait_panel A "$EV" "5|0|0|0|R\$ 50,00|0" 10)"
  check "rajada $i: em até 10 s painel Confirmados 5 e Vagas 0 (obtido $p)" $?
done

# ---------- passo 16 ----------
step "16 — 401/422/404 da API"
for route in "GET /api/partner/events" "POST /api/partner/events/$E1/purchases" "GET /api/partner/tickets/$T3"; do
  m="${route%% *}"; u="${route#* }"
  for hdr in none wrong; do
    h=(); [ "$hdr" = wrong ] && h=(-H "X-Api-Key: chave-errada")
    d=(); [ "$m" = POST ] && d=(-H "Content-Type: application/json" -d '{"buyerEmail":"x@example.com","cardNumber":"4000000000000001"}')
    b="$(curl -s -o "$TMP/b16" -w '%{http_code}' -X "$m" ${h[@]+"${h[@]}"} ${d[@]+"${d[@]}"} "$API$u")"
    [ "$b" = "401" ] && [ "$(cat "$TMP/b16")" = '{"error":"unauthorized"}' ]; check "$m $u ($hdr key) -> 401 unauthorized" $? "$b $(cat "$TMP/b16")"
  done
done
resp="$(api_buy "$E1" 123)"
[ "$(st)" = "422" ] && [ "$resp" = '{"error":"invalid_request"}' ]; check "cardNumber 123 -> 422 invalid_request" $? "$(st) $resp"
b="$(curl -s -o "$TMP/b16" -w '%{http_code}' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/tkt_naoexiste$RUN")"
[ "$b" = "404" ] && [ "$(cat "$TMP/b16")" = '{"error":"ticket_not_found"}' ]; check "ticketId inexistente -> 404 ticket_not_found" $? "$b $(cat "$TMP/b16")"

# ---------- passo 17 ----------
if [ "$LIFECYCLE" = 1 ]; then
  step "17 — gates, down, up"
  (cd "$ROOT_DIR" && npm run gates >"$TMP/gates.log" 2>&1); rc=$?
  check "npm run gates -> 0" "$rc" "$(tail -30 "$TMP/gates.log")"
  (cd "$ROOT_DIR" && npm run down >"$TMP/down.log" 2>&1); rc=$?
  check "npm run down -> 0" "$rc" "$(tail -20 "$TMP/down.log")"
  left="$(docker ps --filter "label=com.docker.compose.project=$PROJECT" --filter "label=com.docker.compose.project=$PROJECT-test" -q | wc -l | tr -d ' ')"
  left2="$(docker ps --format '{{.Names}}' | grep -c "^$PROJECT[-_]" || true)"
  [ "$left" = "0" ] && [ "$left2" = "0" ]; check "docker ps sem containers do projeto ($left/$left2)" $? "$(docker ps --format '{{.Names}}')"
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$WEB/health")"
  [ "$code" = "000" ]; check "$WEB não responde depois do down (obtido $code)" $?
  (cd "$ROOT_DIR" && npm run up >"$TMP/up2.log" 2>&1); rc=$?
  check "npm run up de novo -> 0" "$rc" "$(tail -20 "$TMP/up2.log")"
  [ "$(login A org.a@catraca.dev)" = "303" ]; check "seed após re-subida: login org A" $?
  [ "$(login B org.b@catraca.dev)" = "303" ]; check "seed após re-subida: login org B" $?
  [ "$(login P participante@catraca.dev)" = "303" ]; check "seed após re-subida: login participante" $?
fi

log ""
log "== Resultado: $PASS PASS, $FAIL FAIL"
if [ "$FAIL" -gt 0 ]; then
  printf '   falhou: %s\n' "${FAILED_STEPS[@]}"
  exit 1
fi
log "FLUXO DO AVALIADOR: PASS"
