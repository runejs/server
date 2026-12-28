import { findItem } from '@engine/config/config-handler';
import { setVarbit } from '@engine/util/varbits';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Skill, type SkillName } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { queueHit } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The Abyss's outer ring (OSRS wiki: Abyss): an obstacle is got past level + 1 times in a hundred, for 25 experience in
 * its skill, onto the inner ring; the rock takes a pickaxe, the tendrils an axe, the boil a tinderbox; the passage is
 * free and the blockage never opens. The 435's object 7142 is each of them in turn as the layout (varbit 625) goes from
 * 0 to 6, and the varbit's values from 12 show it giving way. Nothing hurts a player while they are getting past. The gap is as OSRS recording 1636 has it,
 * tick by tick; the other obstacles' lines are the ones the operator allowed (operator-rulings.md, RC-19).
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
    /** Where the client shows the player: a tick behind the server for what follows a wait of whole ticks, as its lines are. */
    const shownAt = async () => {
        const { x, y } = (await player.look(0)).self.position;
        return { x, y };
    };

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
    /** Clicks, and gives what the client was told and the layouts it was shown, until the player is through or 24 ticks pass. */
    const attempt = async (ref: string, option: string) => {
        await player.click(ref, option);
        const seen: Observation[] = [];
        const layouts: number[] = [];
        for (let tick = 0; tick < 24 && at().y !== INNER.y; tick++) {
            seen.push(...(await time.advance(1)).observations);
            layouts.push(layoutIn((await player.varp(491)).value));
        }
        // What was sent with the move is shown a tick later
        seen.push(...(await time.advance(1)).observations);
        return { seen, layouts };
    };
    const said = (seen: Observation[]) => seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const animations = (seen: Observation[]) => seen.filter(o => o.type === 'self.animation').map(o => o.id);

    it.each([
        [
            1,
            'Rock',
            'Mine',
            ['rs:rune_pickaxe'],
            Skill.MINING,
            624,
            12,
            ['You attempt to mine your way through...', '...and manage to break through the rock.'],
        ],
        [2, 'Tendrils', 'Chop', ['rs:rune_axe'], Skill.WOODCUTTING, 867, 14, ['You attempt to chop your way through...']],
        [3, 'Boil', 'Burn-down', ['rs:tinderbox'], Skill.FIREMAKING, 733, 16, ['...and manage to burn it down and get past.']],
        [
            4,
            'Eyes',
            'Distract',
            [],
            Skill.THIEVING,
            null,
            18,
            ['You use your thieving skills to misdirect the eyes...', "...and sneak past while they're not looking."],
        ],
    ] as const)(
        'layout %i: the %s lets a player at 99 through for 25 experience',
        async (layout, name, option, carried, skill, animation, givesWay, lines) => {
            const obstacle = await face(layout, name, [...carried]);
            const before = self().skills.get(skill).exp;
            const { seen, layouts } = await attempt(obstacle.ref, option);
            expect(at()).toEqual(INNER);
            expect(self().skills.get(skill).exp - before).toBeCloseTo(25, 5);
            if (animation !== null) {
                expect(animations(seen)).toContain(animation);
            }
            expect(layouts).toContain(givesWay);
            // Past it, the ring is as it was
            await time.advance(1);
            expect(layoutIn((await player.varp(491)).value)).toBe(layout);
            expect(said(seen)).toEqual(lines);
        },
    );

    /** Mines at the rock, and gives each tick's lines, layout and place, from the tick of the first line. */
    const mineRock = async (level: number, pickaxe = 'rs:rune_pickaxe') => {
        const rock = await face(1, 'Rock', [pickaxe]);
        // A tile along from the middle of the rock's side
        self().teleport(new Position(BEFORE_THE_OBSTACLE.x - 1, BEFORE_THE_OBSTACLE.y, 0));
        self().skills.setLevel('mining', level);
        await time.advance(2);
        const before = self().skills.get(Skill.MINING).exp;
        await player.click(rock.ref, 'Mine');
        const ticks: { said: string[]; swings: boolean; layout: number; at: { x: number; y: number }; exp: number }[] = [];
        for (let tick = 0; tick < 24; tick++) {
            const { observations } = await time.advance(1);
            ticks.push({
                said: said(observations),
                swings: animations(observations).includes(624),
                layout: layoutIn((await player.varp(491)).value),
                at: await shownAt(),
                exp: self().skills.get(Skill.MINING).exp - before,
            });
        }
        self().skills.setLevel('mining', 99);
        const begins = ticks.findIndex(tick => tick.said.includes('You attempt to mine your way through...'));
        expect(begins).toBeGreaterThanOrEqual(0);
        return ticks.slice(begins);
    };

    it('breaks through the rock as filmed: 10 ticks of mining, two stages 2 apart, a step, the line 2 on, through 1 later', async () => {
        const ticks = await mineRock(99);
        const first = (test: (tick: (typeof ticks)[number]) => boolean) => ticks.findIndex(test);
        expect(first(tick => tick.layout === 12)).toBe(10);
        expect(first(tick => tick.layout === 13)).toBe(12);
        expect(first(tick => tick.said.includes('...and manage to break through the rock.'))).toBe(14);
        expect(first(tick => tick.at.y === INNER.y)).toBe(15);
        // Mining on until it gives way, where they clicked; then in the middle of its side
        expect(ticks.slice(4, 10).some(tick => tick.swings)).toBe(true);
        expect(ticks[11].at).toEqual({ x: BEFORE_THE_OBSTACLE.x - 1, y: BEFORE_THE_OBSTACLE.y });
        expect(ticks[14].at).toEqual({ x: BEFORE_THE_OBSTACLE.x, y: BEFORE_THE_OBSTACLE.y });
        expect([ticks[13].exp, ticks[15].exp]).toEqual([0, 25]);
    });

    it.each([
        [2, 'Tendrils', 'Chop', 'rs:rune_axe', 15, null],
        [3, 'Boil', 'Burn-down', 'rs:tinderbox', 17, '...and manage to burn it down and get past.'],
        [4, 'Eyes', 'Distract', 'rs:tinderbox', 19, "...and sneak past while they're not looking."],
    ] as const)('layout %i: the %s have the player step to the middle first', async (layout, name, option, carried, second, line) => {
        const obstacle = await face(layout, name, [carried]);
        self().teleport(new Position(BEFORE_THE_OBSTACLE.x - 1, BEFORE_THE_OBSTACLE.y, 0));
        await time.advance(2);
        await player.click(obstacle.ref, option);
        const ticks: { said: string[]; layout: number; at: { x: number; y: number } }[] = [];
        for (let tick = 0; tick < 14; tick++) {
            const { observations } = await time.advance(1);
            ticks.push({ said: said(observations), layout: layoutIn((await player.varp(491)).value), at: await shownAt() });
        }
        const givesWay = ticks.findIndex(tick => tick.layout === second);
        const through = ticks.findIndex(tick => tick.at.y === INNER.y);
        expect(ticks[givesWay - 1].at.x).toBe(BEFORE_THE_OBSTACLE.x - 1);
        expect(ticks[through - 1].at).toEqual({ x: BEFORE_THE_OBSTACLE.x, y: BEFORE_THE_OBSTACLE.y });
        // Two ticks after the step the eyes let the player in, and the other two a tick later
        expect(through - givesWay).toBe(name === 'Eyes' ? 2 : 3);
        if (line) {
            // The boil's line is said beside it, the eyes' inside
            expect(ticks.findIndex(tick => tick.said.includes(line))).toBe(name === 'Eyes' ? through : through - 1);
        }
    });

    it('tells a player who fails at the rock so 10 ticks on, and leaves it standing', async () => {
        for (let tries = 0; tries < 4; tries++) {
            const ticks = await mineRock(1, 'rs:bronze_pickaxe');
            const fails = ticks.findIndex(tick => tick.said.includes('...but fail to break-up the rock.'));
            if (fails !== -1) {
                expect(fails).toBe(10);
                expect(ticks.every(tick => tick.layout === 1 && tick.exp === 0)).toBe(true);
                return;
            }
        }
        throw new Error('Never failed at level 1');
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

    it('squeezes a player through the gap as recorded: the line, a kneel at 4, through at 8, the experience at 9', async () => {
        const gap = await face(5, 'Gap');
        const before = self().skills.get(Skill.AGILITY).exp;
        await player.click(gap.ref, 'Squeeze-through');
        const ticks: { said: string[]; animations: unknown[]; sounds: Observation[]; y: number; exp: number }[] = [];
        for (let tick = 0; tick < 16; tick++) {
            const { observations } = await time.advance(1);
            ticks.push({
                said: said(observations),
                animations: animations(observations),
                sounds: observations.filter(o => o.type === 'message.PlaySound'),
                y: at().y,
                exp: self().skills.get(Skill.AGILITY).exp - before,
            });
        }
        const begins = ticks.findIndex(tick => tick.said.includes('You attempt to squeeze through the narrow gap...'));
        expect(begins).toBeGreaterThanOrEqual(0);
        expect(ticks[begins + 4].animations).toContain(1331);
        expect(ticks[begins + 7].y).not.toBe(INNER.y);
        const through = ticks[begins + 8];
        expect(through.said).toContain('...and you manage to crawl through.');
        expect(through.y).toBe(INNER.y);
        expect(through.animations).toContain(844);
        expect(through.sounds).toContainEqual(expect.objectContaining({ soundId: 2709, volume: 4 }));
        expect(through.exp).toBe(0);
        expect(ticks[begins + 9].exp).toBeCloseTo(25, 5);
    });

    it('has a player who does not fit through the gap get up again four ticks after the kneel, where they stood', async () => {
        const gap = await face(5, 'Gap');
        const from = at();
        self().skills.setLevel('agility', 1);
        try {
            let failed = false;
            // Two in a hundred get through at that level
            for (let tries = 0; tries < 10 && !failed; tries++) {
                await player.click(gap.ref, 'Squeeze-through');
                const ticks: unknown[][] = [];
                for (let tick = 0; tick < 12; tick++) {
                    ticks.push(animations((await time.advance(1)).observations));
                }
                const kneels = ticks.findIndex(played => played.includes(1331));
                expect(kneels).toBeGreaterThanOrEqual(0);
                failed = ticks[kneels + 4].includes(1332);
                if (!failed) {
                    await face(5, 'Gap');
                    self().skills.setLevel('agility', 1);
                }
            }
            expect(failed).toBe(true);
            expect(at().y).toBeLessThan(INNER.y);
            expect(Math.abs(at().x - from.x)).toBeLessThanOrEqual(1);
        } finally {
            self().skills.setLevel('agility', 99);
        }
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
        for (const [x, y] of [
            [3041, 4809],
            [3043, 4809],
            [3042, 4809],
            [3041, 4810],
            [3043, 4810],
        ]) {
            const leech = await activeWorld.spawnNpc('rs:abyssal_leech', new Position(x, y, 0), 'NORTH', 0, null, { respawn: false });
            turnOn(leech as Npc, self());
        }
        // They do strike: the player is hurt while standing there
        await time.advance(6);
        expect(self().skills.getLevel('hitpoints')).toBeLessThan(99);
        await player.click(rock.ref, 'Mine');
        let before: number | null = null;
        for (let tick = 0; tick < 24 && at().y !== INNER.y; tick++) {
            const { observations } = await time.advance(1);
            if (before === null && animations(observations).includes(624)) {
                before = self().skills.getLevel('hitpoints');
            }
        }
        expect(at()).toEqual(INNER);
        // Unhurt, and no more: a point may heal by itself meanwhile
        expect(before).not.toBeNull();
        expect(self().skills.getLevel('hitpoints')).toBeGreaterThanOrEqual(before!);
        self().skills.setLevel('defence', 99);
    });

    it('lets a missile already in the air come to nothing at the gap, and one after it land', async () => {
        const guardian = (await activeWorld.spawnNpc('rs:abyssal_guardian', new Position(3042, 4806, 0), 'NORTH', 0, null, {
            respawn: false,
        })) as Npc;
        const missile = (delay: number) => queueHit(self(), { source: guardian, damage: 7, kind: 'hit', combatType: 'ranged', delay });
        const gap = await face(5, 'Gap');
        guardian.despawn();
        await player.click(gap.ref, 'Squeeze-through');
        // A hitpoint comes back by itself every hundred ticks
        const hundreds = () => Math.floor(self().tickQueue.currentTick / 100);
        let shot = false;
        let before = 0;
        let hundredsBefore = 0;
        for (let tick = 0; tick < 14 && at().y !== INNER.y; tick++) {
            const { observations } = await time.advance(1);
            if (!shot && said(observations).some(line => line.startsWith('You attempt to squeeze'))) {
                before = self().skills.getLevel('hitpoints');
                hundredsBefore = hundreds();
                missile(3);
                shot = true;
            }
        }
        expect(shot).toBe(true);
        expect(at()).toEqual(INNER);
        expect(self().skills.getLevel('hitpoints')).toBe(Math.min(99, before + hundreds() - hundredsBefore));
        await time.advance(6);
        const [standing, since] = [self().skills.getLevel('hitpoints'), hundreds()];
        missile(1);
        await time.advance(3);
        expect(self().skills.getLevel('hitpoints')).toBe(standing - 7 + hundreds() - since);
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
