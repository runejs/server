import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** The Ranging Guild's archery competition, from the judge's fee to the ticket merchant's goods, at its own targets. */
describe('the archery competition', () => {
    const RANGE = { x: 2673, y: 3420 };
    const TARGET = 2513;
    const TARGET_WINDOW = 325;
    const EXCHANGE = 278;
    const ENTER = [`Sure, I'll give it a go.`];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let judge: Npc;
    let merchant: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => self().inventory.amount(gameId(key));
    const entry = () => self().savedMetadata.archeryCompetition as { count: number; score: number } | undefined;
    const messages = async (): Promise<string> => (await player.look(0)).chat.map(({ text }) => text).join(' ');

    const talkTo = async (npc: Npc, choices: string[] = []): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(15)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        return talkThrough(player, time, choices, 160);
    };
    const clickTarget = async (): Promise<void> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const target = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === TARGET)!;
        await clickInView(player, time, target.ref, 'Fire-at');
    };
    const quiver = (key: string | null, amount = 0): void =>
        self().equipment.set(equipmentIndex('quiver'), key ? { itemId: gameId(key), amount } : null);
    const standAtRange = async (): Promise<void> => {
        await player.walkTo(RANGE.x, RANGE.y);
        await time.advance(8);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 12 });
        judge = await scene.spawnNpc('rs:competition_judge', { x: 2672, y: 3418 }, 'SOUTH');
        merchant = await scene.spawnNpc('rs:ticket_merchant', { x: 2670, y: 3422 }, 'SOUTH');
        scene.placePlayer({ at: RANGE, skills: { ranged: 40 } });
        ({ player, time } = await scene.begin());
        self().giveItem({ itemId: gameId('rs:coins'), amount: 250 });
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('keeps the targets for the competition', async () => {
        await clickTarget();
        expect(await talkThrough(player, time, [], 40)).toContain('not for practicing');
        expect(entry()).toBeUndefined();
    });

    it('takes the fee for ten arrows', async () => {
        expect(await talkTo(judge, ENTER)).toContain('he gives you 10 bronze arrows');
        expect([held('rs:coins'), held('rs:bronze_arrow')]).toEqual([50, 10]);
    });

    it('asks for a bow and the arrows given', async () => {
        await clickTarget();
        expect(await talkThrough(player, time, [], 40)).toContain('You need a bow');
        self().equipment.set(equipmentIndex('main_hand'), { itemId: gameId('rs:shortbow'), amount: 1 });
        await clickTarget();
        expect(await talkThrough(player, time, [], 40)).toContain('10 bronze arrows I gave you');
        expect(entry()).toEqual({ count: 1, score: 0 });
    });

    it('shows each shot on the target, with its points and experience', async () => {
        self().inventory.remove(self().inventory.findIndex(gameId('rs:bronze_arrow')));
        quiver('rs:bronze_arrow', 10);
        const lines: Record<string, number> = {
            'Missed!': 0,
            'Hit Black!': 10,
            'Hit Blue!': 20,
            'Hit Red!': 30,
            'Hit Yellow!': 50,
            'Bulls-Eye!': 100,
        };
        const before = self().skills.ranged.exp;
        let score = 0;
        for (let shot = 1; shot <= 10; shot++) {
            await clickTarget();
            for (let tick = 0; tick < 12 && (await player.look(0)).interfaces.screen !== TARGET_WINDOW; tick++) {
                await time.advance(1);
            }
            const shown = ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '');
            const line = shown.find(text => text in lines)!;
            score += lines[line];
            expect(entry()).toEqual({ count: shot + 1, score });
            // The window draws the arrows left and the score from these
            expect([(await player.varp(156)).value, (await player.varp(157)).value]).toEqual([shot + 1, score]);
        }
        expect(score).toBeGreaterThan(0);
        expect(self().skills.ranged.exp - before).toBe(score / 2);
        expect(self().getEquippedItem('quiver') ?? null).toBeNull();
    }, 240_000);

    it('pays a ticket for every ten points and offers another go', async () => {
        const { score } = entry()!;
        const said = await talkTo(judge, ENTER);
        expect(said).toContain(`Your score is: ${score}.`);
        expect(said).toContain(`I haven't got the money.`);
        expect(held('rs:archery_ticket')).toBe(score / 10);
        expect(entry()).toBeUndefined();
    });

    it('sells more arrows to a player without any', async () => {
        self().giveItem({ itemId: gameId('rs:coins'), amount: 300 });
        await talkTo(judge, ENTER);
        expect(await talkTo(judge, ['How am I doing so far?'])).toContain(`You haven't started yet.`);
        self().inventory.remove(self().inventory.findIndex(gameId('rs:bronze_arrow')));
        await talkTo(judge, [`Sure, i'll take some.`]);
        await time.advance(1);
        expect([held('rs:coins'), held('rs:bronze_arrow')]).toEqual([50, 10]);
    });

    it('sends a player past the hay bales back behind them', async () => {
        quiver('rs:bronze_arrow', 10);
        const target = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === TARGET)!;
        self().teleport(new Position(target.at.x - 3, target.at.y, 0));
        await time.advance(2);
        await clickTarget();
        await time.advance(3);
        expect(await messages()).toContain('You should probably be behind the hay bales.');
        expect(entry()).toEqual({ count: 1, score: 0 });
    });

    it('sells its goods for tickets, a lot at a time', async () => {
        self().inventory.clear();
        self().giveItem({ itemId: gameId('rs:archery_ticket'), amount: 2100 });
        await standAtRange();
        const seen = (await player.look(15)).entities.find(entity => entity.type === 'npc' && entity.index === merchant.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Trade');
        for (let tick = 0; tick < 12 && (await player.look(0)).interfaces.screen !== EXCHANGE; tick++) {
            await time.advance(1);
        }
        // The lots stand in a grid of eight across, each 32 pixels square and 15 apart
        const pick = async (slot: number, option: string): Promise<void> => {
            await player.menuPick(4 + 76 + slot * 47 + 16, 4 + 65 + 16, option);
            await time.advance(2);
        };
        await pick(2, 'Value');
        expect(await messages()).toContain('2,000 Archery Tickets');
        await pick(4, 'Buy');
        expect(await messages()).toContain("You'd need 2,400 Archery Tickets to buy that.");
        await pick(2, 'Buy');
        expect([held('rs:rune_arrow'), held('rs:archery_ticket')]).toEqual([50, 100]);
        // A full inventory, but the last of the tickets make room
        while (self().giveItem('rs:shortbow')) {}
        await pick(3, 'Buy');
        expect([held('rs:coif'), held('rs:archery_ticket')]).toEqual([1, 0]);
    });
});
