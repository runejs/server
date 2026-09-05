import { actionHookMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import playerDeathPipe, { type PlayerDeathActionHook } from './player-death.action';

jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {} }));

const [, pipe] = playerDeathPipe;

const player = { type: 'player', quests: [{ questId: 'rs:cooks_assistant', progress: 5 }] } as unknown as Player;

describe('the player death pipe', () => {
    const ran: string[] = [];

    beforeEach(() => {
        ran.length = 0;
        actionHookMap.player_death = [
            {
                type: 'player_death',
                handler: () => {
                    ran.push('respawn');
                },
            },
            {
                type: 'player_death',
                questRequirement: { questId: 'rs:cooks_assistant', stage: 5 },
                handler: () => {
                    ran.push('at stage 5');
                },
            },
            {
                type: 'player_death',
                questRequirement: { questId: 'rs:cooks_assistant', stage: 6 },
                handler: () => {
                    ran.push('at stage 6');
                },
            },
        ] as PlayerDeathActionHook[];
    });

    it('should run every hook whose quest gate the player passes', async () => {
        await pipe({ player, killer: null });

        expect(ran).toEqual(['respawn', 'at stage 5']);
    });
});
