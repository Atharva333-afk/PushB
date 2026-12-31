<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/pushb-logo-dark.png">
  <img src="docs/pushb-logo-light.png" alt="PushB" width="100%">
</picture>

**`git push` and my MacBook drops a producer tag.**

Did that bug fix deserve an announcement? Yes. Is it getting one? Loudly. 

(ANTI AI SLOP PROJECT)

---

https://github.com/user-attachments/assets/b9fe9926-d528-4e26-b29c-51c00bec5443


[![Commits](https://img.shields.io/github/commit-activity/t/Atharva333-afk/PushB?style=for-the-badge&logo=git&logoColor=white&label=commits&color=2559a8)](https://github.com/Atharva333-afk/PushB/commits)
[![Last commit](https://img.shields.io/github/last-commit/Atharva333-afk/PushB?style=for-the-badge&logo=github&color=2559a8)](https://github.com/Atharva333-afk/PushB/commits)
![Mac only](https://img.shields.io/badge/runs_on-macOS-2559a8?style=for-the-badge&logo=apple)

[![Stars](https://img.shields.io/github/stars/Atharva333-afk/PushB?style=flat-square&logo=github&color=2559a8)](https://github.com/Atharva333-afk/PushB/stargazers)
[![Forks](https://img.shields.io/github/forks/Atharva333-afk/PushB?style=flat-square&logo=github&color=2559a8)](https://github.com/Atharva333-afk/PushB/forks)
[![Issues](https://img.shields.io/github/issues/Atharva333-afk/PushB?style=flat-square&logo=github&color=2559a8)](https://github.com/Atharva333-afk/PushB/issues)
[![License](https://img.shields.io/badge/license-MIT-8a3f1d?style=flat-square)](LICENSE)

![TypeScript](https://img.shields.io/github/languages/top/Atharva333-afk/PushB?style=flat-square&logo=typescript&logoColor=white&color=3fa535)
![Node](https://img.shields.io/badge/node-20+-3fa535?style=flat-square&logo=nodedotjs&logoColor=white)
![Party](https://img.shields.io/badge/party_size-3_people-8a3f1d?style=flat-square)
![Tags](https://img.shields.io/badge/producer_tags-3-8a3f1d?style=flat-square)


</div>

## Contents

- [Tools and AI disclosure](#tools-and-ai-disclosure)
- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Install](#install)
- [Run](#run)
- [Commands](#commands)
- [Solo mode](#solo-mode-webhooks)
- [Files](#files)
- [Roadmap](#roadmap)

## Tools and AI disclosure

Everything in here is written on TEXTMATE and terminal, but since textmate is a super simple text based editor transitioning from VSC (someone from hackatime help told me to, because VSC had bad time counting and was often making mistakes with the connected tools and ai's) with all my extensions set up was really hard, I have been using claude opus 5.5-6 to help me (fix typos, variable management, code mistakes, errors and flags) for things that my VSC would help me do before.

The specific extensions that I have claude now help me with are:

- Prettier
- CTRL me
- Pretty TypeScript errors
- Total TypeScript
- Auto Rename Tag
- ADHDGoFLy
- Tailwind CSS IntelliSense
- Python environment set up
- Python debugger
- ROS package Variable
- Variable Explorer
- Pylance

Like it would take me 10 times how long it takes me right now to debug and fix things; and it would make it impossible to work between lines and fixes between files if I do not have either VSC extensions, or Claude check my work, and sometimes project planning (I am really bad at making sure about getting things done.) Also like claude helped me do the Read me like stats thing which I never knew how to.

### Justification and clear usage disclosure and limits of AI on this project

I have put **STRICT** guardrails onto my claude, it is allowed to write comments on my files, it is allowed to do everything that my extensions used to help me to do. I have made it clear that it cannot write a single new line of code, or edit files directly (unless I was not able to figure out connections and syntaxes). I make this so that the code is easier to read and debug later for me, while I am still learning my own project by working on it step by step by step.

I have also used AI directly in 1 part and only **ONE** part specifically, I had no idea how to translate a picture directly into a terminal convert, so I had claude help me out with it and like I would have it help me understand everything. Formatting is another one, this read me was formatted by claude, these are things that like are kinda hard for me to do, so like it is always a problem.

Sometimes it became impossible to connect, I have had claude generalize variables between files, and I have retyped the files with the variables it thinks is easy to connect. My mind goes a thousand places at a time. I HAVE ADHD, it is impossible to actually focus on the last 10 lines I have coded let alone remember how I had structured or set up a variable string across 40 files. so that is why I have claude work on generalizing variables and drawing me future architecture. Claude also helps me with file management and file uploading and Pushing/co-pilot does that too.

It helps me, it enables me just like the extensions do. Please understand, I would LOVE to be a hardcore coder that does not need help from the extensions or ai, but I am not gifted where I can just not make mistakes that are as silly as indents or the right brackets, it makes me more of a productive human to get past my disabilities through this. It is greatly appreciated if you took the time to read through this till now lol.

### AI was not allowed into designing anything

These are the Lapse links for the designing:

- [Design timelapse 1](https://lapse.hackclub.com/timelapse/8Dhw0ab-TgpT)
- [Design timelapse 2](https://lapse.hackclub.com/timelapse/WhBciOqA0w-Y)

### Languages

The whole project was written in mainly TS, but might transition into Rust/GO due to terminal convenience, or try to switch over to js or even c depends on how I feel later on.

Some project connection help was also claude, like I was actually unable to

## How it works

```
you push  ->  the host's PushB sees it on GitHub  ->  tunnel  ->  every laptop in the party plays your tag
```

One person hosts a party and watches the repo. Friends join with a 6-digit code. `cloudflared` gives the host a public address, so friends can connect from anywhere.

## Requirements

- macOS
- A GitHub account
- [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (host only)

The installer gets Node, git and the GitHub CLI, and signs you in to GitHub.

## Install

``If terminal is not showing the images please use VS Code or iTerm2

```bash
curl -fsSL https://raw.githubusercontent.com/Atharva333-afk/PushB/main/scripts/install.sh | bash
```

Open a new Terminal window afterwards. Run the same line again to update.

## Run

```bash
pushb
```

1. **Create a party:** pick a repo, branches and your tag. You get a 6-digit code to share.
2. **Join a party:** enter the code and the host's GitHub username, then pick a free tag.
3. **Use a saved setup:** run `pushb <setup-name>`.

Press Ctrl+C twice to quit. Your Mac has to stay awake.

## Commands

| Command | What it does |
|---|---|
| `/push` | commit and push your work |
| `/pr` | open a pull request for your branch |
| `/status` | every branch, its last committer, and whether you're behind |
| `/graph` | live graph of every branch |
| `/history` | commits, people and files |
| `/quiet 15` | mute sounds for 15 minutes |
| `/volume 60` | set volume, 0 to 100 |
| `/tag 2` | switch your tag |
| `/room mute` | host mutes everyone |

You can also click the icons on the left. Tab moves between them, Esc goes home.

## Solo mode (webhooks)

```bash
PUSHTAG_SECRET=your-long-secret npm run dev -- serve --sound tags/winner.mp3
```

On GitHub, go to **Settings > Webhooks** and add a push webhook pointing to your tunnel's address plus `/webhook/github`, with the same secret.

| Setting | Value |
|---|---|
| Secret | 16 characters or more |
| Port | `7874`, or `--port` |
| Volume | `--volume`, 0 to 1 |

<details>
<summary><b>Troubleshooting</b></summary>

<br>

Check **Recent Deliveries** on the webhook page:

- `202`: delivered
- `401`: the secret doesn't match `PUSHTAG_SECRET`
- `530`: the tunnel is down, restart it

To test without GitHub, run this in a second terminal:

```bash
curl -i localhost:7874/webhook/github -H "X-GitHub-Event: push" -H "X-Hub-Signature-256: sha256=$(printf '{}' | openssl dgst -sha256 -hmac "$PUSHTAG_SECRET" | awk '{print $NF}')" -d '{}'
```

</details>

## Files

| File | What it does |
|---|---|
| `src/screen.ts` | the screen: icons, panels and the input box |
| `src/cli.ts` | starts everything from the command line |
| `src/party/party.ts` | party members and their tags |
| `src/party/poll.ts` | checks GitHub for new pushes |
| `src/party/server.ts` | receives webhooks |
| `src/party/signature.ts` | checks webhook signatures |
| `src/sound/player.ts` | plays the sounds |
| `scripts/strt.sh` | starts PushB |
| `scripts/install.sh` | installs PushB on a Mac |

## Roadmap

- [ ] Config file
- [ ] Messages between party members
- [ ] Linux and Windows

## License

Code is [MIT](LICENSE). The sounds aren't covered, so only use audio you're allowed to use.
