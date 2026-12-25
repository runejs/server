import { gameId } from '@engine/config/item-keys';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf } from '@plugins/combat/core/combat-state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

/**
 * The dark (world/darkness): down the hole in Lumbridge Swamp with a rope, what one sees by each light, the insects and the way out of
 * them, the gas, and that nobody is held in it; the mole's lair, and the dark stairs in the Temple of Ikov's dungeon.
 */
const DARK = { full: 96, torch: 98, lamp: 97 };
const HOLE = 5947;
const HEARD = 'You hear tiny insects skittering over the ground...';
const SWARM = 'Tiny biting insects swarm all over you!';
const WAY_OUT = 'You manage to find your way to the exit.';
/** A room of the caves with neither gas nor the rope. */
const DEEP: [number, number] = [3155, 9573];
const GAS: [number, number] = [3164, 9588];

describe('the dark', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => [self().position.x, self().position.y];
    const overlay = async () => {
        const { walkable } = (await player.look(0)).interfaces;
        return walkable === -1 ? null : walkable;
    };
    const lines = (seen: Observation[]) =>
        seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    const heard = (seen: Observation[], sound: number) =>
        seen.some(({ type, soundId }) => type === 'message.PlaySound' && soundId === sound);
    const tickOf = (seen: Observation[], line: string) => Number(seen.find(({ message }) => message === line)?.tick);
    const hurts = (seen: Observation[]) => seen.filter(({ type }) => type === 'self.hit');
    const carry = (...keys: string[]) => {
        self().inventory.clear();
        keys.forEach(key => self().giveItem(key));
    };
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        return (await time.advance(3)).observations;
    };
    const click = async (id: number, option: string, ticks: number) => {
        const { ref } = (await player.look(10)).entities.find(entity => entity.type === 'object' && entity.id === id)!;
        await player.click(ref, option);
        return (await time.advance(ticks)).observations;
    };
    const light = async (unlit: number) => {
        await player.click(`item:${self().inventory.findIndex(gameId('rs:tinderbox'))}`, 'Use');
        await time.advance(1);
        const ref = `item:${self().inventory.findIndex(unlit)}`;
        await player.click(ref, (await player.menuFor(ref)).menu.find(({ option }) => option.startsWith('Use'))!.option);
        return (await time.advance(2)).observations;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 5947 });
        scene.placePlayer({
            at: { x: 3169, y: 3175 },
            skills: { hitpoints: 60, attack: 60, firemaking: 60, magic: 60 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await player.openTab(3);
        await time.advance(2);
    }, 180_000);

    afterEach(() => self().skills.setLevel('hitpoints', 60));

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is under a hole that wants a rope, once', async () => {
        await click(HOLE, 'Climb-down', 5);
        expect((await chat.text()).join(' ')).toContain('There is a sheer drop below the hole. You will need a rope.');
        await chat.through([]);
        carry('rs:rope');
        await click(HOLE, 'Climb-down', 3);
        expect(await chat.text()).toContain('Attach a rope to the top of the hole?');
        await chat.click('Yes.');
        await chat.until('You tie the rope to the top of the hole and throw it');
        expect(self().inventory.has(gameId('rs:rope'))).toBe(false);
        await chat.through([]);
        const above = at();
        await click(HOLE, 'Climb-down', 6);
        expect((await chat.through(['I am scared of the dark.'])).join(' ')).toContain(
            "The cave is very dark and you don't have a light source. Are you sure you want to go down?",
        );
        expect(at()).toEqual(above);
        carry('rs:lit_candle');
        await click(HOLE, 'Climb-down', 6);
        expect(at()).toEqual([3167, 9573]);
        carry();
        await goTo(3169, 3175);
        await click(HOLE, 'Climb-down', 6);
        await chat.through(["I'm not scared of the dark!"]);
        expect(at()).toEqual([3167, 9573]);
        expect(await overlay()).toBe(DARK.full);
    });

    it('sends one near the rope up it before the insects bite', async () => {
        const seen = (await time.advance(45)).observations;
        expect(lines(seen)).toEqual(expect.arrayContaining([HEARD, WAY_OUT]));
        expect(lines(seen)).not.toContain(SWARM);
        expect(hurts(seen)).toEqual([]);
        expect(at()).toEqual([3168, 3172]);
        expect(await overlay()).toBeNull();
    });

    it.each([
        [['rs:lit_candle'], DARK.torch],
        [['rs:lit_torch'], DARK.torch],
        [['rs:lit_candle', 'rs:lit_candle'], DARK.lamp],
        [['rs:oil_lantern:4539'], DARK.lamp],
        [['rs:bullseye_lantern:4550'], null],
        [['rs:candle'], DARK.full],
    ])('shows by %j the overlay %p', async (lights, shown) => {
        carry(...lights);
        await goTo(...DEEP);
        expect(await overlay()).toBe(shown);
        await goTo(3169, 3175);
        expect(await overlay()).toBeNull();
    });

    it('bites one far from the rope every tick, until there is light', async () => {
        carry('rs:tinderbox', 'rs:candle');
        await goTo(...DEEP);
        const seen = (await time.advance(36)).observations;
        // OSRS, 3199 t10404 to t10423: insect_swarm with each line, then insect_bites in every tick and a hit of one the tick after
        const from = tickOf(seen, HEARD);
        const ticks = (these: Observation[]) => these.map(({ tick }) => Number(tick) - from);
        const sounds = (id: number) => ticks(seen.filter(({ type, soundId }) => type === 'message.PlaySound' && soundId === id));
        expect(tickOf(seen, SWARM) - from).toBe(15);
        expect(sounds(1582)).toEqual([0, 15]);
        const bites = sounds(1581);
        expect(bites.length).toBeGreaterThan(3);
        expect(bites).toEqual(bites.map((_, bite) => 16 + bite));
        expect(ticks(hurts(seen))).toEqual(bites.slice(0, -1).map(tick => tick + 1));
        expect(hurts(seen).every(({ damage }) => damage === 1)).toBe(true);
        await light(gameId('rs:candle'));
        expect(await overlay()).toBe(DARK.torch);
        await time.advance(2);
        expect(hurts((await time.advance(20)).observations)).toEqual([]);
    });

    it('lets nobody put out or drop the one light they have', async () => {
        const slot = self().inventory.findIndex(gameId('rs:lit_candle'));
        await player.click(`item:${slot}`, 'Extinguish');
        expect(lines((await time.advance(2)).observations)).toEqual(['Extinguishing the candle would leave you without a light source.']);
        await player.click(`item:${slot}`, 'Drop');
        expect(lines((await time.advance(2)).observations)).toEqual(['Dropping the candle would leave you without a light source.']);
        expect(self().inventory.has(gameId('rs:lit_candle'))).toBe(true);
    });

    it('has gas explode at a bare flame, and not at a lantern', async () => {
        const minimap = jest.spyOn(self().outgoingPackets, 'setMinimapState');
        const seen = [...(await goTo(...GAS)), ...(await time.advance(12)).observations];
        // 4cX7sdvHg7k (11 August 2007), 2:46.4 to 2:50.6: six ticks, the burst with the line, the hit a tick after it
        const explodes = tickOf(seen, 'The swamp gas explodes!');
        expect(explodes - tickOf(seen, 'Your candle flares brightly!')).toBe(6);
        expect(heard(seen, 1583)).toBe(true);
        const burst = seen.find(({ type, id }) => type === 'self.graphic' && id === 157)!;
        const hit = hurts(seen).find(({ damage }) => damage === 15)!;
        expect(Number(hit.tick) - Number(burst.tick)).toBe(1);
        expect(await overlay()).toBe(DARK.full);
        expect(minimap.mock.calls).toEqual([[MinimapState.BLACK]]);
        carry('rs:candle_lantern:4531');
        await goTo(3169, 3175);
        expect(minimap.mock.calls).toEqual([[MinimapState.BLACK], [MinimapState.NORMAL]]);
        minimap.mockRestore();
        const safe = [...(await goTo(...GAS)), ...(await time.advance(12)).observations];
        expect(lines(safe).filter(line => /flares/.test(line))).toEqual([]);
        expect(self().inventory.has(gameId('rs:candle_lantern:4531'))).toBe(true);
    });

    it('is left by a spell without a light, and by logging out there and in again', async () => {
        carry('rs:air_rune', 'rs:law_rune', 'rs:fire_rune');
        self().giveItem({ itemId: gameId('rs:air_rune'), amount: 5 });
        await goTo(...DEEP);
        await scene.relog(time);
        await time.advance(1);
        expect(await overlay()).toBe(DARK.full);
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(192 << 16) | 12}`);
        await time.advance(8);
        expect(at()[1]).toBeLessThan(4000);
        expect(await overlay()).toBeNull();
        await player.openTab(3);
        await time.advance(1);
    });

    it('is below the mole hills, where a light is asked for, and its rope is climbed without one', async () => {
        carry('rs:spade');
        await goTo(2996, 3377);
        await player.click('item:0', 'Dig');
        expect(lines((await time.advance(4)).observations)).toEqual(["It's going to be dark down there, I should bring a light source."]);
        carry('rs:spade', 'rs:lit_torch');
        await time.advance(1);
        await player.click('item:0', 'Dig');
        await time.advance(4);
        expect(at()).toEqual([1752, 5237]);
        expect(await overlay()).toBe(DARK.torch);
        carry();
        await goTo(1752, 5141);
        expect(await overlay()).toBe(DARK.full);
        const rope = (await player.look(8)).entities.find(({ type, id }) => type === 'object' && id === 12230)!;
        await clickInView(player, time, rope.ref, 'Climb');
        await time.advance(10);
        expect(at()).toEqual([2985, 3316]);
    });

    it("has two rooms below the dark stairs in Ikov's dungeon, by whether one has a light", async () => {
        carry();
        await goTo(2649, 9804);
        await click(98, 'Climb-down', 5);
        expect(at()).toEqual([2641, 9741]);
        expect((await chat.text()).join(' ')).toContain("It's a bit dark down here!");
        await chat.through([]);
        await click(96, 'Climb-up', 6);
        expect(at()).toEqual([2649, 9804]);
        carry('rs:lit_candle');
        await click(98, 'Climb-down', 5);
        expect(at()).toEqual([2641, 9764]);
        await click(96, 'Climb-up', 6);
        expect(at()).toEqual([2649, 9804]);
    });
});

describe('a monster in the dark', () => {
    it('cannot be attacked without a light, and can with one', async () => {
        const scene = await Scene.create({ seed: 5948 });
        try {
            scene.placePlayer({ at: { x: DEEP[0], y: DEEP[1] }, skills: { hitpoints: 60 }, settings: { autoRetaliateEnabled: false } });
            const goblin = (await scene.spawnNpc('rs:goblin', { x: DEEP[0] - 1, y: DEEP[1] }, 'EAST', { respawn: false })) as Npc;
            goblin.movementRadius = 0;
            const { player, time } = await scene.begin();
            const self = scene.world.findPlayer(scene.username)!;
            await time.advance(2);
            await player.click(`npc:${goblin.worldIndex}`, 'Attack');
            await time.advance(3);
            expect(combatStateOf(self).target).toBeNull();
            self.giveItem('rs:lit_torch');
            await time.advance(2);
            await player.click(`npc:${goblin.worldIndex}`, 'Attack');
            await time.advance(3);
            expect(combatStateOf(self).target).toBe(goblin);
            expect(hitpointsOf(self)).toBeGreaterThan(0);
        } finally {
            await scene.destroy();
        }
    }, 120_000);
});
