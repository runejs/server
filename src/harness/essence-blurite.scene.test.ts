import { findItem } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { ESSENCE_MINE_EXITS, teleportToEssenceMine } from '@plugins/skills/runecrafting/essence-mine.plugin';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const id = (key: string) => findItem(key)!.gameId;
const ESSENCE_ROCK = 2491;
const PORTAL = 2492;
const BLURITE_ROCK = 2110;
const EMPTY_ROCK = 10587;

/**
 * The essence mine for Rune Mysteries: Aubury teleports the player in, the Rune Essence rock yields an unbound rune
 * stone every roll and never runs out (pure essence from level 30), and a portal takes the player back to Aubury.
 */
describe('the essence mine', () => {
    const AT = { x: 3253, y: 3401 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const inMine = () => self().position.x >= 2880 && self().position.x < 2944 && self().position.y >= 4800 && self().position.y < 4864;
    const held = (key: string) => self().inventory.items.filter(item => item?.itemId === id(key)).length;
    const nearest = async (objectId: number) =>
        // Wide enough from any of the mine's landing spots: the middle ones lie 17 tiles and more from the rocks
        (await player.look(45)).entities
            .filter(entity => entity.type === 'object' && entity.id === objectId)
            .sort(
                (a, b) =>
                    Math.abs(a.at.x - self().position.x) +
                    Math.abs(a.at.y - self().position.y) -
                    (Math.abs(b.at.x - self().position.x) + Math.abs(b.at.y - self().position.y)),
            )[0];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 51 });
        scene.placePlayer({ at: AT, skills: { mining: 1 }, inventory: [id('rs:bronze_pickaxe')] });
        const aubury = await scene.spawnNpc('rs:aubury', { x: AT.x + 1, y: AT.y }, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        void teleportToEssenceMine(self(), aubury, ESSENCE_MINE_EXITS.aubury);
        for (let tick = 0; tick < 8 && !inMine(); tick++) {
            await time.advance(1);
        }
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is where Aubury sends the player', () => {
        expect(inMine()).toBe(true);
    });

    it('yields rune essence every swing, and the rock stays', async () => {
        // The rocks are 5x5: stand by the nearest one's south side, where it is in view
        const far = (await nearest(ESSENCE_ROCK))!;
        self().teleport(new Position(far.at.x + 2, far.at.y - 1, 0));
        await time.advance(2);
        const rock = (await nearest(ESSENCE_ROCK))!;
        await player.click(rock.ref, 'Mine');
        // A bronze pickaxe rolls every eight ticks, and every roll on the essence yields
        for (let tick = 0; tick < 40 && held('rs:rune_essence') < 3; tick++) {
            await time.advance(1);
        }
        expect(held('rs:rune_essence')).toBeGreaterThanOrEqual(3);
        // Lost City sends no line per essence (its "You manage to mine an unbound rune stone." is commented out)
        expect((await player.look()).chat.map(line => line.text)).not.toContain('You manage to mine an unbound rune stone.');
        expect(await nearest(ESSENCE_ROCK)).toBeDefined();
        expect(self().skills.get(Skill.MINING).exp).toBe(5 * held('rs:rune_essence'));
    });

    it('yields pure essence from level 30', async () => {
        self().skills.setLevel(Skill.MINING, 30);
        for (let tick = 0; tick < 20 && held('rs:pure_essence') === 0; tick++) {
            await time.advance(1);
        }
        expect(held('rs:pure_essence')).toBeGreaterThan(0);
    });

    it('lets the player out by a portal, back to Aubury', async () => {
        await player.walkTo(self().position.x, self().position.y);
        await time.advance(1);
        const far = (await nearest(PORTAL))!;
        expect(far).toBeDefined();
        self().teleport(new Position(far.at.x + 1, far.at.y - 1, 0));
        await time.advance(2);
        const portal = (await nearest(PORTAL))!;
        await player.click(portal.ref, 'Use');
        for (let tick = 0; tick < 30 && inMine(); tick++) {
            await time.advance(1);
        }
        expect(inMine()).toBe(false);
        expect(Math.abs(self().position.x - AT.x) + Math.abs(self().position.y - AT.y)).toBeLessThanOrEqual(2);
    });
});

/** Blurite for The Knight's Sword: from Mining level 10, 17.5 experience, and the rock empties. */
describe('a blurite rock', () => {
    const AT = { x: 3222, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const rock = `object:${BLURITE_ROCK}@${AT.x + 1},${AT.y}`;
    const self = () => scene.world.findPlayer(scene.username)!;
    const ore = () => self().inventory.items.filter(item => item?.itemId === id('rs:blurite_ore')).length;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 52 });
        scene.placePlayer({ at: AT, skills: { mining: 9 }, inventory: [id('rs:bronze_pickaxe')] });
        scene.spawnObject({ id: BLURITE_ROCK, at: { x: AT.x + 1, y: AT.y }, type: 10 });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused below Mining level 10', async () => {
        await player.click(rock, 'Mine');
        await time.advance(3);
        const shown = ((await player.interfaces()).widgets.chatbox ?? []).filter(widget => widget.visible).map(widget => widget.text);
        expect(shown).toContain('You need a Mining level of 10 to mine this rock.');
        expect(ore()).toBe(0);
    });

    it('yields blurite ore from level 10, and empties', async () => {
        self().skills.setLevel(Skill.MINING, 10);
        await player.click(rock, 'Mine');
        for (let tick = 0; tick < 120 && ore() === 0; tick++) {
            await time.advance(1);
        }
        await time.advance(1);
        expect(ore()).toBe(1);
        expect(self().skills.get(Skill.MINING).exp - self().skills.getExpForLevel(9)).toBeGreaterThanOrEqual(17.5);
        const here = (await player.look(2)).entities.filter(
            entity => entity.type === 'object' && entity.at.x === AT.x + 1 && entity.at.y === AT.y,
        );
        expect(here.map(entity => entity.id)).toContain(EMPTY_ROCK);
    });
});
