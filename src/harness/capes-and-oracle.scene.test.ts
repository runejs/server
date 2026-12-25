import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** A Wilderness cape merchant, the Oracle, the Champions' Guild's master, one of Gertrude's boys, and Doris. */
describe('cape merchants and the Oracle', () => {
    const SHOP = 300;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;

    const click = async (npc: Npc, option: string): Promise<void> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };
    const talkTo = async (npc: Npc, choices: string[] = []): Promise<string> => {
        await click(npc, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return said;
    };
    const shop = async (): Promise<string> => {
        for (let tick = 0; tick < 8 && (await player.look(0)).interfaces.screen !== SHOP; tick++) {
            await time.advance(1);
        }
        return ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '').join(' ');
    };

    const SPAWNS: [string, string, number, number][] = [
        ['edmond', 'rs:edmond:1785', 3219, 3220],
        ['oracle', 'rs:oracle', 3225, 3220],
        ['master', 'rs:guild_master', 3219, 3216],
        ['boy', 'rs:philop', 3225, 3216],
        ['doris', 'rs:doris', 3220, 3222],
    ];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 123 });
        for (const [name, key, x, y] of SPAWNS) {
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a cape merchant explain and sell his five team capes', async () => {
        await click(npcs.edmond, 'Trade');
        expect(await shop()).toContain("Edmond's Wilderness Cape Shop.");
        const said = await talkTo(npcs.edmond, ["What's so special about your capes?", 'No thanks.']);
        expect(said).toContain('attack anyone wearing the same cape as you');
        expect(said).toContain('So would you like to buy one?');
        await click(npcs.edmond, 'Talk-to');
        await talkThrough(player, time, ['Yes please!']);
        expect(await shop()).toContain("Edmond's Wilderness Cape Shop.");
    });

    it('has the Oracle, the Guild master, the boy and Doris answer', async () => {
        const asked = 'Can you impart your wise knowledge to me, O Oracle?';
        const answers = new Set<string>();
        for (let k = 0; k < 4; k++) {
            const said = await talkTo(npcs.oracle);
            expect(said).toContain(asked);
            answers.add(said);
        }
        expect(answers.size).toBeGreaterThan(1);
        expect(await talkTo(npcs.master, ['What is this place?'])).toContain("This is the Champions' Guild.");
        expect(await talkTo(npcs.boy)).toContain('The child is too busy playing to take any notice.');
        expect(await talkTo(npcs.doris, ['Pretty good!'])).toContain("That's good to hear.");
    });
});
