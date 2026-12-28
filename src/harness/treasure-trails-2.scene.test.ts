import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { spendFavour } from '@plugins/minigames/tai-bwo-cleanup/favour';
import { type Scroll, isTrailItem, levels } from '@plugins/minigames/treasure-trails/scrolls';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine, talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Level 2's own ways through the client: a locked chest and the one who has its key, a question to answer, and coordinates with their three tools. */
describe('treasure trails, level 2', () => {
    const SEXTANT_SCREEN = 365;
    const PROFESSOR = { x: 2438, y: 3186 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const trailItem = () => held().find(isTrailItem);
    const row = (id: number): Scroll => levels.medium.scrolls.find(({ scroll }) => scroll === id)!;
    const screen = async () => (await player.look(0)).interfaces.screen;
    const chat = async () => (await player.look(1)).chat.map(({ text }) => text);

    const setOut = async (item: number, at: { x: number; y: number; level?: number }, ...more: string[]): Promise<void> => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().giveItem(item);
        more.forEach(key => self().giveItem(gameId(key)));
        self().savedMetadata.treasureTrail = { item, steps: 0 };
        self().teleport(new Position(at.x, at.y, at.level ?? 0));
        await time.advance(4);
    };
    const spawn = (key: string, { x, y }: { x: number; y: number }) =>
        scene.world.spawnNpc(key, new Position(x, y, 0), 'SOUTH', 0, null, { respawn: false });
    const use = async (id: number, at: { x: number; y: number }, option: string): Promise<void> => {
        const thing = (await player.look(8)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!thing) {
            throw new Error(`No ${id} at ${at.x},${at.y}`);
        }
        await clickInView(player, time, thing.ref, option);
    };
    const talkTo = async (key: string, near: { x: number; y: number }): Promise<Npc> => {
        const npc = await spawn(key, near);
        await time.advance(2);
        const seen = (await player.look(8)).entities.find(e => e.type === 'npc' && e.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return npc;
    };
    const clickItem = async (item: number, option: string): Promise<void> => {
        await player.openTab(3);
        await player.click(`item:${self().inventory.findIndex(item)}`, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1505 });
        // Done before they come in: done later, its scroll would lie over everything there is to click
        scene.placePlayer({ at: { x: 3222, y: 3218 }, quests: { 'rs:jungle_potion': 'complete' } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('sends to a chest that is locked to all, whose key the one it hints at drops', async () => {
        const { search } = row(2831);
        const { x, y } = search!;
        // Before its front: another chest stands right behind it, seen from the south
        const front = { x: x + 1, y };
        await setOut(gameId('rs:jug'), front);
        await use(375, search!, 'Open');
        await time.advance(3);
        expect(await chat()).toContain('The chest is locked.');

        await setOut(2831, front);
        await use(375, search!, 'Open');
        expect(await talkThrough(player, time)).toContain('Property of Clock Tower Monastery.');

        const monk = await spawn('rs:monk:281', { x: x + 1, y: y - 2 });
        const where = monk.position.clone();
        dealDamage(monk, { damage: 50, source: self() });
        await time.advance(8);
        const dropped = self()
            .instance.getTileModifications(where)
            .mods.worldItems.filter(({ itemId }) => itemId === search!.lock!.key);
        expect(dropped).toHaveLength(1);

        self().giveItem(search!.lock!.key);
        await use(375, search!, 'Open');
        expect(await talkThrough(player, time)).toContain(`You've found another clue scroll!`);
        expect(held()).not.toContain(search!.lock!.key);
        expect(row(trailItem()!)).toBeDefined();
    });

    it("opens level 1's drawers in Ardougne, locked for another scroll's sake, without a key", async () => {
        const { x, y, level } = levels.easy.scrolls.find(({ scroll }) => scroll === 2710)!.search!;
        await setOut(2710, { x: x + 1, y, level });
        await use(348, { x, y }, 'Open');
        expect(await talkThrough(player, time)).toContain(`You've found another clue scroll!`);
    });

    it('asks a question, takes a wrong answer for nothing and the right one for the next scroll', async () => {
        await setOut(2843, { x: 3222, y: 3218 });
        await talkTo('rs:lumbridge_castle_cook', { x: 3222, y: 3220 });
        expect(await talkThrough(player, time)).toContain('The cook has given you a challenge scroll!');
        expect(held()).toContain(2844);

        const answer = async (number: number): Promise<string> => {
            await talkTo('rs:lumbridge_castle_cook', { x: 3222, y: 3220 });
            for (let tick = 0; tick < 10; tick++) {
                await time.advance(1);
                const next = dialogueLine(await player.interfaces(), 'Click here to continue');
                if (next) {
                    await player.click(next.ref);
                    break;
                }
            }
            await time.advance(2);
            await player.say(String(number));
            return talkThrough(player, time);
        };
        expect(await answer(8)).toContain(`Hmm, I don't think that's right.`);
        expect(trailItem()).toBe(2843);
        const said = await answer(9);
        expect(said).toContain('Cheers!');
        expect(said).toContain('The cook has given you another clue scroll!');
        expect(held()).not.toContain(2844);
    });

    /** The map has them as another NPC, which shows them by a variable: Edmond always, Gabooty once the village is back, and without sticks when he has paid. */
    it('has Edmond and Gabooty answer as the map has them, whatever form they are seen in', async () => {
        await setOut(7282, { x: 2568, y: 3333 });
        await talkTo('rs:unnamed_3213', { x: 2568, y: 3334 });
        expect(await talkThrough(player, time)).toContain('Edmond has given you a challenge scroll!');
        expect(held()).toContain(7283);

        const HUT = { x: 2794, y: 3065 };
        for (const hasPaid of [false, true]) {
            if (hasPaid) {
                spendFavour(self(), 'gabooty', 0);
            }
            await setOut(7276, { x: HUT.x, y: HUT.y - 1 });
            const him = await talkTo('rs:unnamed_2519', HUT);
            expect(self().getMorphedNpcDetails(him)?.key).toBe(hasPaid ? 'rs:gabooty:2521' : 'rs:gabooty');
            expect(await talkThrough(player, time)).toContain('Gabooty has given you a challenge scroll!');
            expect(held()).toContain(7277);
            him.despawn();
        }
    });

    it('gets a sextant, a watch and a chart, and reads where the player stands', async () => {
        await setOut(2801, PROFESSOR);
        const beside = { x: PROFESSOR.x, y: PROFESSOR.y + 2 };
        await talkTo('rs:observatory_professor', beside);
        expect(await talkThrough(player, time, ['Talk about Treasure Trails.'])).toContain(
            'Can you teach me to solve treasure trail clues?',
        );
        await talkTo('rs:murphy', beside);
        expect(await talkThrough(player, time)).toContain('Murphy has given you his old sextant.');
        await talkTo('rs:brother_kojo', beside);
        expect(await talkThrough(player, time)).toContain('Brother Kojo has given you a watch.');
        await talkTo('rs:observatory_professor', beside);
        expect(await talkThrough(player, time, ['Talk about Treasure Trails.'])).toContain(
            'The professor has given you a navigation chart.',
        );
        expect(['rs:sextant', 'rs:watch', 'rs:chart'].filter(key => !self().inventory.has(key))).toEqual([]);

        const spot = row(2801).dig!;
        self().teleport(new Position(spot.x, spot.y, 0));
        await time.advance(4);
        await clickItem(gameId('rs:sextant'), 'Look through');
        await time.advance(2);
        expect(await screen()).toBe(SEXTANT_SCREEN);
        /** Presses it, and says what the chatbox is told: the client shows its last fifteen lines, and a long way to the sun is more. */
        const press = async (child: number): Promise<string[]> => {
            await player.click(`widget:${(SEXTANT_SCREEN << 16) | child}`);
            // One for the server to hear it, and one for the answer to be read
            const { observations } = await time.advance(2);
            return observations.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
        };
        // The horizon up or down until the server has it level, and the sun after it
        const set = async (up: number, down: number, line: string): Promise<void> => {
            const complains = async (): Promise<boolean> => (await press(11)).some(told => told.includes(line));
            for (const child of [up, down]) {
                for (let presses = 0; presses < 50; presses++) {
                    if (!(await complains())) {
                        return;
                    }
                    await press(child);
                }
            }
        };
        await set(4, 5, 'horizon');
        await set(6, 7, 'sun');
        expect((await chat()).join(' ')).toContain('The sextant displays: 2 degrees, 48 minutes North 22 degrees, 30 minutes East');
    }, 240_000);

    it('digs coordinates up with all three, and finds nothing without', async () => {
        const spot = row(2801).dig!;
        await setOut(2801, spot, 'rs:spade', 'rs:sextant', 'rs:watch');
        await clickItem(gameId('rs:spade'), 'Dig');
        await time.advance(3);
        expect(trailItem()).toBe(2801);
        self().giveItem(gameId('rs:chart'));
        await clickItem(gameId('rs:spade'), 'Dig');
        expect(await talkThrough(player, time)).toContain(`You've found a casket!`);
        expect(trailItem()).toBe(2802);
    });
});
