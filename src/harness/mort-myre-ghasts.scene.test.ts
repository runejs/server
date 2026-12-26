import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/** Mort Myre as a player without Nature Spirit meets it: a ghast at the food, or at them, and the swamp every two minutes. */
describe('Mort Myre', () => {
    const DEEP = new Position(3445, 3449, 0);
    const GATE = new Position(3443, 3455, 0);
    const MISS = 'An attacking Ghast just misses you.';
    const ROT = 'You feel something attacking your backpack, and smell a terrible stench.';
    const DRAIN = 'A supernatural force draws energy from you.';
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let ghast: Npc;
    const said: { tick: number; line: string }[] = [];
    /** What the client is told while a ghast is waited for: of each tick its sounds and its lines. */
    const told = new Map<number, (number | string)[]>();
    const [GHAST_ATTACK, FOOD_ROT] = [433, 1494];
    /** The unarmed player's block, and a hit on them. */
    const BLOCKS = 'moves 424';
    const HURT = 'hurt';
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));

    /** Waits, whole, until a ghast's attack ends in this line, and returns every attack's tick on the way. */
    const until = async (line: string): Promise<number[]> => {
        const from = said.length;
        for (let tick = 0; tick < 1500 && !said.slice(from).some(each => each.line === line); tick++) {
            for (const { tick, type, soundId, message, id } of (await time.advance(1)).observations) {
                const what =
                    type === 'message.PlaySound'
                        ? Number(soundId)
                        : type === 'message.ReceiveChatboxMessage'
                          ? String(message)
                          : type === 'self.animation'
                            ? `moves ${id}`
                            : type === 'self.hit'
                              ? HURT
                              : undefined;
                if (what !== undefined) {
                    told.set(tick, [...(told.get(tick) ?? []), what]);
                }
            }
        }
        const heard = said.slice(from).filter(each => [MISS, ROT, DRAIN].includes(each.line));
        expect(heard.at(-1)?.line).toBe(line);
        return heard.map(({ tick }) => tick);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 53 });
        scene.placePlayer({ at: { x: 3222, y: 3222 }, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        const { outgoingPackets } = self();
        const { chatboxMessage } = outgoingPackets;
        jest.spyOn(outgoingPackets, 'chatboxMessage').mockImplementation(line => {
            said.push({ tick: scene.world.currentTick, line });
            chatboxMessage.call(outgoingPackets, line);
        });
        self().inventory.clear();
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("has a ghast's attack in the client's cache", async () => {
        expect((await player.animation(1093)) as { exists: boolean }).toMatchObject({ exists: true });
    });

    it('rots a food, and leaves the player in peace for 26 ticks after each attack', async () => {
        self().teleport(DEEP.copy());
        ghast = await scene.world.spawnNpc('rs:ghast', new Position(DEEP.x + 2, DEEP.y - 1, 0), 'WEST', 5, self().instance, {
            respawn: false,
        });
        self().giveItem('rs:lobster');
        self().giveItem('rs:bronze_dagger');
        const ticks = await until(ROT);
        expect(held().sort()).toEqual([gameId('rs:rotten_food'), gameId('rs:bronze_dagger')].sort());
        const gaps = ticks.slice(1).map((tick, i) => tick - ticks[i]);
        expect(Math.min(...gaps, 26)).toBeGreaterThanOrEqual(26);
    }, 300_000);

    it("leaves a pie's dish", async () => {
        self().inventory.clear();
        self().giveItem('rs:meat_pie:0');
        await until(ROT);
        expect(held().sort()).toEqual([gameId('rs:pie_dish'), gameId('rs:rotten_food')].sort());
    }, 300_000);

    it("is heard in the blow's own tick, and the food as it rots", () => {
        const blows = [...told.values()].filter(tick => [MISS, ROT].some(line => tick.includes(line)));
        expect(blows.length).toBeGreaterThanOrEqual(2);
        for (const blow of blows) {
            const sounds = blow.filter(what => typeof what === 'number');
            expect(sounds).toEqual(blow.includes(ROT) ? [GHAST_ATTACK, FOOD_ROT] : [GHAST_ATTACK]);
        }
        // And at no other time
        expect([...told.values()].filter(tick => tick.includes(GHAST_ATTACK))).toHaveLength(blows.length);
    });

    it('takes 1 to 3 hitpoints from a player with no food', async () => {
        self().inventory.clear();
        self().skills.setLevel('hitpoints', 50);
        await until(DRAIN);
        const [[blow]] = [...told].filter(([, tick]) => tick.includes(DRAIN));
        // Recorded 20 times: a tick after the blow, and not with it. The hit itself is asked, as the swamp takes hitpoints too
        expect(told.get(blow)).not.toContain(HURT);
        const [hit] = (await time.advance(1)).observations.filter(({ type }) => type === 'self.hit');
        expect(hit?.tick).toBe(blow + 1);
        expect(Number(hit.damage)).toBeGreaterThanOrEqual(1);
        expect(Number(hit.damage)).toBeLessThanOrEqual(3);
        ghast.despawn();
    }, 300_000);

    it('is blocked by the player, whether it misses, rots or hurts, as the swamp is as it decays them, and at no other time', () => {
        const blows = [...told.values()].filter(tick => tick.includes(GHAST_ATTACK));
        expect(blows.length).toBeGreaterThanOrEqual(3);
        expect(blows.filter(tick => !tick.includes(BLOCKS))).toEqual([]);
        const others = [...told.values()].filter(tick => tick.includes(BLOCKS) && !tick.includes(GHAST_ATTACK));
        expect(others.filter(tick => !tick.includes('The swamp decays you!'))).toEqual([]);
    });

    it('decays a player every two minutes, not one with a blessed sickle, and lets go of one who left by the gate', async () => {
        const decay = 'The swamp decays you!';
        const shield = 'The blessed sickle prevents the swamp from decaying you.';
        const heard = (line: string) => said.filter(each => each.line === line);
        // Out by the gate and in again: a count from the start
        self().teleport(new Position(GATE.x, GATE.y, 0));
        await time.advance(2);
        await player.walkTo(GATE.x, GATE.y + 1);
        await time.advance(4);
        said.length = 0;
        await player.walkTo(GATE.x, GATE.y);
        await time.advance(2);
        const entered = scene.world.currentTick;
        self().skills.setLevel('hitpoints', 50);
        const { observations } = await time.advance(202);
        expect(heard(decay)).toHaveLength(1);
        // Recorded three times (1638 t1214, t1414, t3113): the line, the block and the stench, and the hitpoints a tick after
        const line = observations.find(({ type, message }) => type === 'message.ReceiveChatboxMessage' && message === decay);
        const hits = observations.filter(({ type }) => type === 'self.hit');
        expect(hits.map(({ tick }) => tick - line!.tick)).toEqual([1]);
        expect(heard(decay)[0].tick - entered).toBeGreaterThanOrEqual(196);
        expect(self().skills.hitpoints.level).toBeLessThan(50);

        self().giveItem('rs:silver_sickle_b');
        await time.advance(200);
        expect([heard(decay).length, heard(shield).length]).toEqual([1, 1]);

        await player.walkTo(GATE.x, GATE.y + 1);
        await time.advance(210);
        expect(heard('The swamp decay effect is now over.')).toEqual([]);
        expect([heard(decay).length, heard(shield).length]).toEqual([1, 1]);
    }, 300_000);

    it('tells one who left another way that it is over', async () => {
        said.length = 0;
        self().inventory.clear();
        self().teleport(DEEP.copy());
        await time.advance(5);
        self().teleport(new Position(3222, 3222, 0));
        await time.advance(205);
        expect(said.map(({ line }) => line)).toContain('The swamp decay effect is now over.');
        expect(said.map(({ line }) => line)).not.toContain('The swamp decays you!');
    }, 300_000);
});
