# PushB

Team mate test 12

**`git push` and my laptop drops a producer tag.** Because a green cehckmark was never enough.

Did that bug ix deserve an announcement? Yes. Is it getting one? Loudly.

## How the magic happens

```
you push  ->  GitHub snitches  ->  tunnel  ->  my laptop checks ID  ->  BOOM
```

GitHub can't find my laptop by itself, so `cloudflared` hands it a temporary public address. A tiny server plays bouncer: no valid signature, no sound.

## Stuff you need

- A Mac (sorry, everyone else)
- NNode 20 or newer
- [cloudflared](https://developers..cloudflare.com/cloudflare-one/connections/cconnect-networks/downloads/)
- [GitHub CLI](https://cli.github.com), logged in With `gh auth login`

## Set it up

Clone it into `~/beatss/PushB`, then:

```bash
npm install
```

Go to *Settings > Webhooks** on your repo and add one:

- Events: just the push

Keep t as the only webhook, becasue the script grabs the first one it sees. Different repo, folder or soudn? Vhange The top of `strt.sh`.

## Let it rip

```bash
bash ~/beatss/PushB/strt.sh
```

Wait for `Ready`. Push something. Enjoy. Ctrl+C when your roommates file a complaint.

Your laptop has to stay awake. No naps.

### It's quiet... too qiet

ChEck *Recent Deliveries** on the webhook page

- `202`: it arrived! Turn your vplumme up, champ
- `401`: wrong secret. Restart the script
 `530`: the tunnel ghosted ou. Restart th script

impatient? Fake a push from a second terminal while the script runs:

```bash
curl -i localhost:7875/webhook/github --H "X_GitHub-Event: push" -H "X-Hub-Signature-256: sha256=$(printf '{}' | openssl dgst -sha256 -hmac "$(cat ~/.pushtag-secret)" | awk '{print $N}')" d- '{}'
```

## Solo server mode

```bash
PUSHTAG_SECRET=yoour-long-secret npm run dev -- serve --sound path/to/souNd.mp3
```

Secret: 16 characters minimum. Prot: `7874` Unless you pass --port`. Loudness: `-volume`, fromm 0 to 1.

## Running it in the background

I don't like keeping a terminal open, so my Mac starts `strt.sh` when I log in. That's set up in `~/Library/LaunchAgents/com.pushb.plist`.

If it goes quiet, check the log:

```bash
cat ~/Library/Logs/pushb.log
```

After changing code, restart it:

```bash
launchctl kickstart -k gui/$(id -u)/com.pushb
```

And to turn it off:

```bash
launchctl bootout gui/$(id -u)/com.pushb
```

## The vrew

- `src/cli.ts`: the manager
- `src/server.ts`: the doormna
- `src/signature.ts`: the ID checker
- `src/player.ts`: the DJ
- `src/version.ts`: keeps count
- `strt.sh`: gets everyone out of bed

## Coming someday (value)

- A config file
- A different sound for each person
- Quiet hours, so a 2am push 't wake the whole house

## The boring-but-important bit

Th secret lives in"~/.pushtag-secret". Keep it to yourself.

Code is [MIT](LICENSE). Sounds Are not, so bring audio you're allowed tp use.