import { gameId } from '@engine/config/config-handler';
import { tabIndex } from '@engine/interface/interface-state';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent, eventOver, eventWith } from '@plugins/random-events/core/events';
import { LANDINGS } from '@plugins/random-events/core/thrown';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { atFeet } from './util/full-pack';
import { leaveRoom } from './util/leave-room';
import { tabsOpen } from './util/tabs-open';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * The Freaky Forester's pheasants and the frogs (plans/server/review/random-events.md, part 7): the right bird and the wrong one, the kiss,
 * the token changed at Thessalia's, and Frogland for one who ignores them, who loses nothing but the time.
 */
const FIELD = new Position(3222, 3218, 0);
const THESSALIAS = new Position(3206, 3417, 0);
const PORTAL = '8972@2611,4776';
const PHEASANTS: Record<number, string> = { 1: 'rs:pheasant', 2: 'rs:pheasant:2460', 3: 'rs:pheasant:2461', 4: 'rs:pheasant:2462' };
const FROG = 2473;

describe('the forester and the frogs', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const inTheWorld = (): boolean => me().instance === scene.world.globalInstance;
    const about = (key: string): Npc[] =>
        scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key === key && npc.instance === me().instance);
    const frogs = (): Npc[] => scene.world.npcList.filter(npc => npc?.exists && npc.scripted && npc.key.startsWith('rs:frog'));
    const lines = (seen: Observation[]): string[] => seen.filter(o => o.type === 'npc.chat').map(o => String(o.text));
    const until = async (done: () => boolean, ticks: number): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let tick = 0; tick < ticks && !done(); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(done()).toBe(true);
        return seen;
    };
    const clickNpc = async (npc: Npc, option: string): Promise<void> => {
        // One that has strolled off is out of the client's sight beyond fifteen tiles: they go nearer first
        if (npc.position.distanceBetween(me().position) > 8) {
            await walkOnFoot(player, time, npc.position, 6);
        }
        const seen = (await player.look(20)).entities.find(entity => entity.type === 'npc' && entity.index === npc.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2218 });
        scene.placePlayer({ at: FIELD, skills: { hitpoints: 50, attack: 1, strength: 1 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
    }, 300_000);

    beforeEach(async () => {
        await leaveRoom(me(), time);
        frogs().forEach(npc => npc.despawn());
        eventOver(me());
        me().interfaceState.closeAllSlots();
        me().inventory.clear();
        await time.advance(10);
        me().teleport(FIELD.copy());
        setHitpoints(me(), 50);
        await time.advance(2);
        expect(inTheWorld()).toBe(true);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    /** Taken to the clearing, and how many tails he asks for. */
    const hunt = async (): Promise<number> => {
        expect(bringEvent(me(), 'forester')).toBe(true);
        expect(lines(await until(() => !inTheWorld(), 12))).toEqual(['Ah, Harness, just the person I need!']);
        const asked = (await talk.until("Bring me the raw pheasant when you're done.", 8)).join(' ');
        await talk.answer('Click here to continue');
        return ['one', 'two', 'three', 'four'].indexOf(/(\w+) tailed/.exec(asked)![1]) + 1;
    };
    /** One blow, which is all it takes, and its meat picked up. */
    const kill = async (tails: number): Promise<void> => {
        const away = ({ position }: Npc): number => position.distanceBetween(me().position);
        const [bird] = about(PHEASANTS[tails]).sort((one, other) => away(one) - away(other));
        const experience = me().skills.values.reduce((sum, { exp }) => sum + exp, 0);
        await clickNpc(bird, 'Attack');
        const seen = await until(() => !bird.exists, 40);
        expect(seen.filter(o => o.type === 'npc.hit' && o.index === bird.worldIndex).map(o => Number(o.damage))).toEqual([5]);
        expect(me().skills.values.reduce((sum, { exp }) => sum + exp, 0)).toBe(experience);
        await time.advance(2);
        // Another of its kind is there again
        expect(about(PHEASANTS[tails])).toHaveLength(3);
        me().interfaceState.closeAllSlots();
        await time.advance(1);
        const meat = (await player.look(20)).groundItems.find(({ name }) => name === 'Raw pheasant')!;
        await clickInView(player, time, meat.ref, 'Take');
        await until(() => me().inventory.items.some(item => item?.itemId === meat.id), 20);
    };
    const forester = (): Npc => about('rs:freaky_forester')[0];

    it('is a forester who wants a pheasant, and lets the player out by the portal with a piece of his clothes', async () => {
        const tails = await hunt();
        expect(me().sidebarWidget(tabIndex.inventory)).not.toBeNull();
        await clickInView(player, time, `object:${PORTAL}`, 'Enter');
        await talk.until("Bring me the raw pheasant when you're done.", 20);
        me().giveItem(gameId('rs:rune_scimitar'));
        await time.advance(1);
        await player.openTab(3);
        await time.advance(1);
        await player.click('item:0', 'Drop');
        await time.advance(2);
        await kill(tails);
        expect(held('rs:raw_pheasant')).toBe(1);
        await clickNpc(forester(), 'Talk-to');
        await talk.until('you may leave the area now.', 20);
        expect(held('rs:raw_pheasant')).toBe(0);
        await clickInView(player, time, `object:${PORTAL}`, 'Enter');
        await until(inTheWorld, 30);
        expect(me().position.equals(FIELD)).toBe(true);
        await talk.until('for your help, many thanks!', 5);
        expect(['hat', 'top', 'shorts'].reduce((sum, piece) => sum + held(`rs:lederhosen_${piece}`), 0)).toBe(1);
        // What they left lying there has come along
        expect(atFeet(me(), 'rs:rune_scimitar')).toBe(1);
        expect(eventWith(me())).toBeUndefined();
    }, 400_000);

    it('throws away one who brings another pheasant, and takes nothing else', async () => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 300 });
        const tails = await hunt();
        await kill(tails === 4 ? 3 : tails + 1);
        expect(held('rs:raw_pheasant:6179')).toBe(1);
        await clickNpc(forester(), 'Talk-to');
        await until(inTheWorld, 30);
        expect(LANDINGS.some(({ at }) => at.equals(me().position))).toBe(true);
        expect(me().inventory.items.filter(Boolean)).toEqual([{ itemId: gameId('rs:coins'), amount: 300 }]);
    }, 400_000);

    it('is a frog to be kissed, with a token that Thessalia takes for a costume', async () => {
        expect(bringEvent(me(), 'frogs')).toBe(true);
        expect(lines((await time.advance(4)).observations)).toEqual(['Hello, Harness']);
        expect(frogs()).toHaveLength(6);
        await clickNpc(about('rs:frog:2472')[0], 'Talk-to');
        await talk.until('Speak to the frog princess!', 12);
        await clickNpc(about('rs:frog:2469')[0], 'Talk-to');
        await talk.until('Will you help me?', 12);
        await talk.answer('Click here to continue');
        const choices = await talk.until('Select an Option', 4);
        const yes = choices.find(choice => ['Okay.', 'Alright.', 'Sure, I will.', 'Yeah, okay.', 'I suppose so, sure.'].includes(choice))!;
        await talk.answer(yes);
        await talk.until(yes, 4);
        await talk.answer('Click here to continue');
        const seen = await until(() => held('rs:frog_token') === 1, 10);
        expect(seen.some(o => o.type === 'self.animation' && Number(o.id) === 2376)).toBe(true);
        await talk.until('Thank you so much, Harness.', 4);
        await talk.answer('Click here to continue');
        await time.advance(6);
        expect(frogs()).toEqual([]);
        expect(eventWith(me())).toBeUndefined();

        me().teleport(THESSALIAS.copy());
        await time.advance(3);
        const thessalia = await scene.world.spawnNpc('rs:thessalia', THESSALIAS.step(1, 'WEST'), 'SOUTH', 0, me().instance, {
            respawn: false,
        });
        await time.advance(2);
        await clickNpc(thessalia, 'Talk-to');
        const said = await talk.through(['I have a frog token...', 'A frog prince outfit, please!']);
        expect(said.join(' ')).toContain('That entitles you to a free costume!');
        expect(said.join(' ')).toContain('There you go!');
        expect(['rs:frog_token', 'rs:prince_tunic', 'rs:prince_leggings'].map(held)).toEqual([0, 1, 1]);
    }, 300_000);

    it('makes a frog of one who ignores them, until they are sorry, and takes nothing', async () => {
        me().giveItem({ itemId: gameId('rs:coins'), amount: 300 });
        expect(bringEvent(me(), 'frogs')).toBe(true);
        const seen = await until(() => !inTheWorld(), 60);
        expect(lines(seen)).toEqual([
            'Hello, Harness',
            'Harness, the frog princess desires your attention!',
            'If you kiss her, Harness, she will turn into a human!',
            'But if you ignore her, Harness, we will turn you into a frog!',
            "That's IT, Harness, you're a frog!",
        ]);
        await time.advance(3);
        expect(me().savedMetadata.npcTransformation).toBe(FROG);
        // All that a frog has, on the film of 14 June 2006 (qWXGTYFe12s)
        const few = [tabIndex.friends, tabIndex.ignores, tabIndex.logout, tabIndex.music];
        expect(await tabsOpen(player)).toEqual(few);
        // A logout is no way out, nor does it bring the frogs again
        await scene.relog(time);
        await time.advance(3);
        expect(me().savedMetadata.npcTransformation).toBe(FROG);
        expect(await tabsOpen(player)).toEqual(few);
        const royal = about('rs:frog:2470')[0];
        await clickNpc(royal, 'Talk-to');
        await talk.until('Have you come to apologize for ignoring me?', 20);
        expect(inTheWorld()).toBe(false);
        await talk.through([]);
        await until(inTheWorld, 4);
        expect(me().position.equals(FIELD)).toBe(true);
        expect(me().savedMetadata.npcTransformation).toBeUndefined();
        expect(held('rs:coins')).toBe(300);
        await time.advance(10);
        expect(frogs()).toEqual([]);
        expect(eventWith(me())).toBeUndefined();
    }, 300_000);
});
