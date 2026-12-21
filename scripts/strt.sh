#!/bin/bash
# runs from the repo folder, wherever it was cloned
cd "$(dirname "$0")/.."

repo=Atharva333-afk/PushB
tag1=$PWD/tags/yo-pierre-you-wanna-come-out-here-original-tag.mp3
tag2=$PWD/tags/honorable_cnote.mp3
tag3=$PWD/tags/young-metro-dont-trust-you.mp3

echo "1) Create a party   2) Join a party"
read -p "Which one? " choice

if [ "$choice" = 2 ]; then
  read -p "Party code? " code
  read -p "Host's GitHub name? " owner
  exec ./node_modules/.bin/tsx src/cli.ts join "$code" --owner "$owner"
fi
if [ "$choice" != 1 ]; then
  echo "Pick 1 or 2."
  exit 1
fi

read -p "Your repo? 1) public  2) private " kind
case $kind in
  1)
    read -p "Which repo (owner/name)? " repo
    if [[ ! $repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
      echo "Type it like owner/name."
      exit 1
    fi ;;
  2) ;;
  *) echo "Pick 1 or 2."; exit 1 ;;
esac

read -p "Your tag? 1) Yo Pierre  2) C-Note  3) Young Metro " n
case $n in
  1) sound=$tag1 ;;
  2) sound=$tag2 ;;
  3) sound=$tag3 ;;
  *) echo "Pick 1, 2 or 3."; exit 1 ;;
esac

# the secret lives outside the repo so it never gets committed
[ -f ~/.pushtag-secret ] || (umask 077; openssl rand -hex 32 > ~/.pushtag-secret)
export PUSHTAG_SECRET=$(cat ~/.pushtag-secret)

log=$(mktemp)
cloudflared tunnel --url http://127.0.0.1:7875 > "$log" 2>&1 &
tunnel=$!

# the gist is how your teammate finds the tunnel, so they only type the 6 digits
tell_gist() {
  echo "{\"files\":{\"pushtag-party.txt\":{\"content\":\"$1\"}}}" |
    gh api -X PATCH gists/$gist --input - > /dev/null
}

close_party() {
  kill $server $tunnel 2>/dev/null
  [ "$gist" ] && tell_gist closed
}
trap close_party EXIT

for i in {1..30}; do
  url=$(grep -Eo 'https://[a-z0-9]+-[a-z0-9-]+\.trycloudflare\.com' "$log" | head -1)
  [ "$url" ] && break
  sleep 1
done
if [ -z "$url" ]; then
  echo "The tunnel did not start."
  exit 1
fi

user=$(gh api user --jq .login)

# a public repo has no webhook of ours, so the program asks GitHub what happened
watch=()
if [ "$kind" = 1 ]; then
  export GITHUB_TOKEN=$(gh auth token)
  watch=(--watch "$repo")
fi

./node_modules/.bin/tsx src/cli.ts serve --sound "$sound" --port 7875 --user "$user" --tag "$n" "${watch[@]}" &
server=$!
sleep 1
if ! kill -0 $server 2>/dev/null; then
  echo "The server did not start."
  exit 1
fi

if [ "$kind" = 2 ]; then
  hook=$(gh api repos/$repo/hooks --jq '.[0].id')
  echo "{\"url\":\"$url/webhook/github\",\"content_type\":\"json\",\"secret\":\"$PUSHTAG_SECRET\"}" |
    gh api -X PATCH repos/$repo/hooks/$hook/config --input - > /dev/null || exit 1
fi

name=${url#https://}
name=${name%%.*}
gist=$(gh api gists --jq '[.[] | select(.files["pushtag-party.txt"])][0].id // empty')
if [ -z "$gist" ]; then
  gist=$(echo '{"public":true,"files":{"pushtag-party.txt":{"content":"closed"}}}' |
    gh api gists --input - --jq .id) || exit 1
fi
tell_gist "$name" || exit 1

echo "Ready. Push to hear your sound. Ctrl+C to stop."
wait $tunnel