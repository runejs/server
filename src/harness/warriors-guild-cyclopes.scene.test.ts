import { gameId } from '@engine/config/item-keys';
import * as rng from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { hitpointsOf, isDying, setHitpoints, underAttackBy } from '@plugins/combat/core/combat-state';
import { CYCLOPES, DEFENDERS } from '@plugins/minigames/warriors-guild/cyclopes';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { quester } from './util/quester';
import { SentToPlayer } from './util/sent';

/**
 * Kamfreena's floor of the Warriors' Guild (Jagex's manual, article 2626), as recorded from the first defender to the last (OSRS 3276):
 * the hundred tokens at the door, ten at the step in and ten a minute, and each defender after the one she was shown.
 */
describe("Kamfreena's floor of the Warriors' Guild", () => {
    const TOKEN = 'rs:warrior_guild_token';
    const FRONT = { x: 2845, y: 3540, level: 2 };
    const DOOR = { x: 2847, y: 3540 };
    const WIND_STRIKE = `widget:${192 << 16}`;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let q: ReturnType<typeof quester>;

    const isIn = (): boolean => q.me().position.x >= 2847;
    const lines = (seen: Observation[]): string[] =>
        seen.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));
    const crumbles = (seen: Observation[]): number[] =>
        seen
            .filter(
                ({ type, message }) => type === 'message.ReceiveChatboxMessage' && String(message) === '10 of your tokens crumble away.',
            )
            .map(({ tick }) => tick);
    const triesDoor = async (): Promise<Observation[]> => {
        await q.clicks(15641, DOOR, 'Open');
        return (await time.advance(5)).observations;
    };
    /** In by a first word with her at the door and a second try, or by a defender shown to her. */
    const goesIn = async (shows?: string): Promise<void> => {
        await q.goTo(FRONT);
        if (shows) {
            await q.uses(shows, `npc:${q.near('rs:kamfreena').worldIndex}`);
        } else {
            await q.clicks(15641, DOOR, 'Open');
        }
        await talkThrough(player, time, [], 60);
        // She may have let some out for them before: then the first try was enough
        if (!isIn()) {
            await triesDoor();
        }
        expect(isIn()).toBe(true);
    };
    /** Those about, the nearest first. */
    const cyclopes = (): Npc[] =>
        scene.world.npcList
            .filter((npc): npc is Npc => !!npc?.exists && CYCLOPES.includes(npc.key) && !isDying(npc))
            .sort((a, b) => a.position.distanceBetween(q.me().position) - b.position.distanceBetween(q.me().position));
    /** Whoever is striking the player, for no other may be fought then; else the nearest. */
    const foe = (): Npc => (underAttackBy(q.me())[0] as Npc | undefined) ?? cyclopes()[0];
    const fells = async (): Promise<void> => {
        const said: string[] = [];
        for (let tries = 0; tries < 10; tries++) {
            const cyclops = foe();
            const whole = hitpointsOf(cyclops);
            setHitpoints(cyclops, 1);
            await clickInView(player, time, `npc:${cyclops.worldIndex}`, 'Attack');
            // Another may strike first: "I'm already under attack."
            said.push(...lines(await q.until(() => !cyclops.exists || isDying(cyclops), 20)));
            setHitpoints(q.me(), 99);
            if (!cyclops.exists || isDying(cyclops)) {
                await time.advance(6);
                return;
            }
            // Not to fall beside the one of the next try, with a defender of its own
            setHitpoints(cyclops, whole);
        }
        throw new Error(`No cyclops fell in ten tries: ${said.join(' | ')}`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 4291, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: FRONT, skills: { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 99, ranged: 99 } });
        ({ player, time } = await scene.begin());
        q = quester(scene, player, time);
        await time.advance(3);
    }, 300_000);

    beforeEach(() => {
        q.me().interfaceState.closeAllSlots();
        q.me().inventory.clear();
        q.me().equipment.set(3, { itemId: gameId('rs:rune_scimitar'), amount: 1 });
        q.me().equipmentChanged();
        setHitpoints(q.me(), 99);
        delete q.me().savedMetadata.warriorsGuildDefender;
    });

    afterEach(() => jest.restoreAllMocks());

    afterAll(async () => {
        await scene.destroy();
    });

    it('has twelve cyclopes about', () => {
        const there = scene.world.npcList.filter(npc => npc?.exists && CYCLOPES.includes(npc.key));
        expect(there).toHaveLength(12);
        expect(there.every(npc => npc.position.level === 2)).toBe(true);
    });

    it('turns away a player with 99 tokens', async () => {
        await q.goTo(FRONT);
        q.give({ [TOKEN]: 99 });
        await q.clicks(15641, DOOR, 'Open');
        expect(await talkThrough(player, time, [], 30)).toContain("You don't have enough Warrior Guild Tokens");
        await triesDoor();
        expect([isIn(), q.held(TOKEN)]).toEqual([false, 99]);
    }, 180_000);

    it('lets in one with 100 at the second try, for ten, and takes ten more every hundred ticks', async () => {
        await q.goTo(FRONT);
        q.give({ [TOKEN]: 120 });
        await q.clicks(15641, DOOR, 'Open');
        expect(await talkThrough(player, time, [], 60)).toContain("since you haven't shown me a defender");
        expect([isIn(), q.held(TOKEN)]).toEqual([false, 120]);
        const seen = await triesDoor();
        expect([isIn(), q.held(TOKEN)]).toEqual([true, 110]);
        for (let tick = 0; tick < 210; tick++) {
            setHitpoints(q.me(), 99);
            seen.push(...(await time.advance(1)).observations);
        }
        const paid = crumbles(seen);
        expect(paid.slice(1).map((tick, i) => tick - paid[i])).toEqual([100, 100]);
        expect(q.held(TOKEN)).toBe(90);
    }, 300_000);

    it('puts out whoever stays a minute after their last token', async () => {
        q.give({ [TOKEN]: 100 });
        await goesIn();
        q.me().inventory.clear();
        const spent: string[] = [];
        const upTo = async (done: () => boolean, ticks: number): Promise<void> => {
            for (let tick = 0; tick < ticks && !done(); tick++) {
                setHitpoints(q.me(), 99);
                spent.push(...lines((await time.advance(1)).observations));
            }
        };
        const words = async (): Promise<string> => {
            const { widgets } = await player.interfaces();
            return [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].map(({ text }) => text ?? '').join(' ');
        };
        // As it is sent: among cyclopes a blow of that very tick may shut her box before it is seen
        const sent = new SentToPlayer(q.me(), scene.world);
        const isTold = (): boolean => sent.strings.some(({ text }) => text.includes('Your time is up'));
        await upTo(isTold, 110);
        expect([isIn(), isTold()]).toEqual([true, true]);
        await upTo(() => !isIn(), 110);
        await time.advance(1);
        expect(isIn()).toBe(false);
        expect(await words()).toContain('Next time, please leave');
        expect(spent).not.toContain('10 of your tokens crumble away.');
    }, 300_000);

    it('has each defender dropped after the one before it was shown to her, and rune again after rune', async () => {
        // The one die of one in fifty comes up; every other falls as it may
        const dice = rng.randomBetween;
        jest.spyOn(rng, 'randomBetween').mockImplementation((low, high) => (low === 1 && high === 50 ? 1 : dice(low, high)));
        for (const [place, key] of [...DEFENDERS, DEFENDERS[6]].entries()) {
            const shows = place === 0 ? undefined : DEFENDERS[place - 1];
            q.me().inventory.clear();
            q.give({ [TOKEN]: 200, ...(shows ? { [shows]: 1 } : {}) });
            await goesIn(shows);
            q.me().inventory.clear();
            q.give({ [TOKEN]: 200 });
            await fells();
            const lying = (await player.look(12)).groundItems.filter(({ id }) => DEFENDERS.some(each => gameId(each) === id));
            expect([key, lying.map(({ id }) => id)]).toEqual([key, [gameId(key)]]);
            await player.click(lying[0].ref, 'Take');
            await q.until(() => q.held(key) > 0, 20);
            expect([key, q.held(key)]).toEqual([key, 1]);
        }
    }, 900_000);

    it('remembers one who has lost them all, and starts them at bronze', async () => {
        q.me().savedMetadata.warriorsGuildDefender = true;
        await q.goTo(FRONT);
        q.give({ [TOKEN]: 100 });
        await q.clicks(15641, DOOR, 'Open');
        expect(await talkThrough(player, time, [], 60)).toContain("You don't have the defender you earned last time.");
    }, 180_000);

    it('has no spell hurt them', async () => {
        q.give({ [TOKEN]: 100, 'rs:air_rune': 50, 'rs:mind_rune': 50 });
        // The spell alone, and no blow in return for the cyclops's own: from before they are in, for one may strike at the door
        q.me().settings.autoRetaliateEnabled = false;
        await goesIn();
        const said: string[] = [];
        let casts = 0;
        for (let tries = 0; tries < 20 && casts < 4; tries++) {
            await player.openTab(6);
            await time.advance(1);
            await player.scroll(WIND_STRIKE);
            await player.click(WIND_STRIKE);
            const cyclops = foe();
            const [before, runes] = [hitpointsOf(cyclops), q.held('rs:mind_rune')];
            await clickInView(player, time, `npc:${cyclops.worldIndex}`, 'Cast');
            said.push(...lines(await q.until(() => q.held('rs:mind_rune') < runes, 8)));
            said.push(...(await q.told(5)));
            // Another may strike first, and then this one is not to be fought: "I'm already under attack."
            if (q.held('rs:mind_rune') < runes) {
                casts++;
                // What heals of itself meanwhile is no matter
                expect(hitpointsOf(cyclops)).toBeGreaterThanOrEqual(before);
            }
            setHitpoints(q.me(), 99);
        }
        expect([said, casts]).toEqual([said, 4]);
    }, 300_000);
});
