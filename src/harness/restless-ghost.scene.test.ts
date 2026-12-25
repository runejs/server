import { findItem } from '@engine/config/config-handler';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine, readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * The Restless Ghost played through the client, the 2006 rework: Father Aereck, on foot across the swamp to Father Urhney's hut and back,
 * his amulet worn, the coffin
 * opened and the ghost emerging and understood, then vanishing, a relog, the skull taken off the altar (its skeleton
 * getting up), the skull nearly dropped, the skull back in the coffin and the ghost's release cutscene, as 2006's videos show it. The coffin,
 * altar and corner skeleton show the quest's stage through varp 728. The rework's own animations and sounds are the
 * 435 cache's (Jagex's names): seqs 4017-4019, spot anim 668, sounds 1743-1746.
 */
describe('The Restless Ghost', () => {
    const SEED = 67;
    const QUEST = 'rs:the_restless_ghost';
    const QUEST_SCROLL = 277;
    /** What the fade is played in (fade.ts). */
    const FADE = 120;
    const INVENTORY_TAB = 3;
    const BESIDE_AERECK = { x: 3243, y: 3207, level: 0 };
    const IN_URHNEYS_SHACK = { x: 3148, y: 3175, level: 0 };
    /** Out of the churchyard, across the swamp and up to the hut's door, whose wall runs along the north of 3147,3172. */
    const TO_URHNEY = [
        { x: 3231, y: 3203 },
        { x: 3228, y: 3186 },
        { x: 3180, y: 3171 },
        { x: 3147, y: 3170 },
    ];
    const PASSING_BY = 5;
    const BEHIND_THE_DOOR = { x: 3147, y: 3174 };
    const URHNEYS_DOOR = { name: 'Door', at: { x: 3147, y: 3172 } };
    const BY_THE_COFFIN = { x: 3250, y: 3195, level: 0 };
    const BY_THE_ALTAR = { x: 3121, y: 9567, level: 0 };
    const QUEST_VARP = 728;
    const GHOST_ID = 457;
    const SKELETON_ID = 459;
    const GHOST_APPEAR = 4019;
    const GHOST_VANISH = 4018;
    const SKELETON_GET_UP = 4017;
    const WHIRLWIND = 668;
    const SHADE_SIGH = 748;
    const RG_GHOST_APPROACH = 1743;
    const BIGGHOST_APPEAR = 1595;
    const RG_PLACE_SKULL = 1744;
    /** armed_skeleton, five times on qEqaJ9uCjoA (25 February 2013), 7:36.3 to 7:57.4; RG_skeleton_attack (1745) is not to be heard there. */
    const ARMED_SKELETON = 775;
    const RG_SKELETON_AWAKE = 1746;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    const varbit = async (varbitId: number) => getVarbitMorphIndex(varbitId, { [QUEST_VARP]: (await player.varp(QUEST_VARP)).value });
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    const sounds = (observations: Observation[]): number[] =>
        observations.filter(observation => observation.type === 'message.PlaySound').map(observation => Number(observation.soundId));
    const npcAnimations = (observations: Observation[], npcId: number): number[] =>
        observations
            .filter(observation => observation.type === 'npc.animation' && observation.id === npcId)
            .map(observation => Number(observation.animation));
    const npcSeen = async (name: string, radius = 10): Promise<boolean> =>
        (await player.look(radius)).entities.some(seen => seen.type === 'npc' && seen.name === name);
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    const entity = async (type: 'npc' | 'object', name: string, option?: string) =>
        (await player.look(6)).entities.find(
            seen => seen.type === type && seen.name === name && (!option || seen.options.includes(option)),
        )!;
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        await player.click((await entity('npc', name)).ref, 'Talk-to');
        return talkThrough(player, time, choices, 200);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_AERECK });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with Father Aereck, who sends the player to Father Urhney', async () => {
        const said = await talkTo('Father Aereck', ["I'm looking for a quest!", 'Okay, let me help then.']);
        expect(said).toContain('He has a little shack in the far west of the swamps.');
        expect(stage()).toBe(1);
    }, 120_000);

    it('gets the amulet of ghostspeak from Father Urhney', async () => {
        for (const leg of TO_URHNEY) {
            await walkOnFoot(player, time, leg, PASSING_BY);
        }
        expect(await walkOnFoot(player, time, IN_URHNEYS_SHACK)).toEqual([URHNEYS_DOOR]);
        const said = await talkTo('Father Urhney', ['Father Aereck sent me to talk to you.', "He's got a ghost haunting his graveyard."]);
        expect(said).toContain('Father Urhney hands you an amulet.');
        expect(stage()).toBe(2);
        expect(server().inventory.has(id('rs:ghostspeak_amulet'))).toBe(true);
    }, 120_000);

    it('goes back to the churchyard on foot, shutting the door from inside and opening it again', async () => {
        // Standing right behind it, or the client's route leads over the doorstep and the player shuts it from outside
        expect(await walkOnFoot(player, time, BEHIND_THE_DOOR)).toEqual([]);
        await clickInView(player, time, (await entity('object', 'Door', 'Close')).ref, 'Close');
        await time.until({ observation: 'message.CreateObject', where: { id: 15056 }, maxTicks: 15 });
        expect((await player.look(0)).self.position).toMatchObject(BEHIND_THE_DOOR);
        expect(await walkOnFoot(player, time, { x: 3147, y: 3170 })).toEqual([URHNEYS_DOOR]);
        for (const leg of TO_URHNEY.slice(0, -1).reverse()) {
            await walkOnFoot(player, time, leg, PASSING_BY);
        }
        await walkOnFoot(player, time, BESIDE_AERECK, 2);
    }, 180_000);

    it("hears the ghost's story once the amulet is worn and the coffin opened", async () => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:ghostspeak_amulet'))}`, 'Wear');
        await time.advance(2);
        await goTo(BY_THE_COFFIN);
        await player.click((await entity('object', 'Coffin', 'Open')).ref, 'Open');
        const opened: Observation[] = [];
        for (let tick = 0; tick < 9; tick++) {
            opened.push(...(await time.advance(1)).observations);
        }
        expect(messages(opened)).toContain('You open the coffin.');
        const said = await talkTo('Restless ghost', ['Yep, now tell me what the problem is.']);
        expect(said).toContain('I should think it is probably because a warlock has come along and stolen my skull.');
        expect(stage()).toBe(3);
        // It emerged: restless_ghost_appear
        expect(npcAnimations(opened, GHOST_ID)).toContain(GHOST_APPEAR);
        // As OSRS recorded the rising (3171, 2392): the whirlwind from the coffin to 3250,3195, then two ticks on the
        // ghost there
        const rising = opened.find(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === 668);
        expect(rising).toBeDefined();
        // The client reads the height's byte as fours: 160, as the recording has it
        expect(
            [rising!.startHeight, rising!.endHeight, rising!.delay, rising!.speed, rising!.startSlope, rising!.startDistance].map(Number),
        ).toEqual([160, 0, 28, 56, 15, 32]);
        expect([rising!.endX, rising!.endY].map(Number)).toEqual([0, 3]);
        const appeared = opened.find(o => o.type === 'npc.animation' && Number(o.id) === GHOST_ID && Number(o.animation) === GHOST_APPEAR);
        expect(appeared!.tick - rising!.tick).toBe(2);
        // Heard, as on a film of 2013: the lid, the whirlwind a tick later, and the ghost with its coming
        const heard = opened.filter(o => o.type === 'message.PlaySound').map(o => [Number(o.soundId), o.tick - rising!.tick]);
        expect(heard).toEqual([
            [54, -1],
            [RG_GHOST_APPROACH, 0],
            [BIGGHOST_APPEAR, 2],
        ]);
        expect(scene.world.npcList.find(npc => npc?.key === 'rs:restless_ghost')?.position).toMatchObject({ x: 3250, y: 3195 });
    }, 180_000);

    it('sees the ghost vanish after its while out', async () => {
        const vanished = await time.until({
            observation: 'npc.animation',
            where: { id: GHOST_ID, animation: GHOST_VANISH },
            maxTicks: 110,
        });
        expect(vanished.matched).toBe(true);
        expect(await npcSeen('Restless ghost')).toBe(true);
        // Gone once restless_ghost_vanish has run its 52 cycles
        await time.advance(2);
        expect(await npcSeen('Restless ghost')).toBe(false);
    }, 180_000);

    it('keeps the stage over a relog, the altar still holding its skull', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(3);
        expect(await varbit(2130)).toBe(0);
        expect(await varbit(2128)).toBe(0);
    }, 120_000);

    it('has the 2009 journal for the skull', async () => {
        const journal = await readJournal(player, time, 'The Restless Ghost');
        expect(journal.text).toContain("for the Ghost's Skull.");
        expect(journal.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('takes the skull off the altar, which empties it and wakes the skeleton in the corner', async () => {
        await goTo(BY_THE_ALTAR);
        await player.click((await entity('object', 'Altar', 'Search')).ref, 'Search');
        const seen: Observation[] = [];
        for (let tick = 0; tick < 5; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(messages(seen)).toContain('The skeleton in the corner suddenly comes to life!');
        expect(stage()).toBe(4);
        expect(server().inventory.has(id('rs:ghosts_skull'))).toBe(true);
        expect(await varbit(2130)).toBe(1);
        expect(await varbit(2128)).toBe(1);
        // It gets up (restless_skeleton_get_up, RG_skeleton_awake) in the tick of the line, before it swings at the player
        const told = seen.find(o => messages([o]).includes('The skeleton in the corner suddenly comes to life!'))!.tick;
        expect(npcAnimations(seen, SKELETON_ID)[0]).toBe(SKELETON_GET_UP);
        expect(seen.find(o => npcAnimations([o], SKELETON_ID).includes(SKELETON_GET_UP))!.tick).toBe(told);
        // Once: raised in the player's own turn, it was sent again in the next tick, and he began to get up anew
        expect(npcAnimations(seen, SKELETON_ID).filter(animation => animation === SKELETON_GET_UP)).toHaveLength(1);
        expect(sounds(seen)).toContain(RG_SKELETON_AWAKE);
        expect((await player.look(6)).entities.some(seen => seen.type === 'npc' && seen.name === 'Skeleton')).toBe(true);
        // Its blows sound as any armed skeleton's
        if (!sounds(seen).includes(ARMED_SKELETON)) {
            const until = { observation: 'message.PlaySound', where: { soundId: ARMED_SKELETON }, maxTicks: 20 };
            seen.push(...(await time.until(until)).observations);
        }
        const swung = seen.find(o => sounds([o]).includes(ARMED_SKELETON));
        expect(swung).toBeDefined();
        // The fourth tick after the line on film (7_wYkNHq8rs, 12 December 2006, 6:30.3 and 6:32.7), read to a tenth of a second
        expect(swung!.tick - told).toBeGreaterThanOrEqual(3);
        expect(swung!.tick - told).toBeLessThanOrEqual(5);
    }, 120_000);

    it('leaves the skeleton behind, and is asked before the skull is dropped, in a menu of its own title', async () => {
        await goTo(BY_THE_COFFIN);
        // More than 16 tiles from its player, the skeleton goes
        await time.advance(1);
        const skeletonLeft = scene.world.findNpcsByKey('rs:skeleton:459').every(npc => !npc.exists);
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:ghosts_skull'))}`, 'Drop');
        const said = await talkThrough(player, time, ['No.'], 40);
        expect(said).toContain('Dropping this skull here will destroy it!');
        expect(said).toContain('Are you sure you want to drop the skull?');
        expect(said).not.toContain('Select an Option');
        expect(server().inventory.has(id('rs:ghosts_skull'))).toBe(true);
        expect(skeletonLeft).toBe(true);
    }, 120_000);

    it('lays the ghost to rest with the skull in its coffin', async () => {
        let coffin = await entity('object', 'Coffin', 'Search');
        if (!coffin.options.includes('Close')) {
            await player.click((await entity('object', 'Coffin', 'Open')).ref, 'Open');
            await time.advance(3);
            coffin = await entity('object', 'Coffin', 'Close');
        }
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:ghosts_skull'))}`, 'Use');
        await time.advance(1);
        const row = (await player.menuFor(coffin.ref)).menu.find(each => each.target.includes('Coffin') && each.option.startsWith('Use'))!;
        await player.click(coffin.ref, row.option);

        // Tick by tick, as two videos of 2006 show the ending
        const seen: Array<{
            observations: Observation[];
            text: string;
            canContinue: boolean;
            view: string;
            complete: boolean;
            light: [number | null, boolean];
            at: string;
            skull: number;
        }> = [];
        for (let tick = 0; tick < 40; tick++) {
            const { observations } = await time.advance(1);
            const interfaces = await player.interfaces();
            const camera = await player.cutsceneCamera();
            const { x, y, heightAboveFloor } = camera?.position ?? { x: 0, y: 0, heightAboveFloor: 0 };
            seen.push({
                observations,
                text: JSON.stringify(interfaces.widgets),
                canContinue: dialogueLine(interfaces, 'Click here to continue') !== undefined,
                view: camera?.active ? `${x},${y},${heightAboveFloor}` : 'own',
                complete: server().getQuest(QUEST).complete,
                light: [server().interfaceState.screenOverlayWidget, server().interfaceState.widgetOpen('screen', QUEST_SCROLL)],
                at: server().position.key,
                skull: await varbit(2129),
            });
        }
        const on = (of: (observation: Observation) => boolean): number[] =>
            seen.flatMap((each, tick) => (each.observations.some(of) ? [tick] : []));
        const placed = on(o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'You put the skull in the coffin.')[0];
        expect(placed).toBeGreaterThanOrEqual(0);
        expect(sounds(seen[placed].observations)).toContain(RG_PLACE_SKULL);
        // It is seen in the coffin from then on
        expect(seen.slice(placed).every(({ skull }) => skull === 1)).toBe(true);
        const says = (text: string) => on(o => o.type === 'npc.chat' && o.id === GHOST_ID && o.text === text)[0];
        const thanks = says('Release! Thank you');
        const inside = seen.findIndex(each => each.view === '3252,3193,350');
        const outside = seen.findIndex(each => each.view === '3240,3193,900');
        const flights = on(o => o.type === 'message.CreateProjectile' && Number(o.gfxId) === WHIRLWIND);

        // "stranger.." three ticks after "Release! Thank you", the whirlwind out of the door after seven, and after nine the view from outside
        expect(thanks - placed).toBeGreaterThanOrEqual(4);
        expect(thanks - placed).toBeLessThanOrEqual(6);
        // Where they laid it down, until the ghost stands before them in the light
        const stands = new Set(seen.slice(placed, thanks - 1).map(({ at }) => at));
        expect([...stands]).toEqual([seen[placed].at]);
        expect(inside).toBe(thanks);
        expect([says('stranger..'), outside, ...flights].map(tick => tick - thanks)).toEqual([3, 9, 7, 9, 11]);
        expect(on(o => o.type === 'npc.animation' && o.id === GHOST_ID && Number(o.animation) === GHOST_VANISH)).toEqual([thanks + 7]);
        expect(sounds(seen[thanks + 7].observations)).toContain(SHADE_SIGH);
        // Its line stands in the chatbox all the while, with nothing to click
        const playing = seen.slice(thanks, thanks + 15);
        expect(playing.every(each => each.text.includes('Release! Thank you stranger..') && !each.canContinue)).toBe(true);
        // The quest is done once the cutscene is over, the player's own view back, the coffin showing the skull
        const done = seen.findIndex(each => each.complete);
        expect(done - thanks).toBeGreaterThanOrEqual(15);
        expect(seen[seen.length - 1].view).toBe('own');
        // The churchyard comes back out of the dark, and the scroll opens a tick later
        expect(seen.slice(done, done + 4).map(each => each.light)).toEqual([
            [FADE, false],
            [FADE, true],
            [FADE, true],
            [null, true],
        ]);
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect(server().inventory.has(id('rs:ghosts_skull'))).toBe(false);
        // The player is left in the crypt's doorway
        expect([server().position.x, server().position.y]).toEqual([3247, 3193]);
        expect(await varbit(2129)).toBe(1);
        // The altar's corner skeleton lies there again, as 168 of our OSRS recordings have it
        expect([await varbit(2130), await varbit(2128)]).toEqual([1, 0]);
    }, 180_000);
});
