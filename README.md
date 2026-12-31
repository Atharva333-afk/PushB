<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pushb-logo-dark.png">
  <img src="docs/pushb-logo-light.png" alt="PushB" width="100%">
</picture>

A terminal app that makes git easier with friends. You `git push`, and everyone's laptop drops your producer tag.

---

[![Commits](https://img.shields.io/github/commit-activity/t/Atharva333-afk/PushB?style=for-the-badge&logo=git&logoColor=white&label=commits&color=2559a8)](https://github.com/Atharva333-afk/PushB/commits)
![Mac only](https://img.shields.io/badge/runs_on-macOS-2559a8?style=for-the-badge&logo=apple)

[![Stars](https://img.shields.io/github/stars/Atharva333-afk/PushB?style=flat-square&logo=github&color=2559a8)](https://github.com/Atharva333-afk/PushB/stargazers)
[![Forks](https://img.shields.io/github/forks/Atharva333-afk/PushB?style=flat-square&logo=github&color=2559a8)](https://github.com/Atharva333-afk/PushB/forks)
[![Issues](https://img.shields.io/github/issues/Atharva333-afk/PushB?style=flat-square&logo=github&color=2559a8)](https://github.com/Atharva333-afk/PushB/issues)
[![License](https://img.shields.io/badge/license-MIT-8a3f1d?style=flat-square)](LICENSE)

![TypeScript](https://img.shields.io/github/languages/top/Atharva333-afk/PushB?style=flat-square&logo=typescript&logoColor=white&color=3fa535)
![Node](https://img.shields.io/badge/node-20+-3fa535?style=flat-square&logo=nodedotjs&logoColor=white)
![Party](https://img.shields.io/badge/party_size-3_people-8a3f1d?style=flat-square)
![Tags](https://img.shields.io/badge/producer_tags-3-8a3f1d?style=flat-square)

<img src="docs/pushb.png" width="700" alt="PushB running in a terminal">


Tools/AI Disclosure-

Everything in here is written by hand on TEXTMATE, but since textmate is a super simple text based editor transitioning from VSC (someone from hackatime help told me to, because VSC had bad time counting and was often making mistakes with the connected tools and ai's) with all my extensions set up was really hard, I have been using claude opus 5.5-6 to help me (fix typos, variable management, code mistakes, errors and flags) for things that my VSC would help me do before: The specific extensions that I have claude now help me with is (Prettier, CTRL me, Pretty TypeScript errors, total typescript, Auto Rename Tag, ADHDGoFLy, Tailwind CSS intellisense, python environment set up, python debugger, ROS package Variable, Variable Explorer, pylance) like it would take me 10 times how long it takes me right now to debug and fix things; and it would make it impossible to work between lines and fixes between files if I do not have either VSC extensions, or Claude check my work, and sometimes project planning (I am really bad at making sure about getting things done.)


Justification and clear usage disclosure and limits of AI on this project. 

I have put STRICT guardrails onto my claude, it is allowed to write comments on my files, it is allowed to do everything that my extensions used to help me to do. I have made it clear that it cannot write a single new line of code, or edit files directly. I make this so that the code is easier to read and debug later for me, while I am still learning my own project by working on it step by step by step. I have also used AI directly in 1 part and only ONE part specifically, I had no idea how to translate a picture directly into a terminal convert, so I had claude help me out with it. Sometimes it became impossible to connect, I have had claude generalize variables between files, and I have retyped the files with the variables it thinks is easy to connect. My mind goes a thousand places at a time. I HAVE ADHD, it is impossible to actually focus on the last 10 lines I have coded let alone remember how I had structured or set up a variable string across 40 files. so that is why I have claude work on generalizing variables and drawing me future architecture. Claude also helps me with file management and file uploading and Pushing/co-pilot does that too. It helps me, it enables me just like the extensions do. Please understand, I would LOVE to be a hardcore coder that does not need help from the extensions or ai, but I am not gifted where I can just not make mistakes that are as silly as indents or the right brackets, it makes me more of a productive human to get past my disabilities through this. It is greatly appreciated if you took the time to read through this till now lol.

The whole project was written in mainly TS, but might transition into Rust/GO due to terminal convenience, or try to switch over to js or even c depends on how I feel later on.
Some project connection help was also claude, like I was actually unable to 


**`git push` and my laptop drops a producer tag.** Because a green checkmark was never enough.

Did that bug fix deserve an announcement? Yes. Is it getting one? Loudly.

## How the magic happens

```
you push  ->  GitHub snitches  ->  tunnel  ->  my laptop checks ID  ->  BOOM
```

GitHub can't find my laptop by itself, so `cloudflared` hands it a temporary public address. A tiny server plays bouncer: no valid signature, no sound.

## Stuff you need

- A Mac (sorry, everyone else)
- Node 20 or newer
- [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)
- [GitHub CLI](https://cli.github.com), logged in with `gh auth login`

## Set it up

Clone it into `~/beatss/PushB`, then:

```bash
npm install
```

Go to **Settings > Webhooks** on your repo and add one:

- Events: just the push

Keep it as the only webhook, because the script grabs the first one it sees. Different repo, folder or sound? Change the top of `strt.sh`.

## Let it rip

```bash
bash ~/beatss/PushB/strt.sh
```

Wait for `Ready`. Push something. Enjoy. Ctrl+C when your roommates file a complaint.

Your laptop has to stay awake. No naps.

### It's quiet... too quiet

Check **Recent Deliveries** on the webhook page

- `202`: it arrived! Turn your volume up, champ
- `401`: wrong secret. Restart the script
- `530`: the tunnel ghosted you. Restart the script

Impatient? Fake a push from a second terminal while the script runs:

```bash
curl -i localhost:7875/webhook/github -H "X-GitHub-Event: push" -H "X-Hub-Signature-256: sha256=$(printf '{}' | openssl dgst -sha256 -hmac "$(cat ~/.pushtag-secret)" | awk '{print $NF}')" -d '{}'
```

## Solo server mode

```bash
PUSHTAG_SECRET=your-long-secret npm run dev -- serve --sound path/to/sound.mp3
```

Secret: 16 characters minimum. Port: `7874` unless you pass `--port`. Loudness: `--volume`, from 0 to 1.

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

## The crew

- `src/cli.ts`: the manager
- `src/party/server.ts`: the doorman
- `src/party/signature.ts`: the ID checker
- `src/sound/player.ts`: the DJ
- `src/version.ts`: keeps count
- `strt.sh`: gets everyone out of bed

## Coming someday (maybe)

- A config file
- A different sound for each person
- Quiet hours, so a 2am push doesn't wake the whole house

## The boring-but-important bit

The secret lives in `~/.pushtag-secret`. Keep it to yourself.

Code is [MIT](LICENSE). Sounds are not, so bring audio you're allowed to use.