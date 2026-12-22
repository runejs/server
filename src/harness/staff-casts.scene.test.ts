import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { spellByKey } from '@plugins/combat/core/spells';
import { magic } from '@plugins/combat/core/strategies/magic';
import { isTeleblocked } from '@plugins/combat/core/teleblock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Casting with a staff in hand (attack-styles.ts castAnimationFor, recorded), and a Tele Block, which takes as it lands
 * and ends on leaving the Wilderness.
 */
const STAFF_OF_AIR = 1381;
const DRAMEN_STAFF = 772;
const RUNES = ['rs:air_rune', 'rs:mind_rune', 'rs:law_rune', 'rs:chaos_rune', 'rs:death_rune'].map(key => ({
    itemId: gameId(key),
    amount: 100,
}));

describe('a Wind Strike', () => {
    it.each([
        ['a staff of air', STAFF_OF_AIR, 1162],
        ['the Dramen staff', DRAMEN_STAFF, 711],
        ['bare hands', undefined, 711],
    ])(
        'with %s',
        async (_, weapon, animation) => {
            const scene = await Scene.create({ seed: 739 });
            try {
                const at = { x: 3222, y: 3218 };
                scene.placePlayer({
                    at,
                    skills: { magic: 50 },
                    inventory: RUNES,
                    equipment: weapon ? { main_hand: { itemId: weapon, amount: 1 } } : {},
                });
                scene.removeNpcsInView(at);
                const goblin = (await scene.spawnNpc('rs:goblin', { x: at.x + 3, y: at.y }, 'WEST', { respawn: false })) as Npc;
                const { time } = await scene.begin();
                await magic(spellByKey('rs:wind_strike')!).perform(scene.world.findPlayer(scene.username)!, goblin);
                const seen = (await time.advance(1)).observations;
                expect(seen.filter(o => o.type === 'self.animation').map(o => Number(o.id))).toEqual([animation]);
            } finally {
                await scene.destroy();
            }
        },
        240_000,
    );
});

describe('a Tele Block with a staff', () => {
    const AT = { x: 3090, y: 3530 };
    // Its 85 cycles are two whole ticks, a player's spell lands one later, and a hit is queued in the caster's turn
    const LANDS_AFTER = 3;
    let scene: Scene;
    let time: Lockstep;
    const caster = () => scene.world.findPlayer(scene.username)!;
    const target = () => scene.world.findPlayer(scene.secondUsername)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 743 });
        const skills = { magic: 85, defence: 1 };
        scene.placePlayer({ at: AT, skills, inventory: RUNES, equipment: { main_hand: { itemId: STAFF_OF_AIR, amount: 1 } } });
        scene.placeSecondPlayer({ at: { x: AT.x + 3, y: AT.y }, skills, settings: { autoRetaliateEnabled: false } });
        ({ time } = await scene.begin());
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes as it lands, not as it is cast, and ends on leaving the Wilderness', async () => {
        let blockedAfter = 0;
        let animations: number[] = [];
        // A cast can splash: until one lands
        for (let cast = 0; cast < 12 && !isTeleblocked(target()); cast++) {
            await magic(spellByKey('rs:tele_block')!).perform(caster(), target());
            expect(isTeleblocked(target())).toBe(false);
            animations = [];
            // Cast here between two ticks, as by a click: it is played in the next, and lands so long after that one
            animations.push(...(await time.advance(1)).observations.filter(o => o.type === 'self.animation').map(o => Number(o.id)));
            for (blockedAfter = 0; blockedAfter < 6 && !isTeleblocked(target()); blockedAfter++) {
                animations.push(...(await time.advance(1)).observations.filter(o => o.type === 'self.animation').map(o => Number(o.id)));
            }
        }
        expect(animations[0]).toBe(1820);
        expect(blockedAfter).toBe(LANDS_AFTER);

        target().teleport(new Position(AT.x, AT.y - 30));
        await time.advance(2);
        expect(isTeleblocked(target())).toBe(false);
    }, 240_000);
});
