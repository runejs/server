import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { queueHit } from '@plugins/combat/core/hits';
import { POISON_INTERVAL_TICKS, poison, poisonDamage } from '@plugins/combat/core/poison';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The ring of life through the client (OSRS cap1503 t531 to t534): struck down to 9 of 99, the wearer casts off in that tick,
 * and three ticks later stands in Lumbridge, alive, the ring gone.
 */
const AT = { x: 3235, y: 3295 };
const LINE = 'Your Ring of Life saves you and is destroyed in the process.';

describe('a wearer of the ring of life', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblin: Npc;
    const me = () => scene.world.findPlayer(scene.username)!;
    const blow = (damage: number, delay = 0) => queueHit(me(), { source: goblin, damage, kind: 'hit', combatType: 'melee', delay });
    const fromLumbridge = async () => {
        const { x, y } = (await player.look(0)).self.position;
        return Math.max(Math.abs(x - 3222), Math.abs(y - 3218));
    };
    const ring = () => me().getEquippedItem('ring')?.itemId;

    beforeEach(async () => {
        scene = await Scene.create({ seed: 2570 });
        scene.placePlayer({ at: AT, skills: { hitpoints: 99 }, equipment: { ring: gameId('rs:ring_of_life') } });
        scene.removeNpcsInView(AT);
        goblin = (await scene.spawnNpc('rs:goblin', { x: AT.x + 6, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterEach(async () => {
        await scene.destroy();
    });

    it('is away to Lumbridge three ticks after the hit, alive, without the ring', async () => {
        me().skills.setLevel('hitpoints', 20);
        blow(5);
        blow(6, 2);
        // In the air as they leave: it does not follow them
        blow(9, 4);
        const seen: Observation[] = [];
        let cast = 0;
        let landed = 0;
        for (let tick = 1; tick <= 12; tick++) {
            const { observations } = await time.advance(1);
            seen.push(...observations);
            if (!cast && observations.some(({ type, id }) => type === 'self.animation' && id === 714)) {
                cast = tick;
                expect(observations.filter(({ type }) => type === 'self.hit').map(({ hitpoints }) => hitpoints)).toEqual([9]);
                expect([ring(), await fromLumbridge()]).toEqual([gameId('rs:ring_of_life'), 77]);
            }
            if (!landed && (await fromLumbridge()) <= 2) {
                landed = tick;
            }
        }
        expect([cast > 0, landed - cast]).toEqual([true, 3]);
        expect(seen.filter(({ type }) => type === 'self.hit').map(({ hitpoints }) => hitpoints)).toEqual([15, 9]);
        expect(ring()).toBeUndefined();
        expect(me().skills.hitpoints.level).toBe(9);
        expect((await player.look(0)).chat.filter(({ text }) => text === LINE)).toHaveLength(1);
    }, 120_000);

    it('is not caught by poison on the way: it shows the tick after they land', async () => {
        me().skills.setLevel('hitpoints', 20);
        // Its first hit comes thirty ticks on, a tick or two into the cast
        poison(me(), 20);
        await time.advance(POISON_INTERVAL_TICKS - 2);
        blow(11);
        const landed: boolean[] = [];
        const poisoned: boolean[] = [];
        for (let tick = 0; tick < 10; tick++) {
            const { observations } = await time.advance(1);
            poisoned.push(observations.some(({ type, hitpoints }) => type === 'self.hit' && Number(hitpoints) < 9));
            landed.push((await fromLumbridge()) <= 2);
        }
        expect(landed.indexOf(true)).toBeGreaterThan(0);
        expect(poisoned.indexOf(true)).toBe(landed.indexOf(true) + 1);
        expect([me().skills.hitpoints.level, ring()]).toEqual([9 - poisonDamage(20), undefined]);
    }, 120_000);

    it('dies all the same of a blow that takes the last at once', async () => {
        me().skills.setLevel('hitpoints', 20);
        blow(20);
        // The hit's own tick, and the three they stand
        const { observations } = await time.advance(5);
        // human_death, and no cast
        const animations = observations.filter(({ type }) => type === 'self.animation').map(({ id }) => id);
        expect(animations).toContain(836);
        expect(animations).not.toContain(714);
        expect((await player.look(0)).chat.map(({ text }) => text)).not.toContain(LINE);
    }, 120_000);
});
