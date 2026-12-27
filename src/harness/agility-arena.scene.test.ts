import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { currentPillar, movePillar } from '@plugins/skills/agility/brimhaven-arena.plugin';
import * as obstacles from '@plugins/skills/agility/obstacles';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { atFeet, fillPack } from './util/full-pack';
import { hearsOfTeleports } from './util/put-there';
import { SentToPlayer } from './util/sent';
import { trainedTo } from './util/trained-to';

const id = (key: string) => findItem(key)!.gameId;

/** The arena's arrow, moved here rather than waited for (the world loads this same module). */
const arena = () => ({ movePillar, currentPillar });

/**
 * Brimhaven's Agility Arena, its entrance and its tickets: Cap'n Izzy's fee, the ladder down, the overlay, tagging the
 * arrow's pillar twice in a row for a ticket, Jackie's exchange and the ladder back up.
 */
describe("Brimhaven's Agility Arena", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const where = () => `${self().position.x},${self().position.y},${self().position.level}`;
    const coins = () => self().inventory.amount(id('rs:coins'));
    const tickets = () => self().inventory.amount(id('rs:agility_arena_ticket'));
    const object = async (objectId: number, x: number, y: number) => {
        const found = (await player.look(15)).entities.find(e => e.type === 'object' && e.id === objectId && e.at.x === x && e.at.y === y);
        if (!found) {
            throw new Error(`no object ${objectId} at ${x},${y} in view from ${where()}`);
        }
        return found.ref;
    };
    const npc = async (name: string) => (await player.look(10)).entities.find(e => e.type === 'npc' && e.name === name)!.ref;
    /** Puts the player on a tile and waits for the client to draw them there (a new region takes it a while). */
    const put = async (x: number, y: number, level: number) => {
        self().teleport(new Position(x, y, level));
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            const seen = (await player.look(0)).self;
            if (seen.position.x === x && seen.position.y === y && seen.level === level) {
                break;
            }
        }
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 91 });
        scene.placePlayer({ at: { x: 2808, y: 3192 }, skills: { agility: 60 }, inventory: [{ itemId: id('rs:coins'), amount: 300 }] });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('keeps the ladder shut until the fee is paid, and takes 200 coins on Pay', async () => {
        await clickInView(player, time, await object(3617, 2809, 3194), 'Climb-Down');
        // Izzy's parrot first, by name, then Izzy (OSRS records both)
        const parrot = await chat.until("Clap 'em in irons!");
        expect(parrot).toContain('Parrot');
        await time.advance(1);
        await chat.click('Click here to continue');
        await chat.until('Ahoy there! Pay up first!');
        await time.advance(1);
        await chat.click('Click here to continue');
        expect(self().position.level).toBe(0);
        await clickInView(player, time, await npc("Cap'n Izzy No-Beard"), 'Pay');
        await chat.until("You give Cap'n Izzy the 200 coin entrance fee.");
        expect(coins()).toBe(100);
        await time.advance(1);
        await chat.click('Click here to continue');
    });

    it('lets a paying player down into the arena, with its overlay', async () => {
        await clickInView(player, time, await object(3617, 2809, 3194), 'Climb-Down');
        for (let tick = 0; tick < 8 && self().position.level !== 3; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe('2805,9590,3');
        await time.advance(1);
        expect((await player.look(0)).interfaces.walkable).toBe(5);
    });

    it('keeps a player who falls to the floor below in the arena: the overlay up and the fee still paid', async () => {
        // A fall drops the player three levels, onto the arena's lower floor (the obstacles' dropBelow)
        const PAID = 1 << 1;
        const paidBefore = ((self().savedMetadata.agilityArena as number) & PAID) !== 0;
        const { x, y } = self().position;
        self().teleport(new Position(x, y, 0));
        await time.advance(2);
        expect(paidBefore).toBe(true);
        expect(((self().savedMetadata.agilityArena as number) & PAID) !== 0).toBe(true);
        expect((await player.look(0)).interfaces.walkable).toBe(5);
        self().teleport(new Position(x, y, 3));
        await time.advance(2);
    });

    it("gives no ticket for the first pillar of a run, and one for the next, the arrow's", async () => {
        const [first, second] = [0, 1];
        arena().movePillar(first);
        const a = arena().currentPillar();
        await put(a.x + 1, a.y, 3);
        await clickInView(player, time, await object(3608, a.x, a.y), 'Tag');
        await chat.until('You get tickets by tagging more than one pillar in a row.');
        await time.advance(1);
        await chat.click('Click here to continue');
        expect(tickets()).toBe(0);

        arena().movePillar(second);
        const b = arena().currentPillar();
        await put(b.x + 1, b.y, 3);
        await clickInView(player, time, await object(3608, b.x, b.y), 'Tag');
        await chat.until('You have received an Agility Arena Ticket!');
        expect(tickets()).toBe(1);
        await time.advance(1);
        await chat.click('Click here to continue');
    });

    it('drops the ticket at the feet of a player with a full pack', async () => {
        const held = tickets();
        fillPack(self());
        arena().movePillar(0);
        const pillar = arena().currentPillar();
        await put(pillar.x + 1, pillar.y, 3);
        await clickInView(player, time, await object(3608, pillar.x, pillar.y), 'Tag');
        await chat.until('You have received an Agility Arena Ticket!');
        expect(tickets()).toBe(0);
        expect(atFeet(self(), 'rs:agility_arena_ticket')).toBe(1);
        await time.advance(1);
        await chat.click('Click here to continue');
        self().inventory.clear();
        self().giveItem({ itemId: id('rs:agility_arena_ticket'), amount: held });
    });

    it('climbs back up, the fee spent and the overlay gone', async () => {
        await put(2805, 9591, 3);
        await clickInView(player, time, await object(3618, 2805, 9590), 'Climb-up');
        for (let tick = 0; tick < 8 && self().position.level !== 0; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe('2808,3193,0');
        await time.advance(1);
        expect((await player.look(0)).interfaces.walkable).toBeNull();
        expect(((self().savedMetadata.agilityArena as number) & 2) === 0).toBe(true);
    });

    it("exchanges a ticket at Jackie's for 240 Agility experience", async () => {
        await clickInView(player, time, await npc('Pirate Jackie the Fruit'), 'Trade');
        for (let tick = 0; tick < 6 && (await player.look(0)).interfaces.screen !== 6; tick++) {
            await time.advance(1);
        }
        const before = self().skills.agility.exp;
        const button = ((await player.interfaces()).widgets.screen ?? []).find(widget => widget.text === 'Experience (1)')!;
        await player.click(button.ref);
        await time.advance(2);
        expect(self().skills.agility.exp - before).toBeCloseTo(240);
        expect(tickets()).toBe(0);
    });

    it('drops what is bought with tickets at the feet of a player with a full pack', async () => {
        self().interfaceState.closeAllSlots();
        fillPack(self(), { 'rs:agility_arena_ticket': 4 });
        await time.advance(1);
        await clickInView(player, time, await npc('Pirate Jackie the Fruit'), 'Trade');
        for (let tick = 0; tick < 6 && (await player.look(0)).interfaces.screen !== 6; tick++) {
            await time.advance(1);
        }
        // Toadflax, for three
        await player.click(`widget:${(6 << 16) | 89}`);
        await time.advance(2);
        expect(tickets()).toBe(1);
        expect(atFeet(self(), 'rs:toadflax')).toBe(1);
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
    });

    describe('the obstacles between the platforms', () => {
        const xp = () => self().skills.agility.exp;
        /** From `from`, uses the object at `tile` and waits for the player at `to`; the XP it paid. */
        const cross = async (
            from: [number, number, number],
            objectId: number,
            tile: [number, number],
            option: string,
            to: [number, number, number],
        ) => {
            await put(...from);
            const before = xp();
            await clickInView(player, time, await object(objectId, tile[0], tile[1]), option);
            for (let tick = 0; tick < 30 && where() !== to.join(','); tick++) {
                await time.advance(1);
            }
            expect([where(), objectId]).toEqual([to.join(','), objectId]);
            await time.advance(6);
            return xp() - before;
        };

        beforeAll(async () => {
            // Jackie's exchange is still open from before: close it, as a player would
            self().interfaceState.closeAllSlots();
            trainedTo(self(), 'agility', 99);
            await time.advance(2);
        });

        it('walks a balancing rope north', async () => {
            expect(await cross([2772, 9558, 3], 3551, [2772, 9559], 'Walk-on', [2772, 9566, 3])).toBeCloseTo(10);
        });

        it('climbs a low wall', async () => {
            expect(await cross([2783, 9561, 3], 3565, [2783, 9562], 'Climb-over', [2783, 9564, 3])).toBeCloseTo(8);
        });

        it('swings across monkey bars', async () => {
            expect(await cross([2772, 9569, 3], 3564, [2771, 9570], 'Swing-across', [2772, 9578, 3])).toBeCloseTo(14);
        });

        it('walks a log north', async () => {
            expect(await cross([2805, 9553, 3], 3553, [2805, 9554], 'Walk-on', [2805, 9560, 3])).toBeCloseTo(12);
        });

        it('edges along a ledge east', async () => {
            expect(await cross([2763, 9546, 3], 3559, [2764, 9546], 'Walk-across', [2770, 9546, 3])).toBeCloseTo(16);
        });

        it('jumps from pillar top to pillar top', async () => {
            // Seven jumps: onto the first pillar, and on to the platform beyond the last
            const heard = jest.spyOn(self(), 'playSound');
            expect(await cross([2761, 9548, 3], 3578, [2761, 9549], 'Jump-on', [2761, 9555, 3])).toBeCloseTo(18);
            expect(heard.mock.calls.map(([sound]) => sound)).toEqual(Array(7).fill(2462));
            heard.mockRestore();
        });

        it('swings on a rope', async () => {
            const flies = jest.spyOn(self(), 'exactMove');
            const moves = jest.spyOn(self(), 'playAnimation');
            const heard = jest.spyOn(self(), 'playSound');
            expect(await cross([2806, 9588, 3], 3566, [2806, 9585], 'Swing-on', [2806, 9582, 3])).toBeCloseTo(20);
            // To the cycle, as recorded there: the movement and its sound at 5, the flight from 30 to 55
            expect(moves).toHaveBeenCalledWith({ id: 751, delay: 5 });
            expect(heard.mock.calls.filter(([sound]) => sound === 2494)).toEqual([[2494, 1, 5]]);
            expect(flies.mock.calls.map(([, end, , , start]) => [start, end])).toEqual([[30, 55]]);
            [flies, moves, heard].forEach(spy => spy.mockRestore());
        });

        it('lets nobody under level 20 at the hand holds, and others across', async () => {
            trainedTo(self(), 'agility', 19);
            await put(2759, 9566, 3);
            const told = jest.spyOn(self(), 'sendMessage');
            await clickInView(player, time, await object(3583, 2759, 9566), 'Climb-across');
            await time.advance(4);
            expect(where()).toBe('2759,9566,3');
            expect(told.mock.calls.flat().join()).toContain('You need an agility of at least 20');
            told.mockRestore();
            trainedTo(self(), 'agility', 99);
            // From end to end as OSRS records it
            expect(await cross([2759, 9566, 3], 3583, [2759, 9566], 'Climb-across', [2759, 9559, 3])).toBeCloseTo(22);
        });

        it.each([
            ['the rope', [2806, 9588, 3], 3566, [2806, 9585], 'Swing-on', 1105],
            ['a hand hold', [2759, 9566, 3], 3583, [2759, 9566], 'Climb-across', 1119],
        ] as [string, [number, number, number], number, [number, number], string, number][])(
            'has whoever misses %s fall once, and lie there no longer',
            async (_what, from, objectId, tile, option, fall) => {
                await put(...from);
                const footing = jest.spyOn(obstacles, 'keepsFooting').mockReturnValue(false);
                await clickInView(player, time, await object(objectId, ...tile), option);
                const moved: { id: number; tick: number }[] = [];
                for (let tick = 0; tick < 20; tick++) {
                    const { observations } = await time.advance(1);
                    moved.push(
                        ...observations
                            .filter(({ type }) => type === 'self.animation')
                            .map(o => ({ id: Number(o.id), tick: Number(o.tick) })),
                    );
                }
                footing.mockRestore();
                self().skills.setLevel('hitpoints', 99);
                expect(self().position.level).toBe(0);
                // Either way round the wall, the fall is the piece after the hold's own
                const falls = moved.findIndex(({ id }) => id === fall || (fall === 1119 && id === 1123));
                expect(falls).toBeGreaterThanOrEqual(0);
                // Over as they are below: two ticks after it began where one is recorded (1723, t12659), Lost City's three here
                expect(moved[falls + 1].id).toBe(-1);
                expect(moved[falls + 1].tick - moved[falls].tick).toBeLessThanOrEqual(3);
            },
            60_000,
        );

        it('climbs a rope up from the floor below', async () => {
            expect(await cross([2760, 9558, 0], 3610, [2760, 9557], 'Climb', [2760, 9557, 3])).toBe(0);
        });
    });

    describe('the traps', () => {
        const xp = () => self().skills.agility.exp;
        /**
         * From `from`, walks onto `onto` and waits for the trap to put the player past it (`dodged`, paying `xp`) or back
         * (`hit`, costing hitpoints): even at 99 a trap is dodged by a roll, so either may happen.
         */
        const spring = async (
            from: [number, number],
            onto: [number, number],
            dodged: [number, number],
            hit: [number, number],
            xpForDodge: number,
        ) => {
            await put(from[0], from[1], 3);
            const before = xp();
            const hitpoints = self().skills.getLevel('hitpoints');
            const past = `${dodged[0]},${dodged[1]},3`;
            const back = `${hit[0]},${hit[1]},3`;
            await player.walkTo(...onto);
            // Until the trap has paid out or hurt: a hit can throw the player back onto the tile they came from
            for (let tick = 0; tick < 20 && xp() === before && self().skills.getLevel('hitpoints') === hitpoints; tick++) {
                await time.advance(1);
            }
            await time.advance(2);
            if (xp() > before) {
                expect([where(), xp() - before]).toEqual([past, expect.closeTo(xpForDodge, 1)]);
            } else {
                expect(where()).toBe(back);
                expect(self().skills.getLevel('hitpoints')).toBeLessThan(hitpoints);
            }
            self().skills.setLevel('hitpoints', 99);
            trainedTo(self(), 'agility', 99);
        };

        beforeAll(async () => {
            self().interfaceState.closeAllSlots();
            trainedTo(self(), 'agility', 99);
            self().skills.setLevel('hitpoints', 99);
            await time.advance(2);
        });

        it('dives over the floor spikes', async () => {
            await spring([2761, 9572], [2761, 9573], [2761, 9575], [2761, 9572], 24);
        });

        it('dives past a pressure pad before the roof comes down', async () => {
            await spring([2798, 9557], [2799, 9557], [2801, 9557], [2798, 9557], 26);
        });

        it('dives under the spinning saw blades', async () => {
            await spring([2780, 9557], [2779, 9557], [2776, 9557], [2780, 9557], 28);
        });

        it('ducks the poison darts', async () => {
            await spring([2779, 9568], [2778, 9568], [2776, 9568], [2779, 9568], 30);
        });

        it('has a timed blade up for four ticks of every seven, its slits gone from the floor meanwhile', async () => {
            await put(2783, 9548, 3);
            const sent = new SentToPlayer(self(), scene.world);
            await time.advance(24);
            const at = (y: number, type: number) => sent.locs.filter(loc => loc.x === 2783 && loc.y === y && loc.type === type);
            const ticks = (kind: string, y: number, type: number) => at(y, type).flatMap(loc => (loc.kind === kind ? [loc.tick] : []));
            const rises = ticks('set', 9551, 10);
            expect(rises.length).toBeGreaterThanOrEqual(3);
            for (const [n, rise] of rises.slice(1).entries()) {
                expect(rise - rises[n]).toBe(7);
                expect(ticks('remove', 9551, 10)).toContain(rises[n] + 4);
                for (const y of [9551, 9552]) {
                    expect(ticks('remove', y, 22)).toContain(rises[n]);
                    expect(ticks('set', y, 22)).toContain(rises[n] + 4);
                }
            }
        });

        it('is thrown aside by a timed blade rising under them', async () => {
            // Read before going there: the blade may rise while the client is still drawing the player on it
            const hitpoints = self().skills.getLevel('hitpoints');
            const sounds: number[] = [];
            const heard = (observations: Array<{ type: string }>) => {
                for (const o of observations) {
                    if (o.type === 'message.PlaySound') {
                        sounds.push((o as { soundId?: number }).soundId ?? -1);
                    }
                }
            };
            // Onto the blade's tile and listening from then on: the blade may rise before the client shows the player there
            self().teleport(new Position(2783, 9551, 3));
            heard((await time.advance(1)).observations);
            for (let tick = 0; tick < 14 && where() === '2783,9551,3'; tick++) {
                heard((await time.advance(1)).observations);
            }
            expect(where()).toBe('2783,9550,3');
            // The blade's hit is queued, and lands a few ticks on
            for (let tick = 0; tick < 6 && self().skills.getLevel('hitpoints') === hitpoints; tick++) {
                heard((await time.advance(1)).observations);
            }
            heard((await time.advance(1)).observations);
            expect(self().skills.getLevel('hitpoints')).toBeLessThan(hitpoints);
            // The blade's rise and sliced (OSRS), and a cry of pain for the hit (Lost City's ~damage_self)
            expect(sounds).toEqual(expect.arrayContaining([1386, 1393]));
            expect(sounds.some(id => [514, 515, 516, 506, 508].includes(id))).toBe(true);
            self().skills.setLevel('hitpoints', 99);
        });

        it('crosses a plank bridge, or falls through a broken plank', async () => {
            const { activeWorld } = await import('@engine/world');
            const broken = activeWorld.findObjectAtLocation(self(), 3576, new Position(2768, 9557, 3)).object !== null;
            await put(2770, 9557, 3);
            const plank = (await player.look(5)).entities.find(e => e.type === 'object' && e.at.x === 2769 && e.at.y === 9557)!;
            await clickInView(player, time, plank.ref, 'Walk-on');
            const landing = broken ? '2769,9557,0' : '2763,9557,3';
            for (let tick = 0; tick < 20 && where() !== landing; tick++) {
                await time.advance(1);
            }
            expect([where(), broken]).toEqual([landing, broken]);
        });

        it('hurts whoever falls through one three ticks after it breaks, a tick after the line, with a cry', async () => {
            const { activeWorld } = await import('@engine/world');
            const isBroken = (y: number) => activeWorld.findObjectAtLocation(self(), 3576, new Position(2768, y, 3)).object !== null;
            await put(2770, 9558, 3);
            // One of the outer planks always is
            const y = [9557, 9558, 9559].find(isBroken)!;
            await put(2770, y, 3);
            self().skills.setLevel('hitpoints', 99);
            const plank = (await player.look(5)).entities.find(e => e.type === 'object' && e.at.x === 2769 && e.at.y === y)!;
            await clickInView(player, time, plank.ref, 'Walk-on');
            const { told, stop } = hearsOfTeleports(self());
            const seen: Observation[] = [];
            for (let tick = 0; tick < 20 && !seen.some(({ type }) => type === 'self.hit'); tick++) {
                seen.push(...(await time.advance(1)).observations);
            }
            stop();
            const ticksOf = (wanted: (o: Observation) => boolean) => seen.filter(wanted).map(({ tick }) => tick);
            const [breaks] = ticksOf(o => o.type === 'self.animation' && o.id === 768);
            const [line] = ticksOf(o => o.message === 'You stepped on a broken piece of plank!');
            const [hit] = ticksOf(o => o.type === 'self.hit');
            // Recorded twice: cap1863 t1977 to t1980 and t1993 to t1996
            expect({ line: line - breaks, hit: hit - breaks }).toEqual({ line: 2, hit: 3 });
            expect(told).toEqual([`appears on 2768,${y},0`, `walks to 2769,${y},0`]);
            expect(ticksOf(o => o.type === 'message.PlaySound' && [514, 515, 516, 506, 508].includes(Number(o.soundId)))).toContain(hit);
        });
    });
});
