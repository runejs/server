import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { onFoot } from './util/on-foot';

/**
 * The Ectofuntus played through on foot by somebody who has done no quest: turned away from Port Phasmatys, up to the bone
 * grinder, down the three flights to the pool of ectoplasm and up again, the worship and its refusals, the disciples' pay, and
 * the toll paid with it.
 */
describe('the Ectofuntus', () => {
    const TRAPDOOR = 5267;
    const OPEN_TRAPDOOR = 5268;
    const BARRIER = 5259;
    const LOADER = 11162;
    const GRINDER = 11163;
    const BIN = 11164;
    const DOWN = 5263;
    const UP = 5262;
    const FOUNTAIN: [number, number] = [3658, 3518];
    const INVENTORY_TAB = 3;
    const BIG_BONES_XP = 60;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let feet: ReturnType<typeof onFoot>;
    let seen: Observation[] = [];

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(gameId(key));
    const said = () => seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const heard = () => seen.filter(o => o.type === 'message.PlaySound').map(o => Number(o.soundId));
    const moved = () => seen.filter(o => o.type === 'self.animation').map(o => Number(o.id));
    const boxes = async (): Promise<string> => talkThrough(player, time, [], 20);

    /** Uses an item of the pack on an object, as a player does. */
    const useOn = async (key: string, id: number, [x, y]: [number, number], wait = 6) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, 'Use');
        const object = (await player.look(16)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y);
        if (!object) {
            throw new Error(`no ${id} at ${x},${y} from ${feet.where()}`);
        }
        await time.advance(1);
        const row = (await player.menuFor(object.ref)).menu.find(each => each.option.startsWith('Use'));
        if (!row) {
            throw new Error(`${key} cannot be used on ${id} from ${feet.where()}`);
        }
        await player.click(object.ref, row.option);
        await time.advance(wait);
    };
    const talkTo = async (key: string, level: number, choices: string[] = []): Promise<string> => {
        const npc = activeWorld.npcList.find(
            (each): each is Npc => !!each && each.exists && each.key === key && each.position.level === level,
        )!;
        // Up to them first: the machine hides the one upstairs from the stairs, and the fountain the one below
        npc.haltRandomMovement();
        const { x, y } = npc.position;
        const beside = [
            [0, -1],
            [-1, 0],
            [1, 0],
            [0, 1],
        ].map(([dx, dy]) => new Position(x + dx, y + dy, level));
        const free = beside.find(tile => npc.pathfinding.canMoveTo(npc.position, tile))!;
        await feet.walk([free.x, free.y]);
        await clickInView(player, time, `npc:${npc.worldIndex}`, 'Talk-to');
        return talkThrough(player, time, choices, 120);
    };
    const wear = (key: string | null) =>
        self().equipment.set(equipmentIndex('neck'), key === null ? null : { itemId: gameId(key), amount: 1 });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 5282 });
        scene.placePlayer({
            at: { x: 3659, y: 3512 },
            skills: { agility: 10 },
            settings: { autoRetaliateEnabled: false },
            inventory: [
                gameId('rs:bones_big'),
                gameId('rs:bones_dragon'),
                gameId('rs:pot'),
                gameId('rs:pot'),
                gameId('rs:bucket'),
                gameId('rs:bucket'),
            ],
        });
        await scene.spawnNpc('rs:ghost_disciple', { x: 3662, y: 3516 });
        await scene.spawnNpc('rs:ghost_disciple', { x: 3657, y: 3524, level: 1 });
        await scene.spawnNpc('rs:ghost_guard', { x: 3661, y: 3509 });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            seen.push(...result.observations);
            return result;
        };
        feet = onFoot(scene, player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    beforeEach(() => {
        seen = [];
    });

    it('is outside the barrier, which lets nobody by without the toll', async () => {
        await feet.use(BARRIER, [3659, 3508], 'Pass');
        expect(await boxes()).toContain('you may not pass the barriers of Port Phasmatys.');
        wear('rs:ghostspeak_amulet');
        await feet.use(BARRIER, [3659, 3508], 'Pay-toll(2-Ecto)');
        const asked = await talkThrough(player, time, ['Where can I get Ectotokens?'], 60);
        expect(asked).toContain('All visitors to Port Phasmatys must pay a toll charge of 2 Ectotokens.');
        expect(asked).toContain('You need to go to the Temple and earn some.');
        expect(self().position.y).toBeGreaterThan(3508);
    }, 180_000);

    it('grinds bones upstairs, a click a part, whose disciple tells how', async () => {
        await feet.walk([3666, 3517]);
        await feet.use(5280, [3666, 3518], 'Climb-up');
        expect(feet.where()).toEqual([3666, 3522, 1]);
        expect(await talkTo('rs:ghost_disciple', 1)).toContain(`Put bones of any type into the machine's hopper`);

        await feet.walk([3660, 3524]);
        seen = [];
        await useOn('rs:bones_big', LOADER, [3660, 3525]);
        expect(said()).toEqual([`You put some big bones in the grinder's hopper.`]);
        expect([held('rs:bones_big'), moved().includes(1649), heard().includes(1133)]).toEqual([0, true, true]);

        seen = [];
        await feet.use(BIN, [3658, 3525], 'Empty');
        await feet.use(GRINDER, [3659, 3525], 'Wind');
        await feet.use(GRINDER, [3659, 3525], 'Status');
        await useOn('rs:bones_dragon', LOADER, [3660, 3525]);
        expect(held('rs:bones_dragon')).toBe(1);
        await feet.use(BIN, [3658, 3525], 'Empty');
        await feet.use(BIN, [3658, 3525], 'Empty');
        expect(said()).toEqual([
            'You need to wind the handle to grind the big bones.',
            'You wind the grinder handle.',
            'Some crushed big bones pour into the bin.',
            'There are some crushed big bones in the bin.',
            `You need to empty the grinder's bin before you put more bones in it.`,
            'You fill a pot with crushed big bones.',
            'The grinder is already empty.',
        ]);
        expect([held('rs:bonemeal:4257'), held('rs:pot')]).toEqual([1, 1]);
    }, 400_000);

    it(`keeps Necrovarus' tomb shut`, async () => {
        await feet.walk([3655, 3515]);
        await clickInView(player, time, 'object:5244@3656,3514', 'Open');
        expect(await boxes()).toContain('None may enter.');
        expect(feet.where()[2]).toBe(1);
        await feet.walk([3666, 3522]);
        await feet.use(5281, [3666, 3520], 'Climb-down');
        expect(feet.where()).toEqual([3666, 3517, 0]);
    }, 200_000);

    it('asks for ectoplasm too', async () => {
        await feet.use(5282, FOUNTAIN, 'Worship');
        expect(await boxes()).toContain('You need a bucket of ectoplasm to put into the Ectofuntus.');
    }, 120_000);

    it('has its pool three flights down, past a wall only the agile jump', async () => {
        await feet.walk([3654, 3519]);
        await feet.use(TRAPDOOR, [3653, 3519], 'Open');
        expect(said()).toContain('The trapdoor opens...');
        expect([moved().includes(536), heard().includes(91)]).toEqual([true, true]);
        await feet.use(OPEN_TRAPDOOR, [3653, 3519], 'Climb-down');
        expect(feet.where()).toEqual([3669, 9888, 3]);
        await feet.use(9308, [3670, 9888], 'Jump-down');
        expect(said()).toContain('You need an agility level of at least 58 to climb down this wall.');

        const flights: { from: [number, number]; at: [number, number]; to: [number, number, number] }[] = [
            { from: [3692, 9887], at: [3689, 9887], to: [3688, 9888, 2] },
            { from: [3671, 9886], at: [3672, 9887], to: [3675, 9888, 1] },
            { from: [3687, 9887], at: [3684, 9887], to: [3683, 9888, 0] },
        ];
        for (const { from, at, to } of flights) {
            await feet.walk(from);
            await feet.use(DOWN, at, 'Climb-down');
            expect(feet.where()).toEqual(to);
        }
    }, 400_000);

    it('fills one bucket a use, from its edge', async () => {
        for (const left of [1, 0]) {
            seen = [];
            await useOn('rs:bucket', 17119, [3682, 9888], 4);
            expect(said()).toEqual(['You fill the bucket with ectoplasm.']);
            expect([held('rs:bucket'), held('rs:bucket_of_slime')]).toEqual([left, 2 - left]);
            expect([moved().includes(4471), heard().includes(1132)]).toEqual([true, true]);
        }
        expect(feet.where()).toEqual([3683, 9888, 0]);
    }, 120_000);

    it('is climbed out of the same way', async () => {
        const flights: { from: [number, number]; at: [number, number]; to: [number, number, number] }[] = [
            { from: [3683, 9888], at: [3684, 9887], to: [3687, 9887, 1] },
            { from: [3675, 9888], at: [3672, 9887], to: [3671, 9886, 2] },
        ];
        for (const { from, at, to } of flights) {
            await feet.walk(from);
            await feet.use(UP, at, 'Climb-up');
            expect(feet.where()).toEqual(to);
        }
        await feet.use(9307, [3670, 9888], 'Jump-up');
        expect(said()).toContain('You need an agility level of at least 58 to climb up this wall.');
        // As a potion or a pie may have them
        self().skills.setLevel('agility', 58);
        await feet.use(9307, [3670, 9888], 'Jump-up');
        expect(feet.where()).toEqual([3670, 9888, 3]);
        expect([moved().includes(2585), heard().includes(2468)]).toEqual([true, true]);
        await feet.use(5264, [3668, 9888], 'Climb-up');
        expect(feet.where()).toEqual([3654, 3519, 0]);
    }, 400_000);

    it(`gives four times the bones' Prayer XP, and power the disciples pay for`, async () => {
        const before = self().skills.prayer.exp;
        await feet.use(5282, FOUNTAIN, 'Worship');
        expect(self().skills.prayer.exp - before).toBe(BIG_BONES_XP);
        expect(said()).toContain('You put some ectoplasm and bonemeal into the Ectofuntus, and worship it.');
        expect([moved().includes(1651), heard().includes(2671)]).toEqual([true, true]);
        expect([held('rs:bucket'), held('rs:pot'), held('rs:bucket_of_slime')]).toEqual([1, 2, 1]);
        await feet.use(5282, FOUNTAIN, 'Worship');
        expect(await boxes()).toContain('You need a pot of crushed bones to put into the Ectofuntus.');

        wear(null);
        expect(await talkTo('rs:ghost_disciple', 0)).toContain('Woooo wooo wooooo woooo');
        wear('rs:ghostspeak_amulet');
        expect(await talkTo('rs:ghost_disciple', 0)).toContain(`Certainly, mortal. Here's 5 ectotokens.`);
        expect(held('rs:ecto_token')).toBe(5);
        const told = await talkTo('rs:ghost_disciple', 0, ['What is the Ectofuntus for?', 'Thanks for your time.']);
        expect(told).toContain('For every unit of power produced we will give you five Ectotokens.');
    }, 400_000);

    it('takes no thirteenth worship before they are paid', async () => {
        self().inventory.clear();
        for (let sets = 0; sets < 13; sets++) {
            self().giveItem(gameId('rs:bonemeal'));
            self().giveItem(gameId('rs:bucket_of_slime'));
        }
        await time.advance(1);
        for (let worships = 0; worships < 12; worships++) {
            await feet.use(5282, FOUNTAIN, 'Worship');
        }
        expect([held('rs:bonemeal'), held('rs:bucket_of_slime')]).toEqual([1, 1]);
        await feet.use(5282, FOUNTAIN, 'Worship');
        expect(await boxes()).toContain(`There isn't room to put any more in.`);
        expect(held('rs:bonemeal')).toBe(1);
        expect(await talkTo('rs:ghost_disciple', 0)).toContain(`Certainly, mortal. Here's 60 ectotokens.`);

        seen = [];
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:bonemeal'))}`, 'Empty');
        await time.advance(2);
        expect(said()).toEqual(['You empty the pot of crushed bones.']);
        expect([held('rs:bonemeal'), heard()]).toEqual([0, [2584]]);
    }, 600_000);

    it('pays the way into Port Phasmatys, and the way out is free', async () => {
        await feet.walk([3659, 3511]);
        seen = [];
        await feet.use(BARRIER, [3659, 3508], 'Pay-toll(2-Ecto)');
        expect(said()).toContain('You pay the 2 ectoken toll to enter Port Phasmatys.');
        expect([held('rs:ecto_token'), feet.where()[1]]).toEqual([58, 3507]);
        await feet.use(BARRIER, [3659, 3508], 'Pass');
        expect([held('rs:ecto_token'), feet.where()[1]]).toEqual([58, 3509]);
        await feet.use(BARRIER, [3659, 3508], 'Pass');
        await talkThrough(player, time, [`I would like to enter Port Phasmatys - here's 2 Ectotokens.`], 60);
        await time.advance(6);
        expect([held('rs:ecto_token'), feet.where()[1]]).toEqual([56, 3507]);
    }, 400_000);
});
