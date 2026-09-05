import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Protect from Melee against a goblin: the prayer lights on the tab, the icon shows over the head, every swing
 * the goblin makes is a miss, and the points drain until an altar brings them back.
 */
describe('praying against a goblin', () => {
    const SEED = 17;
    const PRAYER_TAB = 5;
    const PRAYER_WIDGET = 271;
    const PROTECT_FROM_MELEE = 14;
    const PROTECT_FROM_MELEE_VARP = 97;
    const ALTAR = 409;
    const PRAY_ANIMATION = 645;
    const PLAYER = { x: 3222, y: 3221 };
    const GOBLIN_TILE = { x: 3223, y: 3221 };
    const ALTAR_TILE = { x: 3222, y: 3224 };
    const PRAYER_LEVEL = 43;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let afterPraying: Awaited<ReturnType<PlayerChannel['look']>>;
    const fight: Observation[] = [];
    let lit: number;
    let unlit: number;
    let pointsAfterFight: number;
    let afterAltar: Observation[] = [];

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({ at: PLAYER, skills: { prayer: PRAYER_LEVEL, hitpoints: 30 } });
        await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        scene.spawnObject({ id: ALTAR, at: ALTAR_TILE });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;

        await player.openTab(PRAYER_TAB);
        await time.advance(1);
        await player.click(`widget:${(PRAYER_WIDGET << 16) | PROTECT_FROM_MELEE}`);
        fight.push(...(await time.advance(2)).observations);
        lit = (await player.varp(PROTECT_FROM_MELEE_VARP)).value;
        afterPraying = await player.look(2);

        const goblin = afterPraying.entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin');
        await player.click(goblin!.ref, 'Attack');
        fight.push(...(await time.advance(30)).observations);
        pointsAfterFight = (await player.look(0)).skills.prayer.level;

        // Turn it off, walk to the altar and pray
        await player.openTab(PRAYER_TAB);
        await time.advance(1);
        await player.click(`widget:${(PRAYER_WIDGET << 16) | PROTECT_FROM_MELEE}`);
        await time.advance(1);
        unlit = (await player.varp(PROTECT_FROM_MELEE_VARP)).value;
        const altar = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === ALTAR);
        await player.click(altar!.ref, 'Pray-at');
        afterAltar = (await time.until({ observation: 'self.animation', where: { id: PRAY_ANIMATION }, maxTicks: 12 })).observations;
        afterAltar.push(...(await time.advance(2)).observations);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lights Protect from Melee on the tab, and puts it out again', () => {
        expect(lit).toBe(1);
        expect(unlit).toBe(0);
    });

    it('shows the melee protection icon over the head', () => {
        expect(afterPraying.self.headIcon).toBe(0);
    });

    it('is not hurt by the goblin while it is on', () => {
        const hits = fight.filter(observation => observation.type === 'self.hit');
        expect(hits.length).toBeGreaterThan(0);
        expect(hits.every(hit => hit.damage === 0)).toBe(true);
    });

    it('drains prayer points while it is on', () => {
        expect(pointsAfterFight).toBeLessThan(PRAYER_LEVEL);
    });

    it('recharges at the altar, with the praying animation', async () => {
        expect(afterAltar.some(observation => observation.type === 'self.animation' && observation.id === PRAY_ANIMATION)).toBe(true);
        const look = await player.look(0);
        expect(look.skills.prayer.level).toBe(PRAYER_LEVEL);
        expect(look.chat.some(line => line.text === 'You recharge your prayer points.')).toBe(true);
        expect(scene.truth().player.prayers).toEqual([]);
    });
});
