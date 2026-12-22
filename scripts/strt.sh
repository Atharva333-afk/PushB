#!/bin/bash
# a screen of its own, like claude or vim, and the old terminal comes back after
if [ -t 1 ] && [ -z "$PUSHB_SCREEN" ]; then
  trap 'printf "\e[?1049l"' EXIT
  trap : INT
  printf '\e[?1049h\e[H'
  PUSHB_SCREEN=1 bash "$0" "$@"
  status=$?
  if [ $status != 0 ] && [ $status != 130 ]; then
    read -n 1 -s -r -p "Press any key to close."
  fi
  exit $status
fi
cd "$(dirname "$0")/.."

tag1=$PWD/tags/yo-pierre-you-wanna-come-out-here-original-tag.mp3
tag2=$PWD/tags/honorable_cnote.mp3
tag3=$PWD/tags/young-metro-dont-trust-you.mp3

need() {
  if ! command -v "$1" > /dev/null; then
    echo "PushB needs $1. Install it with: brew install $1 (get brew at https://brew.sh)"
    exit 1
  fi
}

need node
[ -x node_modules/.bin/tsx ] || npm install || exit 1

./node_modules/.bin/tsx src/intro.ts
[ $? = 130 ] && exit

saved=~/.pushtag-user

sync_args=()
ask_folder() {
  [ "$loaded" ] && return
  read -p "Your copy of the repo? (drag the folder here, or Enter to skip) " folder
  [ -z "$folder" ] && return
  folder=${folder/#\~/$HOME}
  if [[ $folder != /* ]] || ! git -C "$folder" rev-parse --git-dir > /dev/null 2>&1; then
    echo "That is not a git folder. Type the full path, starting with /."
    exit 1
  fi
  echo "That folder is a copy of: $(git -C "$folder" remote get-url origin 2>/dev/null || echo unknown)"
  read -p "When a teammate pushes: 1) update my copy  2) only warn me " mode
  case $mode in
    1) sync_args=(--folder "$folder") ;;
    2) sync_args=(--folder "$folder" --warn-only) ;;
    *) echo "Pick 1 or 2."; exit 1 ;;
  esac
}

sessions=~/.pushtag-sessions
loaded= choice= code= owner= repo= n= folder=
session=$1

save_setup() {
  [ "$loaded" ] && return
  read -p "Save this setup? Type a name, or Enter to skip: " session
  [ -z "$session" ] && return
  if [[ ! $session =~ ^[A-Za-z0-9_-]+$ ]]; then
    echo "Use letters, numbers, - and _ only. Not saved."
    session=
    return
  fi
  mkdir -p "$sessions"
  printf '%s\n' "$@" > "$sessions/$session"
  echo "Saved. Next time run: pushb $session"
}

if [ -z "$session" ]; then
  echo "1) Create a party   2) Join a party   3) Use a saved setup"
  read -p "Which one? " choice
  if [ "$choice" = 3 ]; then
    ls "$sessions" 2>/dev/null
    read -p "Setup name? " session
  fi
fi

if [ "$session" ]; then
  if [ ! -f "$sessions/$session" ]; then
    echo "No saved setup called $session."
    exit 1
  fi
  loaded=yes
  while IFS='=' read -r key value; do
    case $key in
      mode) choice=$value ;;
      owner) owner=$value ;;
      repo) repo=$value ;;
      tag) n=$value ;;
      arg) sync_args+=("$value") ;;
    esac
  done < "$sessions/$session"
fi

if [ "$choice" = 2 ]; then
  read -p "Party code? " code
  [ "$owner" ] || read -p "Host's GitHub name? " owner
  if [ ! -s "$saved" ]; then
    read -p "Your GitHub username? " user
    if [[ ! $user =~ ^[A-Za-z0-9-]+$ ]]; then
      echo "That is not a GitHub username."
      exit 1
    fi
    echo "$user" > "$saved"
  fi
  echo "Joining as $(cat "$saved"). Delete $saved to change it."
  ask_folder
  save_setup mode=2 "owner=$owner" "${sync_args[@]/#/arg=}"
  [ -z "$loaded" ] && [ "$session" ] && sync_args+=(--save "$sessions/$session")
  exec ./node_modules/.bin/tsx src/cli.ts join "$code" --owner "$owner" --user "$(cat "$saved")" "${sync_args[@]}"
fi
if [ "$choice" != 1 ]; then
  echo "Pick 1 or 2."
  exit 1
fi

need gh
need cloudflared

if ! gh auth token > /dev/null 2>&1; then
  gh auth login --hostname github.com --git-protocol https --web || exit 1
fi
user=$(gh api user --jq .login) || exit 1
echo "$user" > "$saved"
echo "Logged in as $user"

if [ -z "$loaded" ]; then
echo "Your repos, last pushed first:"
repos=($(gh api "user/repos?sort=pushed&per_page=15" --jq '.[].full_name'))
printf '%s\n' "${repos[@]}" | nl -w3 -s') '
read -p "Pick a number, or type owner/name: " repo
fi

# 10# stops bash reading 08 as an octal number
if [[ $repo =~ ^[0-9]+$ ]] && [ "$repo" -ge 1 ] && [ "$repo" -le ${#repos[@]} ]; then
  repo=${repos[$((10#$repo - 1))]}
fi
if [[ ! $repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
  echo "Pick a number from the list, or type owner/name."
  exit 1
fi

if ! gh api repos/$repo --silent 2>/dev/null; then
  echo "Can't read $repo. Check the name, and that gh auth login is done."
  exit 1
fi

if [ -z "$loaded" ]; then
branches=($(gh api "repos/$repo/git/matching-refs/heads" --jq '.[].ref | ltrimstr("refs/heads/")'))
if [ ${#branches[@]} -eq 0 ]; then
  echo "That repo has no branches yet."
  exit 1
fi

echo "Branches:"
i=1
for b in "${branches[@]}"; do
  echo "  $i) $b"
  i=$((i + 1))
done
read -p "Which ones? (like 1,3 or all) " picks

bad_pick() {
  echo "Pick numbers from the list, like 1,3, or type all."
  exit 1
}

branch_args=()
if [ "$picks" != all ]; then
  for num in ${picks//,/ }; do
    if [[ ! $num =~ ^[0-9]+$ ]] || [ "$num" -lt 1 ] || [ "$num" -gt ${#branches[@]} ]; then
      bad_pick
    fi
    branch_args+=(--branch "${branches[$((10#$num - 1))]}")
  done
  [ ${#branch_args[@]} -eq 0 ] && bad_pick
fi
fi

[ "$n" ] || read -p "Your tag? 1) Yo Pierre  2) C-Note  3) Young Metro " n
case $n in
  1) sound=$tag1 ;;
  2) sound=$tag2 ;;
  3) sound=$tag3 ;;
  *) echo "Pick 1, 2 or 3."; exit 1 ;;
esac

ask_folder
if [ "$folder" ] && ! git -C "$folder" remote -v | grep -qiE "[/:]${repo//./\\.}(\.git)?[[:space:]]"; then
  echo "That folder is not a copy of $repo."
  exit 1
fi

save_setup mode=1 "repo=$repo" "tag=$n" "${branch_args[@]/#/arg=}" "${sync_args[@]/#/arg=}"

log=$(mktemp)
cloudflared tunnel --url http://127.0.0.1:7875 > "$log" 2>&1 &
tunnel=$!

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

export GITHUB_TOKEN=$(gh auth token)

./node_modules/.bin/tsx src/cli.ts serve --sound "$sound" --port 7875 --user "$user" --tag "$n" --watch "$repo" "${branch_args[@]}" "${sync_args[@]}" &
server=$!
sleep 1
if ! kill -0 $server 2>/dev/null; then
  echo "The server did not start."
  exit 1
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
