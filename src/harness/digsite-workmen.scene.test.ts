import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as roll from '@engine/world/skill-util/stat-random';
import * as thieving from '../../data/config/thieving.json';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/**
 * Stealing from a Digsite workman through the client, tick for tick as OSRS is recorded to (cap90): three ticks with the hand
 * in his pocket, two lines for a success, and on a failure his cry, then the hit and the birds a tick later.
 */
describe('stealing from a Digsite workman', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let workman: Npc;
    let chance: jest.SpyInstance;
    let events: { tick: number; what: string }[];
    const spies: jest.SpyInstance[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;
    const ATTEMPT = "You attempt to pick the workman's pocket...";
    const LINES = thieving.workmen.loot.map(({ message }) => message);
    const at = (what: string) => {
        const event = events.find(each => each.what === what);
        return event ? event.tick - events.find(each => each.what === ATTEMPT)!.tick : undefined;
    };

    const steal = async (succeeds: boolean) => {
        self().interfaceState.closeAllSlots();
        await time.advance(10);
        events.length = 0;
        chance.mockReturnValue(succeeds);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === workman.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Steal-from');
        await time.advance(8);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 94 });
        workman = await scene.spawnNpc('rs:digsite_workman', { x: 3222, y: 3219 }, 'SOUTH', { respawn: false });
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills: { thieving: 40, hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        events = [];
        chance = jest.spyOn(roll, 'statRandom');
        const note = (what: string) => void events.push({ tick: scene.world.currentTick, what });
        const out = self().outgoingPackets;
        spies.push(
            jest.spyOn(out, 'chatboxMessage').mockImplementation(note),
            jest.spyOn(out, 'playSound').mockImplementation(id => note(`sound ${id}`)),
            jest
                .spyOn(self(), 'playAnimation')
                .mockImplementation(animation => note(`seq ${typeof animation === 'number' ? animation : animation?.id}`)),
            jest
                .spyOn(self(), 'playGraphics')
                .mockImplementation(graphic => note(`spot ${typeof graphic === 'number' ? graphic : graphic.id}`)),
            jest.spyOn(workman, 'say').mockImplementation(line => note(`says ${line}`)),
            jest.spyOn(workman, 'playAnimation').mockImplementation(() => note('he swings')),
        );
    }, 180_000);

    afterAll(async () => {
        for (const spy of [chance, ...spies]) {
            spy.mockRestore();
        }
        await scene.destroy();
    });

    it('takes three ticks to come out with something, for 10.4 XP, in two lines', async () => {
        const before = self().skills.thieving.exp;
        await steal(true);
        const loot = events.filter(({ what }) => LINES.includes(what));
        expect(at("You pick the workman's pocket...")).toBe(3);
        expect(loot).toHaveLength(1);
        expect(at(loot[0].what)).toBe(3);
        expect(at('seq 881')).toBe(3);
        expect(at(`sound ${soundId('rs:sound/pick')}`)).toBe(3);
        expect(self().skills.thieving.exp - before).toBeCloseTo(10.4);
        const { item } = thieving.workmen.loot.find(({ message }) => message === loot[0].what)!;
        expect(self().inventory.has(gameId(item))).toBe(true);
    });

    it('is caught with a cry, and the hit and the birds a tick after, the workman not swinging', async () => {
        const hitpoints = self().skills.hitpoints.level;
        await steal(false);
        expect(at("You fail to pick the workman's pocket.")).toBe(3);
        expect(at("says What do you think you're doing?")).toBe(3);
        expect(at("You've been stunned!")).toBe(4);
        expect(at('spot 245')).toBe(4);
        expect(at(`sound ${soundId('rs:sound/stunned')}`)).toBe(4);
        expect(at('he swings')).toBeUndefined();
        expect(hitpoints - self().skills.hitpoints.level).toBe(1);
    });

    it('refuses a thief under 25 once the hand is in, and leaves loot at the feet of one with no room', async () => {
        trainedTo(self(), 'thieving', 24);
        await steal(true);
        expect(at("You need to be at level 25 Thieving to pick the workman's pocket.")).toBe(3);
        expect(at("You pick the workman's pocket...")).toBeUndefined();
        trainedTo(self(), 'thieving', 40);
        self().inventory.clear();
        for (let slot = 0; slot < 28; slot++) {
            self().giveItem(gameId('rs:logs'));
        }
        await steal(true);
        const line = events.find(({ what }) => LINES.includes(what))!.what;
        const { x, y } = self().position;
        const lying = self()
            .instance.getTileModifications(new Position(x, y, 0))
            .mods.worldItems.map(({ itemId }) => itemId);
        expect(lying).toContain(gameId(thieving.workmen.loot.find(({ message }) => message === line)!.item));
    });
});
