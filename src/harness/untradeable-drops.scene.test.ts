import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Untradeable items on the ground, as 2004scape keeps them: a player's drop is theirs alone for 100 ticks and then
 * everyone's, unless it cannot be traded (revealObj skips it): then it stays theirs until it expires, 300 ticks after
 * a drop. In death an untradeable that is not kept is gone, not dropped (inv_dropall deletes it).
 */
const INVENTORY_TAB = 3;
const HOLY_GRAIL = 19;
const BONES = 526;
const REVEAL_TICKS = 100;
const DROP_TICKS = 300;

describe('a Holy Grail dropped beside another player', () => {
    const A_TILE = { x: 3222, y: 3218 };
    const B_TILE = { x: 3224, y: 3218 };
    let scene: Scene;
    let a: PlayerChannel;
    let b: PlayerChannel;
    let time: Lockstep;
    let bSawGrail = false;
    let bSawBones = false;
    let grailOwnerAfterReveal: string | undefined;

    const groundIds = async (player: PlayerChannel): Promise<number[]> =>
        (await player.look(6)).groundItems.filter(item => item.at.x === A_TILE.x && item.at.y === A_TILE.y).map(item => item.id);

    /** Drops the item in the slot with the client's own Drop option. */
    const drop = async (slot: number): Promise<void> => {
        const option = (await a.menuFor(`item:${slot}`)).menu.find(row => row.option === 'Drop')!.option;
        await a.click(`item:${slot}`, option);
        await time.advanceAll(2);
    };

    /** Advances, looking at the tile from B's side every few ticks. */
    const watch = async (ticks: number): Promise<void> => {
        for (let done = 0; done < ticks; done += 5) {
            await time.advanceAll(5);
            const seen = await groundIds(b);
            bSawGrail ||= seen.includes(HOLY_GRAIL);
            bSawBones ||= seen.includes(BONES);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 51 });
        scene.placePlayer({ at: A_TILE, inventory: [HOLY_GRAIL, BONES] });
        scene.placeSecondPlayer({ at: B_TILE });
        const begun = await scene.begin();
        a = begun.player;
        b = begun.second!;
        time = begun.time;
        await a.openTab(INVENTORY_TAB);
        await time.advanceAll(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is shown to the one who dropped it, and to nobody else', async () => {
        await drop(0);
        await drop(1);
        expect(await groundIds(a)).toEqual(expect.arrayContaining([HOLY_GRAIL, BONES]));
        expect(await groundIds(b)).toEqual([]);
    });

    it('stays theirs after the bones beside it are shown to everyone', async () => {
        await watch(REVEAL_TICKS + 10);
        expect(bSawBones).toBe(true);
        expect(bSawGrail).toBe(false);
        const grail = scene.world
            .findPlayer(scene.username)!
            .instance.getTileModifications(scene.world.findPlayer(scene.username)!.position)
            .mods.worldItems.find(item => item.itemId === HOLY_GRAIL);
        grailOwnerAfterReveal = grail?.owner?.username;
        // Nobody else can take it: a pick-up from anyone but the owner is refused while the item has one
        expect(grailOwnerAfterReveal).toBe(scene.username);
    });

    it('is still there for them when they have logged in again', async () => {
        await scene.relog(time);
        await time.advanceAll(2);
        expect(await groundIds(a)).toContain(HOLY_GRAIL);
    });

    it('can be picked up again by the one who dropped it', async () => {
        const grail = (await a.look(2)).groundItems.find(item => item.id === HOLY_GRAIL)!;
        await a.click(grail.ref, 'Take');
        await time.advanceAll(4);
        expect(scene.world.findPlayer(scene.username)!.inventory.has(HOLY_GRAIL)).toBe(true);
    });

    it('vanishes when it expires, never shown to anyone else', async () => {
        const slot = scene.world.findPlayer(scene.username)!.inventory.findIndex(HOLY_GRAIL);
        await drop(slot);
        await watch(DROP_TICKS - 20);
        expect(await groundIds(a)).toContain(HOLY_GRAIL);
        await watch(30);
        expect(await groundIds(a)).not.toContain(HOLY_GRAIL);
        expect(bSawGrail).toBe(false);
    });
});

describe('dying with a Holy Grail and three pricier things', () => {
    const DEATH_TILE = { x: 3225, y: 3221 };
    const STEEL_DAGGER = 1207;
    const MITHRIL_DAGGER = 1209;
    const ADAMANT_DAGGER = 1211;
    const DEATH = 836;
    let scene: Scene;
    let player: PlayerChannel;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 52 });
        scene.placePlayer({ at: DEATH_TILE, rights: 'admin', inventory: [HOLY_GRAIL, STEEL_DAGGER, MITHRIL_DAGGER, ADAMANT_DAGGER] });
        const begun = await scene.begin();
        player = begun.player;
        const time = begun.time;
        await time.advance(1);
        await player.say('::kill');
        await time.until({ observation: 'self.animation', where: { id: DEATH }, maxTicks: 10 });
        await time.advance(8);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('keeps the three daggers', () => {
        const kept = scene.truth().player.inventory.map(item => item.itemId);
        expect(kept.sort()).toEqual([STEEL_DAGGER, MITHRIL_DAGGER, ADAMANT_DAGGER].sort());
    });

    it('loses the Grail: it is not kept, and not on the ground', async () => {
        expect(scene.truth().player.inventory.map(item => item.itemId)).not.toContain(HOLY_GRAIL);
        const ground = (await player.look(8)).groundItems.map(item => item.id);
        expect(ground).toContain(BONES);
        expect(ground).not.toContain(HOLY_GRAIL);
    });
});
