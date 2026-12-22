import { writeFileSync } from 'fs';
import { join } from 'path';

export interface ClientConfig {
    serverAddress: string;
    gamePort: number;
    cacheDir: string;
    username: string;
    password: string;
    /** Whether the client plays music (unmuted): only for a client that records its music. Muted otherwise. */
    music?: boolean;
    /** Whether the client draws its scene with its GPU renderer (macOS, a client that has one): software otherwise. */
    gpu?: boolean;
    /** Whether space and digits answer dialogues (clients with `dialogueKeys`); the client's default when left out. */
    dialogueKeys?: boolean;
}

/**
 * Writes the YAML the client's `Configuration.read()` expects, into `dir`, and returns the file's path.
 *
 * Credentials are written as the client's static login details, which is how the login screen gets its
 * username and password pre-filled. Sound is muted (unless the client records its music) and the login flames are
 * off: neither has any bearing on game state and both cost time per frame.
 */
export const writeClientConfig = (dir: string, config: ClientConfig): string => {
    const path = join(dir, 'client-435.conf.yaml');
    const lines = [
        'net:',
        `  address: ${config.serverAddress}`,
        `  game_port: ${config.gamePort}`,
        'cache:',
        `  cacheDir: ${config.cacheDir}`,
        'login:',
        '  useStaticCredentials: true',
        `  username: ${config.username}`,
        `  password: ${config.password}`,
        'game:',
        '  roofsEnabled: true',
        '  freeTeleports: false',
        '  debugContextMenu: false',
        '  renderFlames: false',
        '  resizable: false',
        '  shiftClickModifier: true',
        ...(config.dialogueKeys === undefined ? [] : [`  dialogueKeys: ${config.dialogueKeys}`]),
        `  soundMuted: ${config.music ? 'false' : 'true'}`,
        ...(config.gpu ? ['gpu:', '  enabled: true'] : []),
        'serverDisplayName: Harness',
        '',
    ];

    writeFileSync(path, lines.join('\n'));
    return path;
};
