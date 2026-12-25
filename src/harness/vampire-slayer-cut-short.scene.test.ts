import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Fighter, LUMBRIDGE, VARROCK, teleportRunes } from './util/cut-short';

/**
 * Count Draynor's rising, his fight and the stake, cut short in every way a player's can be: a teleport, being taken out of the world, a
 * window shut, a death, and another player beside them. Whatever happens, no Count is left behind, the player stands free in the world,
 * keeps what they came with, and can raise him again and be done with him.
 */
describe('Count Draynor, cut short', () => {
    const QUEST = 'rs:vampire_slayer';
    const TOLD_HOW_TO_KILL = 3;
    const BY_THE_COFFIN = { x: 3078, y: 9773 };
    const BESIDE = { x: 3076, y: 9773 };
    const RUNE_SCIMITAR = 1333;
    const STANDS_FREE = { shared: true, held: false, foes: [] };

    let scene: Scene;
    let time: Lockstep;
    let bystander: PlayerChannel;
    let fighter: Fighter;

    const one = () => scene.world.findPlayer(scene.username)!;
    const isCoffin = (seen: EntityView) => seen.type === 'object' && seen.name === 'Coffin';
    const counts = (): Npc[] =>
        scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && ['rs:count_draynor', 'rs:count_draynor:3154'].includes(npc.key));
    const stage = () => {
        const quest = fighter.player.getQuest(QUEST);
        return quest.complete ? 'complete' : quest.progress;
    };
    const carries = (key: string) => fighter.player.inventory.amount(gameId(key));
    const back = async () => {
        fighter.player.teleport(new Position(BY_THE_COFFIN.x, BY_THE_COFFIN.y, 0));
        fighter.heal();
        await time.advance(3);
    };
    /** Opens the coffin, once it stands shut for them, and waits `ticks`. */
    const opensTheCoffin = async (ticks: number) => {
        for (let tick = 0; tick < 70; tick += 5) {
            const shut = (await fighter.channel.look(6)).entities.some(seen => isCoffin(seen) && seen.id === 2614);
            if (shut) {
                break;
            }
            await time.advance(5);
        }
        await fighter.clicks('Open', isCoffin);
        await time.advance(ticks);
    };
    const isFought = async (): Promise<Npc> => {
        for (let tick = 0; tick < 30; tick++) {
            const [count] = counts();
            if (count && fighter.stands().foes.includes('rs:count_draynor')) {
                return count;
            }
            await time.advance(1);
        }
        throw new Error('The Count never came for the player.');
    };
    const raises = async (): Promise<Npc> => {
        await opensTheCoffin(8);
        return isFought();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 611 });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 50 };
        scene.placePlayer({ at: BESIDE, skills, quests: { [QUEST]: TOLD_HOW_TO_KILL }, settings: { autoRetaliateEnabled: false } });
        scene.placeSecondPlayer({
            at: BY_THE_COFFIN,
            skills,
            quests: { [QUEST]: TOLD_HOW_TO_KILL },
            settings: { autoRetaliateEnabled: false },
            equipment: { main_hand: RUNE_SCIMITAR },
            inventory: [gameId('rs:stake'), gameId('rs:hammer'), gameId('rs:garlic'), ...teleportRunes()],
        });
        const begun = await scene.begin();
        ({ time, player: bystander } = begun);
        fighter = new Fighter(scene, time, begun.second!);
        await time.advance(2);
        expect(counts()).toEqual([]);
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

    it('is gone when they teleport away as he rises', async () => {
        await opensTheCoffin(1);
        for (let tick = 0; tick < 12 && counts().length === 0; tick++) {
            await time.advance(1);
        }
        expect(counts().map(count => count.key)).toEqual(['rs:count_draynor:3154']);
        await fighter.teleports();
        const at = fighter.stands();
        expect(Math.abs(at.x - VARROCK.x) + Math.abs(at.y - VARROCK.y)).toBeLessThan(8);
        await time.advance(8);
        expect(counts()).toEqual([]);
        expect(fighter.stands()).toMatchObject(STANDS_FREE);
        expect(stage()).toBe(TOLD_HOW_TO_KILL);
    }, 180_000);

    it('is gone when they teleport out of the fight, and rises for them again', async () => {
        await back();
        await raises();
        await fighter.teleports();
        expect(counts()).toEqual([]);
        await back();
        await raises();
    }, 180_000);

    it('is gone with a player who is taken out of the world, who comes back beside the coffin and raises him again', async () => {
        await fighter.isTakenOut();
        await time.advance(2);
        expect(counts()).toEqual([]);
        await fighter.comesBack();
        expect(fighter.stands()).toMatchObject({ ...STANDS_FREE, level: 0 });
        expect(fighter.stands().y).toBeGreaterThan(9700);
        expect([stage(), carries('rs:stake')]).toEqual([TOLD_HOW_TO_KILL, 1]);
        await raises();
    }, 240_000);

    it('fights on with a player whose window is shut, and goes when they go', async () => {
        if (counts().length === 0) {
            await back();
            await raises();
        }
        await fighter.isStruckAt();
        await fighter.shutsTheWindow();
        await time.advance(3);
        expect(fighter.online).not.toBeNull();
        expect(counts()).toHaveLength(1);
        for (let tick = 0; tick < 110 && fighter.online; tick++) {
            fighter.heal();
            await time.advance(1);
        }
        expect(fighter.online).toBeNull();
        await time.advance(2);
        expect(counts()).toEqual([]);
        await fighter.comesBack();
        expect(fighter.stands()).toMatchObject(STANDS_FREE);
        expect([stage(), carries('rs:stake')]).toEqual([TOLD_HOW_TO_KILL, 1]);
    }, 300_000);

    it('leaves nobody behind when they log in again at once', async () => {
        await back();
        await raises();
        await fighter.isStruckAt();
        await fighter.shutsTheWindow();
        await fighter.comesBack();
        await time.advance(3);
        // Theirs still, or gone: never one that nobody sees, or that nobody can fight
        expect(counts().map(count => count.key)).toEqual(fighter.stands().foes);
        expect(fighter.stands()).toMatchObject({ shared: true, held: false });
        expect([stage(), carries('rs:stake')]).toEqual([TOLD_HOW_TO_KILL, 1]);
        if (counts().length === 0) {
            await raises();
        }
    }, 240_000);

    it('is seen by nobody else, who raises one of their own', async () => {
        if (counts().length === 0) {
            await back();
            await raises();
        }
        await bystander.click((await bystander.look(6)).entities.find(isCoffin)!.ref, 'Open');
        for (let tick = 0; tick < 30 && counts().length < 2; tick++) {
            fighter.heal();
            await time.advance(1);
        }
        await time.advance(3);
        const seenBy = async (channel: PlayerChannel) =>
            (await channel.look(12)).entities.filter(seen => seen.type === 'npc' && seen.name === 'Count Draynor').map(seen => seen.index);
        const [theirs, others] = [await seenBy(fighter.channel), await seenBy(bystander)];
        expect([theirs.length, others.length]).toEqual([1, 1]);
        expect(theirs).not.toEqual(others);
        one().teleport(new Position(BESIDE.x + 100, 3400, 0));
        await time.advance(3);
        expect(counts()).toHaveLength(1);
    }, 180_000);

    it('is gone when he has killed them, who comes back in Lumbridge with the quest where it was', async () => {
        await fighter.dies();
        expect(counts()).toEqual([]);
        expect(fighter.stands()).toMatchObject({ ...LUMBRIDGE, ...STANDS_FREE });
        expect(stage()).toBe(TOLD_HOW_TO_KILL);
    }, 120_000);

    it('takes no stake for nothing when they are taken out of the world as it is driven in', async () => {
        await back();
        for (const key of ['rs:stake', 'rs:hammer']) {
            if (carries(key) === 0) {
                fighter.player.giveItem(key);
            }
        }
        const count = await raises();
        dealDamage(count, { damage: 500, source: fighter.player });
        for (let tick = 0; tick < 6 && carries('rs:stake') === 1; tick++) {
            await time.advance(1);
        }
        expect(carries('rs:stake')).toBe(0);
        await fighter.isTakenOut();
        await time.advance(5);
        await fighter.comesBack();
        expect(counts()).toEqual([]);
        // The quest is theirs, or the stake is
        expect({ done: stage() === 'complete', stakes: carries('rs:stake') }).toEqual({ done: true, stakes: 0 });
    }, 240_000);
});
