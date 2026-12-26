import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { FrameRecorder } from './frames';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The Ranging Guild's archery competition as a player has it, with the world's own judge and merchants: from the judge's fee to the
 * merchant's goods, by Jagex's page of it (manual, article 1983, 2 November 2006).
 */
describe('the archery competition', () => {
    const RANGE = { x: 2673, y: 3420 };
    const AT_THE_MERCHANTS = { x: 2658, y: 3428 };
    const TARGET = 2513;
    const TARGET_WINDOW = { id: 325, close: 88 };
    const EXCHANGE = 278;
    const INVENTORY_TAB = 3;
    const ENTER = [`Sure, I'll give it a go.`];
    /** Jagex's table: what is said of a shot, its points, and its experience. */
    const SCORES: Record<string, [points: number, experience: number]> = {
        'Missed!': [0, 0],
        'Hit Black!': [10, 5],
        'Hit Blue!': [20, 10],
        'Hit Red!': [30, 15],
        'Hit Yellow!': [50, 25],
        'Bulls-Eye!': [100, 50],
    };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const frames = new FrameRecorder('archery-competition', 'The butts, a shot in the air, the target shown, and the merchant.');
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => self().inventory.amount(gameId(key));
    const entry = () => self().savedMetadata.archeryCompetition as { count: number; score: number } | undefined;
    const messages = async (): Promise<string> => (await player.look(0)).chat.map(({ text }) => text).join(' ');
    const screen = async (): Promise<number | null> => (await player.look(0)).interfaces.screen;
    const nearest = (key: string): Npc =>
        scene.world
            .findNpcsByKey(key)
            .sort((one, other) => one.position.distanceBetween(self().position) - other.position.distanceBetween(self().position))[0];

    const clickNpc = async (npc: Npc, option: string): Promise<void> => {
        const seen = (await player.look(15)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };
    const talkToJudge = async (choices: string[] = []): Promise<string> => {
        await clickNpc(nearest('rs:competition_judge'), 'Talk-to');
        return talkThrough(player, time, choices, 160);
    };
    const targetInSight = async () => (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === TARGET)!;
    const clickTarget = async (): Promise<void> => clickInView(player, time, (await targetInSight()).ref, 'Fire-at');
    const wield = async (key: string): Promise<void> => {
        await player.openTab(INVENTORY_TAB);
        await player.click(`item:${self().inventory.findIndex(gameId(key))}`, 'Wield');
        await time.advance(2);
    };
    const walk = async ({ x, y }: { x: number; y: number }): Promise<void> => {
        for (let clicks = 0; clicks < 6 && !(self().position.x === x && self().position.y === y); clicks++) {
            await player.walkTo(x, y);
            await time.advance(12);
        }
        expect(self().position).toMatchObject({ x, y });
    };
    /** The cross has its button only while the mouse is on it, so that is where it goes first. */
    const closeTheTarget = async (): Promise<void> => {
        const cross = ((await player.interfaces()).widgets.screen ?? []).find(
            ({ id }) => id === ((TARGET_WINDOW.id << 16) | TARGET_WINDOW.close),
        )!;
        const [x, y] = [cross.x + cross.width / 2, cross.y + cross.height / 2].map(Math.floor);
        for (let looks = 0; looks < 3 && (await player.menuAt(x, y)).menu[0]?.option !== 'Close'; looks++) {
            await time.advance(1);
        }
        await player.press(x, y);
        await time.advance(1);
        expect(await screen()).toBeNull();
    };
    const shown = async (window: number): Promise<void> => {
        for (let tick = 0; tick < 12 && (await screen()) !== window; tick++) {
            await time.advance(1);
        }
        expect(await screen()).toBe(window);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 12, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: RANGE,
            skills: { ranged: 40 },
            inventory: [{ itemId: gameId('rs:coins'), amount: 250 }, gameId('rs:shortbow')],
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        frames.finish();
        await scene?.destroy();
    });

    it('keeps the targets for the competition', async () => {
        await frames.capture(player, 0, 'The butts from behind the hay bales, and the judge.');
        await clickTarget();
        const said = await talkThrough(player, time, [], 40);
        // The judge walks about, and answers for his targets when he is near enough
        expect(`${said} ${await messages()}`).toMatch(/not for practicing|Maybe you should ask before using those/);
        expect(entry()).toBeUndefined();
    });

    it('tells its rules, and takes the fee for ten arrows', async () => {
        const said = await talkToJudge(['What are the rules?', ...ENTER]);
        expect(said).toContain(`At the end you'll be awarded 1 ticket for every 10 points.`);
        expect(said).toContain('he gives you 10 bronze arrows');
        expect([held('rs:coins'), held('rs:bronze_arrow')]).toEqual([50, 10]);
    }, 200_000);

    it('asks for a bow and the arrows given', async () => {
        await walk(RANGE);
        await clickTarget();
        expect(`${await talkThrough(player, time, [], 40)} ${await messages()}`).toMatch(/You need a bow|A bow might help here/);
        await wield('rs:shortbow');
        await clickTarget();
        expect(`${await talkThrough(player, time, [], 40)} ${await messages()}`).toMatch(
            /10 bronze arrows I gave you|You'll be needing those bronze arrows/,
        );
        expect(entry()).toEqual({ count: 1, score: 0 });
    }, 200_000);

    it('shows each shot on the target, with its points and experience', async () => {
        await wield('rs:bronze_arrow');
        await walk(RANGE);
        const before = self().skills.ranged.exp;
        let [score, experience] = [0, 0];
        for (let shot = 1; shot <= 10; shot++) {
            await clickTarget();
            await time.advance(1);
            if (shot === 1) {
                await frames.capture(player, shot, 'The first arrow on its way.');
            }
            await shown(TARGET_WINDOW.id);
            const line = ((await player.interfaces()).widgets.screen ?? []).map(({ text }) => text ?? '').find(text => text in SCORES)!;
            await frames.capture(player, shot, `Shot ${shot}: ${line}`);
            score += SCORES[line][0];
            experience += SCORES[line][1];
            expect(entry()).toEqual({ count: shot + 1, score });
            // The window draws the arrows left and the score from these
            expect([(await player.varp(156)).value, (await player.varp(157)).value]).toEqual([shot + 1, score]);
            await closeTheTarget();
        }
        expect(score).toBeGreaterThan(0);
        expect(self().skills.ranged.exp - before).toBe(experience);
        expect(self().getEquippedItem('quiver') ?? null).toBeNull();
    }, 400_000);

    it('pays a ticket for every ten points and offers another go', async () => {
        const { score } = entry()!;
        const said = await talkToJudge(ENTER);
        expect(said).toContain(`Your score is: ${score}.`);
        expect(said).toContain(`I haven't got the money.`);
        expect(held('rs:archery_ticket')).toBe(score / 10);
        expect(entry()).toBeUndefined();
    }, 200_000);

    it('sells more arrows to a player without any', async () => {
        self().giveItem({ itemId: gameId('rs:coins'), amount: 300 });
        await talkToJudge(ENTER);
        expect(await talkToJudge(['How am I doing so far?'])).toContain(`You haven't started yet.`);
        await player.openTab(INVENTORY_TAB);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:bronze_arrow'))}`, 'Drop');
        await time.advance(2);
        expect(held('rs:bronze_arrow')).toBe(0);
        await talkToJudge([`Sure, i'll take some.`]);
        await time.advance(1);
        expect([held('rs:coins'), held('rs:bronze_arrow')]).toEqual([50, 10]);
    }, 300_000);

    it('sends a player past the hay bales back behind them', async () => {
        await wield('rs:bronze_arrow');
        const { at } = await targetInSight();
        await player.walkTo(at.x - 3, at.y);
        await time.advance(20);
        await clickTarget();
        await time.advance(3);
        const beyond = Math.max(Math.abs(self().position.x - at.x), Math.abs(self().position.y - at.y)) < 5;
        expect(beyond).toBe(true);
        expect(await messages()).toContain('You should probably be behind the hay bales.');
        expect(entry()).toEqual({ count: 1, score: 0 });
    }, 200_000);

    it('sells its goods for tickets, a lot at a time', async () => {
        self().inventory.clear();
        self().giveItem({ itemId: gameId('rs:archery_ticket'), amount: 2050 });
        await walk(AT_THE_MERCHANTS);
        await clickNpc(nearest('rs:ticket_merchant'), 'Trade');
        await shown(EXCHANGE);
        await frames.capture(player, 0, "The merchants' window with its six lots.");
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
        expect([held('rs:rune_arrow'), held('rs:archery_ticket')]).toEqual([50, 50]);
        // A full inventory, but the last of the tickets make room
        while (self().giveItem('rs:shortbow')) {}
        await pick(3, 'Buy');
        expect([held('rs:coif'), held('rs:archery_ticket')]).toEqual([1, 0]);
    }, 200_000);
});
