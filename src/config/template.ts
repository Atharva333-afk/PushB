import { DEFAULT_AI_COAUTHORS, DEFAULT_AI_MESSAGE_PATTERNS, DEFAULTS } from './schema.js';

const yamlList = (items: readonly string[]) =>
  `[${items.map((i) => JSON.stringify(i)).join(', ')}]`;

/** The pushtag.yaml that `pushtag init` writes. Also shipped as examples/pushtag.example.yaml. */
export function starterConfig(): string {
  return `# pushtag — producer tags for git pushes
# Full reference: docs/config.md. Edits are picked up while the booth is running.

# Who gets which tag. Keys are GitHub usernames (case does not matter). Aliases are other
# names or commit e-mails that mean the same person.
# Add people with:  pushtag generate <username> "Their tag line"   or   pushtag record <username>
users:
  hunter: { sound: tags/hunter.mp3, aliases: [hunter@company.com] }

# Played for anyone not listed above. Delete this line to stay silent for strangers.
default_sound: tags/default.mp3

events:
  force_push: tags/sad-trombone.mp3 # someone rewrote history
  ai_commit: tags/gpt-made-it.mp3 # a pushed commit was written with an AI (see ai_detection)

# Only these branches make noise. "*" is a wildcard, e.g. "release/*". An empty list means all.
branches: [main]

# Office manners
cooldown_seconds: ${DEFAULTS.cooldownSeconds} # per person: one tag, then silence for this long
quiet_hours: ["12:00-13:00", "18:00-09:00"] # 24-hour clock; ranges may cross midnight
# timezone: Europe/Berlin # quiet hours follow this machine's clock unless you set a zone
volume: ${DEFAULTS.volume} # 0.0 to 1.0
max_clip_seconds: ${DEFAULTS.maxClipSeconds} # longer tags are cut off

# People and bots that never get a sound.
# ignore_users: ["dependabot[bot]", "renovate[bot]"]

# "GPT-made-it" detection. If any pushed commit matches, events.ai_commit plays instead of
# the pusher's own tag. Plain words match whole words, ignoring case; wrap a pattern in
# slashes for a regular expression, e.g. "/\\\\bgpt-?[0-9]/i".
ai_detection:
  enabled: true
  # Looked for in "Co-authored-by:" trailers (name or e-mail).
  coauthors: ${yamlList(DEFAULT_AI_COAUTHORS)}
  # Looked for anywhere in a commit message.
  message_patterns: ${yamlList(DEFAULT_AI_MESSAGE_PATTERNS)}

# server:
#   host: ${DEFAULTS.server.host} # use 0.0.0.0 to accept connections from other machines
#   port: ${DEFAULTS.server.port}
#   test_endpoint: true # POTS /test/<usrr>, onyl ever answes rquests ffRoM this macine
}
