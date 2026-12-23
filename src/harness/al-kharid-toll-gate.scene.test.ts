import type { Player as ServerPlayer } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { PlayerChannel as Player } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The toll gate between Lumbridge and Al-Kharid, as 2004Scape's border_gate.rs2 has it: 10 coins to a border guard,
 * and through. A player with 20 coins asks the guard on the Lumbridge side and is walked through the gate; then
 * opens the gate from the Al-Kharid side, pays that side's guard and goes back. A player with 9 coins is turned away,
 * and one paying at the gate with Pay-toll goes straight through.
 */
const COINS = 995;
const WEST_GUARD = 925;
const LEFT_GATE = 2882;
const LEFT_LEAF = 1562;
const RIGHT_LEAF = 1563;

/** Each line was shown, wrapped over the chatbox's lines or not. */
const expectSaid = (said: string[], lines: string[]): void => {
    const shown = said.join(' ');
    for (const line of lines) {
        expect(shown).toContain(line);
    }
};

/** A border guard on each side of the gate, where 2004Scape's maps put them. */
const guards = async (scene: Scene): Promise<void> => {
    await scene.spawnNpc('rs:border_guard', { x: 3267, y: 3226 });
    await scene.spawnNpc('rs:border_guard:926', { x: 3268, y: 3226 });
};

describe('the Al-Kharid toll gate', () => {
    let scene: Scene;
    let player: Player;
    let time: Lockstep;
    let me: ServerPlayer;
    let chat: Conversation;
    /**
     * The gate each tick: the open leaves the server has west of it (the client draws them, but they have no name for
     * a look to list), whether the client still draws the shut gate, and where the player stands.
     */
    const seen: { tick: number; leaves: string[]; shutGateDrawn: boolean; at: string }[] = [];

    const at = (): string => `${me.position.x},${me.position.y},${me.position.level}`;
    const coins = (): number => me.inventory.amount(COINS);

    /** Advances tick by tick, noting the open leaves the client draws, until the player stands at `to`. */
    const watchUntilAt = async (to: string, maxTicks = 12): Promise<void> => {
        for (let i = 0; i < maxTicks; i++) {
            const look = await player.look(4);
            const leaves = [
                [LEFT_LEAF, 3267, 3227],
                [RIGHT_LEAF, 3267, 3228],
            ]
                .filter(([id, x, y]) => scene.world.findObjectAtLocation(me, id, new Position(x, y, 0)).object !== null)
                .map(([id, x, y]) => `${id}@${x},${y}`);
            const shutGateDrawn = look.entities.some(entity => entity.type === 'object' && entity.id === LEFT_GATE);
            seen.push({ tick: time.tick, leaves, shutGateDrawn, at: at() });
            if (at() === to) {
                return;
            }
            await time.advance(1);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 41 });
        await guards(scene);
        scene.placePlayer({ at: { x: 3266, y: 3227 }, inventory: [{ itemId: COINS, amount: 20 }] });
        ({ player, time } = await scene.begin());
        me = scene.world.findPlayer(scene.username)!;
        chat = new Conversation(player, time);
        await time.advance(2);
    }, 120_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("pays the Lumbridge side's guard 10 coins and is walked through the gate into Al-Kharid", async () => {
        const guard = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.id === WEST_GUARD)!;
        await player.click(guard.ref, 'Talk-to');
        const said = await chat.through(['Yes, ok.']);
        expectSaid(said, ['Can I come through this gate?', 'You must pay a toll of 10 gold coins to pass.', 'Yes, ok.']);
        expect(coins()).toBe(10);
        await watchUntilAt('3268,3227,0');
        expect(at()).toBe('3268,3227,0');
        expect((await player.look(0)).chat.map(line => line.text)).toContain('You pay the guard.');
    }, 120_000);

    it('swings both leaves open west of the gate as the player goes through, the shut gate gone', () => {
        const through = seen.find(look => look.at === '3268,3227,0')!;
        expect(through.leaves).toEqual([`${LEFT_LEAF}@3267,3227`, `${RIGHT_LEAF}@3267,3228`]);
        expect(through.shutGateDrawn).toBe(false);
    });

    it('shuts the gate again three ticks on', async () => {
        await time.advance(4);
        const look = await player.look(4);
        expect(look.entities.filter(entity => entity.type === 'object' && (entity.id === LEFT_LEAF || entity.id === RIGHT_LEAF))).toEqual(
            [],
        );
        expect(look.entities.some(entity => entity.type === 'object' && entity.id === LEFT_GATE)).toBe(true);
    }, 60_000);

    it("opens the gate from the Al-Kharid side, pays that side's guard and goes back to Lumbridge", async () => {
        const gate = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === LEFT_GATE)!;
        await player.click(gate.ref, 'Open');
        const said = await chat.through(['Yes, ok.']);
        expectSaid(said, ['Can I come through this gate?', 'You must pay a toll of 10 gold coins to pass.']);
        expect(coins()).toBe(0);
        await watchUntilAt('3267,3227,0');
        expect(at()).toBe('3267,3227,0');
    }, 120_000);
});

describe('the Al-Kharid toll gate, short of the toll', () => {
    let scene: Scene;

    afterAll(async () => {
        await scene.destroy();
    });

    it('turns away a player with fewer than 10 coins, who stays in Lumbridge', async () => {
        scene = await Scene.create({ seed: 42 });
        await guards(scene);
        scene.placePlayer({ at: { x: 3266, y: 3227 }, inventory: [{ itemId: COINS, amount: 9 }] });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        await time.advance(2);
        const guard = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.id === WEST_GUARD)!;
        await player.click(guard.ref, 'Talk-to');
        const said = await new Conversation(player, time).through(['Yes, ok.']);
        expectSaid(said, ["Oh dear, I don't actually seem to have enough money."]);
        await time.advance(6);
        expect(me.inventory.amount(COINS)).toBe(9);
        expect(me.position.x).toBeLessThan(3268);
    }, 180_000);
});

describe('the Al-Kharid toll gate, paid with Pay-toll', () => {
    let scene: Scene;

    afterAll(async () => {
        await scene.destroy();
    });

    it('takes the toll at the gate without a talk, and lets the player through', async () => {
        scene = await Scene.create({ seed: 43 });
        await guards(scene);
        scene.placePlayer({ at: { x: 3266, y: 3227 }, inventory: [{ itemId: COINS, amount: 10 }] });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        await time.advance(2);
        const gate = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === LEFT_GATE)!;
        await player.click(gate.ref, 'Pay-toll(10gp)');
        for (let i = 0; i < 8 && me.position.x !== 3268; i++) {
            await time.advance(1);
        }
        expect(`${me.position.x},${me.position.y}`).toBe('3268,3227');
        expect(me.inventory.amount(COINS)).toBe(0);
        expect((await player.look(0)).chat.map(line => line.text)).toContain('You quickly pay the 10 gold toll and go through the gates.');
    }, 180_000);

    it('takes nothing from a friend of Al-Kharid, whom the guards let through', async () => {
        await scene.destroy();
        scene = await Scene.create({ seed: 44 });
        await guards(scene);
        scene.placePlayer({
            at: { x: 3266, y: 3227 },
            inventory: [{ itemId: COINS, amount: 10 }],
            quests: { 'rs:prince_ali_rescue': 'complete' },
        });
        const { player, time } = await scene.begin();
        const me = scene.world.findPlayer(scene.username)!;
        await time.advance(2);
        const gate = (await player.look(4)).entities.find(entity => entity.type === 'object' && entity.id === LEFT_GATE)!;
        await player.click(gate.ref, 'Pay-toll(10gp)');
        for (let i = 0; i < 8 && me.position.x !== 3268; i++) {
            await time.advance(1);
        }
        expect([me.position.x, me.inventory.amount(COINS)]).toEqual([3268, 10]);
        expect((await player.look(0)).chat.map(line => line.text)).toContain('The guards let you through for free.');
    }, 180_000);
});
