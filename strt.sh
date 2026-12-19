#!/bin/bash
cd ~/beatss/PushB

repo=Atharva333-afk/PushB
sound=tags/yo-pierre-you-wanna-come-out-here-original-tag.mp3

# the secret lives outside the repo so it never gets committed
[ -f ~/.pushtag-secret ] || (umask 077; openssl rand -hex 32 > ~/.pushtag-secret)
export PUSHTAG_SECRET=$(cat ~/.pushtag-secret)

log=$(mktemp)
./node_modules/.bin/tsx src/cli.ts serve --sound $sound --port 7875 &
server=$!
cloudflared tunnel --url http://127.0.0.1:7875 > $log 2>&1 &
tunnel=$!
trap 'kill $server $tunnel 2>/dev/null' EXIT

for i in {1..30}; do
  url=$(grep -Eo 'https://[a-z0-9]+-[a-z0-9-]+\.trycloudflare\.com' $log | head -1)
  [ "$url" ] && break
  sleep 1
done

if [ -z "$url" ] || ! kill -0 $server; then
  echo "Server or tunnel did not start."
  exit 1
fi

hook=$(gh api repos/$repo/hooks --jq '.[0].id')
echo "{\"url\":\"$url/webhook/github\",\"content_type\":\"json\",\"secret\":\"$PUSHTAG_SECRET\"}" |
  gh api -X PATCH repos/$repo/hooks/$hook/config --input - > /dev/null || exit 1

echo "Ready. Push to hear your sound. Ctrl+C to stop."
wait $tunnel