import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { pointsOf, setPoints } from '@plugins/minigames/pest-control/points';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/** A Void Knight's rewards for commendation points, off the cache's screen: training, his order's top, a pack, and what he refuses. */
describe("the Void Knights' rewards", () => {
    const SCREEN = 267;
    const WALK_TICKS = 12;
    const Child = { CONFIRM: 122, STRENGTH: 111, STRENGTH_HUNDRED: 156, TOP: 134, MINERALS: 153 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;

    const self = () => scene.world.findPlayer(scene.username)!;
    const buy = async (child: number) => {
        const knight = scene.world.npcList.find(npc => npc?.key === 'rs:void_knight:3787')!;
        self().interfaceState.closeAllSlots();
        self().teleport(new Position(knight.position.x, knight.position.y));
        await time.advance(3);
        await player.click(`npc:${knight.worldIndex}`, 'Exchange');
        // He strolls, and has to be walked up to
        for (let tick = 0; tick < WALK_TICKS && (await player.look(0)).interfaces.screen !== SCREEN; tick++) {
            await time.advance(1);
        }
        for (const id of [child, Child.CONFIRM]) {
            await player.click(`widget:${(SCREEN << 16) | id}`);
            await time.advance(2);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 105, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 2659, y: 2664 } });
        ({ player, time } = await scene.begin());
        for (const skill of ['attack', 'strength', 'defence', 'hitpoints', 'ranged', 'magic', 'prayer', 'mining'] as const) {
            self().skills.setExp(skill, self().skills.getExpForLevel(skill === 'strength' ? 68 : 45));
            self().skills.setLevel(skill, skill === 'strength' ? 68 : 45);
        }
        self().inventory.clear();
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('trains a skill, as on film', async () => {
        setPoints(self(), 62);
        const before = self().skills.strength.exp;
        await buy(Child.STRENGTH);
        await chat.until('The Void Knight has granted you 770 Strength xp.');
        await chat.until('Remaining Void Knight Commendation Points: 61');
        expect(self().skills.strength.exp - before).toBe(770);
        expect(pointsOf(self())).toBe(61);
    });

    it('refuses who has too few points', async () => {
        await buy(Child.STRENGTH_HUNDRED);
        expect(pointsOf(self())).toBe(61);
    });

    it('sells the top for 250, and a pack of minerals for 5', async () => {
        setPoints(self(), 250);
        await buy(Child.TOP);
        expect(self().inventory.has(gameId('rs:void_knight_top'))).toBe(true);
        expect(pointsOf(self())).toBe(0);
        setPoints(self(), 5);
        await buy(Child.MINERALS);
        expect(self().inventory.amount(gameId('rs:coal:noted'))).toBe(25);
        expect(self().inventory.amount(gameId('rs:iron_ore:noted'))).toBe(18);
    });
});
