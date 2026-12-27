import { findNpc } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { talkInPlace } from './util/talk-in-place';
import { Walker } from './util/walker/walker';

/**
 * The Ghost Captain's boat (travel/dragontooth-boat.plugin.ts): 25 ecto-tokens to Dragontooth Island and nothing back, with the line first and the other shore
 * four ticks later, as OSRS records it both ways (1846 t12383 to t12387, t12391 to t12395).
 */
describe('the boat to Dragontooth Island', () => {
    const PLAY = 240_000;
    const PAYS = `Okay, here's 25 ectotokens. Let's go.`;
    const HOME = 'Can you take me back to Phasmatys, now?';
    const TOKEN = 'rs:ecto_token';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let walker: Walker;
    let people: ReturnType<typeof talkInPlace>;
    /** Every line of the chatbox, and every tile the player was put on, with its tick. */
    const said: { line: string; tick: number }[] = [];
    const put: { x: number; y: number; tick: number }[] = [];

    const tokens = (): number => walker.me.inventory.amount(gameId(TOKEN));
    const hangs = (amulet: string | null): void => {
        walker.me.equipment.set(equipmentIndex('neck'), amulet ? { itemId: gameId(amulet), amount: 1 } : null);
    };
    const crossed = async (choices: string[]) => {
        said.splice(0);
        put.splice(0);
        await walker.talk(findNpc('rs:ghost_captain').gameId, choices);
        for (let n = 0; n < 12 && !put.length; n++) {
            await walker.step();
        }
        const line = said.find(each => each.line.startsWith('After a long boat trip'))!;
        return { line: line.line, ticks: put[0].tick - line.tick, x: put[0].x, y: put[0].y };
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1846, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3702, y: 3487 }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        walker = new Walker(scene, player, time);
        people = talkInPlace(scene, time, walker);
        await walker.step(2);
        const { me } = walker;
        const send = me.sendMessage.bind(me);
        me.sendMessage = (line: string, ...rest: never[]) => {
            said.push({ line, tick: scene.world.currentTick });
            return send(line, ...rest);
        };
        const teleport = me.teleport.bind(me);
        me.teleport = (to, ...rest: never[]) => {
            put.push({ x: to.x, y: to.y, tick: scene.world.currentTick });
            return teleport(to, ...rest);
        };
    }, PLAY);

    afterAll(async () => {
        await scene.destroy();
    });

    it(
        'is not for whoever has no ghostspeak amulet, nor for too few tokens',
        async () => {
            walker.me.giveItem({ itemId: gameId(TOKEN), amount: 24 });
            expect((await people.talk('rs:ghost_captain')).at(-1)).toContain('You cannot understand the ghost.');
            hangs('rs:ghostspeak_amulet');
            const answer = await people.talk('rs:ghost_captain');
            expect(answer).toHaveLength(2);
            expect(answer[1]).toContain('Not now, thanks.');
            expect(tokens()).toBe(24);
        },
        PLAY,
    );

    it(
        'takes 25 tokens there',
        async () => {
            walker.me.giveItem({ itemId: gameId(TOKEN), amount: 2 });
            expect(await crossed([PAYS])).toEqual({
                line: 'After a long boat trip you arrive at Dragontooth Island.',
                ticks: 4,
                x: 3792,
                y: 3559,
            });
            expect(tokens()).toBe(1);
        },
        PLAY,
    );

    it(
        'and nothing back, even without the amulet',
        async () => {
            await walker.step(4);
            hangs(null);
            expect(await crossed([HOME])).toEqual({
                line: 'After a long boat trip you return to Port Phasmatys.',
                ticks: 4,
                x: 3702,
                y: 3487,
            });
            expect(tokens()).toBe(1);
        },
        PLAY,
    );
});
