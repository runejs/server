import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { currentPillar, movePillar } from '@plugins/skills/agility/brimhaven-arena.plugin';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';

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
    const put = async (x: number, y: number, level: number) => {
        self().teleport(new Position(x, y, level));
        await time.advance(3);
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
});
