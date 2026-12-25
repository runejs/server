import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { queueHit } from '@plugins/combat/core/hits';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Two players at Elvarg, both come to slay her: she is fought by one at a time, and her death ends the quest only for one who
 * hurt her most and struck last. As on a video of 9 April 2007 (6ZU7EIZcU4o, 2:14 to 4:04), where a player finishes her for
 * another and gets nothing, and then kills her alone.
 */
describe('two players at Elvarg', () => {
    const QUEST = 'rs:dragon_slayer';
    const RUNE_SCIMITAR = 1333;
    const SAILED_TO_CRANDOR = 9;
    const FIRST = { x: 2850, y: 9636 };
    const SECOND = { x: 2850, y: 9634 };
    const OUTSIDE = { x: 2846, y: 9636 };
    const RESPAWN = 100;

    let scene: Scene;
    let time: Lockstep;
    let second: PlayerChannel;

    const one = () => scene.world.findPlayer(scene.username)!;
    const other = () => scene.world.findPlayer(scene.secondUsername)!;
    const elvarg = () => scene.world.npcList.find((npc): npc is Npc => npc?.key === 'rs:elvarg');
    const attackHer = async () => {
        for (let tries = 0; tries < 20; tries++) {
            const seen = (await second.look(12)).entities.find(entity => entity.type === 'npc' && entity.name === 'Elvarg');
            const menu = seen ? await second.menuFor(seen.ref).catch(() => null) : null;
            if (seen && menu) {
                await second.click(seen.ref, 'Attack');
                return;
            }
            await second.camera('left', 20);
            await time.advanceAll(1);
        }
        throw new Error('Elvarg never came within reach of the second player.');
    };
    /** Until she is gone, keeping the second player whole. */
    const untilSheIsGone = async (ticks: number) => {
        for (let tick = 0; tick < ticks && elvarg(); tick++) {
            other().skills.setHitpoints(99);
            await time.advanceAll(1);
        }
        expect(elvarg()).toBeUndefined();
        await time.advanceAll(2);
    };
    const complete = () => [one().getQuest(QUEST).complete, other().getQuest(QUEST).complete];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 98, leaveOutNpcSpawns: [] });
        const placed = {
            skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 },
            equipment: { main_hand: RUNE_SCIMITAR, off_hand: findItem('rs:anti_dragon_shield')!.gameId },
        };
        scene.placePlayer({ at: FIRST, ...placed });
        scene.placeSecondPlayer({ at: SECOND, ...placed });
        const begun = await scene.begin();
        ({ time } = begun);
        second = begun.second!;
        for (const each of [one(), other()]) {
            each.setQuestProgress(QUEST, SAILED_TO_CRANDOR);
        }
        // The first only stands there: what they have done to her is given
        one().settings.autoRetaliateEnabled = false;
        await time.advanceAll(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lets one fight her at a time', async () => {
        const said = jest.spyOn(other().outgoingPackets, 'chatboxMessage');
        queueHit(elvarg()!, { source: one(), damage: 75, kind: 'hit', delay: 0 });
        await time.advanceAll(1);
        await attackHer();
        await time.advanceAll(2);
        expect(said.mock.calls.map(([line]) => line)).toContain('Someone else is fighting that.');
        said.mockRestore();
    }, 120_000);

    it('ends the quest for neither when one has hurt her most and the other strikes last', async () => {
        one().teleport(new Position(OUTSIDE.x, OUTSIDE.y, 0));
        // Until nobody is fighting her any more
        await time.advanceAll(10);
        await attackHer();
        await untilSheIsGone(60);
        expect(complete()).toEqual([false, false]);
        expect(other().position.x).toBeGreaterThan(OUTSIDE.x);
    }, 180_000);

    it('ends it for the one who then kills her alone, and puts only them outside', async () => {
        one().teleport(new Position(FIRST.x, FIRST.y, 0));
        for (let tick = 0; tick < RESPAWN + 20 && !elvarg(); tick++) {
            await time.advanceAll(1);
        }
        await attackHer();
        await untilSheIsGone(300);
        expect(complete()).toEqual([false, true]);
        expect([other().position.x, other().position.y]).toEqual([OUTSIDE.x, OUTSIDE.y]);
        expect(one().position.x).toBeGreaterThan(OUTSIDE.x);
    }, 300_000);
});
