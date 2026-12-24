#!/bin/bash
# Sets up PushB on a Mac. Run it again to update.

set -e -o pipefail

# newer versions of these two stop working on older Macs
node=22.23.5
gh=2.80.0
home=$HOME/.pushb

if [ "$(uname)" != Darwin ]; then
  echo "PushB only works on a Mac."
  exit 1
fi

chip=x64 gh_chip=amd64
if [ "$(uname -m)" = arm64 ]; then
  chip=arm64 gh_chip=arm64
fi

has_git() {
  [ -x "$(xcode-select -p 2>/dev/null)/usr/bin/git" ]
}

if ! has_git; then
  echo "Your Mac needs git. Click Install in the window that opens, it takes a few minutes."
  xcode-select --install 2>/dev/null || true
  until has_git; do sleep 5; done
fi

download() {
  echo "Getting $1..."
  rm -rf "$home/$1"
  mkdir -p "$home/$1"
  curl -fsSL "$2" | tar -x -f - --strip-components 1 -C "$home/$1"
}

if [ "$("$home/node/bin/node" -v 2>/dev/null)" != "v$node" ]; then
  download node "https://nodejs.org/dist/v$node/node-v$node-darwin-$chip.tar.gz"
fi
if ! "$home/gh/bin/gh" --version 2>/dev/null | grep -q "version $gh "; then
  download gh "https://github.com/cli/cli/releases/download/v$gh/gh_${gh}_macOS_$gh_chip.zip"
  chmod +x "$home/gh/bin/gh"
fi
export PATH=$home/node/bin:$home/gh/bin:$PATH

echo "Getting PushB..."
if [ -d "$home/app/.git" ]; then
  git -C "$home/app" pull --quiet --ff-only
else
  git clone --quiet https://github.com/Atharva333-afk/PushB.git "$home/app"
fi
(cd "$home/app" && npm ci --silent)

mkdir -p "$home/bin"
cat > "$home/bin/pushb" << 'END'
#!/bin/bash
export PATH=$HOME/.pushb/node/bin:$HOME/.pushb/gh/bin:$PATH
exec bash "$HOME/.pushb/app/scripts/strt.sh" "$@"
END
chmod +x "$home/bin/pushb"

if ! grep -qs '\.pushb/bin' ~/.zshrc; then
  printf '\nexport PATH="$HOME/.pushb/bin:$PATH"\n' >> ~/.zshrc
fi

if ! gh auth status --hostname github.com > /dev/null 2>&1; then
  echo "Now sign in to GitHub."
  gh auth login --hostname github.com --git-protocol https --web
fi
gh auth setup-git --hostname github.com

user=$(gh api user --jq .login)
echo "$user" > ~/.pushtag-user
if [ -z "$(git config --global user.email)" ]; then
  git config --global user.name "$(gh api user --jq '.name // .login')"
  # GitHub's private address, so nobody's real email ends up in a commit
  git config --global user.email "$(gh api user --jq '"\(.id)+\(.login)@users.noreply.github.com"')"
fi

echo
echo "Done. You are signed in as $user."
if grep -qs '^alias pushb=' ~/.zshrc; then
  echo "Delete the old line that starts with alias pushb= from ~/.zshrc, or it runs your old copy."
fi
echo "Open a new Terminal window and type: pushb"