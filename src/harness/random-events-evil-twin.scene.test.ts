import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import { LANDINGS } from '@plugins/random-events/core/thrown';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { leaveRoom } from './util/leave-room';

/**
 * Molly's evil twin and the claw (plans/server/review/random-events.md, part 10): the one who looks like Molly into the cage, and what
 * comes of two who do not.
 */
const FIELD = new Position(3222, 3218, 0);
const CLAW = new Position(1870, 5132, 0);
const CAGE = new Position(1866, 5124, 0);
/** Where each stands still for the claw, away from the railing. */
const STANDS = [1874, 1873, 1872, 1871, 1869].map(x => new Position(x, 5130, 0));
const PANEL = 240;
const BUTTON = { grab: 28, south: 29, north: 30, east: 31, west: 32 };

describe('the evil twin', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const inTheWorld = (): boolean => me().instance === scene.world.globalInstance;
    const there = (prefix: string): Npc[] =>
        scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key.startsWith(prefix) && npc.instance === me().instance);
    /** Which of the twenty a Molly or a suspect is, by the number in her key. */
    const look = ({ key }: Npc, first: number): number => (key.split(':').length > 2 ? Number(key.split(':')[2]) - first : 0);
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2221 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        eventOver(me());
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        await time.advance(10);
        me().teleport(FIELD.copy());
        setHitpoints(me(), 50);
        await time.advance(2);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    /** With Molly, and then at the panel. The twin, and the others. */
    const goesToThePanel = async (): Promise<{ twin: Npc; others: Npc[] }> => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 400 });
        expect(bringEvent(me(), 'evil twin')).toBe(true);
        const taker = scene.world.npcList.find(npc => npc?.exists && npc.scripted && npc.key.startsWith('rs:molly'));
        await until(() => !inTheWorld(), 14);
        await time.advance(2);
        const [molly] = there('rs:molly');
        expect(taker === undefined || molly.key === taker.key).toBe(true);
        const suspects = there('rs:suspect');
        expect(suspects).toHaveLength(5);
        const twin = suspects.find(suspect => look(suspect, 3852) === look(molly, 3892))!;
        suspects.forEach((suspect, place) => suspect.rehome(STANDS[place].copy(), 0));
        await time.advance(2);

        const door = 'object:14982@1864,5137';
        await clickInView(player, time, door, 'Open');
        await talk.until("Do you know what you're doing here?", 12);
        await talk.through(["Erm, no I don't actually."]);
        expect(me().position.x).toBeLessThanOrEqual(1864);
        const seen = (await player.look(12)).entities.find(({ name }) => name === 'Molly')!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        await talk.until('Thanks for coming!', 12);
        expect((await talk.through(['No thanks.'], 200)).join(' ')).toContain('My twin looks exactly like me');
        await clickInView(player, time, door, 'Open');
        await until(() => me().position.x === 1865, 15);
        await time.advance(2);
        await clickInView(player, time, door, 'Open');
        await talk.until('You need to finish grabbing my twin', 10);
        await talk.answer('Click here to continue');
        await usesClaw();
        return { twin, others: suspects.filter(suspect => suspect !== twin) };
    };
    const usesClaw = async (): Promise<void> => {
        await clickInView(player, time, 'object:14978@1870,5135', 'Use Claw');
        await until(() => me().interfaceState.widgetOpen('tabarea', PANEL), 20);
        await time.advance(1);
    };
    const presses = async (button: number, times: number): Promise<void> => {
        for (let press = 0; press < times; press++) {
            await player.click(`widget:${(PANEL << 16) | button}`);
            await time.advance(1);
        }
    };
    /** From where it hangs at first, over somebody, and down. */
    const grabs = async ({ position: { x, y } }: Npc): Promise<void> => {
        await presses(x > CLAW.x ? BUTTON.east : BUTTON.west, Math.abs(x - CLAW.x));
        await presses(BUTTON.south, CLAW.y - y);
        await presses(BUTTON.grab, 1);
    };
    const talksToMollyAgain = async (words: string): Promise<void> => {
        await clickInView(player, time, 'object:14982@1864,5137', 'Open');
        await until(() => me().position.x <= 1864, 15);
        const seen = (await player.look(12)).entities.find(({ name }) => name === 'Molly')!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        await talk.until(words, 12);
        await talk.through([]);
    };

    it('is picked out by her looks, and goes to prison', async () => {
        const { twin, others } = await goesToThePanel();
        const said = jest.spyOn(me(), 'sendMessage');
        // Nobody stands under it yet, and it is as far north as it goes: neither costs a try
        await presses(BUTTON.north, 1);
        expect(said).toHaveBeenLastCalledWith("You can't move the target outside of the gallery.");
        await presses(BUTTON.grab, 1);
        expect(said).toHaveBeenLastCalledWith('You have no target!');
        await grabs(twin);
        expect(said).toHaveBeenCalledWith('You caught the Evil twin!');
        await talk.until('Well done! You managed to catch my sister!', 26);
        said.mockRestore();
        expect(twin.position.equals(CAGE)).toBe(true);
        expect(others.some(({ exists }) => exists)).toBe(false);
        await talk.through([]);
        await talksToMollyAgain("Well, I've managed to get her into the cage.");
        await until(inTheWorld, 6);
        await time.advance(1);
        expect(me().position.equals(FIELD)).toBe(true);
        expect(eventWith(me())).toBeUndefined();
        const gems = ['sapphire', 'emerald', 'ruby', 'diamond'].map(gem => me().inventory.amount(gameId(`rs:uncut_${gem}:noted`)));
        expect(gems.reduce((sum, gem) => sum + gem, 0)).toBe(1);
        expect(me().inventory.amount(gameId('rs:coins'))).toBe(400);
    }, 600_000);

    it('gets away when two others are caught, and the player is thrown far off with all they had', async () => {
        const { twin, others } = await goesToThePanel();
        const { key } = others[0];
        await grabs(others[0]);
        // The panel shuts in the same moment, and an innocent goes into the cage as she would (the film of 29 September 2006)
        expect(me().interfaceState.widgetOpen('tabarea', PANEL)).toBe(false);
        await time.advance(16);
        const caged = there('rs:suspect').filter(({ position }) => position.equals(CAGE));
        expect(caged.map(npc => npc.key)).toEqual([key]);
        await usesClaw();
        await grabs(others[1]);
        await talk.until('Well, you tried your best I suppose.', 26);
        expect(twin.exists).toBe(true);
        await talk.through([]);
        await talksToMollyAgain('Err, sorry. I seem to have messed it up a little.');
        await until(inTheWorld, 6);
        expect(LANDINGS.some(({ at }) => at.equals(me().position))).toBe(true);
        expect(me().inventory.items.filter(Boolean)).toEqual([{ itemId: gameId('rs:coins'), amount: 400 }]);
    }, 600_000);
});
