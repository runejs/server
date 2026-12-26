import { gameId } from '@engine/config/item-keys';
import { Skill, skillDetails } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { unlockAt } from '@plugins/skills/level-up-dialogue.plugin';
import { TREES } from '@plugins/skills/woodcutting/woodcutting.constants';
import * as fishing from '../../data/config/fishing.json';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { fishAtNearest } from './util/fish-at';

const CONTINUE = /^Click here to continue$/i;
const AT = { x: 3222, y: 3218 };
/** Rimmington's shore. */
const SHORE = { x: 2988, y: 3176 };
const NET_SPOT = 325;

/**
 * Gathering, with a level gained at the first thing got. The skill's level is one at which every try succeeds, so that each turn can be
 * counted by what is held.
 */
const GATHERINGS = [
    {
        name: 'chopping',
        skill: Skill.WOODCUTTING,
        // From 61 on a rune axe never misses an oak: 258 in 256
        level: 62,
        tool: 'rs:rune_axe',
        got: ['rs:oak_logs'],
        turn: 4,
        begins: /^You swing your axe/,
        tells: /^You get some oak logs\.$/,
    },
    {
        name: 'mining essence',
        skill: Skill.MINING,
        level: 58,
        tool: 'rs:rune_pickaxe',
        got: ['rs:rune_essence', 'rs:pure_essence'],
        turn: 3,
        begins: /^You swing your pick/,
        tells: null,
    },
    {
        name: 'net fishing',
        skill: Skill.FISHING,
        level: 27,
        tool: 'rs:small_fishing_net',
        got: ['rs:raw_shrimp', 'rs:raw_anchovies'],
        turn: 6,
        begins: /^You cast out your net/,
        tells: /^You catch some (shrimps|anchovies)\.$/,
    },
];

/**
 * A level gained while gathering, as Lost City 377 has it: the axe, the pick or the net waits under the level's box and goes on when it is
 * read, a full turn later, with no new "You swing your axe at the tree.".
 */
describe('a level gained while gathering', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    /** Goes on for so many ticks, and gives the lines told meanwhile. */
    const linesOver = async (ticks: number, eachTick?: () => void): Promise<string[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks; tick++) {
            seen.push(...(await time.advance(1)).observations);
            eachTick?.();
        }
        return seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    };
    const boxLines = async () => {
        const { widgets } = await player.interfaces();
        return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].filter(({ visible, text }) => visible && text);
    };
    const put = async (x: number, y: number): Promise<void> => {
        self().teleport(new Position(x, y, 0));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const { position } = (await player.look(0)).self;
            if (position.x === x && position.y === y) {
                break;
            }
        }
        await time.advance(2);
    };
    const clickObject = async (id: number, option: string): Promise<void> => {
        const { ref } = (await player.look(12)).entities.find(entity => entity.type === 'object' && entity.id === id)!;
        await clickInView(player, time, ref, option);
    };
    const oak = TREES.find(({ name }) => name === 'Oak')!;
    const OAK = [...oak.objects.keys()][0];
    const ESSENCE = 2491;
    const begin = async (skill: Skill): Promise<void> => {
        if (skill === Skill.FISHING) {
            await put(SHORE.x, SHORE.y);
            await fishAtNearest({ self, player, time, put }, NET_SPOT, 'Net');
            return;
        }
        await put(AT.x, AT.y);
        await (skill === Skill.MINING ? clickObject(ESSENCE, 'Mine') : clickObject(OAK, 'Chop down'));
    };

    const held = (keys: string[]): number => {
        const ids = keys.map(gameId);
        return self().inventory.items.filter(item => item && ids.includes(item.itemId)).length;
    };
    /** Gathers until the first thing got has given this level, and its box stands. */
    const reach = async ({ skill, level, tool, got }: (typeof GATHERINGS)[number]): Promise<void> => {
        const { skills, inventory, interfaceState } = self();
        interfaceState.closeAllSlots();
        inventory.clear();
        self().giveItem(gameId(tool));
        skills.setLevel(skill, level - 1);
        skills.setExp(skill, skills.getExpForLevel(level) - 1);
        await begin(skill);
        const told = `level is now ${level}.`;
        for (let tick = 0; tick < 30 && !(await boxLines()).some(({ text }) => text!.includes(told)); tick++) {
            await time.advance(1);
        }
        expect((await boxLines()).map(({ text }) => text).join(' ')).toContain(told);
        expect(held(got)).toBe(1);
    };

    beforeAll(async () => {
        // It stands, to be chopped for as long as the scene looks
        jest.replaceProperty(oak, 'fallChance', 0);
        // Nor does a shrimp get away
        jest.replaceProperty(fishing.fish['rs:raw_shrimp'], 'low', 256);
        jest.replaceProperty(fishing.fish['rs:raw_shrimp'], 'high', 256);
        scene = await Scene.create({ seed: 178, leaveOutNpcSpawns: [] });
        scene.spawnObject({ id: OAK, at: { x: AT.x, y: AT.y + 2 } });
        scene.spawnObject({ id: ESSENCE, at: { x: AT.x + 3, y: AT.y - 1 } });
        scene.placePlayer({ at: AT });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);
    afterAll(async () => {
        jest.restoreAllMocks();
        await scene.destroy();
    });

    it.each(GATHERINGS)('has $name wait under the box, and go on a full turn after it is read', async gathering => {
        const { skill, level, got, turn, begins, tells } = gathering;
        // No second box, of what the level opens
        expect([skillDetails[skill].name, unlockAt(skill, level)]).toEqual([skillDetails[skill].name, undefined]);
        await reach(gathering);

        const under = await linesOver(2 * turn);
        expect([held(got), under]).toEqual([1, []]);

        await player.click((await boxLines()).find(({ text }) => CONTINUE.test(text!))!.ref);
        const counts: number[] = [];
        const lines = await linesOver(3 * turn + 1, () => counts.push(held(got)));
        // The click is played in the first of these ticks, or the one after it
        const second = counts.indexOf(2);
        expect([turn - 1, turn]).toContain(second);
        expect(counts.indexOf(3) - second).toBe(turn);
        expect(lines.filter(line => begins.test(line))).toEqual([]);
        if (tells) {
            expect(lines.filter(line => tells.test(line))).toHaveLength(counts.at(-1)! - 1);
        }
    });

    it.each(GATHERINGS)('ends $name by a step, the box open', async gathering => {
        await reach(gathering);
        const { x, y } = self().position;
        const map = await player.map(2);
        const isOpen = ([toX, toY]: number[]): boolean => {
            const row = map.lines.find(line => line.trim().startsWith(`${toY} `))!.trimStart();
            return row.slice(`${toY} `.length)[toX - (map.self.x - map.radius)] === '.';
        };
        const [toX, toY] = [
            [x - 1, y],
            [x + 1, y],
            [x, y - 1],
            [x, y + 1],
        ].find(isOpen)!;
        await player.walkTo(toX, toY);
        await linesOver(3 * gathering.turn);
        expect(held(gathering.got)).toBe(1);
        expect(await boxLines()).toEqual([]);
    });
});
