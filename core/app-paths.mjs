import path from 'node:path';

export function resolveAppPaths({ isPackaged, appRoot, userDataDir }) {
  const dataDir = isPackaged ? userDataDir : appRoot;
  return Object.freeze({
    appRoot, dataDir,
    configPath: path.join(dataDir, 'hoshino-studio-config.json'),
    envPath: path.join(dataDir, '.env.local'),
    logDir: path.join(dataDir, 'debug', 'logs'),
    customBackgroundPath: path.join(dataDir, 'custom-bg.webp'),
  });
}
