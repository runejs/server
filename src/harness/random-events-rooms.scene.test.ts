import { gameId } from '@engine/config/config-handler';
import { tabIndex } from '@engine/interface/interface-state';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { bringEvent, eventWith } from '@plugins/random-events/core/events';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { atFeet, fillPack } from './util/full-pack';
import { leaveRoom } from './util/leave-room';

/**
 * The random events that take a player to a room (plans/server/review/random-events.md, part 4): the drill demon, the mime and the
 * quiz. Each played as a player plays it, with a wrong answer among the right ones; and the ways a stay ends badly, none of which
 * costs the player a thing: a logout, a death, a full pack.
 */
const FIELD = new Position(3222, 3218, 0);
const SIGNS = 531;
const MATS = [3160, 3162, 3164, 3166];
const ORDERS = ['jog on that mat', 'give me sit ups', 'give me push ups', 'doing star jumps'];
const EXERCISES = [2764, 2763, 2762, 2761];
const EMOTES: Record<number, string> = {
    860: 'Cry',
    857: 'Think',
    861: 'Laugh',
    866: 'Dance',
    1130: 'Climb Rope',
    1129: 'Lean on air',
    1128: 'Glass Wall',
    1131: 'Glass Box',
};
const CHEER = 862;
const CRY = 860;
const BOW = 858;
const ACT_TICKS = 7;

describe('a random event in a room of its own', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const pack = (): string => JSON.stringify(me().inventory.items);
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const isHome = (): boolean => me().position.equals(FIELD) && me().instance === scene.world.globalInstance;
    const tabsShut = (): boolean => [tabIndex.inventory, tabIndex.spells].every(tab => me().sidebarWidget(tab) === null);
    const hosts = (key: string): Npc[] => scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key === key);

    /** Taken, as far as standing there. */
    const taken = async (key: string): Promise<Observation[]> => {
        expect(bringEvent(me(), key)).toBe(true);
        const seen: Observation[] = [];
        for (let tick = 0; tick < 12 && me().instance === scene.world.globalInstance; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(me().instance).not.toBe(scene.world.globalInstance);
        await time.advance(3);
        return seen;
    };
    /** What the player has open, until it says this. */
    const continues = async (text: string): Promise<void> => {
        await talk.until(text, 20);
        await talk.answer('Click here to continue');
    };

    /** One drill, on the right mat or the next one. */
    const drill = async (right: boolean): Promise<Observation[]> => {
        // The page before it ends in "private!" too, and the client shows it a tick longer
        let wanted = -1;
        for (let tick = 0; tick < 20 && wanted === -1; tick++) {
            const said = (await talk.text()).join(' ');
            wanted = ORDERS.findIndex(order => said.includes(order));
            if (wanted === -1) {
                await time.advance(1);
            }
        }
        expect(wanted).not.toBe(-1);
        const signs = me().metadata.configs![SIGNS];
        const shown = [0, 2, 4, 6].map(shift => (signs >> shift) & 3);
        expect([...shown].sort()).toEqual([0, 1, 2, 3]);
        await talk.answer('Click here to continue');
        await talk.until('Go to this mat', 5);
        const mat = shown.indexOf(right ? wanted : (wanted + 1) % 4);
        await clickInView(player, time, `object:${10076 + mat}@${MATS[mat]},4820`, 'Use');
        const seen: Observation[] = [];
        for (let tick = 0; tick < 25 && !seen.some(o => o.type === 'self.animation' && EXERCISES.includes(Number(o.id))); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(me().position.x).toBe(MATS[mat]);
        expect(seen.some(o => o.type === 'self.animation' && Number(o.id) === EXERCISES[shown[mat]])).toBe(true);
        return seen;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2215 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        setHitpoints(me(), 50);
        await time.advance(3);
        expect(isHome()).toBe(true);
        expect(eventWith(me())).toBeUndefined();
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it("is Sergeant Damien's drill: five right ones, and one more order for a wrong one", async () => {
        fillPack(me(), { 'rs:coins': 77 });
        const before = pack();
        const seen = await taken('drill demon');
        expect(seen.filter(o => o.type === 'npc.chat').map(o => o.text)).toEqual(['Drop and give me 100 pushups, Private!']);
        expect(tabsShut()).toBe(true);
        await continues('Move yourself private!');
        await drill(true);
        await drill(false);
        await talk.until('Wrong exercise, worm!', 15);
        for (let right = 1; right < 5; right++) {
            await drill(true);
        }
        await continues('you actually did it private.');
        // Back in silence (OSRS, rsprox 1134, 1846 and 1852)
        const back = (await time.advance(3)).observations;
        expect(back.filter(o => o.type === 'message.PlaySound' && Number(o.soundId) === 1930)).toEqual([]);
        expect(isHome()).toBe(true);
        expect(tabsShut()).toBe(false);
        // No room in the pack: it lies at their feet
        expect(pack()).toBe(before);
        const pieces = ['rs:camo_helmet', 'rs:camo_top', 'rs:camo_bottoms'].filter(piece => atFeet(me(), piece) === 1);
        expect(pieces).toHaveLength(1);
        expect(hosts('rs:sergeant_damien')).toEqual([]);
    }, 300_000);

    it('is a mime to be copied, four times right', async () => {
        await taken('mime');
        const steps: number[][] = [];
        const walking = me().walkingQueue.movementEvent.subscribe(({ x, y }) => steps.push([x, y]));
        await continues("You need to copy the mime's performance");
        await time.advance(1);
        walking.unsubscribe();
        // Onto the stage, two tiles in the one tick (OSRS 1098, 1104, 1150 and 1885): a walk tells of each tick's last tile, a jump of nothing
        expect(steps).toEqual([[2008, 4762]]);
        const lights: number[] = [];
        let right = 0;
        for (let round = 0; right < 4 && round < 6; round++) {
            let shown: number | undefined;
            for (let tick = 0; tick < 40 && !me().interfaceState.widgetOpen('chatbox', 188); tick++) {
                for (const o of (await time.advance(1)).observations) {
                    if (o.type === 'npc.animation' && Number(o.animation) in EMOTES && Number(o.animation) !== BOW) {
                        shown = Number(o.animation);
                        lights.push(o.tick);
                    }
                }
            }
            expect(shown).toBeDefined();
            await time.advance(1);
            // The second is answered wrong
            const wrong = round === 1;
            const answer = wrong ? Number(Object.keys(EMOTES).find(emote => Number(emote) !== shown && Number(emote) !== CRY)) : shown!;
            await talk.click(EMOTES[answer]);
            const { observations } = await time.advance(ACT_TICKS + 1);
            const did = observations.filter(o => o.type === 'self.animation').map(o => Number(o.id));
            expect(did.at(-1)).toBe(wrong ? CRY : CHEER);
            right += wrong ? 0 : 1;
        }
        // Every round is as long as the next
        expect(new Set(lights.slice(1).map((light, index) => (light - lights[index]) % 29))).toEqual(new Set([0]));
        await time.advance(4);
        expect(isHome()).toBe(true);
        const emotes: string[] = me().savedMetadata.unlockedEmotes ?? [];
        const clothes = me().inventory.items.filter(Boolean).length;
        expect(emotes.length + clothes).toBeGreaterThanOrEqual(1);
    }, 300_000);

    it('is a quiz with a prize to choose, after four right in a row', async () => {
        await taken('quiz');
        expect(me().position.equals(new Position(1952, 4764, 1))).toBe(true);
        const things = () => [5, 6, 7].map(child => `widget:${(191 << 16) | child}`);
        /** What is shown, by the packets that showed it. */
        const answer = async (right: boolean): Promise<void> => {
            const shown: number[] = [];
            for (let tick = 0; tick < 40 && shown.length < 3; tick++) {
                for (const o of (await time.advance(1)).observations) {
                    if (o.type === 'message.SetWidgetItemModel') {
                        shown.push(Number(o.itemId));
                    }
                }
            }
            expect(shown).toHaveLength(3);
            // They can be clicked once the client has drawn them
            await time.advance(1);
            const kinds = shown.map(id => Math.floor((id - 6189) / 2));
            const odd = kinds.findIndex(kind => kinds.filter(each => each === kind).length === 1);
            await player.click(things()[right ? odd : (odd + 1) % 3]);
            await time.advance(1);
        };
        await answer(true);
        await answer(false);
        for (let right = 0; right < 4; right++) {
            await answer(true);
        }
        await talk.until('Mystery Box', 20);
        await talk.answer('Mystery Box');
        await time.advance(3);
        expect(isHome()).toBe(true);
        expect(held('rs:mystery_box')).toBe(1);
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Open');
        await time.advance(2);
        expect(held('rs:mystery_box')).toBe(0);
        expect(me().inventory.items.filter(Boolean)).toHaveLength(1);
    }, 300_000);

    it('keeps one who logs out, and lets nobody teleport out', async () => {
        fillPack(me(), { 'rs:coins': 500 });
        const before = pack();
        await taken('drill demon');
        expect(me().lock.logoutRefusal()).toBeNull();
        expect(me().teleport(FIELD.copy())).toBe(false);
        await scene.relog(time);
        await time.advance(4);
        expect(isHome()).toBe(false);
        expect(tabsShut()).toBe(true);
        expect(hosts('rs:sergeant_damien')).toHaveLength(1);
        await continues('Move yourself private!');
        for (let right = 0; right < 5; right++) {
            await drill(true);
        }
        await continues('you actually did it private.');
        await time.advance(3);
        expect(isHome()).toBe(true);
        expect(pack()).toBe(before);
    }, 300_000);

    it('costs one who dies there nothing, and leaves them where they were', async () => {
        fillPack(me(), { 'rs:coins': 500 });
        const before = pack();
        await taken('mime');
        dealDamage(me(), { damage: 99 });
        await time.advance(12);
        expect(isHome()).toBe(true);
        expect(pack()).toBe(before);
        expect(tabsShut()).toBe(false);
        expect(hosts('rs:mime')).toEqual([]);
        // And another may come
        expect(eventWith(me())).toBeUndefined();
    }, 120_000);

    it('lets a player finish what is open before it takes them', async () => {
        expect(bringEvent(me(), 'quiz')).toBe(true);
        await time.advance(1);
        me().interfaceState.openWidget(12, { slot: 'screen' });
        await time.advance(10);
        expect(isHome()).toBe(true);
        expect(me().interfaceState.widgetOpen('screen', 12)).toBe(true);
        me().interfaceState.closeAllSlots();
        await time.advance(6);
        expect(isHome()).toBe(false);
        dealDamage(me(), { damage: 99 });
        await time.advance(12);
        expect(isHome()).toBe(true);
    }, 120_000);
});
