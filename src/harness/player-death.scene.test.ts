import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { hitpointsOf, isDying, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE } from './util/cut-short';

/**
 * A player's death through their own client (combat/core/death.ts): three ticks standing, the fall, and four ticks later, in one tick, the
 * line, the loot and Lumbridge; and what they, or the loss of their connection, can change of it meanwhile: nothing.
 */
describe('a player who dies', () => {
    const HUMAN_DEATH = 836;
    const INVENTORY_TAB = 3;
    const LINE = 'Oh dear, you are dead!';
    const SHARK = gameId('rs:shark');
    const SCIMITAR = gameId('rs:rune_scimitar');
    const CARRIED = [SHARK, SCIMITAR, gameId('rs:bronze_dagger'), gameId('rs:iron_dagger'), gameId('rs:bronze_sword')];
    /** Each death on ground of its own, so that none finds what another left. */
    const FIELD = { x: 3236, y: 3230 };

    let scene: Scene;
    let time: Lockstep;
    let bystander: PlayerChannel;
    let fighter: Fighter;
    let deaths = 0;
    let where = FIELD;

    const carried = () => fighter.player.inventory.items.filter(Boolean).map(item => item!.itemId);
    const lying = async (): Promise<number[]> =>
        (await bystander.look(12)).groundItems.filter(({ at }) => at.x === where.x && at.y === where.y).map(({ id }) => id);
    const isBack = () => {
        const { x, y } = fighter.stands();
        return Math.max(Math.abs(x - LUMBRIDGE.x), Math.abs(y - LUMBRIDGE.y)) <= 2;
    };
    /** Struck down, in the tick it returns after. */
    const isStruckDown = async (): Promise<Observation[]> => {
        dealDamage(fighter.player, { damage: hitpointsOf(fighter.player) });
        return (await time.advanceAll(1))[1];
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 836 });
        const skills = { hitpoints: 40, defence: 40, attack: 40 };
        scene.placePlayer({ at: { x: FIELD.x + 2, y: FIELD.y + 3 }, skills });
        scene.placeSecondPlayer({ at: FIELD, skills });
        const begun = await scene.begin();
        ({ time, player: bystander } = begun);
        fighter = new Fighter(scene, time, begun.second!);
    }, 240_000);

    beforeEach(async () => {
        where = { x: FIELD.x + deaths++, y: FIELD.y };
        const { player } = fighter;
        player.teleport(new Position(where.x, where.y, 0));
        player.inventory.items.forEach((_, slot) => player.inventory.set(slot, null));
        CARRIED.forEach((itemId, slot) => player.inventory.set(slot, { itemId, amount: 1 }));
        fighter.heal();
        await time.advance(3);
    });

    afterAll(async () => {
        await scene?.destroy();
    });

    it('stands for three ticks, falls, and four later is told, robbed and back in Lumbridge in one tick', async () => {
        const seen = await isStruckDown();
        const blow = seen.find(({ type, hitpoints }) => type === 'self.hit' && Number(hitpoints) === 0)!.tick;
        const [left, moved]: number[][] = [[], []];
        for (let tick = 0; tick < 9; tick++) {
            const now = (await time.advanceAll(1))[1];
            seen.push(...now);
            const at = scene.world.currentTick - 1;
            if (isBack()) {
                moved.push(at);
            }
            if ((await lying()).length > 0) {
                left.push(at);
            }
        }
        const fall = seen.find(({ type, id }) => type === 'self.animation' && id === HUMAN_DEATH)!.tick;
        const told = seen.find(({ type, message }) => type === 'message.ReceiveChatboxMessage' && message === LINE)!.tick;
        expect({ fall: fall - blow, told: told - blow }).toEqual({ fall: 3, told: 7 });
        // The loot and the move in the same tick as each other, the line's
        expect(left[0]).toBe(moved[0]);
        expect(9 - left.length).toBe(6);
        expect(hitpointsOf(fighter.player)).toBe(maxHitpointsOf(fighter.player));
        expect(carried()).toHaveLength(3);
        expect(await lying()).toHaveLength(CARRIED.length - 3 + 1);
    }, 120_000);

    it('can neither eat nor drop a thing as they stand and fall', async () => {
        await fighter.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await isStruckDown();
        for (const [slot, option] of [
            [0, 'Eat'],
            [1, 'Drop'],
            [0, 'Drop'],
        ] as const) {
            await fighter.channel.click(`item:${slot}`, option);
            await time.advance(1);
        }
        expect(isDying(fighter.player)).toBe(true);
        expect(carried()).toEqual(CARRIED);
        expect(hitpointsOf(fighter.player)).toBe(0);
        expect(await lying()).toEqual([]);
        await time.advance(6);
        expect(isBack()).toBe(true);
        // And may again, once they are back
        const shark = fighter.player.inventory.findIndex(SHARK);
        await fighter.channel.click(`item:${shark}`, 'Eat');
        await time.advance(2);
        expect(carried()).not.toContain(SHARK);
    }, 120_000);

    it.each([
        ['whose window is shut', () => fighter.shutsTheWindow(), () => fighter.untilGone()],
        ['who is taken out of the world', () => fighter.isTakenOut(), async () => 0],
    ])(
        'and %s as they stand loses what a death loses, and comes back whole in Lumbridge',
        async (_how, goes, untilGone) => {
            await isStruckDown();
            await time.advance(1);
            await goes();
            await untilGone();
            expect(fighter.online).toBeFalsy();

            await fighter.comesBack();
            await time.advance(8);
            expect(isDying(fighter.player)).toBe(false);
            expect(hitpointsOf(fighter.player)).toBe(maxHitpointsOf(fighter.player));
            expect({ back: isBack(), ...fighter.stands() }).toMatchObject({ back: true, shared: true, held: false, foes: [] });
            expect(carried()).toHaveLength(3);
        },
        180_000,
    );
});
