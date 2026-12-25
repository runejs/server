import { findItem } from '@engine/config/config-handler';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { JULIETS } from '@plugins/quests/romeo-and-juliet/stages';
import { filestore } from '@server/game/game-server';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Romeo & Juliet played through the client, the 2006 rework: Romeo, Juliet's message, Romeo reading it, Father
 * Lawrence's plan, a relog, the Apothecary's potion from cadava berries, Juliet drinking it on her balcony (the
 * first cutscene), and Romeo meeting Phillipa in the crypt (the second), after which the quest is complete.
 */
describe('Romeo & Juliet', () => {
    const SEED = 83;
    const QUEST = 'rs:romeo_and_juliet';
    const QUEST_SCROLL = 277;
    /** What the fade is played in, and its animations to black and back (fade.ts). */
    const FADE = 120;
    const TO_BLACK = 1377;
    const FROM_BLACK = 1378;
    const BESIDE_ROMEO = { x: 3211, y: 3422, level: 0 };
    const BESIDE_LAWRENCE = { x: 3254, y: 3477, level: 0 };
    const BESIDE_APOTHECARY = { x: 3195, y: 3406, level: 0 };
    const OUTSIDE_THE_APOTHECARYS = { x: 3195, y: 3398, level: 0 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    /** Every observation the client made, from the first tick on: the talks below advance the clock themselves. */
    const observed: Observation[] = [];
    const observedSince = (from: number) => observed.slice(from);
    const npcAnimations = (from: number, npcId: number): number[] =>
        observedSince(from)
            .filter(o => o.type === 'npc.animation' && o.id === npcId)
            .map(o => Number(o.animation));
    /** What is heard: the sounds and jingles sent, in order, by Jagex's names' numbers. */
    const heardSince = (from: number, ids: number[]): { id: number; tick: number }[] =>
        observedSince(from)
            .filter(o => o.type === 'message.PlaySound' || o.type === 'message.PlayQuickSong')
            .map(o => ({ id: Number(o.type === 'message.PlaySound' ? o.soundId : o.songId), tick: o.tick }))
            .filter(({ id }) => ids.includes(id));
    const INVENTORY_TAB = 3;
    /**
     * Whether a box the client wrapped over several lines said this: an item box's lines come back out of order, so
     * every word of the text is looked for among the words read, as often as it is in the text.
     */
    const saidInBox = (said: string, text: string): boolean => {
        const read = said.split(' ');
        return text.split(' ').every(word => {
            const at = read.indexOf(word);
            return at !== -1 && read.splice(at, 1).length === 1;
        });
    };

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    /** Juliet's varbit (1838) as the client holds it: 1 hides the 2006 world's Juliet, 3323. */
    const JULIET_VARBIT = 1838;
    const julietHidden = async (): Promise<number> => {
        const varp = filestore.configStore.varbitStore.getVarbit(JULIET_VARBIT)!.index;
        return getVarbitMorphIndex(JULIET_VARBIT, { [varp]: (await player.varp(varp)).value });
    };
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    /** Next to where an NPC has wandered: Juliet's floor has rooms that a click from her spawn cannot reach. */
    const goToNpc = async (keys: string | string[]) => {
        const npc = scene.world.npcList.find(each => !!each && [keys].flat().includes(each.key))!;
        await goTo({ x: npc.position.x, y: npc.position.y, level: npc.position.level });
    };
    /**
     * Clicks an NPC in view, by the first of its options that begins so. The NPCs here wander: while one stands at the edge of the
     * view, out of the mouse's reach, the player waits a moment.
     */
    const clickNpc = async (name: string, option: string): Promise<void> => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(8)).entities.find(seen => seen.type === 'npc' && seen.name === name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            const row = menu?.menu.find(each => each.option.startsWith(option));
            if (npc && row) {
                await player.click(npc.ref, row.option);
                return;
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach.`);
            }
            // One who has strolled out of the mouse's reach is walked up to
            if (npc && tries % 5 === 4) {
                await goTo({ x: npc.at.x, y: npc.at.y, level: server().position.level });
            }
            await time.advance(2);
        }
    };
    /** Talks to an NPC and reads on through any cutscene the talk starts, until the player is free. */
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        await clickNpc(name, 'Talk-to');
        const said = [await talkThrough(player, time, choices, 200)];
        staged.clear();
        for (let round = 0; round < 200 && server().lock.has('cutscene'); round++) {
            const lines = await talkThrough(player, time, [], 4);
            said.push(lines);
            const where = server().position;
            for (const seen of (await player.look(12)).entities) {
                const key = `${seen.type}:${seen.name}`;
                staged.set(key, [
                    ...(staged.get(key) ?? []),
                    { x: seen.at.x, y: seen.at.y, level: where.level, playerX: where.x, playerY: where.y, lines },
                ]);
            }
        }
        await time.advance(2);
        return said.join(' ');
    };
    /** He mixes the potion with the chat bare for three ticks, and then the talk goes on. */
    const hasPotionMade = async (): Promise<string> => `${await talkTo('Apothecary')} ${await talkThrough(player, time)}`;
    /**
     * Every place the client saw each NPC and object during a cutscene, and where the player stood then. A name may
     * be seen twice: the world's own Phillipa stands in Juliet's house beside the cutscene's.
     */
    const staged = new Map<string, { x: number; y: number; level: number; playerX: number; playerY: number; lines: string }[]>();
    const seenAt = (key: string, at: { x: number; y: number; level: number }): boolean =>
        (staged.get(key) ?? []).some(seen => seen.x === at.x && seen.y === at.y && seen.level === at.level);

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_ROMEO });
        ({ player, time } = await scene.begin());
        const advance = time.advance.bind(time);
        time.advance = async (ticks?: number) => {
            const result = await advance(ticks);
            observed.push(...result.observations);
            return result;
        };
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is gone up to by Romeo, who begins the talk himself, and only once', async () => {
        const approaches = (from: number): number =>
            observedSince(from).filter(o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'Romeo approaches you...').length;
        const start = observed.length;
        for (let tries = 0; tries < 60 && approaches(start) === 0; tries++) {
            await goToNpc('rs:romeo');
            await time.advance(10);
        }
        expect(approaches(start)).toBe(1);
        // One of his openings, all of which ask after her
        expect(JSON.stringify((await player.interfaces()).widgets)).toMatch(/Juliet/);
        expect(stage()).toBe(0);
        server().interfaceState.closeAllSlots();
        const after = observed.length;
        for (let tries = 0; tries < 15; tries++) {
            await goToNpc('rs:romeo');
            await time.advance(10);
        }
        expect(approaches(after)).toBe(0);
    }, 240_000);

    it('hears Romeo out, and may still turn him down', async () => {
        const said = await talkTo('Romeo', [
            "No sorry, I haven't seen her.",
            "Sorry Romeo, I've got better things to do right now but maybe later?",
        ]);
        expect(said).toContain("I was asking 'YOU' how 'YOU' know Juliet!");
        expect(said).toContain('Absinthe makes the heart glow longer');
        expect(stage()).toBe(0);
    }, 120_000);

    it('starts with Romeo, who wants Juliet found', async () => {
        const said = await talkTo('Romeo', ['Yes, I have seen her actually!', "Yes, ok, I'll let her know.", 'Ok, thanks.']);
        expect(said).toContain("And I'll bet she's a bit of a fox!");
        expect(said).toContain('Oh great! And tell her that I want to kiss her a give.');
        expect(stage()).toBe(10);
    }, 120_000);

    it('is not known to Romeo when they come back without news', async () => {
        const said = await talkTo('Romeo', ['Where can I find Juliet?', 'Ok, thanks.']);
        expect(said).toContain('Hello again, remember me?');
        expect(said).toContain('Not a clue my friend');
        expect(said).toContain('on the sest vide of Warrock');
        expect(stage()).toBe(10);
    }, 120_000);

    it('gets a message from Juliet', async () => {
        await goToNpc(JULIETS);
        const said = await talkTo('Juliet');
        expect(said).toContain('Juliet gives you a message.');
        expect(stage()).toBe(20);
        expect(server().inventory.has(id('rs:message'))).toBe(true);
    }, 120_000);

    it('hands the message to Romeo, who sends the player to Father Lawrence', async () => {
        await goTo(BESIDE_ROMEO);
        const said = await talkTo('Romeo', ['Ok, thanks.']);
        expect(said).toContain("You hand over Juliet's message to Romeo.");
        expect(said).toContain(`that you sent ${scene.world.findPlayer(scene.username)!.displayName} to look for me`);
        expect(stage()).toBe(30);
        expect(server().inventory.has(id('rs:message'))).toBe(false);
    }, 180_000);

    it('has a second message waved at him, and wonders why', async () => {
        // Used on him where he is: he strolls
        await goToNpc('rs:romeo');
        server().giveItem(id('rs:message'));
        await time.advance(1);
        await player.openTab(3);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:message'))}`, 'Use');
        await clickNpc('Romeo', 'Use');
        expect(await talkThrough(player, time, [], 30)).toContain("Why are you waving that around at me as if it's something important?");
        server().removeFirstItem('rs:message');
        await time.advance(1);
    }, 120_000);

    it('hears Father Lawrence’s plan', async () => {
        await goTo(BESIDE_LAWRENCE);
        // His congregation asleep in the pews, on Lost City 377's tiles
        const congregation = (await player.look(14)).entities.filter(seen => seen.type === 'npc' && [3326, 3327].includes(seen.id!));
        expect(congregation.map(seen => [seen.id, seen.at.x, seen.at.y]).sort()).toEqual([
            [3326, 3256, 3481],
            [3327, 3253, 3477],
        ]);
        // The client has no view of the player's own overhead text: the server's words over their head are read
        const overheads: string[] = [];
        const overhead = server().overhead.bind(server());
        server().overhead = (text: string) => {
            overheads.push(text);
            overhead(text);
        };
        // The view cuts to the pews while the congregation snores, and comes back
        const cameras: [number, number][] = [];
        const { moveTo, reset } = server().camera;
        server().camera.moveTo = function (target, ...speed) {
            cameras.push([target.x, target.y]);
            moveTo.call(this, target, ...speed);
        };
        let resets = 0;
        server().camera.reset = function () {
            resets++;
            reset.call(this);
        };
        let said = await talkTo('Father Lawrence');
        // Two lines without a click: the talk is read on until it has passed them
        for (let tries = 0; tries < 6 && !said.includes("'Cadava' potion."); tries++) {
            said += ` ${await talkThrough(player, time, [], 60)}`;
        }
        expect([cameras, resets]).toEqual([[[3254, 3486]], 1]);
        expect(said).toContain('Congregation Zzzzzzzzz');
        expect(said.indexOf('Zzzzzzzzz')).toBeLessThan(said.indexOf('captive audience!'));
        expect(said).toContain("you'll need a 'Cadava' potion.");
        await time.advance(12);
        expect(overheads).toEqual(['Yes, well, it certainly seems', 'like you have a captive', 'audience!']);
        expect(stage()).toBe(40);
    }, 120_000);

    it('keeps the stage over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(40);
    }, 120_000);

    it('tells Romeo what Father Lawrence said', async () => {
        await goTo(BESIDE_ROMEO);
        const said = await talkTo('Romeo', [
            'He wants me to go to the Apothecary!',
            'He seems keen for you to marry Juliet.',
            'Ok, thanks.',
        ]);
        expect(said).toContain("Because I'm doing you a favour!");
        expect(said).toContain("we called him 'Diddy Dorrence' back then!");
        expect(stage()).toBe(40);
    }, 180_000);

    it('has the Apothecary make the potion from cadava berries', async () => {
        await goTo(BESIDE_APOTHECARY);
        expect(await talkTo('Apothecary', ['Ok, thanks.'])).toContain('I have all that, but I need some Cadava berries.');
        expect(stage()).toBe(50);
        server().giveItem(id('rs:cadava_berries'));
        await time.advance(1);
        const smoke = jest.spyOn(scene.world.npcList.find(npc => npc?.key === 'rs:apothecary') as Npc, 'playGraphics');
        const from = observed.length;
        const said = await hasPotionMade();
        expect(saidInBox(said, 'You hand over the berries, which the Apothecary shakes up in a vial of strange liquid.')).toBe(true);
        expect(said).toContain('The Apothecary gives you a Cadava potion.');
        // human_apothecary_create_potion
        expect(npcAnimations(from, 638)).toContain(3283);
        // A tick after the box is gone, and "Phew!" two later (OSRS's recording, and aY_iTO5mqSo 10:57.35 to 10:59.05)
        const mixing = observedSince(from);
        const mixes = mixing.find(o => o.type === 'npc.animation' && o.animation === 3283)!.tick;
        const gone = mixing.filter(o => o.type === 'message.CloseAllWidgets' && o.tick < mixes).pop()!.tick;
        const phew = mixing.find(o => o.type === 'message.ShowChatboxWidget' && o.tick > mixes)!.tick;
        expect([mixes - gone, phew - mixes]).toEqual([1, 2]);
        // smokepuff_large, which makes no sound
        expect(heardSince(from, [1930])).toEqual([]);
        expect(smoke.mock.calls).toEqual([[expect.objectContaining({ id: 188 })]]);
        expect(server().inventory.has(id('rs:cadava_berries'))).toBe(false);
        expect(server().inventory.has(id('rs:cadava_potion'))).toBe(true);
    }, 120_000);

    it('warns the player off the potion when they look at it or would drink it', async () => {
        await goTo(OUTSIDE_THE_APOTHECARYS);
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        const slot = `item:${server().inventory.findIndex(id('rs:cadava_potion'))}`;
        await player.click(slot, 'Look-at');
        const lookedAt = await talkThrough(player, time);
        expect(
            saidInBox(
                lookedAt,
                'This looks very colourful, but you remember what Father Lawrence told you about it, probably best not to drink it.',
            ),
        ).toBe(true);
        await player.click(slot, 'Drink');
        const drunk = await talkThrough(player, time);
        expect(
            saidInBox(
                drunk,
                "You dare not drink this outside of the apothecary's establishment. At least there the apothecary may be able to help you if you need assistance.",
            ),
        ).toBe(true);
        expect(server().inventory.has(id('rs:cadava_potion'))).toBe(true);
    }, 120_000);

    it('passes out on the potion in the Apothecary’s shop, and gets another', async () => {
        await goTo(BESIDE_APOTHECARY);
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        const potion = () => `item:${server().inventory.findIndex(id('rs:cadava_potion'))}`;
        await player.click(potion(), 'Drink');
        const refused = await talkThrough(player, time, ["No, I'm having second thoughts now."], 20);
        expect(refused).toContain('Are you sure you wish to drink this Cadava Potion?');
        expect(server().inventory.has(id('rs:cadava_potion'))).toBe(true);

        const from = observed.length;
        await player.click(potion(), 'Drink');
        let said = await talkThrough(player, time, ["Yes, I'll drink it all down."], 60);
        // The chatbox is empty while the player drinks
        for (let tries = 0; tries < 12 && !said.includes('out for hours'); tries++) {
            await time.advance(2);
            said += ` ${await talkThrough(player, time, [], 60)}`;
        }
        expect(saidInBox(said, "In defiance of Father Lawrence's warnings, you drink the entire contents of the potion.")).toBe(true);
        expect(said).toContain('Some time later.....');
        expect(said).toContain("Blimey... you've been out for hours!");
        const messages = observedSince(from).filter(each => each.type === 'message.ReceiveChatboxMessage');
        expect(messages.map(each => String(each.message))).toContain('Oh dear...you are nearly dead.');
        // From the drink on: the sway, the fall, the dark, the light, and his words (OSRS's recording)
        const passing = observedSince(from);
        const drinks = passing.find(o => o.type === 'self.animation' && o.id === 829)!.tick;
        const steps = [
            passing.find(o => o.type === 'message.ShakeCamera'),
            passing.find(o => o.type === 'self.animation' && o.id === 836),
            passing.find(o => o.type === 'message.AnimateWidgetModel' && o.animationId === TO_BLACK),
            passing.find(o => o.type === 'message.AnimateWidgetModel' && o.animationId === FROM_BLACK),
            passing.filter(o => o.type === 'message.ShowChatboxWidget').pop(),
        ];
        expect(steps.map(step => step!.tick - drinks)).toEqual([2, 5, 11, 16, 18]);
        expect(server().inventory.has(id('rs:cadava_potion'))).toBe(false);
        expect(server().inventory.has(id('rs:vial'))).toBe(true);
        expect(stage()).toBe(50);

        server().giveItem(id('rs:cadava_berries'));
        await time.advance(1);
        expect(await hasPotionMade()).toContain('The Apothecary gives you a Cadava potion.');
        expect(server().inventory.has(id('rs:cadava_potion'))).toBe(true);
    }, 180_000);

    it('shows the potion in the journal', async () => {
        const journal = await readJournal(player, time, 'Romeo & Juliet');
        expect(journal.text).toContain('Romeo and Juliet');
        expect(journal.text).toContain('I found Father Lawrence and he suggested the use of a potion');
        expect(journal.clipped).toEqual([]);
        // The whole story is longer than the page: the last line, below it, scrolls into view
        const last = ((await player.interfaces()).widgets.screen ?? []).find(widget => widget.text?.endsWith('to Juliet.'));
        expect(last).toBeDefined();
        await player.scroll(last!.ref);
        await time.advance(1);
        const shown = ((await player.interfaces()).widgets.screen ?? []).find(widget => widget.ref === last!.ref)!;
        expect(shown.visible).toBe(true);
        expect(shown.textWidth!).toBeLessThanOrEqual(shown.width);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('has Romeo spot the potion, and not want any', async () => {
        await goTo(BESIDE_ROMEO);
        const said = await talkTo('Romeo');
        expect(said).toContain("I'm not drinking it! It's for Juliet!");
        expect(said).toContain('sure Lather Fawrence explained all that to me...');
        expect(stage()).toBe(50);
    }, 120_000);

    it('gives Juliet the potion, which she drinks on her balcony', async () => {
        await goToNpc(JULIETS);
        const juliet = scene.world.npcList.find(each => !!each && JULIETS.includes(each.key))!;
        const indoors = juliet.position.y > 3426;
        const from = observed.length;
        const said = await talkTo('Juliet');
        expect(said).toContain('You pass the suspicious potion to Juliet.');
        expect(said.includes('let me stand on the balcony')).toBe(indoors);
        // She drinks with human_drink_from_vial_cadava, then dies
        const julietAnimations = npcAnimations(from, 637);
        expect(julietAnimations).toContain(3284);
        expect(julietAnimations).not.toContain(1327);
        expect(said).toContain('Right...bottoms up!');
        // "Cadava Potion" as the balcony is seen; her gulp and her cry with the two movements: aY_iTO5mqSo (26 February 2013) 13:05 to 13:17
        const heard = heardSince(from, [120, 2401, 505]);
        expect(heard.map(({ id }) => id)).toEqual([120, 2401, 505]);
        const moved = [3284, 836].map(anim => observedSince(from).find(o => o.type === 'npc.animation' && o.animation === anim)!.tick);
        expect(heard.slice(1).map(({ tick }) => tick)).toEqual(moved);
        expect(moved[0] - heard[0].tick).toBeGreaterThan(4);
        expect(said).toContain('OH NO...JULIET HAS...DIED?');
        expect(said).toContain('Poor Juliet...make preparations for her body to be placed in the Crypt...');
        expect(server().lock.has('cutscene')).toBe(false);
        expect(stage()).toBe(60);
        // The 2006 world's Juliet (3323) is gone from her house for this player while she lies in the crypt
        expect(await julietHidden()).toBe(1);
        expect(server().inventory.has(id('rs:cadava_potion'))).toBe(false);
        expect(server().position.level).toBe(1);
        // On the south balcony, as filmed: Phillipa and Juliet along the wall, the player before them; Draul opens the door and steps out
        expect(seenAt('npc:Phillipa', { x: 3156, y: 3426, level: 1 })).toBe(true);
        expect(seenAt('npc:Juliet', { x: 3157, y: 3426, level: 1 })).toBe(true);
        expect((staged.get('npc:Juliet') ?? []).some(seen => seen.playerX === 3157 && seen.playerY === 3425)).toBe(true);
        expect(seenAt('npc:Draul Leptoc', { x: 3158, y: 3427, level: 1 })).toBe(true);
        expect(seenAt('npc:Draul Leptoc', { x: 3158, y: 3426, level: 1 })).toBe(true);
        // And that is where the player is left
        expect([server().position.x, server().position.y]).toEqual([3157, 3425]);
    }, 240_000);

    it('takes Romeo to the crypt, where he meets Phillipa, and completes the quest', async () => {
        await goTo(BESIDE_ROMEO);
        const from = observed.length;
        const said = await talkTo('Romeo');
        expect(said).toContain("Romeo, it's all set.");
        expect(said).toContain("Hi Romeo...I'm Phillipa!");
        expect(said).toContain("Who's Juliet?");
        await time.advance(3);
        // "Romeo Falls in Love" from the crypt's first moment, on that film 41 seconds before the scroll and its jingle
        const [theme, scroll, ...more] = heardSince(from, [168, 152, 153, 154]);
        expect([theme.id, scroll.id, more.length]).toEqual([168, 154, 0]);
        expect(scroll.tick - theme.tick).toBeGreaterThan(48);
        // The crypt is the cutscene's own map, with Juliet lying on her tomb as scenery
        expect(seenAt('object:Juliet', { x: 2322, y: 4642, level: 0 })).toBe(true);
        // Phillipa stops two tiles short of Romeo, as filmed, and stands there when she introduces herself
        expect(
            (staged.get('npc:Phillipa') ?? []).some(
                seen => seen.x === 2325 && seen.y === 4644 && seen.lines.includes("Hi Romeo...I'm Phillipa!"),
            ),
        ).toBe(true);
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        // Three ticks into the dark he is back, two more it stays black; then the light and the scroll come up at once (aY_iTO5mqSo, 15:17.75 to 15:20.95)
        const opened = observedSince(from).find(o => o.type === 'message.ShowScreenWidget' && o.widgetId === QUEST_SCROLL)!.tick;
        const fades = observedSince(from)
            .filter(o => o.type === 'message.AnimateWidgetModel' && o.widgetId === FADE)
            .map(o => [Number(o.animationId), o.tick - opened]);
        expect(fades.slice(-2)).toEqual([
            [TO_BLACK, -5],
            [FROM_BLACK, 0],
        ]);
        expect(await julietHidden()).toBe(0);
        expect(server().position.distanceBetween(new Position(BESIDE_ROMEO.x, BESIDE_ROMEO.y, 0))).toBeLessThan(10);
    }, 240_000);

    it('leaves Juliet done with Romeo, and with men like him', async () => {
        server().interfaceState.closeAllSlots();
        await time.advance(2);
        await goToNpc(JULIETS);
        const said = await talkTo('Juliet');
        expect(said).toContain('I sat in that cold crypt for ages waiting for Romeo.');
        expect(said).toContain('That useless fool never showed up.');
        expect(said).toContain('And all I got was indigestion. I am done with men like him.');
        expect(said).toContain('Now go away before I call my father!');
    }, 120_000);
});
