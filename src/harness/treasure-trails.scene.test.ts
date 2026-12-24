import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { type Scroll, isTrailItem, levels } from '@plugins/minigames/treasure-trails/scrolls';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { SentToPlayer } from './util/sent';

/** A trail of level 1 through the client: a scroll dropped, read, followed to a crate, a chest, a hole and a person, and the last casket. */
describe('treasure trails, level 1', () => {
    const PARCHMENT = 345;
    const REWARDS = 364;
    const TREASURE_HUNT_WIN = 193;
    const SPADE = gameId('rs:spade');

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let sent: SentToPlayer;

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const trailItem = () => held().find(isTrailItem);
    const row = (id: number): Scroll => levels.easy.scrolls.find(({ scroll }) => scroll === id)!;
    const screen = async () => (await player.look(0)).interfaces.screen;
    const chat = async () => (await player.look(1)).chat.map(({ text }) => text);

    /** Begins afresh with this item, and this many steps behind it, beside a tile. */
    const setOut = async (item: number, steps: number, at: { x: number; y: number; level: number }): Promise<void> => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().giveItem(SPADE);
        self().giveItem(item);
        self().savedMetadata.treasureTrail = { item, steps };
        self().teleport(new Position(at.x, at.y, at.level));
        await time.advance(4);
    };
    const spawn = (key: string) => scene.world.spawnNpc(key, new Position(3222, 3220, 0), 'SOUTH', 0, null, { respawn: false });
    const use = async (id: number, at: { x: number; y: number }, option: string): Promise<void> => {
        const thing = (await player.look(8)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === at.x && e.at.y === at.y);
        if (!thing) {
            throw new Error(`No ${id} at ${at.x},${at.y}`);
        }
        await clickInView(player, time, thing.ref, option);
    };
    const click = async (item: number, option: string): Promise<void> => {
        await player.openTab(3);
        await player.click(`item:${self().inventory.findIndex(item)}`, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1504 });
        scene.placePlayer({ at: { x: 3222, y: 3218 } });
        ({ player, time } = await scene.begin());
        sent = new SentToPlayer(self(), scene.world);
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('drops from a man, one at a time, and a second is not picked up', async () => {
        const clue = findNpc('rs:man')!.dropTable!.find(({ maker }) => maker === 'rs:clue_scroll_easy')!;
        expect(clue.frequency).toBe('1/128');
        clue.frequency = 'always';
        const kill = async (): Promise<number[]> => {
            const man = await spawn('rs:man');
            dealDamage(man, { damage: 50, source: self() });
            await time.advance(8);
            const lying = self()
                .instance.getTileModifications(new Position(3222, 3220, 0))
                .mods.worldItems.filter(({ position }) => position.x === 3222 && position.y === 3220);
            return lying.map(({ itemId }) => itemId).filter(isTrailItem);
        };
        const pickUp = async (): Promise<void> => {
            const scroll = (await player.look(5)).groundItems.find(({ id }) => isTrailItem(id))!;
            await clickInView(player, time, scroll.ref, 'Take');
            await time.advance(5);
        };
        try {
            expect(await kill()).toHaveLength(1);
            await pickUp();
            const first = trailItem();
            expect(first).toBeDefined();
            // No second one drops, and one that lies there stays there
            expect(await kill()).toEqual([]);
            self().instance.spawnWorldItem({ itemId: 2677, amount: 1 }, new Position(3222, 3220, 0), { owner: self(), expires: 100 });
            await time.advance(2);
            await pickUp();
            expect(await chat()).toContain('You already have a clue scroll.');
            expect(held().filter(isTrailItem)).toEqual([first]);
        } finally {
            clue.frequency = '1/128';
        }
    });

    it('reads as text on the parchment, in its middle, or as a map', async () => {
        await setOut(2677, 0, { x: 3222, y: 3218, level: 0 });
        await click(2677, 'Read');
        await time.advance(2);
        expect(await screen()).toBe(PARCHMENT);
        const lines = ((await player.interfaces()).widgets.screen ?? []).filter(({ text }) => text).sort((one, other) => one.y - other.y);
        expect(lines.map(({ text }) => text)).toEqual(['Search the chest in the', `Duke of Lumbridge's bedroom.`]);
        await setOut(7236, 0, { x: 3222, y: 3218, level: 0 });
        await click(7236, 'Read');
        await time.advance(2);
        expect(await screen()).toBe(337);
    });

    it('goes on from the crate it names, and from no other', async () => {
        const { x, y, level } = row(2678).search!;
        await setOut(2679, 0, { x, y: y + 1, level });
        await use(357, { x, y }, 'Search');
        await time.advance(3);
        expect(await chat()).toContain('You search the crate but find nothing.');
        expect(trailItem()).toBe(2679);

        await setOut(2678, 0, { x, y: y + 1, level });
        await use(357, { x, y }, 'Search');
        expect(await talkThrough(player, time)).toContain(`You've found another clue scroll!`);
        // Any scroll of the level may be next, this one too
        expect(row(trailItem()!)).toBeDefined();
        expect(self().savedMetadata.treasureTrail).toEqual({ item: trailItem(), steps: 1 });
    });

    it('goes on from drawers once they are open, upstairs in Ardougne', async () => {
        const { x, y, level } = row(3505).search!;
        await setOut(3505, 0, { x: x - 1, y, level });
        await use(352, { x, y }, 'Open');
        await time.advance(6);
        expect(trailItem()).toBe(3505);
        await use(353, { x, y }, 'Search');
        expect(await talkThrough(player, time)).toContain(`You've found another clue scroll!`);
    });

    it('goes on in Canifis, whose ground the map file has a level up', async () => {
        const { x, y } = row(7238).search!;
        await setOut(7238, 0, { x: x - 1, y, level: 0 });
        await use(356, { x, y }, 'Search');
        expect(await talkThrough(player, time)).toContain(`You've found another clue scroll!`);
    });

    it('is dug up a tile from the spot at most, and the casket opens on the next', async () => {
        const { x, y, level } = row(2719).dig!;
        await setOut(2719, 0, { x: x + 2, y, level });
        await click(SPADE, 'Dig');
        await time.advance(3);
        expect(trailItem()).toBe(2719);

        await setOut(2719, 0, { x: x + 1, y, level });
        await click(SPADE, 'Dig');
        expect(await talkThrough(player, time)).toContain(`You've found a casket!`);
        expect(trailItem()).toBe(2720);
        await click(2720, 'Open');
        expect(await talkThrough(player, time)).toContain(`You've found another clue!`);
        expect(self().savedMetadata.treasureTrail).toEqual({ item: trailItem(), steps: 1 });
    });

    it('ends with Hans on the fourth, on rewards that are in the pack once the screen is closed', async () => {
        await setOut(2681, 3, { x: 3222, y: 3218, level: 0 });
        const hans = await spawn('rs:hans');
        await time.advance(2);
        const seen = (await player.look(8)).entities.find(e => e.type === 'npc' && e.index === hans.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said: string[] = [];
        for (let tick = 0; tick < 20 && (await screen()) !== REWARDS; tick++) {
            await time.advance(1);
            const { widgets } = await player.interfaces();
            const lines = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].filter(({ visible, text }) => visible && text);
            said.push(...lines.map(({ text }) => text!));
            const next = lines.find(({ text }) => text === 'Click here to continue');
            if (next) {
                await player.click(next.ref);
            }
        }
        expect(said).toContain(`Well done, you've solved the clue!`);
        expect(await screen()).toBe(REWARDS);
        expect(await chat()).toContain(`Well done you've completed the Treasure Trail!`);
        expect(sent.jingles.map(({ id }) => id)).toContain(TREASURE_HUNT_WIN);
        await time.advance(5);
        expect(held()).toEqual([SPADE]);
        const rewards: { itemId: number; amount: number }[] = self().savedMetadata.treasureTrailRewards;
        expect(rewards.length).toBeGreaterThanOrEqual(1);
        expect(rewards.length).toBeLessThanOrEqual(4);

        self().interfaceState.closeAllSlots();
        await time.advance(1);
        expect(rewards.filter(({ itemId, amount }) => self().inventory.amount(itemId) < amount)).toEqual([]);
        expect(self().savedMetadata.treasureTrailRewards).toBeUndefined();
        expect(self().savedMetadata.treasureTrail).toBeUndefined();
        expect(trailItem()).toBeUndefined();
    });
});
