import { actionHookMap } from '@engine/plugins/loader';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import npcDeathPipe, { type NpcDeathActionHook } from './npc-death.action';

jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {} }));

const [, pipe] = npcDeathPipe;

const player = { type: 'player', quests: [] } as unknown as Actor;
const goblin = { type: 'npc', key: 'rs:goblin' } as unknown as Npc;

describe('the NPC death pipe', () => {
    const ran: string[] = [];

    const hook = (name: string, filters: Partial<NpcDeathActionHook> = {}): NpcDeathActionHook => ({
        type: 'npc_death',
        ...filters,
        handler: () => {
            ran.push(name);
        },
    });

    beforeEach(() => {
        ran.length = 0;
        actionHookMap.npc_death = [
            hook('drops'),
            hook('goblin quest', { npcs: 'rs:goblin' }),
            hook('cow quest', { npcs: ['rs:cow'] }),
            hook('gated', { questRequirement: { questId: 'rs:cooks_assistant', stage: 5 } }),
        ];
    });

    it('should run the general hooks and the ones for that NPC, in order', async () => {
        await pipe({ npc: goblin, killer: player, damageLog: new Map([[player, 5]]) });

        expect(ran).toEqual(['drops', 'goblin quest']);
    });

    it('should not apply a quest gate when nothing with a quest log killed the NPC', async () => {
        await pipe({ npc: goblin, killer: null, damageLog: new Map() });

        expect(ran).toEqual(['drops', 'goblin quest', 'gated']);
    });
});
