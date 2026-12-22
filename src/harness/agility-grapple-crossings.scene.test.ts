import { equipmentIndex } from '@engine/config/item-config';
import { gameId as id } from '@engine/config/item-keys';
import { tabIndex } from '@engine/interface/interface-state';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { shortcutUser } from './util/use-shortcut';

/**
 * The grapples over water and up Catherby's cliff, held to OSRS's recordings of them (r230 #347, #357, #358; r227
 * #1858): each shot, step, glide, sound and message by its tick after the first shot, the ropes up and down again
 * fourteen ticks on, and no XP.
 */

type Tile = [number, number];

interface Recorded {
    name: string;
    object: number;
    at: Tile;
    from: Tile;
    /** Ticks from reaching the stand tile to the first shot. */
    stand: Tile;
    aim: number;
    /** Tile by tick, for the ticks the player moved. */
    moves: [number, Tile][];
    animations: [number, number][];
    sounds: [number, number][];
    messages: [number, string][];
    /** A roped tree or rock, and the ticks it is there: the first, and the first it is gone again. */
    roped: { id: number; at: Tile; up: number; down: number }[];
    /** What stands there bare again afterwards, near where the crossing ends. */
    bare: string[];
}

const RAFT = 'You successfully grapple the raft and tie the rope to a tree.';
const ISLAND = 'You successfully grapple the tree on the island.';

const CROSSINGS: Recorded[] = [
    {
        name: 'east over the River Lum by the raft',
        object: 17068,
        at: [3252, 3179],
        from: [3246, 3182],
        stand: [3246, 3179],
        aim: 2,
        moves: [
            [3, [3247, 3179]],
            [4, [3252, 3180]],
            [5, [3253, 3180]],
            [6, [3253, 3179]],
            [14, [3258, 3179]],
            [15, [3259, 3179]],
        ],
        animations: [
            [0, 4230],
            [4, 4466],
            [10, 4230],
            [14, 4467],
        ],
        sounds: [
            [0, 2928],
            [4, 2929],
            [10, 2928],
            [14, 2929],
        ],
        messages: [
            [3, RAFT],
            [13, 'You successfully grapple the tree on the opposite bank.'],
        ],
        roped: [
            { id: 17040, at: [3244, 3179], up: 3, down: 17 },
            { id: 17034, at: [3249, 3179], up: 3, down: 17 },
            { id: 17038, at: [3260, 3178], up: 13, down: 27 },
        ],
        bare: ['17036@3260,3178'],
    },
    {
        name: 'west over the River Lum by the raft',
        object: 17068,
        at: [3252, 3179],
        from: [3259, 3177],
        stand: [3259, 3179],
        aim: 6,
        moves: [
            [3, [3258, 3179]],
            [5, [3253, 3179]],
            [6, [3253, 3180]],
            [7, [3252, 3180]],
            [12, [3248, 3179]],
            [13, [3247, 3179]],
            [14, [3246, 3179]],
        ],
        animations: [
            [0, 4230],
            [5, 4467],
            [9, 4230],
            [12, 4466],
        ],
        sounds: [
            [0, 2928],
            [5, 2929],
            [9, 2928],
            [12, 2929],
        ],
        messages: [
            [3, RAFT],
            [12, 'You successfully grapple the tree.'],
        ],
        roped: [
            { id: 17037, at: [3260, 3178], up: 3, down: 17 },
            { id: 17041, at: [3244, 3179], up: 12, down: 26 },
        ],
        bare: ['17039@3244,3179'],
    },
    {
        name: "off the water obelisk's island",
        object: 17062,
        at: [2841, 3434],
        from: [2841, 3423],
        stand: [2841, 3425],
        aim: 6,
        moves: [
            [7, [2841, 3432]],
            [8, [2841, 3433]],
        ],
        animations: [
            [0, 4230],
            [7, 4468],
        ],
        sounds: [
            [0, 2928],
            [7, 2929],
        ],
        messages: [],
        roped: [
            { id: 17063, at: [2841, 3434], up: 3, down: 17 },
            { id: 17065, at: [2841, 3426], up: 3, down: 17 },
        ],
        bare: ['17062@2841,3434', '17064@2841,3426'],
    },
    {
        name: "up Catherby's cliff",
        object: 17042,
        at: [2869, 3429],
        from: [2864, 3429],
        stand: [2866, 3429],
        aim: 3,
        moves: [
            [5, [2867, 3429]],
            [7, [2868, 3429]],
            [9, [2869, 3430]],
        ],
        animations: [[0, 4460]],
        sounds: [
            [0, 2928],
            [3, 2454],
        ],
        messages: [],
        roped: [
            { id: 17043, at: [2869, 3429], up: 3, down: 17 },
            { id: 17067, at: [2868, 3429], up: 3, down: 17 },
        ],
        bare: ['17042@2869,3429'],
    },
    {
        name: 'south across the volcano',
        object: 17074,
        at: [2873, 3134],
        from: [2876, 3143],
        stand: [2874, 3142],
        aim: 1,
        moves: [
            [3, [2874, 3136]],
            [4, [2875, 3136]],
            [5, [2875, 3135]],
            [10, [2875, 3134]],
            [11, [2875, 3133]],
            [12, [2874, 3133]],
            [20, [2874, 3127]],
        ],
        animations: [
            [0, 4230],
            [3, 4464],
            [17, 4230],
            [20, 4465],
        ],
        sounds: [
            [0, 2928],
            [3, 2929],
            [17, 2928],
            [20, 2929],
        ],
        messages: [
            [3, ISLAND],
            [20, 'You successfully grapple the tree on the opposite shore.'],
        ],
        roped: [
            { id: 17057, at: [2874, 3144], up: 3, down: 17 },
            { id: 17076, at: [2873, 3134], up: 3, down: 17 },
            { id: 17061, at: [2873, 3125], up: 20, down: 34 },
            { id: 17075, at: [2873, 3134], up: 20, down: 34 },
        ],
        bare: ['17074@2873,3134', '17059@2873,3125'],
    },
    {
        name: 'north across the volcano',
        object: 17074,
        at: [2873, 3134],
        from: [2873, 3127],
        stand: [2874, 3127],
        aim: 1,
        moves: [
            [3, [2874, 3133]],
            [4, [2875, 3133]],
            [5, [2875, 3134]],
            [6, [2875, 3135]],
            [11, [2875, 3136]],
            [12, [2874, 3136]],
            [18, [2874, 3142]],
        ],
        animations: [
            [0, 4230],
            [3, 4465],
            [15, 4230],
            [18, 4464],
        ],
        sounds: [
            [0, 2928],
            [3, 2929],
            [15, 2928],
            [18, 2929],
        ],
        messages: [
            [3, ISLAND],
            [18, ISLAND],
        ],
        roped: [
            { id: 17060, at: [2873, 3125], up: 3, down: 17 },
            { id: 17058, at: [2874, 3144], up: 18, down: 32 },
        ],
        bare: ['17074@2873,3134', '17056@2874,3144'],
    },
];

describe('the crossbow grapple crossings', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let user: ReturnType<typeof shortcutUser>;
    let random: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const equip = () => {
        self().equipment.set(equipmentIndex('main_hand'), { itemId: id('rs:crossbow'), amount: 1 });
        self().equipment.set(equipmentIndex('quiver'), { itemId: id('rs:mith_grapple:9419'), amount: 1 });
    };
    const said = (observations: Observation[]) =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 70 });
        scene.placePlayer({ at: { x: 3246, y: 3182 }, skills: { agility: 60, ranged: 60, strength: 60 } });
        ({ player, time } = await scene.begin());
        user = shortcutUser(scene, player, time);
        await time.advance(2);
    }, 180_000);

    beforeEach(() => {
        equip();
        // The grapple holds, but where a test says otherwise
        random = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    });

    afterEach(() => random.mockRestore());

    afterAll(async () => {
        await scene.destroy();
    });

    it.each(CROSSINGS)(
        'crosses $name as recorded',
        async crossing => {
            await user.put(crossing.from);
            const xp = self().skills.agility.exp;
            // Clicked at the end of this: every tick from the click on is below
            await user.use(crossing.object, crossing.at, 'Grapple');

            const setTab = jest.spyOn(self(), 'setSidebarWidget');
            const ticks: { observations: Observation[]; up: boolean[] }[] = [];
            for (let i = 0; i < 48; i++) {
                // The world's ropes go out to the client on the tick after they are set: as they stood before this one
                const up = crossing.roped.map(
                    r => !!scene.world.findObjectAtLocation(self(), r.id, new Position(r.at[0], r.at[1], 0)).object,
                );
                const { observations } = await time.advance(1);
                ticks.push({ observations, up });
            }
            const inventory = setTab.mock.calls.filter(([tab]) => tab === tabIndex.inventory).map(([, widget]) => widget !== null);
            const kept = setTab.mock.calls.filter(([tab]) =>
                [tabIndex.friends, tabIndex.ignores, tabIndex.logout, tabIndex.music].includes(tab),
            );
            setTab.mockRestore();
            // The side tabs away, then back, and those the recordings keep left alone
            expect([inventory, kept]).toEqual([[false, true], []]);
            const all = (type: string, field: string) =>
                ticks.flatMap(({ observations }, i) =>
                    observations.filter(o => o.type === type).map(o => [i, o[field]] as [number, unknown]),
                );
            const first = all('self.animation', 'id').find(([, seq]) => seq === crossing.animations[0][1])![0];
            const since = <T>(events: [number, T][]) => events.map(([i, what]) => [i - first, what]);

            const moved = all('self.moved', 'to').map(
                ([i, to]) => [i, [(to as { x: number }).x, (to as { y: number }).y]] as [number, Tile],
            );
            const reached = moved.findIndex(([, to]) => `${to}` === `${crossing.stand}`);
            expect(first - moved[reached][0]).toBe(crossing.aim);
            expect(since(moved.slice(reached + 1))).toEqual(crossing.moves);
            expect(since(all('self.animation', 'id').filter(([, seq]) => Number(seq) > 0))).toEqual(crossing.animations);
            expect(since(all('message.PlaySound', 'soundId'))).toEqual(crossing.sounds);
            const messages = all('message.ReceiveChatboxMessage', 'message').filter(
                ([, text]) => !String(text).includes('new music track'),
            );
            expect(since(messages)).toEqual(crossing.messages);
            const roped = crossing.roped.map((r, n) => {
                const up = ticks.findIndex(t => t.up[n]);
                return { ...r, up: up - first, down: ticks.findIndex((t, i) => i > up && !t.up[n]) - first };
            });
            expect(roped).toEqual(crossing.roped);
            // The client has the bare trees and rocks back, those in view from where the crossing ends
            const inView = (await player.look(12)).entities.filter(e => e.type === 'object').map(e => `${e.id}@${e.at.x},${e.at.y}`);
            expect(crossing.bare.filter(tree => !inView.includes(tree))).toEqual([]);
            expect(self().skills.agility.exp).toBe(xp);
        },
        60_000,
    );

    it('breaks the grapple now and then as it is untied', async () => {
        random.mockReturnValue(0);
        await user.put([2866, 3429]);
        await user.use(17042, [2869, 3429], 'Grapple');
        const { observations } = await time.advance(16);
        expect(said(observations)).toContain('After untying the rope, you find that your grapple is broken and useless.');
        expect(self().getEquippedItem('quiver')).toBeNull();
        await time.advance(8);
    });

    it.each([
        ['the raft from too far along the bank', 17068, [3252, 3179], [3245, 3182], "I can't do that from here, get closer."],
        ["the obelisk's tree from its own shore", 17062, [2841, 3434], [2841, 3433], "I can't do that from here."],
        ["Catherby's rocks from the top", 17042, [2869, 3429], [2869, 3430], "You can't do that from here."],
    ] as [string, number, Tile, Tile, string][])('refuses %s', async (_, object, at, from, refusal) => {
        await user.put(from);
        await user.use(object, at, 'Grapple');
        const { observations } = await time.advance(4);
        expect(said(observations)).toContain(refusal);
        expect(user.where()).toBe(`${from[0]},${from[1]},0`);
    });

    it('needs the levels of each', async () => {
        await user.put([2874, 3142]);
        // Well short of 42: a lowered level creeps back up while the camera turns
        self().skills.setLevel('ranged', 30);
        await user.use(17074, [2873, 3134], 'Grapple');
        await time.advance(6);
        expect(user.where()).toBe('2874,3142,0');
        self().skills.setLevel('ranged', 60);
    });
});
