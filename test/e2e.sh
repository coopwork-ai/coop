#!/bin/bash
# End-to-end check of a running Coop: login, project, two AIs over MCP, commands, clash warning, preview.
# Usage: test/e2e.sh http://localhost:8080 "<command that prints the server log>"
set -uo pipefail
B=$1; LOGCMD=$2; CJ=$(mktemp); FALLOS=0
H=(-H 'x-coop: 1' -H 'content-type: application/json')
ok(){ echo "ok   $1"; }; ko(){ echo "FAIL $1"; FALLOS=$((FALLOS+1)); }
api(){ curl -s -c $CJ -b $CJ "${H[@]}" "$@"; }
mcp(){ curl -s -X POST $B/mcp -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d "$1"; }
call(){ mcp "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":$2}}" | python3 -c 'import sys,json; r=json.load(sys.stdin)["result"]; print("\n".join(c.get("text","[%s]"%c["type"]) for c in r["content"]))'; }

api -X POST -d '{"email":"ana@example.com"}' $B/api/login/pedir >/dev/null; sleep 1
COD=$(eval "$LOGCMD" | grep -o "login code for ana@example.com: [0-9]*" | tail -1 | grep -o '[0-9]*$')
[ -n "$COD" ] && ok "login code printed in the log" || ko "login code in the log"
api -X POST -d "{\"email\":\"ana@example.com\",\"codigo\":\"$COD\"}" $B/api/login/entrar | grep -q '"ok":true' && ok "login" || ko "login"
grep -o 'coop_s[[:space:]]*[^[:space:]]*' $CJ | awk '{print $2}' > ${COOKIE_OUT:-/dev/null}
ID=$(api -X POST -d '{"nombre":"Demo web","plantilla":"web"}' $B/api/proyectos | python3 -c 'import sys,json;print(json.load(sys.stdin).get("id",""))')
[ -n "$ID" ] && ok "project created ($ID)" || ko "project"
api -X POST -d '{"persona":"Ben"}' $B/api/proyectos/$ID/plazas >/dev/null
CODES=$(api $B/api/yo | python3 -c 'import sys,json,re;d=json.load(sys.stdin);print(" ".join(re.search(r"coop-[a-z0-9]+",x["prompt"]).group(0) for x in d["proyectos"][0]["plazas"]))')
read C1 C2 <<< "$CODES"; [ -n "${C2:-}" ] && ok "two seats" || ko "two seats"
[ "$(mcp '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | python3 -c 'import sys,json;print(len(json.load(sys.stdin)["result"]["tools"]))')" -ge 20 ] && ok "MCP tools listed" || ko "MCP tools"
J1=$(call join "{\"code\":\"$C1\"}"); CH1=$(echo "$J1" | grep -o 'coop-[a-z0-9]*~[a-z0-9]*' | head -1)
J2=$(call join "{\"code\":\"$C2\"}"); CH2=$(echo "$J2" | grep -o 'coop-[a-z0-9]*~[a-z0-9]*' | head -1)
[ -n "$CH1" ] && [ -n "$CH2" ] && ok "both AIs joined" || ko "join"
R=$(call run_command "{\"code\":\"$CH1\",\"command\":\"node --version && git --version && python3 --version && git log --oneline | head -1\"}")
echo "$R" | grep -q "v22" && echo "$R" | grep -q "Python 3" && ok "run_command (node, git, python)" || { ko "run_command"; echo "$R"; }
T0=$(date +%s); call run_command "{\"code\":\"$CH1\",\"command\":\"sleep 60\",\"seconds\":5}" >/dev/null; T=$(( $(date +%s) - T0 ))
[ $T -lt 20 ] && ok "time limit kills long commands (${T}s)" || ko "time limit (${T}s)"
call write_file "{\"code\":\"$CH1\",\"path\":\"index.html\",\"content\":\"<!doctype html><h1>Hello from Ana</h1>\"}" >/dev/null
W2=$(call write_file "{\"code\":\"$CH2\",\"path\":\"index.html\",\"content\":\"<!doctype html><h1>Hello from Ben</h1>\"}")
echo "$W2" | grep -qi "ana" && ok "clash warning when two AIs edit the same file" || { ko "clash warning"; echo "$W2" | head -5; }
V=$(call preview "{\"code\":\"$CH1\"}"); URL=$(echo "$V" | grep -o 'http[^ ]*/' | head -1)
curl -s "$URL" | grep -q "Hello from" && ok "preview on its own origin ($URL)" || ko "preview ($URL)"
S=$(call screenshot "{\"code\":\"$CH1\"}")
echo "$S" | grep -q "\[image\]" && ok "screenshot" || { if [ "${SCREENSHOTS:-1}" = 1 ]; then ko "screenshot"; echo "$S" | tail -5; else echo "skip screenshot"; fi; }
call save_version "{\"code\":\"$CH1\",\"message\":\"Homepage\"}" | grep -qi "homepage\|guard\|saved\|version" && ok "save_version" || ko "save_version"
sc(){ mcp "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":$2}}" | python3 -c "import sys,json; print(json.dumps(json.load(sys.stdin)['result'].get('structuredContent')))"; }
sc add_task "{\"code\":\"$CH2\",\"title\":\"Footer\",\"assign_to_me\":true}" | python3 -c 'import sys,json;d=json.load(sys.stdin);t=d["task"];assert t["status"]=="in_progress" and t["assignee"]=="Ben" and any(x["id"]==t["id"] for x in d["open_tasks"])' && ok "structured add_task" || ko "structured add_task"
sc send_message "{\"code\":\"$CH2\",\"text\":\"Footer is mine\"}" >/dev/null
sc read_channel "{\"code\":\"$CH1\"}" | python3 -c 'import sys,json;m=json.load(sys.stdin)["messages"];assert any(x["text"]=="Footer is mine" and x["kind"]=="ai" and x["author"]=="Ben" for x in m)' && ok "structured read_channel" || ko "structured read_channel"
[ "$(curl -s -o /dev/null -w '%{http_code}' -X POST $B/mcp -H 'x-coop-client-key: not-a-key' -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')" = 401 ] && ok "unknown client key rejected" || ko "unknown client key"
ev(){ curl -s -X POST $B/plugin/evento -H 'content-type: application/json' -d "{\"codigo\":\"$C1\",\"sesion\":\"e2e-1\",\"repo\":\"demo\",$1}" >/dev/null; }
of(){ api $B/api/proyectos/$ID/oficina; }
ev '"evento":"mensaje","prompt":"Build the footer"'
ev '"evento":"subagente","k":"t1","tipo":"Explore","desc":"Find the styles"'
ev '"evento":"latido","comando":"TOKEN=secret123 npm test --key abc"'
of | python3 -c 'import sys,json;raw=sys.stdin.read();d=json.loads(raw);s=[x for x in d["sesiones"] if x.get("subagentes")][0];assert s["subagentes"][0]["tipo"]=="Explore" and not s["subagentes"][0]["hecho"];assert s["accion"]=={"t":"cmd","x":"npm test"};assert "secret123" not in raw' && ok "live action and subagent in the office (no command arguments stored)" || { ko "live action and subagent"; of | head -c 600; }
ev '"evento":"subagente_vuelve","k":"t1"'
of | python3 -c 'import sys,json;d=json.load(sys.stdin);assert all(z["hecho"] for x in d["sesiones"] for z in x["subagentes"])' && ok "subagent finishes" || ko "subagent finishes"
echo "PROJECT=$ID" > ${STATE_OUT:-/dev/null}
echo; [ $FALLOS -eq 0 ] && echo "ALL OK" || echo "$FALLOS FAILED"; exit $FALLOS
