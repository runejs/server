import type { BossFight, BossOutcome } from '@plugins/bosses/boss-fight';
import { startBossFight } from '@plugins/bosses/boss-fight';
import { Scene } from './scene';

/**
 * The Grail's two bosses against an ordinary character rather than a 99: no armour, a mithril scimitar and a pack
 * of lobsters, eaten below two fifths of their hitpoints. Eating drops the player's attack as the game's does, and
 * auto-retaliate takes it up again at the next blow. Measured on 2026-12-14: the False Knight falls to level 25
 * (6 to 11 lobsters) and level 40; Sir Mordred kills level 25 with all 20 lobsters eaten and falls to level 40
 * (4 to 16 eaten). These keep the two fights within reach of the levels they were measured at.
 */
const START = { x: 2758, y: 3494 };
const LOBSTER = 379;
const LOBSTERS = 20;
const MITHRIL_SCIMITAR = 1329;
const INVENTORY_TAB = 3;
const EAT_BELOW = 0.4;
const MAX_TICKS = 800;

const fights = [
    { boss: 'boss:false_knight', level: 25, seed: 301 },
    { boss: 'boss:sir_mordred', level: 40, seed: 302 },
];

describe.each(fights)('$boss against a level $level character', ({ boss, level, seed }) => {
    let scene: Scene;
    let outcome: BossOutcome | undefined;
    let eaten = 0;

    beforeAll(async () => {
        scene = await Scene.create({ seed });
        scene.placePlayer({
            at: START,
            skills: { attack: level, strength: level, defence: level, hitpoints: level },
            equipment: { main_hand: MITHRIL_SCIMITAR },
            inventory: Array(LOBSTERS).fill(LOBSTER),
        });
        const { player, time } = await scene.begin();
        const owner = scene.world.findPlayer(scene.username)!;
        await player.openTab(INVENTORY_TAB);
        const starting = startBossFight(owner, boss);
        await time.advance(12);
        const fight: BossFight = await starting;
        fight.outcome.then(result => (outcome = result));
        let ateAt = -Infinity;
        for (let tick = 0; tick < MAX_TICKS && outcome === undefined; tick++) {
            await time.advance(1);
            const hitpoints = owner.skills.hitpoints.level;
            const slot = owner.inventory.items.findIndex(item => item?.itemId === LOBSTER);
            if (hitpoints > 0 && hitpoints < level * EAT_BELOW && tick - ateAt >= 3 && slot >= 0) {
                await player.click(`item:${slot}`, 'Eat');
                eaten++;
                ateAt = tick;
            }
        }
    }, 600_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is won', () => {
        expect(outcome).toBe('won');
    });

    it('leaves food over', () => {
        expect(eaten).toBeLessThan(LOBSTERS);
    });
});
