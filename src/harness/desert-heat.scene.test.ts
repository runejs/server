import { type EquipmentSlot, equipmentIndices } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { heatInterval, inDesert } from '@plugins/world/desert-heat';
import * as heat from '../../data/config/desert-heat.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The heat of the desert south of the Shantay Pass: thirst's lines and its damage a tick after are recorded (OSRS cap101,
 * cap1757, cap1768, cap1858); the waterskins, the drying water and the end of it are Lost City 377's desert_heat.rs2.
 */
describe('the desert heat', () => {
    const OUT_IN_IT = new Position(3304, 3100, 0);
    const POLLNIVNEACH = new Position(3352, 2965, 0);
    const NORTH_OF_THE_PASS = new Position(3304, 3120, 0);
    const THIRST = "You start dying of thirst while you're in the desert.";
    const NO_SKIN = 'You should get a waterskin for any travelling in the desert.';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let said: { tick: number; line: string }[] = [];
    let spy: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const lines = () => said.map(({ line }) => line);
    const wear = (worn: Partial<Record<EquipmentSlot, number | string>>) => {
        self().equipment.clear();
        for (const [slot, item] of Object.entries(worn)) {
            self().equipment.set(equipmentIndices[slot as EquipmentSlot], {
                itemId: typeof item === 'number' ? item : gameId(item),
                amount: 1,
            });
        }
    };
    const carry = (...items: string[]) => {
        self().inventory.clear();
        items.forEach(item => self().giveItem(gameId(item)));
    };
    const go = async (to: Position) => {
        self().teleport(to);
        await time.advance(2);
        said = [];
    };
    /** The ticks until a line is said, up to `most`, or none. */
    const until = async (line: string, most: number) => {
        for (let tick = 1; tick <= most; tick++) {
            await time.advance(1);
            if (lines().includes(line)) {
                return tick;
            }
        }
        return undefined;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 98 });
        scene.placePlayer({ at: { x: OUT_IN_IT.x, y: OUT_IN_IT.y }, skills: { hitpoints: 99, defence: 99 } });
        ({ player, time } = await scene.begin());
        const { outgoingPackets } = self();
        const { chatboxMessage } = outgoingPackets;
        spy = jest.spyOn(outgoingPackets, 'chatboxMessage').mockImplementation(line => {
            said.push({ tick: scene.world.currentTick, line });
            chatboxMessage.call(outgoingPackets, line);
        });
    }, 180_000);

    afterAll(async () => {
        spy.mockRestore();
        await scene.destroy();
    });

    it('tells on a player who logs in out in it after 150 ticks, and hurts them a tick later', async () => {
        carry('rs:jug_of_water', 'rs:jug_of_water', 'rs:vial:water');
        said = [];
        expect(await until(THIRST, 155)).toBeGreaterThan(140);
        expect(lines()).toEqual([
            'The water in your jug evaporates in the desert heat.',
            'The water in your vial evaporates in the desert heat.',
            NO_SKIN,
            THIRST,
        ]);
        expect(self().skills.hitpoints.level).toBe(99);
        await time.advance(1);
        expect(self().skills.hitpoints.level).toBeLessThan(99);
        expect(self().skills.hitpoints.level).toBeGreaterThanOrEqual(89);
        expect(self().inventory.amount(gameId('rs:jug_of_water'))).toBe(1);
        expect(self().inventory.has(gameId('rs:jug'))).toBe(true);
        expect(self().inventory.has(gameId('rs:vial'))).toBe(true);
        said = [];
        expect(await until(THIRST, 160)).toBe(149);
    });

    it('drinks from the emptiest waterskin first, and says when they are all empty', async () => {
        carry('rs:waterskin_4', 'rs:waterskin_1');
        // A full suit of metal, for the shortest wait there is
        wear({
            head: 'rs:rune_full_helm',
            torso: 'rs:rune_platebody',
            legs: 'rs:rune_platelegs',
            off_hand: 'rs:rune_kiteshield',
            hands: 'rs:leather_gloves',
            feet: 'rs:rune_boots',
        });
        await go(NORTH_OF_THE_PASS);
        await go(OUT_IN_IT);
        self().skills.setLevel('hitpoints', 99);
        expect(await until('You take a drink of water.', 45)).toBeDefined();
        expect(self().inventory.has(gameId('rs:waterskin_0'))).toBe(true);
        expect(self().inventory.has(gameId('rs:waterskin_4'))).toBe(true);
        await time.advance(2);
        expect(self().skills.hitpoints.level).toBe(99);
        carry('rs:waterskin_0');
        said = [];
        expect(await until(THIRST, 45)).toBeDefined();
        expect(lines()).toEqual(['Perhaps you should fill up one of your empty waterskins.', THIRST]);
    });

    it('waits for a talk to be over, and comes in the first tick after the click on its last box', async () => {
        self().skills.setLevel('hitpoints', 99);
        await time.advance(2);
        said = [];
        const chat = new Conversation(player, time);
        void dialogue([self()], [text => 'A long story.', text => 'And its end.']);
        // As long again as the wait in metal
        await time.advance(80);
        expect(lines()).toEqual([]);
        expect(await chat.text()).toContain('A long story.');
        await chat.click('Click here to continue');
        expect(lines()).toEqual([]);
        await chat.answer('Click here to continue');
        // The click has only just come to the server, after the tick's turns
        expect([self().interfaceState.widgetOpen('chatbox'), lines()]).toEqual([false, []]);
        await time.advance(1);
        expect(lines()).toEqual(['Perhaps you should fill up one of your empty waterskins.', THIRST]);
        await time.advance(1);
        expect(self().skills.hitpoints.level).toBeLessThan(99);
    });

    it('leaves alone those in a town, and those who have left', async () => {
        carry();
        await go(POLLNIVNEACH);
        await time.advance(90);
        expect(lines()).toEqual([]);
        self().teleport(NORTH_OF_THE_PASS);
        await time.advance(90);
        expect(lines()).toEqual(['Desert effect is now over.']);
    });

    it('waits by what is worn: Lost City 377’s armour shortens it, desert clothes lengthen it, robes and vambraces do neither', () => {
        const interval = (worn: Partial<Record<EquipmentSlot, number | string>>) => {
            wear(worn);
            return heatInterval(self());
        };
        // Its lists by category, a few of each: metal, dragonhide, leather, wood and crystal
        const armour: [EquipmentSlot, number, number[]][] = [
            ['head', 10, [1137, 1147, 1149, 1163, 1167, 1169, 2581, 2627]],
            ['torso', 40, [1101, 1113, 1127, 1129, 1131, 1133, 1135, 2503, 3140, 2653]],
            ['legs', 30, [1067, 1079, 1093, 1095, 1097, 1099, 2497, 2671]],
            ['off_hand', 10, [1171, 1187, 1201, 1540, 2890, 3122, 4224]],
            ['hands', 10, [1059, 7462]],
            ['feet', 10, [4119, 4131]],
        ];
        const wrong = armour.flatMap(([slot, less, items]) => items.filter(item => interval({ [slot]: item }) !== 150 - less));
        expect(wrong).toEqual([]);
        expect(interval({})).toBe(150);
        expect(interval({ torso: 'rs:desert_shirt', legs: 'rs:desert_robe', feet: 'rs:desert_boots' })).toBe(200);
        expect(interval({ hands: 'rs:leather_vambraces' })).toBe(150);
        expect(interval({ hands: 'rs:black_d_hide_vamb' })).toBe(150);
        // Wizard's robe and hat, splitbark, Ahrim's top; a priest gown, a H.A.M. hood, a coloured robe top; a holy book
        for (const [slot, item] of [
            ['torso', 426],
            ['head', 4302],
            ['torso', 636],
            ['off_hand', 3840],
            ['torso', 577],
            ['head', 579],
            ['torso', 3387],
            ['torso', 4712],
        ] as const) {
            expect([item, interval({ [slot]: item })]).toEqual([item, 150]);
        }
        wear({});
    });

    it('is felt wherever a thirst is recorded, and not north of the pass', () => {
        const felt = ({ x, y }: { x: number; y: number }) => {
            const at = new Position(x, y, 0);
            return inDesert(at) && !heat.towns.some(town => areaContains(town, at));
        };
        const recorded = [
            // By Pollnivneach, Nardah (one tile west of its walls), the Bandit Camp, Sophanem and Uzer
            [3310, 2961],
            [3342, 3016],
            [3352, 2941],
            [3400, 2897],
            [3176, 2895],
            [3286, 2813],
            [3327, 2761],
            [3466, 3093],
            [3206, 3081],
            [3167, 2914],
            [3428, 2802],
            [3381, 2876],
        ].map(([x, y]) => ({ x, y }));
        expect(recorded.filter(at => !felt(at))).toEqual([]);
        expect(felt(NORTH_OF_THE_PASS)).toBe(false);
        // Before the gate, where its guard asks for the pass
        expect(felt({ x: 3304, y: 3117 })).toBe(false);
        expect(felt({ x: 3293, y: 3180 })).toBe(false);
    });
});
