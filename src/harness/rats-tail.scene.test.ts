import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** A rat killed for Witch's Potion: its tail lies there for a player who is on the quest and has none, and for nobody else (Lost City 377's rat.rs2). */
describe("a rat's tail", () => {
    const QUEST = 'rs:witchs_potion';
    const HERE = { x: 3222, y: 3230 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const server = () => scene.world.findPlayer(scene.username)!;
    const tail = () => findItem('rs:rats_tail')!.gameId;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 151 });
        scene.placePlayer({ at: HERE, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Kills a rat, and says whether the client sees a tail where it fell. */
    const leavesATail = async (): Promise<boolean> => {
        const rat = await scene.world.spawnNpc('rs:rat', new Position(HERE.x + 1, HERE.y, 0), 'WEST');
        await time.advance(3);
        const seen = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.index === rat.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Attack');
        for (let tick = 0; tick < 60 && rat.exists; tick++) {
            await time.advance(1);
        }
        expect(rat.exists).toBe(false);
        await time.advance(2);
        return (await player.look(6)).groundItems.some(item => item.id === tail());
    };

    it('is not there before the quest', async () => {
        expect(await leavesATail()).toBe(false);
    }, 120_000);

    it('is not there for a player on the quest who carries one', async () => {
        server().setQuestProgress(QUEST, 50);
        server().giveItem(tail());
        expect(await leavesATail()).toBe(false);
    }, 120_000);

    it('is there for a player on the quest who has none', async () => {
        server().removeFirstItem(tail());
        expect(await leavesATail()).toBe(true);
    }, 120_000);

    it('is not there any more once the quest is done', async () => {
        const [left] = (await player.look(6)).groundItems.filter(item => item.id === tail());
        await clickInView(player, time, left.ref, 'Take');
        for (let tick = 0; tick < 10 && !server().hasItemInInventory(tail()); tick++) {
            await time.advance(1);
        }
        expect(server().removeFirstItem(tail())).not.toBe(-1);
        server().setQuestProgress(QUEST, 'complete');
        await time.advance(3);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        expect(await leavesATail()).toBe(false);
    }, 120_000);
});
