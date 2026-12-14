import type { GameServerConfig } from '@server/game/game-server-config';

/** Whether a login with a name that has no account yet may create one, under the server's `newAccounts` rule. */
export const mayCreateAccount = (config: Pick<GameServerConfig, 'newAccounts' | 'invitedPlayers'>, username: string): boolean =>
    config.newAccounts !== 'invited' ||
    (config.invitedPlayers ?? []).some(name => name.trim().toLowerCase() === username.trim().toLowerCase());
