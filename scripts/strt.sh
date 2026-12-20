#!/bin/bash
# runs from the repo folder, wherever it was cloned
cd "$(dirname "$0")/.."

repo=Atharva333-afk/PushB
tag1=$PWD/tags/yo-pierre-you-wanna-come-out-here-original-tag.mp3
tag2=$PWD/tags/honorable_cnote.mp3

echo "1) Create a party   2) Join a party"
read -p "Which one? " choice

if [ "$choice" = 2 ]; then
  read -p "Invite code? " invite
  exec ./node_modules/.bin/tsx src/cli.ts join "$invite"
fi
if [ "$choice" != 1 ]; then
  echo "Pick 1 or 2."
  exit 1
fi

read -p "Your tag? 1) Yo Pierre  2) C-Note " n
case $n in
  1) sound=$tag1 ;;
  2) sound=$tag2 ;;
  *) echo "Pick 1 or 2."; exit 1 ;;
esac

# the secret lives outside the repo so it never gets committed
[ -f ~/.pushtag-secret ] || (umask 077; openssl rand -hex 32 > ~/.pushtag-secret)
export PUSHTAG_SECRET=$(cat ~/.pushtag-secret)

log=$(mktemp)
cloudflared tunnel --url http://127.0.0.1:7875 > "$log" 2>&1 &
tunnel=$!
trap 'kill $server $tunnel 2>/dev/null' EXIT

for i in {1..30}; do
  url=$(grep -Eo 'https://[a-z0-9]+-[a-z0-9-]+\.trycloudflare\.com' "$log" | head -1)
  [ "$url" ] && break
  sleep 1
done
if [ -z "$url" ]; then
  echo "The tunnel did not start."
  exit 1
fi

# the invite needs the tunnel address, so the server starts after it
user=$(gh api user --jq .login)
./node_modules/.bin/tsx src/cli.ts serve --sound "$sound" --port 7875 --user "$user" --tag "$n" --url "$url" &
server=$!
sleep 1
if ! kill -0 $server 2>/dev/null; then
  echo "The server did not start."
  exit 1
fi

hook=$(gh api repos/$repo/hooks --jq '.[0].id')
echo "{\"url\":\"$url/webhook/github\",\"content_type\":\"json\",\"secret\":\"$PUSHTAG_SECRET\"}" |
  gh api -X PATCH repos/$repo/hooks/$hook/config --input - > /dev/null || exit 1

echo "Ready. Push to hear your sound. Ctrl+C to stop."
wait $tunnel