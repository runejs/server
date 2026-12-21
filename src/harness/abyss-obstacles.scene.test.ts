import { findItem } from '@engine/config/config-handler';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Skill, type SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Abyss's outer ring (OSRS wiki: Abyss): an obstacle is got past level + 1 times in a hundred, for 25 experience in
 * its skill, onto the inner ring; the rock takes a pickaxe, the tendrils an axe, the boil a tinderbox; the passage is
 * free and the blockage never opens. The 435's object 7142 is each of them in turn as the layout (varbit 625) goes from
 * 0 to 6, and the varbit's values from 12 show it giving way. Nothing hurts a player while they are getting past. What the game says and how the player moves at the eyes and
 * the gap have no source, so nothing is said.
 */
const id = (key: string): number => findItem(key)!.gameId;
const BEFORE_THE_OBSTACLE = new Position(3042, 4810, 0);
const INNER = { x: 3040, y: 4817 };
const LAYOUT = 625;
/** The rune pickaxe's swing, the rune axe's and the tinderbox's. */
const TOOL_ANIMATIONS = [624, 867, 733];
const layoutIn = (varp: number): number => (varp >> 18) & 0xfff;

describe('the Abyss, outer ring', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => ({ x: self().position.x, y: self().position.y });

    beforeAll(async () => {
        scene = await Scene.create({ seed: 61 });
        scene.placePlayer({
            at: { x: BEFORE_THE_OBSTACLE.x, y: BEFORE_THE_OBSTACLE.y },
            skills: { mining: 99, woodcutting: 99, firemaking: 99, thieving: 99, agility: 99, hitpoints: 99, defence: 99 },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const face = async (layout: number, name: string, carried: string[] = []) => {
        self().inventory.clear();
        carried.forEach(key => self().inventory.add({ itemId: id(key), amount: 1 }));
        // The Abyss's creatures are about: the player is kept standing
        self().skills.setLevel('hitpoints', 99);
        self().teleport(BEFORE_THE_OBSTACLE);
        setVarbit(self(), LAYOUT, layout);
        await time.advance(2);
        const obstacle = (await player.look(4)).entities.find(e => e.ref.startsWith('object:7142@'))!;
        expect(obstacle.name).toBe(name);
        return obstacle;
    };
    /** Clicks, and gives what the client was told and the layouts it was shown, until the player is through or 8 ticks pass. */
    const attempt = async (ref: string, option: string) => {
        await player.click(ref, option);
        const seen: Observation[] = [];
        const layouts: number[] = [];
        for (let tick = 0; tick < 8 && at().y !== INNER.y; tick++) {
            seen.push(...(await time.advance(1)).observations);
            layouts.push(layoutIn((await player.varp(491)).value));
        }
        return { seen, layouts };
    };
    const chat = (seen: Observation[]) => seen.filter(o => o.type === 'message.ReceiveChatboxMessage');
    const animations = (seen: Observation[]) => seen.filter(o => o.type === 'self.animation').map(o => o.id);

    it.each([
        [1, 'Rock', 'Mine', ['rs:rune_pickaxe'], Skill.MINING, 624, 12],
        [2, 'Tendrils', 'Chop', ['rs:rune_axe'], Skill.WOODCUTTING, 867, 14],
        [3, 'Boil', 'Burn-down', ['rs:tinderbox'], Skill.FIREMAKING, 733, 16],
        [4, 'Eyes', 'Distract', [], Skill.THIEVING, null, 18],
        [5, 'Gap', 'Squeeze-through', [], Skill.AGILITY, null, null],
    ] as const)('layout %i: the %s lets a player at 99 through for 25 experience', async (layout, name, option, carried, skill, animation, givesWay) => {
        const obstacle = await face(layout, name, [...carried]);
        const before = self().skills.get(skill).exp;
        const { seen, layouts } = await attempt(obstacle.ref, option);
        expect(at()).toEqual(INNER);
        expect(self().skills.get(skill).exp - before).toBeCloseTo(25, 5);
        if (animation !== null) {
            expect(animations(seen)).toContain(animation);
        }
        if (givesWay !== null) {
            expect(layouts).toContain(givesWay);
        }
        // Past it, the ring is as it was
        await time.advance(1);
        expect(layoutIn((await player.varp(491)).value)).toBe(layout);
        expect(chat(seen)).toEqual([]);
    });

    it.each([
        [1, 'Rock', 'Mine'],
        [2, 'Tendrils', 'Chop'],
        [3, 'Boil', 'Burn-down'],
    ] as const)('layout %i: the %s stands against a player without the tool', async (layout, name, option) => {
        const obstacle = await face(layout, name);
        const { seen } = await attempt(obstacle.ref, option);
        expect(at().y).toBeLessThan(4813);
        TOOL_ANIMATIONS.forEach(animation => expect(animations(seen)).not.toContain(animation));
    });

    it('lets a player through the passage at once, and offers nothing at the blockage', async () => {
        const passage = await face(6, 'Passage');
        await attempt(passage.ref, 'Go-through');
        expect(at()).toEqual(INNER);
        expect((await face(0, 'Blockage')).options).toEqual([]);
    });

    it('takes a player past unhurt, with creatures striking at them', async () => {
        const rock = await face(1, 'Rock', ['rs:rune_pickaxe']);
        self().skills.setLevel('defence', 1);
        for (const [x, y] of [[3041, 4809], [3043, 4809], [3042, 4809], [3041, 4810], [3043, 4810]]) {
            const leech = await activeWorld.spawnNpc('rs:abyssal_leech', new Position(x, y, 0), 'NORTH', 0, null, { respawn: false });
            turnOn(leech as Npc, self());
        }
        // They do strike: the player is hurt while standing there
        await time.advance(6);
        expect(self().skills.getLevel('hitpoints')).toBeLessThan(99);
        await player.click(rock.ref, 'Mine');
        let before: number | null = null;
        for (let tick = 0; tick < 12 && at().y !== INNER.y; tick++) {
            const { observations } = await time.advance(1);
            if (before === null && animations(observations).includes(624)) {
                before = self().skills.getLevel('hitpoints');
            }
        }
        expect(at()).toEqual(INNER);
        expect(self().skills.getLevel('hitpoints')).toBe(before);
        self().skills.setLevel('defence', 99);
    });

    it('holds a player who fails, with no experience', async () => {
        self().skills.setLevel('thieving' as SkillName, 1);
        const eyes = await face(4, 'Eyes');
        const before = self().skills.get(Skill.THIEVING).exp;
        await attempt(eyes.ref, 'Distract');
        expect(at().y).toBeLessThan(4813);
        expect(self().skills.get(Skill.THIEVING).exp).toBe(before);
        expect(layoutIn((await player.varp(491)).value)).toBe(4);
    });
});
