import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { onFoot } from './util/on-foot';
import { standBeside } from './util/stand-beside';

/**
 * The Ectofuntus against the list of what must be seen there (research/SHOULD-BE-SO-2006.md, section 4), made without a look at our code
 * from Jagex's knowledge base (1710, archived 2 November 2006; 2612), a player's film of 25 June 2006 (UK6rFZ_TLrc) and tip.it's
 * agility guide. The numbers are the list's. Rows 11 and 12 want the ectophial, which
 * comes with Ghosts Ahoy and is not built; for row 14 the player is marked as having done it.
 */
describe('what must be so at the Ectofuntus', () => {
    const LOADER = 11162;
    const GRINDER = 11163;
    const BIN = 11164;
    const TRAPDOOR = 5267;
    const OPEN_TRAPDOOR = 5268;
    const STAIRS_DOWN = 5263;
    const WALL_DOWN = 9308;
    const BARRIER = 5259;
    const POOL = 17119;
    const ECTOFUNTUS = 5282;
    const FOUNTAIN: [number, number] = [3658, 3518];
    const AT_THE_FOUNTAIN: [number, number, number] = [3659, 3516, 0];
    const AT_THE_GRINDER: [number, number, number] = [3659, 3524, 1];
    const AT_THE_POOL: [number, number, number] = [3683, 9888, 0];
    const BY_THE_TRAPDOOR: [number, number, number] = [3654, 3519, 0];
    const WORSHIPPED = 'You put some ectoplasm and bonemeal into the Ectofuntus, and worship it.';
    const SLIME = 'rs:bucket_of_slime';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let feet: ReturnType<typeof onFoot>;
    let seen: Observation[] = [];
    let ticks = 0;

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => self().inventory.amount(gameId(key));
    const said = (): string[] => seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    const prayer = (): number => self().skills.prayer.exp;
    const carry = async (...keys: string[]): Promise<void> => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(gameId(key)));
        await player.openTab(3);
        await time.advance(1);
    };
    const stand = async ([x, y, level]: [number, number, number]): Promise<void> => {
        self().teleport(new Position(x, y, level));
        await time.advance(3);
        seen = [];
    };
    const useOn = async (key: string, id: number, [x, y]: [number, number]): Promise<void> => {
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, 'Use');
        await time.advance(1);
        const { ref } = (await player.look(16)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y)!;
        const row = (await player.menuFor(ref)).menu.find(({ option }) => option.startsWith('Use'))!;
        await player.click(ref, row.option);
        await time.advance(6);
    };
    /** Bones to bonemeal, by the machine's three parts. */
    const grind = async (bones: string): Promise<void> => {
        await useOn(bones, LOADER, [3660, 3525]);
        await feet.use(GRINDER, [3659, 3525], 'Wind');
        await useOn('rs:pot', BIN, [3658, 3525]);
    };
    const worship = () => feet.use(ECTOFUNTUS, FOUNTAIN, 'Worship');
    /** The experience one click on the bones in the pack gives. */
    const bury = async (bones: string): Promise<number> => {
        await carry(bones);
        const before = prayer();
        await player.click('item:0', 'Bury');
        await time.advance(4);
        expect(held(bones)).toBe(0);
        return prayer() - before;
    };
    const ghost = (key: string, level: number) =>
        activeWorld.npcList.find(
            npc =>
                npc?.exists &&
                npc.key === key &&
                npc.position.level === level &&
                npc.position.withinInteractionDistance(self().position, 40),
        )!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1710 });
        scene.placePlayer({ at: { x: 3659, y: 3512 }, skills: { agility: 99, prayer: 99 }, settings: { autoRetaliateEnabled: false } });
        await scene.spawnNpc('rs:ghost_disciple', { x: 3662, y: 3516 });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (count?: number) => {
            const passed = await advance(count);
            ticks += count ?? 1;
            seen.push(...passed.observations);
            return passed;
        };
        feet = onFoot(scene, player, time);
        // To understand ghosts by
        self().equipment.set(equipmentIndex('neck'), { itemId: gameId('rs:ghostspeak_amulet'), amount: 1 });
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('1 to 3: bones in the hopper, the handle, and a pot on the bin, which is needed', async () => {
        await stand(AT_THE_GRINDER);
        await carry('rs:bones_big');
        seen = [];
        await useOn('rs:bones_big', LOADER, [3660, 3525]);
        expect(said()).toEqual(["You put some big bones in the grinder's hopper."]);
        seen = [];
        await feet.use(GRINDER, [3659, 3525], 'Wind');
        expect(said()).toEqual(['You wind the grinder handle.', 'Some crushed big bones pour into the bin.']);

        await feet.use(BIN, [3658, 3525], 'Empty');
        expect(self().inventory.items.filter(Boolean)).toEqual([]);
        self().giveItem(gameId('rs:pot'));
        seen = [];
        await useOn('rs:pot', BIN, [3658, 3525]);
        expect(said()).toEqual(['You fill a pot with crushed big bones.']);
        expect(held('rs:pot')).toBe(0);
    }, 300_000);

    it('4, 5 and 15: the trapdoor, the pool at the very bottom, and a wall that is quicker than the stairs', async () => {
        const down = async (byTheWall: boolean): Promise<number> => {
            await stand(BY_THE_TRAPDOOR);
            if (!(await feet.sees(OPEN_TRAPDOOR, [3653, 3519]))) {
                await feet.use(TRAPDOOR, [3653, 3519], 'Open');
                expect(said()).toContain('The trapdoor opens...');
            }
            seen = [];
            await feet.use(OPEN_TRAPDOOR, [3653, 3519], 'Climb-down');
            expect(said()).toContain('You climb down through the trapdoor...');
            expect(feet.where()[2]).toBe(3);
            const began = ticks;
            if (byTheWall) {
                await feet.use(WALL_DOWN, [3670, 9888], 'Jump-down');
            } else {
                await feet.walk([3692, 9887]);
                await feet.use(STAIRS_DOWN, [3689, 9887], 'Climb-down');
                await feet.walk([3671, 9886]);
            }
            expect(feet.where()[2]).toBe(2);
            return ticks - began;
        };
        const byStairs = await down(false);
        expect(await down(true)).toBeLessThan(byStairs);
        await feet.walk([3671, 9886]);
        await feet.use(STAIRS_DOWN, [3672, 9887], 'Climb-down');
        await feet.walk([3687, 9887]);
        await feet.use(STAIRS_DOWN, [3684, 9887], 'Climb-down');
        expect(feet.where()).toEqual(AT_THE_POOL);
        await carry('rs:bucket');
        seen = [];
        await useOn('rs:bucket', POOL, [3682, 9888]);
        expect(said()).toEqual(['You fill the bucket with ectoplasm.']);
        expect(held(SLIME)).toBe(1);
    }, 600_000);

    it('6 to 9: worshipped with both, which are used up; four times what burying gives, by the bones; and again with each pair carried', async () => {
        const kinds = ['rs:bones', 'rs:bones_big', 'rs:bones_babydragon', 'rs:bones_dragon'];
        await stand(AT_THE_FOUNTAIN);
        const buried: number[] = [];
        for (const bones of kinds) {
            buried.push(await bury(bones));
        }
        expect(new Set(buried).size).toBe(kinds.length);

        await stand(AT_THE_GRINDER);
        await carry(...kinds, ...kinds.map(() => 'rs:pot'), ...kinds.map(() => SLIME));
        for (const bones of kinds) {
            await grind(bones);
        }
        expect([held('rs:pot'), ...kinds.map(held)]).toEqual([0, 0, 0, 0, 0]);

        await stand(AT_THE_FOUNTAIN);
        const given: number[] = [];
        for (const left of [3, 2, 1, 0]) {
            const before = prayer();
            seen = [];
            await worship();
            expect(said()).toEqual([WORSHIPPED]);
            expect([held(SLIME), held('rs:pot'), held('rs:bucket')]).toEqual([left, 4 - left, 4 - left]);
            given.push(prayer() - before);
        }
        expect(given).toEqual(buried.map(experience => 4 * experience));
        // And with nothing left there is nothing more
        const before = prayer();
        await worship();
        await talkThrough(player, time, [], 20);
        expect(prayer()).toBe(before);
    }, 600_000);

    it('10: no more than twelve before a disciple has paid, and on again then', async () => {
        const paid = async (): Promise<number> => {
            const before = held('rs:ecto_token');
            const disciple = ghost('rs:ghost_disciple', 0);
            await standBeside(scene, time, disciple);
            await clickInView(player, time, `npc:${disciple.worldIndex}`, 'Talk-To');
            await talkThrough(player, time, [], 60);
            await stand(AT_THE_FOUNTAIN);
            return held('rs:ecto_token') - before;
        };
        await stand(AT_THE_FOUNTAIN);
        await carry();
        await paid();

        await carry(...Array(13).fill('rs:bonemeal'), ...Array(13).fill(SLIME));
        for (let worships = 0; worships < 12; worships++) {
            await worship();
        }
        expect(held(SLIME)).toBe(1);
        const before = prayer();
        await worship();
        await talkThrough(player, time, [], 20);
        expect([held(SLIME), prayer()]).toEqual([1, before]);

        expect(await paid()).toBeGreaterThan(0);
        await worship();
        expect(said()).toContain(WORSHIPPED);
        expect(held(SLIME)).toBe(0);
    }, 600_000);

    it("13: the town's gate takes two ecto-tokens", async () => {
        await carry();
        self().giveItem({ itemId: gameId('rs:ecto_token'), amount: 5 });
        await stand([3659, 3511, 0]);
        await feet.use(BARRIER, [3659, 3508], 'Pay-toll(2-Ecto)');
        await talkThrough(player, time, [], 20);
        expect(held('rs:ecto_token')).toBe(3);
        expect(feet.where()[1]).toBeLessThan(3508);
    }, 200_000);

    it('14: and waves through one who has done Ghosts Ahoy, in the words of the film', async () => {
        const quest = self().getQuest('rs:ghosts_ahoy');
        quest.complete = true;
        quest.progress = 'complete';
        await stand([3659, 3511, 0]);
        await feet.use(BARRIER, [3659, 3508], 'Pass');
        expect(await talkThrough(player, time, [], 20)).toContain(
            'All visitors to Port Phasmatys must pay a toll charge of 2 Ectotokens. However, you have done the ghosts of our town a service that surpasses all value, so you may pass without charge.',
        );
        await time.advance(6);
        expect(held('rs:ecto_token')).toBe(3);
        expect(feet.where()[1]).toBeLessThan(3508);
    }, 200_000);
});
