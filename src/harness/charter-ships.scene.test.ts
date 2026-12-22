import { findItem } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { PORTS, portAt } from '@plugins/travel/charter-ships.plugin';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

const id = (key: string) => findItem(key)!.gameId;
/** What blocks standing on a tile, besides its blocked flag (the world-spawn import's mask). */
const BLOCKING = 0x1280100;

/**
 * Charter ships on the world's own Trader Stan and crew (the world-spawn import's ADDED_BY_2006): Stan's shop, a charter
 * from Port Sarim to Catherby, a port behind an uncompleted quest refused, and a crewmember's charter on to Brimhaven.
 */
describe('charter ships', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let chat: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const coins = () => self().inventory.amount(id('rs:coins'));
    const npcNear = (key: string, x: number, y: number): string => {
        const npc = activeWorld.npcList.find(
            candidate => candidate?.key === key && Math.abs(candidate.position.x - x) <= 3 && Math.abs(candidate.position.y - y) <= 3,
        );
        if (!npc) {
            throw new Error(`no ${key} near ${x},${y}`);
        }
        return `npc:${npc.worldIndex}`;
    };
    const screen = async () => ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.visible);
    const waitFor = async (what: () => Promise<boolean> | boolean, ticks = 10): Promise<void> => {
        for (let tick = 0; tick < ticks && !(await what()); tick++) {
            await time.advance(1);
        }
    };
    const pickOnMap = async (port: string): Promise<void> => {
        await waitFor(async () => (await player.look(0)).interfaces.screen === 95);
        const label = (await screen()).find(widget => widget.text === port);
        if (!label) {
            throw new Error(`${port} is not on the map: ${JSON.stringify((await screen()).map(widget => widget.text).filter(Boolean))}`);
        }
        await player.click(label.ref, 'Ok');
        await time.advance(1);
    };
    const at = (x: number, y: number) => self().position.x === x && self().position.y === y;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 73, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: { x: 3040, y: 3193 }, inventory: [{ itemId: id('rs:coins'), amount: 3000 }] });
        ({ player, time } = await scene.begin());
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lands every port on a tile that can be stood on', () => {
        const blocked = PORTS.filter(({ dock }) => {
            const map = activeWorld.chunkManager.getChunkForWorldPosition(dock).collisionMap;
            const flags = map.adjacency[dock.x - map.insetX][dock.y - map.insetY] ?? 0;
            return activeWorld.chunkManager.getTile(dock).blocked || (flags & BLOCKING) !== 0;
        });
        expect(blocked.map(port => port.name)).toEqual([]);
    });

    it("opens Trader Stan's Trading Post on Trade", async () => {
        await player.click(npcNear('rs:trader_stan', 3041, 3194), 'Trade');
        await waitFor(async () => !!(await player.look(0)).interfaces.screen);
        expect((await screen()).map(widget => widget.text)).toContain("Trader Stan's Trading Post");
        self().interfaceState.closeAllSlots();
        await time.advance(2);
    });

    it("charters from Port Sarim to Catherby on Stan's Charter, without Port Sarim on the map", async () => {
        await player.click(npcNear('rs:trader_stan', 3041, 3194), 'Charter');
        await waitFor(async () => (await player.look(0)).interfaces.screen === 95);
        const shown = (await screen()).map(widget => widget.text);
        expect(shown).toContain('Catherby');
        expect(shown).not.toContain('Port Sarim');
        await pickOnMap('Catherby');
        await chat.until('Sailing to Catherby costs 1,000 coins.');
        await time.advance(1);
        await chat.click('Click here to continue');
        await chat.until('Okay');
        await chat.click('Okay');
        // OSRS's voyage: landed in the dark two ticks after Okay (the click above spent one), faded back in by the fifth
        // On the ship's deck beside its gangplank ashore, as OSRS lands a charter (cap3276)
        let ticks = 1;
        for (; ticks < 6 && !at(2792, 3417); ticks++) {
            await time.advance(1);
        }
        expect([self().position.x, self().position.y, self().position.level]).toEqual([2792, 3417, 1]);
        expect(ticks).toBeLessThanOrEqual(3);
        expect(coins()).toBe(2000);
        await waitFor(async () => (await player.look(0)).interfaces.walkable === null, 6);
        expect((await player.look(0)).interfaces.walkable).toBeNull();
    });

    it('goes ashore by the gangplank, put three tiles on two ticks after reaching it', async () => {
        await time.advance(4);
        const plank = (await player.look(4)).entities.find(
            e => e.type === 'object' && e.id === 17395 && e.at.x === 2792 && e.at.y === 3416,
        );
        expect(plank).toBeDefined();
        await player.click(plank!.ref, 'Cross');
        await waitFor(() => self().position.level === 0, 6);
        expect([self().position.x, self().position.y, self().position.level]).toEqual([2792, 3414, 0]);
    });

    it("refuses a charter to a player with Karamjan rum, in the crew's words, the map never opening", async () => {
        self().giveItem({ itemId: id('rs:karamjan_rum'), amount: 1 });
        await player.click(npcNear('rs:trader_crewmember:4653', 2794, 3414), 'Charter');
        await chat.until("Sorry, we can't take you anywhere if you are trying to smuggle that rum.");
        expect((await player.look(0)).interfaces.screen).not.toBe(95);
        await time.advance(1);
        await chat.click('Click here to continue');
        self().inventory.removeFirst(id('rs:karamjan_rum'));
        await time.advance(1);
    });

    it('tells who the crew are, as recorded', async () => {
        await player.click(npcNear('rs:trader_crewmember:4653', 2794, 3414), 'Talk-to');
        const said = await chat.through(['Yes, who are you?']);
        expect(said.join(' ')).toContain("I'm one of Trader Stan's crew.");
        expect(said.join(' ')).toContain('Musa Point and Port Khazard are just a few of our many destinations!');
    });

    it('refuses Port Phasmatys before Ghosts Ahoy, taking nothing', async () => {
        await time.advance(6);
        const crew = npcNear('rs:trader_crewmember:4653', 2794, 3414);
        await player.click(crew, 'Charter');
        await pickOnMap('Port Phasmatys');
        await chat.until("You can't charter a ship to Port Phasmatys yet.");
        await time.advance(1);
        await chat.click('Click here to continue');
        expect(coins()).toBe(2000);
        expect(portAt(self().position)?.name).toBe('Catherby');
    });

    it("charters on to Brimhaven from a crewmember's Talk-to", async () => {
        const crew = npcNear('rs:trader_crewmember:4656', 2795, 3414);
        await player.click(crew, 'Talk-to');
        await chat.until('Can I help you?');
        await chat.click('Click here to continue');
        await chat.until('Yes, I would like to charter a ship.');
        await chat.click('Yes, I would like to charter a ship.');
        // The player says it, and the crewmember answers
        await time.advance(1);
        await chat.click('Click here to continue');
        await chat.until('Certainly, sir. Where would you like to go?');
        await time.advance(1);
        await chat.click('Click here to continue');
        await pickOnMap('Brimhaven');
        await chat.until('Sailing to Brimhaven costs 480 coins.');
        await time.advance(1);
        await chat.click('Click here to continue');
        await chat.until('Okay');
        await chat.click('Okay');
        await waitFor(() => at(2763, 3238), 20);
        expect([self().position.x, self().position.y, self().position.level]).toEqual([2763, 3238, 1]);
        expect(coins()).toBe(1520);
    });
});
