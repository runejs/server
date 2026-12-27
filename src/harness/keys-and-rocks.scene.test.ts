import { soundId } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { atFeet, fillPack } from './util/full-pack';
import { SentToPlayer } from './util/sent';
import { trainedTo } from './util/trained-to';

/**
 * What a player finds the key to, or a pickaxe for: Taverley's crystal chest, the Lava Maze's muddy one, the chest with the bank in it in the
 * Duel Arena's hospital, and the rocks before the Ice Queen's lair, by the clicks a player has for them.
 */
const CRYSTAL_CHEST = 172;
const MUDDY_CHEST = 170;
const BANK_CHEST = 3193;
const ROCKS = 2634;
const BANK = 12;

describe('keys and rocks', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let sent: SentToPlayer;
    const chat: { tick: number; text: string }[] = [];
    const swings: number[] = [];

    const self = () => scene.world.findPlayer(scene.username)!;
    const tile = () => [self().position.x, self().position.y];
    const has = (key: string) => self().inventory.amount(gameId(key));
    const ticks = async (count: number) => {
        for (let tick = 0; tick < count; tick++) {
            for (const seen of (await time.advance(1)).observations as { type: string; message?: string; id?: number }[]) {
                if (seen.type === 'message.ReceiveChatboxMessage') {
                    chat.push({ tick: scene.world.currentTick - 1, text: String(seen.message) });
                } else if (seen.type === 'self.animation' && seen.id === 624) {
                    swings.push(scene.world.currentTick - 1);
                }
            }
        }
    };
    const put = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        await ticks(4);
        chat.length = 0;
        swings.length = 0;
        sent.sounds.length = 0;
        sent.locs.length = 0;
    };
    const objectOf = async (id: number) => {
        const found = (await player.look(8)).entities.find(entity => entity.type === 'object' && entity.id === id);
        if (!found) {
            throw new Error(`no object ${id} in view of ${tile()}`);
        }
        return found;
    };
    const useOn = async (key: string, target: string) => {
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, 'Use');
        const use = (await player.menuFor(target)).menu.find(({ option }) => option.startsWith('Use'))!;
        await player.click(target, use.option);
    };
    const said = () => chat.map(({ text }) => text);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 989 });
        scene.placePlayer({ at: { x: 2914, y: 3450 }, skills: { mining: 99, attack: 99, strength: 99, defence: 99, hitpoints: 99 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        await player.openTab(3);
        sent = new SentToPlayer(self(), scene.world);
    }, 240_000);
    afterAll(() => scene.destroy());
    beforeEach(() => self().inventory.clear());

    it("joins the two halves of a key, whichever is used on which, and opens Taverley's chest with it", async () => {
        await put(2914, 3450);
        for (const [half, other] of [
            ['rs:half_of_a_key', 'rs:half_of_a_key:987'],
            ['rs:half_of_a_key:987', 'rs:half_of_a_key'],
        ]) {
            self().inventory.clear();
            self().giveItem(half);
            self().giveItem(other);
            await ticks(1);
            await useOn(half, `item:${self().inventory.findIndex(gameId(other))}`);
            await ticks(2);
            expect(said()).toContain('You join the two halves of the key together.');
            expect([has(half), has(other), has('rs:crystal_key')]).toEqual([0, 0, 1]);
            expect(sent.sounds.splice(0).map(({ id }) => id)).toEqual([soundId('rs:sound/glass_break')]);
            chat.length = 0;
        }
        const chest = await objectOf(CRYSTAL_CHEST);
        await player.click(chest.ref, 'Open');
        await ticks(6);
        expect(said()).toEqual(['This chest is securely locked shut.']);
        expect(sent.sounds.map(({ id }) => id)).toContain(soundId('rs:sound/locked'));

        chat.length = 0;
        sent.sounds.length = 0;
        await useOn('rs:crystal_key', chest.ref);
        await ticks(6);
        // The key in the lock, and no lid
        expect(sent.sounds.map(({ id }) => id)).toEqual([soundId('rs:sound/locked')]);
        expect(said()).toEqual(['You unlock the chest with your key.', 'You find some treasure in the chest!']);
        expect(chat[1].tick - chat[0].tick).toBe(1);
        expect(sent.locs.filter(({ kind, x, y }) => kind === 'set' && x === chest.at.x && y === chest.at.y).map(({ id }) => id)).toEqual([
            CRYSTAL_CHEST + 1,
            CRYSTAL_CHEST,
        ]);
        expect([has('rs:crystal_key'), has('rs:uncut_dragonstone')]).toEqual([0, 1]);
    });

    it("opens the Lava Maze's chest with the muddy key, and what a full pack cannot take lies at the feet", async () => {
        await put(3089, 3861);
        fillPack(self(), { 'rs:muddy_key': 1 });
        await ticks(1);
        const chest = await objectOf(MUDDY_CHEST);
        await player.click(chest.ref, 'Open');
        await ticks(8);
        expect(said()).toEqual(['The chest is locked.']);
        await useOn('rs:muddy_key', chest.ref);
        await ticks(6);
        expect([has('rs:muddy_key'), has('rs:mithril_bar')]).toEqual([0, 1]);
        expect(
            ['rs:law_rune', 'rs:anchovy_pizza:0', 'rs:mithril_dagger', 'rs:coins', 'rs:death_rune', 'rs:chaos_rune', 'rs:uncut_ruby'].map(
                key => atFeet(self(), key),
            ),
        ).toEqual([2, 1, 1, 50, 2, 2, 1]);
    });

    it("banks at the chest in the Duel Arena's hospital, once it is opened, and shuts it", async () => {
        await put(3382, 3269);
        const chest = await objectOf(BANK_CHEST);
        await clickInView(player, time, chest.ref, 'Open');
        await ticks(8);
        const open = await objectOf(BANK_CHEST + 1);
        await clickInView(player, time, open.ref, 'Bank');
        await ticks(6);
        expect((await player.look(0)).interfaces.screen).toBe(BANK);
        self().interfaceState.closeAllSlots();
        await ticks(2);
        await clickInView(player, time, (await objectOf(BANK_CHEST + 1)).ref, 'Shut');
        await ticks(5);
        expect((await player.look(8)).entities.some(entity => entity.type === 'object' && entity.id === BANK_CHEST + 1)).toBe(false);
    });

    it("digs through the rocks to the Ice Queen's lair and out again, tick by tick as recorded", async () => {
        await put(2835, 3520);
        const rocks = await objectOf(ROCKS);
        await clickInView(player, time, rocks.ref, 'Investigate');
        await ticks(6);
        expect(said()).toEqual(['These rocks contain nothing interesting. They are just in the way.']);

        await clickInView(player, time, rocks.ref, 'Mine');
        await ticks(4);
        expect((await new Conversation(player, time).text()).join(' ')).toContain('You need a pickaxe to clear the rockslide.');
        self().interfaceState.closeAllSlots();
        self().giveItem('rs:rune_pickaxe');
        trainedTo(self(), 'mining', 49);
        await ticks(1);
        await clickInView(player, time, rocks.ref, 'Mine');
        await ticks(4);
        expect(said()).toContain('You need a Mining level of 50 to clear the rockslide.');

        trainedTo(self(), 'mining', 50);
        for (const [outside, end] of [
            [
                [2837, 3518],
                [2840, 3517],
            ],
            [
                [2840, 3517],
                [2837, 3518],
            ],
        ]) {
            await put(outside[0], outside[1]);
            await clickInView(player, time, (await objectOf(ROCKS)).ref, 'Mine');
            const path: [number, number[]][] = [];
            for (let tick = 0; tick < 12; tick++) {
                await ticks(1);
                path.push([scene.world.currentTick - 1, tile()]);
            }
            const [first] = swings;
            expect(swings.map(tick => tick - first)).toEqual([0, 2, 4]);
            const stages = sent.locs.filter(({ kind, x, y }) => kind === 'set' && x === rocks.at.x && y === rocks.at.y);
            expect(stages.map(({ id, tick }) => [id, tick - first])).toEqual([
                [472, 1],
                [474, 3],
                [2639, 5],
                [ROCKS, 9],
            ]);
            expect(path.find(([, at]) => at.join() === end.join())![0] - first).toBe(8);
        }
    });

    it.each([
        [15704, 'Search', 3226, 3281, 'The crate is empty.'],
        [15701, 'Search', 3224, 3286, 'The crate is full of machine parts.'],
        [2977, 'Look', 2846, 2992, 'This looks like a large pile of sand.'],
        [2978, 'Look', 2906, 3293, 'This looks like a medium pile of sand.'],
    ])('says what there is to say of %i', async (id, option, x, y, line) => {
        await put(x, y);
        await clickInView(player, time, (await objectOf(id)).ref, option);
        await ticks(8);
        expect(said()).toEqual([line]);
    });
});
