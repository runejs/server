import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { OBELISKS, STONE_REACH } from '@plugins/objects/obelisks/wilderness-obelisks';
import { giveHouse } from '@plugins/skills/construction/owned-house';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Karamjan rum carried out of Musa Point by each kind of teleport (plans/server/review/quests-f2p.md PT-6): "any spell or
 * teleport item" breaks it (OSRS wiki, Transcript:Pirate's Treasure), so the plantation's crate is the only way home for it.
 */
const RUM = 'rs:karamjan_rum';
const BROKEN = 'Your Karamjan rum gets broken and spilled.';
const MUSA_POINT = { x: 2925, y: 3146 };
const SPELLBOOK = 192;
const VARROCK = 12;
const HOUSE = 581;
const HOME = 591;

describe('Karamjan rum and teleports', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 491 });
        scene.placePlayer({ at: MUSA_POINT, skills: { magic: 60 } });
        ({ player, time } = await scene.begin());
        // The spell home takes nobody anywhere who has no house
        giveHouse(self());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Stands on Musa Point with two bottles of rum behind what the teleport takes. */
    const carrying = async (needs: Record<string, number>): Promise<void> => {
        self().teleport(new Position(MUSA_POINT.x, MUSA_POINT.y, 0));
        self().inventory.clear();
        for (const [key, amount] of Object.entries(needs)) {
            self().giveItem({ itemId: gameId(key), amount });
        }
        self().giveItem(gameId(RUM));
        self().giveItem(gameId(RUM));
        await time.advance(3);
    };
    const click = async (tab: number, ref: string, option?: string): Promise<void> => {
        await player.openTab(tab);
        await time.advance(1);
        await player.click(ref, option);
    };
    const spell = (button: number) => () => click(6, `widget:${(SPELLBOOK << 16) | button}`);

    /** Watches until the rum breaks, and for two ticks more. */
    const crossing = async (ticks: number) => {
        const seen: Observation[] = [];
        const broke = () => seen.find(o => o.type === 'message.ReceiveChatboxMessage' && o.message === BROKEN)?.tick;
        for (let tick = 0; tick < ticks && broke() === undefined; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        seen.push(...(await time.advance(2)).observations);
        return {
            broke: broke(),
            lines: seen.filter(o => o.type === 'message.ReceiveChatboxMessage' && o.message === BROKEN).length,
            left: seen.find(o => o.type === 'self.moved')?.tick,
        };
    };

    it('breaks every bottle when a Wilderness obelisk takes them, as they land', async () => {
        const STONE = 14829;
        const { x, y } = OBELISKS[STONE];
        await carrying({});
        self().teleport(new Position(x + STONE_REACH + 1, y + STONE_REACH, 0));
        await time.advance(3);
        const away = ({ at }: { at: { x: number; y: number } }) => Math.abs(at.x - self().position.x) + Math.abs(at.y - self().position.y);
        const stones = (await player.look(6)).entities.filter(({ type, id }) => type === 'object' && id === STONE);
        await clickInView(player, time, stones.sort((a, b) => away(a) - away(b))[0].ref, 'Activate');
        await time.advance(2);
        self().teleport(new Position(x, y, 0));
        await time.advance(1);
        expect(self().inventory.amount(gameId(RUM))).toBe(2);
        const { broke, lines, left } = await crossing(16);
        expect(self().inventory.amount(gameId(RUM))).toBe(0);
        expect(lines).toBe(1);
        expect(left! - broke!).toBe(0);
        const onAPad = Object.values(OBELISKS).some(
            pad => Math.abs(pad.x - self().position.x) <= 1 && Math.abs(pad.y - self().position.y) <= 1,
        );
        expect(onAPad).toBe(true);
    }, 120_000);

    it.each([
        ['a spell', { 'rs:law_rune': 1, 'rs:air_rune': 3, 'rs:fire_rune': 1 }, spell(VARROCK), 0],
        // The line comes the tick before the house does (OSRS recording 1653)
        ["the spell into one's own house", { 'rs:law_rune': 1, 'rs:air_rune': 1, 'rs:earth_rune': 1 }, spell(HOUSE), 1],
        ['the home teleport', {}, spell(HOME), 0],
        ['a tablet', { 'rs:varrock_teleport': 1 }, () => click(3, 'item:0', 'Break'), 0],
        [
            'a charged jewel',
            { 'rs:amulet_of_glory:charged_4': 1 },
            async () => {
                await click(3, 'item:0', 'Rub');
                for (let tick = 0; tick < 8; tick++) {
                    await time.advance(1);
                    const choice = dialogueLine(await player.interfaces(), 'Draynor Village.');
                    if (choice) {
                        await player.click(choice.ref);
                        return;
                    }
                }
                throw new Error('The amulet offered nowhere to go.');
            },
            0,
        ],
    ] as [string, Record<string, number>, () => Promise<void>, number][])(
        'breaks every bottle on %s, and says so once',
        async (_, needs, teleport, ahead) => {
            await carrying(needs);
            expect(self().inventory.amount(gameId(RUM))).toBe(2);
            await teleport();
            const { broke, lines, left } = await crossing(32);
            expect(self().inventory.amount(gameId(RUM))).toBe(0);
            expect(lines).toBe(1);
            expect(left! - broke!).toBe(ahead);
        },
        120_000,
    );

    it('leaves the rum whole when the player only walks', async () => {
        await carrying({});
        await player.walkTo(MUSA_POINT.x + 3, MUSA_POINT.y);
        await time.advance(5);
        expect(self().inventory.amount(gameId(RUM))).toBe(2);
    }, 60_000);
});
