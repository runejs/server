import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * Captain Shanks' ship from Cairn Isle, both ways it goes (Lost City 377's captain_shanks.rs2): a ticket each, the map with its own
 * route, and ashore. At Port Khazard that is on top of a barrel, in OSRS too, from which the player has to be able to step down.
 */
const TICKET = 'rs:ship_ticket';
const RUM = 'rs:karamjan_rum';
const DECK = { x: 2763, y: 2960, level: 1 };
const SHIP_JOURNEY = 299;

describe("Captain Shanks' ship", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => [self().position.x, self().position.y, self().position.level];
    const has = (item: string) => self().inventory.amount(gameId(item));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 75 });
        await scene.spawnNpc('rs:captain_shanks', { x: DECK.x, y: DECK.y + 1, level: DECK.level });
        scene.placePlayer({ at: DECK, inventory: [TICKET, TICKET, RUM].map(gameId) });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Asks him for a port, and has the ticks at sea and where they end. */
    const sail = async (port: string, arrival: string) => {
        if (self().position.y !== DECK.y) {
            self().teleport(new Position(DECK.x, DECK.y, DECK.level));
            await time.advance(4);
        }
        const shanks = (await player.look(8)).entities.find(({ type, name }) => type === 'npc' && name === 'Captain Shanks')!;
        await player.click(shanks.ref, 'Talk-to');
        await chat.until('Where are you bound?');
        await chat.answer('Click here to continue');
        await chat.answer(port);
        const isAtSea = async () => (await player.look(0)).interfaces.screen === SHIP_JOURNEY;
        // A page that has only just come cannot be clicked yet
        for (let i = 0; i < 12 && !(await isAtSea()); i++) {
            await time.advance(1);
            if ((await chat.text()).includes('Click here to continue')) {
                await chat.click('Click here to continue');
            }
        }
        expect(await isAtSea()).toBe(true);
        let ticks = 0;
        while (self().position.level === DECK.level && ticks < 30) {
            await time.advance(1);
            ticks++;
        }
        await chat.until(arrival);
        await chat.answer('Click here to continue');
        await time.advance(2);
        return ticks;
    };

    it('takes a ticket to Port Khazard, where the player can step down from the barrel they land on', async () => {
        expect(await sail('Khazard Port please.', 'You arrive safely in the quiet fishing port of Khazard.')).toBe(10);
        expect(at()).toEqual([2680, 3150, 0]);
        expect([has(TICKET), has(RUM)]).toEqual([1, 0]);
        // Down, and along the pier
        await player.walkTo(2676, 3153);
        for (let tick = 0; tick < 20 && self().position.y !== 3153; tick++) {
            await time.advance(1);
        }
        expect(at()).toEqual([2676, 3153, 0]);
    });

    it('takes a ticket to Port Sarim, six ticks longer', async () => {
        expect(await sail('Port Sarim please.', 'The ship arrives in busy Port Sarim.')).toBe(16);
        expect(at()).toEqual([3047, 3235, 0]);
        expect(has(TICKET)).toBe(0);
        await player.walkTo(3047, 3232);
        await time.advance(8);
        expect(at()).not.toEqual([3047, 3235, 0]);
    });
});
