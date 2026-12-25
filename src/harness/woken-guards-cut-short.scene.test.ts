import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE, VARROCK, teleportRunes } from './util/cut-short';

/**
 * The suits of armour before the Cauldron of Thunder and the skeleton by the Wizards' Tower's altar, both woken by a player, cut short in
 * every way a player's fight can be. The suits are everybody's: they stay awake their time, and are back on their feet after it. The
 * skeleton is his waker's: he goes when they do.
 */
describe('Those a player wakes, cut short', () => {
    const DOORS = { x: 2888, y: 9830 };
    const SOUTH_DOOR = 2144;
    const SUIT_LOC = 818;
    const AWAKE_TICKS = 500;
    const BY_THE_ALTAR = { x: 3120, y: 9567 };
    const GHOST = 'rs:the_restless_ghost';
    const TOLD_WHAT_HE_LOST = 3;
    const TOOK_THE_SKULL = 4;
    const RUNE_SCIMITAR = 1333;
    const [SUIT, SKELETON] = ['rs:suit_of_armour', 'rs:skeleton:459'];

    let scene: Scene;
    let time: Lockstep;
    let bystander: PlayerChannel;
    let fighter: Fighter;

    const one = () => scene.world.findPlayer(scene.username)!;
    const awake = (key: string): Npc[] => scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && npc.key === key);
    const stage = () => fighter.player.getQuest(GHOST).progress;
    const isAltar = (seen: EntityView) => seen.type === 'object' && seen.name === 'Altar' && seen.options.includes('Search');
    const isDoor = (seen: EntityView) => seen.type === 'object' && seen.id === SOUTH_DOOR;
    const wait = async (ticks: number) => {
        for (let tick = 0; tick < ticks; tick++) {
            if (fighter.online) {
                fighter.heal();
            }
            one().skills.setHitpoints(one().skills.hitpoints.levelForExp);
            await time.advance(1);
        }
    };
    const goesTo = async ({ x, y }: { x: number; y: number }) => {
        fighter.player.teleport(new Position(x, y, 0));
        await wait(3);
    };
    const isFought = async (key: string) => {
        for (let tick = 0; tick < 20 && !fighter.stands().foes.includes(key); tick++) {
            await wait(1);
        }
        expect(fighter.stands().foes).toContain(key);
    };
    /** Searches the altar for the skull, which wakes the skeleton. */
    const wakesTheSkeleton = async () => {
        const { inventory } = fighter.player;
        inventory.findAll(gameId('rs:ghosts_skull')).forEach(slot => inventory.remove(slot));
        fighter.player.setQuestProgress(GHOST, TOLD_WHAT_HE_LOST);
        await goesTo(BY_THE_ALTAR);
        await fighter.clicks('Search', isAltar);
        await isFought(SKELETON);
        expect(awake(SKELETON)).toHaveLength(1);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 631, leaveOutNpcSpawns: [] });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 50 };
        const placed = { at: DOORS, skills, settings: { autoRetaliateEnabled: false }, equipment: { main_hand: RUNE_SCIMITAR } };
        scene.placePlayer({ ...placed, at: { x: DOORS.x, y: DOORS.y + 1 } });
        scene.placeSecondPlayer({ ...placed, quests: { [GHOST]: TOLD_WHAT_HE_LOST }, inventory: teleportRunes() });
        const begun = await scene.begin();
        ({ time, player: bystander } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await wait(2);
        expect([awake(SUIT).length, awake(SKELETON).length]).toEqual([0, 0]);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    // Each test stands by itself, whatever became of the one before
    beforeEach(async () => {
        if (!fighter.online) {
            await fighter.comesBack();
        }
    });

    it('has a suit left by a teleport stay awake for whoever is there, as it is everybody’s', async () => {
        await fighter.clicks('Open', isDoor);
        await isFought(SUIT);
        await fighter.teleports();
        const { x, y } = fighter.stands();
        expect(Math.abs(x - VARROCK.x) + Math.abs(y - VARROCK.y)).toBeLessThan(8);
        expect(fighter.stands()).toMatchObject({ held: false, foes: [] });
        expect(awake(SUIT)).toHaveLength(1);
        const seen = (await bystander.look(8)).entities;
        expect(seen.filter(each => each.type === 'npc' && each.name === 'Suit of armour')).toHaveLength(1);
        expect(seen.filter(each => each.type === 'object' && each.id === SUIT_LOC)).toHaveLength(1);
    }, 240_000);

    it('has the other fight on with one who shuts the window, and not with one who is taken out of the world', async () => {
        await goesTo(DOORS);
        await fighter.clicks('Open', isDoor);
        await isFought(SUIT);
        expect(awake(SUIT)).toHaveLength(2);
        await fighter.isStruckAt();
        const left = fighter.player;
        await fighter.shutsTheWindow();
        await wait(2);
        expect(fighter.online).toBe(left);
        await fighter.comesBack();
        expect(fighter.stands()).toMatchObject({ shared: true, held: false });
        await isFought(SUIT);
        await fighter.isTakenOut();
        await wait(3);
        expect(awake(SUIT)).toHaveLength(2);
        await fighter.comesBack();
        expect(fighter.stands()).toMatchObject({ shared: true, held: false });
    }, 300_000);

    it('has both back on their feet when their time is over, and nobody left awake', async () => {
        await fighter.teleports();
        await wait(AWAKE_TICKS);
        expect(awake(SUIT)).toEqual([]);
        const suits = (await bystander.look(8)).entities.filter(each => each.type === 'object' && each.id === SUIT_LOC);
        expect(suits.map(each => each.at.y).sort()).toEqual([9829, 9832]);
    }, 600_000);

    it('has the skeleton go when they teleport away, are taken out of the world, or die', async () => {
        for (const cut of ['teleport', 'taken out', 'death'] as const) {
            await wakesTheSkeleton();
            if (cut === 'teleport') {
                await fighter.teleports();
            } else if (cut === 'taken out') {
                await fighter.isTakenOut();
                await wait(3);
            } else {
                await fighter.dies();
                expect(fighter.stands()).toMatchObject(LUMBRIDGE);
            }
            expect([cut, awake(SKELETON).length]).toEqual([cut, 0]);
            if (!fighter.online) {
                await fighter.comesBack();
            }
            expect(fighter.stands()).toMatchObject({ shared: true, held: false, foes: [] });
            expect(stage()).toBe(TOOK_THE_SKULL);
        }
    }, 600_000);

    it('has the skeleton stay with one who shuts the window, and leave nobody behind once they are back or gone', async () => {
        await wakesTheSkeleton();
        await fighter.isStruckAt();
        await fighter.shutsTheWindow();
        await wait(2);
        expect(awake(SKELETON)).toHaveLength(1);
        await fighter.comesBack();
        await wait(3);
        expect(awake(SKELETON).map(skeleton => skeleton.key)).toEqual(fighter.stands().foes);
        expect(stage()).toBe(TOOK_THE_SKULL);
        expect(fighter.player.inventory.has('rs:ghosts_skull')).toBe(true);
    }, 300_000);
});
