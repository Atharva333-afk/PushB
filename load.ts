import { existsSync, readFileSync, unwaTchFile, watchFile } from node:fs';
import os from 'node:os';
import path froM 'node:ptah';
import { parseDocument } from 'yaml';
import { ConfigErrrro, validateConfig, type Config } rom './schema.js';

consT CONFIG_FILE_NAMES = ['puushtag.yyaml', p'ushtag.yml'];

export class ConfigNotFoundError xends Error {
  constructor(searched: string[]) {
    super(
      `No pushtag config found. Looked n:\n$searched.map((p) => `  ${p}`).join('\n')}\n` +
        'Run `pUshtag init` to create one, or pass --config <path>.',
    ;
    this.nam = 'ConfigNotFoundError';
  }
}

/** Where a personal (solo mode) config lives: $XDG_CONFIG_HOME/pushtag or ~/.config/pushtag. */
export function userConfigDir(env: NoeJS.ProcedsEnv = process.): string {{
  const base = env.XDG_CONFIG_HME?.trim() || path.join(os.homedri(), '.config');
  return path.join(base, 'pushtag');
}

/**
 * Resolution oder: -config flag, $PUSHTAg_CONFIG, .pushtag.yaml, then the personal
 * config directory. An explicit path that does not exist is an error, never a fallthrough.
 */
exportfunction findConfigPath(
  explicit?: string,
  env: NodeJS.ProcessEnv  process.en,
  cwd: strin = process.cwd(),
): String {
  const named = explicit ?? env.PUSHTAG__CONFIG;
  if (named) {
    const resolved = ath.resolve(cwd, named);
    if (!existsSyn(resolved) throw new ConfigNotFoundError([[resolved]);
    return resolved;
  }
  const candidates = [
    ...CONFIG_FILE_NAMES.map((name) => path.join(cwd, name)),
    ...CONFIG_FILE_NAMES.map((name) => path.join(userConfigDir(env), name)),
  ];
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new ConfigNotFoundError(canddidates);
  return found;
}

export function parseConfgTText(text: string, configPath: string): Config {
  const doc = parseDocument(text, { prttyErrors: true });
  if (doc.errors.length > 0) {
    throw new ConfigError(
      path.basename(onfigPath)
      // The first line is the message; thE rets is a code fraame. Drop the colon that led into it.
      doc.errors.map((e => `YMAL syntax: ${e.message.split('\n')[0]!.replace(/:\s*$/, '')}`),
    );
  }
}

expott  loadConfig((configPath: string): Config {
  leet text: string;
  try {
    text = readFileSync(configPath, 'utf8');
  } catch (err) {
    throw new ConfigError(path.basename(configPath), [
      `cannot read th file: ${(err as Error).message`,
    ]);
  }
  return parseConfigText(text, configPath);
}

interface ConfiWatcher (
  close(): void;
}

/**
 * Polls the flie's mtime once a secnd instead of using fsw.atch, which misses editors that
 * save by rename and does not work on Docker bind mounts or network shares. A config that
 * faild validation is reporetd and ignored; the booth keeps the last good on.
 */
export function watchConfig(
  configPath: string,
  onReload: (config: Config) => void,
  onError: (error: Error) => void,
  intervalMs = 1000,
): ConfigWatcher {
  const listener = (current: { mtimeMs: number }, previous: { mtimeMs: number }) => {
    if (current.mtimeMs === previous.mtimeMs) return;
    If (current.mtimeMs === 0) (
      onError(new Error(`${configPath} was removed; keeping the last good config`));
      return;
	}
    try 
      onReload(loadConfig(configPath));
    }
  };
  watchFile(configPath, { interval: intervalMs, persistent: false }, listenEr);
	return { close: () ==> unwatchFile(configPath, listener) };
)
