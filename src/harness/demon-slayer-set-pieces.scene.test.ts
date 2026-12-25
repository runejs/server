import { tabIndex } from '@engine/interface/interface-state';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { directionData } from '@engine/world/direction';
import { Position } from '@engine/world/position';
import { hitpointsOf, maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { PLAYER_RESPAWN } from '@plugins/combat/core/death';
import { dealDamage } from '@plugins/combat/core/hits';
import { incantationOf, playArisVision, startDelrithEncounter } from '@plugins/quests/demon-slayer/set-pieces/api';
import { SUMMONING_SEEN_VARBIT, WIZARDS_KILLED_VARBIT } from '@plugins/quests/demon-slayer/stages';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { type SentCamera, type SentShake, SentToPlayer } from './util/sent';

/**
 * Demon Slayer's set pieces through the client: Gypsy Aris's vision of Wally, with the player's own incantation in
 * his mouth; and the stone circle, where the wizards summon Delrith, Denath flees, and the fight ends in Weakened
 * Delrith and the incantation: a wrong one raises him at full hitpoints, the right one banishes him.
 *
 * The quest that calls these is rune-js-quests'; the scene calls them as its stage handlers will. Delrith is brought
 * to nothing by the scene (combat is tested on its own), and the wizard who fights is sent away first: a hit closes
 * the chatbox the incantation is said in, which is the game's way but not what is tested here.
 *
 * What the client is sent is held against OSRS recordings of the quest: the vision (cap1723 t10409-10446) and the
 * summoning, the fight's start, the banishing and the end (cap1843 t10110-10227): tiles, camera, shakes, sounds,
 * objects, rocks, chat heads, the minimap and tabs, and the timing between them.
 */
// What the first wizard's spells sound like as he casts them, by Jagex name
const WATER_STRIKE_CAST = 211;
const CONFUSE_CAST = 119;
const SILVERLIGHT = 2402;
const RUNE_SCIMITAR = 1333;
const MITHRIL_PLATEBODY = 1121;
const IRON_PLATEBODY = 1115;
const LOBSTER = 379;
const BRONZE_DAGGER = 1205;
const BONES = 526;
const SONG_WALLY = 196;
const SONG_DELRITH_SUMMONING = 195;
const VORTEX = 'The vortex collapses. That was the wrong incantation.';
const WALLY = 4664;
const SNAP = { base: 0, scale: 100 };

/** The player's own animations, spot animations and moves, with the tick and where they stood. */
class Acts {
    public readonly animations: { tick: number; id: number; x: number; y: number }[] = [];
    public readonly graphics: { tick: number; id: number; height: number }[] = [];
    public readonly moves: { tick: number; x: number; y: number }[] = [];
    public readonly overheads: string[] = [];

    public constructor(player: Player, scene: Scene) {
        const tick = () => scene.world.currentTick;
        const playAnimation = player.playAnimation.bind(player);
        player.playAnimation = (animation: Parameters<Player['playAnimation']>[0]) => {
            if (animation !== null) {
                const id = typeof animation === 'number' ? animation : animation.id;
                this.animations.push({ tick: tick(), id, x: player.position.x, y: player.position.y });
            }
            playAnimation(animation);
        };
        const playGraphics = player.playGraphics.bind(player);
        player.playGraphics = (graphics: Parameters<Player['playGraphics']>[0]) => {
            const { id, height } = typeof graphics === 'number' ? { id: graphics, height: 120 } : graphics;
            this.graphics.push({ tick: tick(), id, height: height ?? 0 });
            playGraphics(graphics);
        };
        const teleport = player.teleport.bind(player);
        player.teleport = (to: Position, updateRegion?: boolean, withinArena?: boolean) => {
            this.moves.push({ tick: tick(), x: to.x, y: to.y });
            return teleport(to, updateRegion, withinArena);
        };
        const jumpTo = player.jumpTo.bind(player);
        player.jumpTo = (to: Position, withinArena?: boolean) => {
            this.moves.push({ tick: tick(), x: to.x, y: to.y });
            jumpTo(to, withinArena);
        };
        const overhead = player.overhead.bind(player);
        player.overhead = (text: string) => {
            this.overheads.push(text);
            overhead(text);
        };
    }
}

/** Whether `expected` was sent in this order, others between them or not. */
const inOrder = <T>(sent: T[], expected: T[], same: (a: T, b: T) => boolean): boolean => {
    let next = 0;
    for (const item of sent) {
        if (next < expected.length && same(item, expected[next])) {
            next++;
        }
    }
    return next === expected.length;
};

const camera = (kind: 'move' | 'look', x: number, y: number, height: number, speed = SNAP) => ({ kind, x, y, height, ...speed });
const sameCamera = (a: Omit<SentCamera, 'tick'>, b: Omit<SentCamera, 'tick'>): boolean =>
    a.kind === b.kind && a.x === b.x && a.y === b.y && a.height === b.height && a.base === b.base && a.scale === b.scale;
const shake = (axis: number, jitter: number, amplitude: number, frequency: number) => ({ axis, jitter, amplitude, frequency });
const sameShake = (a: Omit<SentShake, 'tick'>, b: Omit<SentShake, 'tick'>): boolean =>
    a.axis === b.axis && a.jitter === b.jitter && a.amplitude === b.amplitude && a.frequency === b.frequency;

/**
 * Clicks through whatever the chatbox shows until `done` holds, noting every line read on the way; gives up after
 * `maxTicks`. A chatbox that has just changed is clicked only once the client has drawn it again (`Conversation`).
 */
const readThrough = async (chat: Conversation, time: Lockstep, done: () => boolean, read: string[], maxTicks = 80): Promise<void> => {
    let previous = '';
    for (let tick = 0; tick < maxTicks && !done(); tick++) {
        const shown = await chat.text();
        read.push(...shown.filter(text => !read.includes(text)));
        const current = JSON.stringify(shown);
        if (current === previous && shown.includes('Click here to continue')) {
            await chat.click('Click here to continue');
            previous = '';
            continue;
        }
        previous = current;
        await time.advance(1);
    }
};

/** Whether the lines read include this text, whole or wrapped over several chatbox lines. */
const readIn = (read: string[], text: string): boolean => read.includes(text) || read.join(' ').includes(text);

/**
 * Answers the incantation's five menus with these words, reading through the player's lines between them. Like
 * `readThrough`, it clicks only what the chatbox has shown for a whole tick.
 */
const sayWords = async (chat: Conversation, time: Lockstep, words: string[], read: string[]): Promise<void> => {
    for (const word of words) {
        let previous = '';
        let said = false;
        for (let tick = 0; tick < 20 && !said; tick++) {
            const shown = await chat.text();
            read.push(...shown.filter(text => !read.includes(text)));
            const current = JSON.stringify(shown);
            const settled = current === previous;
            previous = current;
            if (settled && shown.includes('Select a word') && shown.includes(word)) {
                await chat.click(word);
                said = true;
            } else if (settled && shown.includes('Click here to continue')) {
                await chat.click('Click here to continue');
                previous = '';
            } else {
                await time.advance(1);
            }
        }
        if (!said) {
            throw new Error(`the incantation never offered "${word}"; the chatbox shows ${JSON.stringify(await chat.text())}`);
        }
    }
};

describe("Gypsy Aris's vision", () => {
    let tabsBefore: number[] = [];
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};

    beforeAll(async () => {
        scene = await Scene.create({ seed: 101 });
        scene.placePlayer({ at: { x: 3203, y: 3424 } });
        ({ player, time } = await scene.begin());
        const owner = scene.world.findPlayer(scene.username)!;
        const sent = new SentToPlayer(owner, scene.world);
        const acts = new Acts(owner, scene);
        const start = { x: owner.position.x, y: owner.position.y };
        tabsBefore = (await player.look(0)).interfaces.tabs;
        let outcome: string | null = null;
        void playArisVision(owner).then(result => (outcome = result));
        const read: string[] = [];
        let lookedLikeWally = false;
        const coversWhileReading: (number | null)[] = [];
        const chat = new Conversation(player, time);
        let previous = '';
        for (let tick = 0; tick < 80 && outcome === null; tick++) {
            lookedLikeWally ||= owner.savedMetadata.npcTransformation === WALLY;
            const shown = await chat.text();
            // A slow reader of Aris's first line, over the well
            while (coversWhileReading.length < 5 && shown.some(text => text.startsWith('Wally managed to arrive'))) {
                coversWhileReading.push(owner.interfaceState.screenOverlayWidget);
                await time.advance(1);
            }
            read.push(...shown.filter(text => !read.includes(text)));
            const current = JSON.stringify(shown);
            if (current === previous && shown.includes('Click here to continue')) {
                await chat.click('Click here to continue');
                previous = '';
                continue;
            }
            previous = current;
            await time.advance(1);
        }
        seen.light = coversWhileReading;
        seen.vision = {
            outcome,
            wally: lookedLikeWally,
            ownLookBack: owner.savedMetadata.npcTransformation === undefined,
            incantation: read.some(text => text.includes(`${incantationOf(owner).join('... ')}!`)),
            narrated: read.some(text => text.startsWith('Wally managed to arrive at the stone circle')),
            boast: read.includes('I am the greatest demon slayer EVER!'),
            song: sent.songs.some(song => song.id === SONG_WALLY),
            back: { x: owner.position.x, y: owner.position.y } as object,
            start,
            // The side tabs the vision hid are the player's own again: the quest goes on in them
            tabsBack: (await player.look(0)).interfaces.tabs,
        };

        // cap1723: arrives at 3225,3371, is put south of the circle with the cry, strikes 4 ticks after it at 3227,3367
        // (south of the table, facing it), and the question comes 8 ticks after the cry
        const cry = sent.textTick('Die, foul demon!');
        const question = sent.textTick('Now, what was that incantation again?');
        const strike = acts.animations.find(animation => animation.id === 4603);
        const boast = acts.animations.find(animation => animation.id === 4604);
        seen.staging = {
            moves: inOrder(
                acts.moves,
                [
                    { tick: 0, x: 3225, y: 3371 },
                    { tick: 0, x: 3225, y: 3363 },
                ],
                (a, b) => a.x === b.x && a.y === b.y,
            ),
            strike: strike && cry !== null ? { at: { x: strike.x, y: strike.y }, afterCry: strike.tick - cry } : null,
            questionAfterCry: question !== null && cry !== null ? question - cry : null,
            // The cry's box has its continue line blanked, and nobody clicked it on
            cryHeld: sent.strings.some(string => string.tick === cry && string.text === '' && string.child === 3),
            boast: boast ? { x: boast.x, y: boast.y } : null,
            glint: boast ? acts.graphics.some(graphic => graphic.id === 778 && graphic.tick === boast.tick && graphic.height === 0) : false,
        };
        seen.camera = inOrder(
            sent.cameras,
            [
                camera('move', 3227, 3369, 300),
                camera('look', 3229, 3367, 250),
                camera('look', 3227, 3367, 200, { base: 2, scale: 10 }),
                camera('look', 3227, 3367, 100, { base: 1, scale: 10 }),
                camera('move', 3227, 3369, 100, { base: 2, scale: 10 }),
                camera('move', 3225, 3363, 500),
                camera('look', 3227, 3367, 200),
            ],
            sameCamera,
        );
        // The sway's height (axis 1), faster with the question, stopped on the boast; its yaw (axis 3) stilled with the
        // cry, quick and small with the question, stopped on the boast (cap1723 t10414, 10417, 10425, 10436)
        seen.shakes = {
            height: inOrder(sent.shakes, [shake(1, 0, 10, 10), shake(1, 0, 10, 5), shake(1, 0, 0, 0)], sameShake),
            yaw: inOrder(sent.shakes, [shake(3, 0, 90, 1), shake(3, 0, 0, 0), shake(3, 0, 2, 50), shake(3, 0, 0, 0)], sameShake),
        };
        seen.sounds = {
            rumbling: sent.sounds.filter(sound => sound.id === 1678).length,
            sword: sent.sounds.some(sound => sound.id === 2989 && sound.delay === 10 && sound.tick === strike?.tick),
            silverlight: sent.sounds.some(sound => sound.id === 2990 && sound.tick === boast?.tick),
            jingle: sent.jingles.some(jingle => jingle.id === 152 && jingle.tick === boast?.tick),
        };
        // Every side tab hidden, then each given back as the player had it
        const lastSent = new Map(sent.tabs.map(tab => [tab.tab, tab.widget]));
        seen.ui = {
            minimap: sent.minimap.map(change => change.state),
            tabsHidden: Object.values(tabIndex).every(index => sent.tabs.some(tab => tab.tab === index && tab.widget === null)),
            // Each tab's last packet is what the player had in it, and that is something (the inventory, the skills...)
            tabsBack:
                Object.values(tabIndex).every(index => lastSent.get(index) === owner.sidebarWidget(index)) &&
                owner.sidebarWidget(tabIndex.inventory) !== null,
        };
        // Aris neutral, Wally angry, quizzical, angry, happy; Aris happy (cap1723 t10414-10439)
        seen.heads = sent.headAnimations.map(head => head.anim);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('plays the player as Wally saying their own incantation, Aris narrating, to his song, and brings them back as themselves', () => {
        const vision = seen.vision as Record<string, unknown>;
        expect(vision).toMatchObject({
            outcome: 'finished',
            wally: true,
            ownLookBack: true,
            incantation: true,
            narrated: true,
            boast: true,
            song: true,
        });
        expect(vision.back).toEqual(vision.start);
        expect(vision.tabsBack).toEqual(tabsBefore);
    });

    it('lights up on the well as Aris speaks, and stays so until she has been read', () => {
        // The light comes back while she is read, and has come before she is done
        expect(seen.light).toHaveLength(5);
        expect([120, null]).toEqual(expect.arrayContaining(seen.light as (number | null)[]));
        expect((seen.light as (number | null)[]).slice(-2)).toEqual([null, null]);
    });

    it('stages the strike and the boast on the recorded tiles and ticks, the cry a box the game times', () => {
        expect(seen.staging).toEqual({
            moves: true,
            strike: { at: { x: 3227, y: 3367 }, afterCry: 4 },
            questionAfterCry: 8,
            cryHeld: true,
            boast: { x: 3227, y: 3367 },
            glint: true,
        });
    });

    it('moves the camera as recorded, swaying it, and plays the rumbling, the sword, Silverlight and the jingle', () => {
        expect(seen.camera).toBe(true);
        expect(seen.shakes).toEqual({ height: true, yaw: true });
        expect(seen.sounds).toEqual({ rumbling: 4, sword: true, silverlight: true, jingle: true });
    });

    it('hides the minimap and the side tabs for the vision, and speaks with the recorded chat heads', () => {
        expect(seen.ui).toEqual({ minimap: [2, 0], tabsHidden: true, tabsBack: true });
        expect(inOrder(seen.heads as number[], [589, 614, 554, 614, 567, 570], (a, b) => a === b)).toBe(true);
    });
});

describe('Delrith at the stone circle', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const owner = (): Player => scene.world.findPlayer(scene.username)!;
    const inFight = (key: string): Npc | undefined =>
        scene.world.npcList.find(npc => npc?.key === key && npc.instanceId === owner().instance.instanceId) ?? undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 102 });
        scene.placePlayer({
            at: { x: 3229, y: 3378 },
            skills: { attack: 70, strength: 70, defence: 70, hitpoints: 90 },
            equipment: { main_hand: SILVERLIGHT },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        const sent = new SentToPlayer(owner(), scene.world);
        const acts = new Acts(owner(), scene);
        let outcome: string | null = null;
        void startDelrithEncounter(owner()).then(
            result => (outcome = result),
            error => (seen.failed = String(error)),
        );
        const chat = new Conversation(player, time);

        // The summoning, read through to the fight
        const read: string[] = [];
        const delrithAt: string[] = [];
        const unseen: boolean[] = [];
        const watch = scene.world.tickComplete.subscribe(() => {
            const risen = scene.world.npcList.find(
                npc => npc?.key === 'rs:delrith' && npc.instanceId === owner().personalInstance.instanceId,
            );
            if (risen) {
                delrithAt.push(`${risen.position.x},${risen.position.y}`);
            }
            unseen.push(owner().unseen);
        });
        await readThrough(chat, time, () => read.includes("I've got to get out of here..."), read, 120);
        // A slow reader sees Denath run out of the picture, the clock held by his line
        // The cutscene's actors are in the player's own instance, over the fight's
        const denath = () =>
            scene.world.npcList.find(npc => npc?.key === 'rs:denath:4663' && npc.instanceId === owner().personalInstance.instanceId);
        const run: { x: number; y: number }[] = [];
        for (let tick = 0; tick < 8; tick++) {
            const { x, y } = denath()!.position;
            run.push({ x, y });
            await time.advance(1);
        }
        await readThrough(chat, time, () => inFight('rs:delrith') !== undefined, read, 120);
        watch.unsubscribe();
        seen.delrithAt = delrithAt;
        seen.unseen = [...new Set(unseen)];
        seen.unseenAfter = owner().unseen;
        // The client hears of the cutscene's actors leaving a tick later
        await time.advance(1);
        const entities = (await player.look(10)).entities;
        seen.summoned = {
            denath: readIn(read, 'Arise, O mighty Delrith! Bring destruction to this soft, weak city!'),
            spell: read.includes('The wizards cast an evil spell...'),
            fled: read.includes("I've got to get out of here..."),
            song: sent.songs.some(song => song.id === SONG_DELRITH_SUMMONING),
            delrith: entities.some(entity => entity.name === 'Delrith'),
            wizards: entities.filter(entity => entity.name === 'Dark wizard').length,
            denathStands: entities.some(entity => entity.name === 'Denath'),
            ranTo: run[run.length - 1],
            ran: run.some(({ x }) => x > 3229 && x < 3239) && run.every(({ y }) => y === 3368),
        };

        // cap1843 t10110-10135: the player stands at 3225,3375 throughout and is never moved after
        seen.watching = {
            moves: [...new Set(acts.moves.filter(move => move.x !== 3227 || move.y !== 3369).map(({ x, y }) => `${x},${y}`))],
            at: { x: owner().position.x, y: owner().position.y },
        };
        seen.camera = inOrder(
            sent.cameras,
            [
                camera('move', 3224, 3376, 475),
                camera('look', 3227, 3369, 300),
                camera('move', 3231, 3376, 475, { base: 1, scale: 1 }),
                camera('move', 3227, 3365, 500),
                camera('look', 3227, 3369, 100),
                camera('look', 3227, 3369, 400, { base: 1, scale: 1 }),
                camera('move', 3226, 3375, 500),
                camera('look', 3227, 3367, 300),
                camera('move', 3226, 3383, 1000, { base: 1, scale: 1 }),
            ],
            sameCamera,
        );
        seen.ui = { minimap: sent.minimap.map(change => change.state), tabsHidden: sent.tabs.some(tab => tab.widget === null) };

        // The table explodes (17436, 4622), the rocks fly and burst, the camera shakes a tick, Delrith rises through it
        // (17437) and it lies broken (17438): ticks counted from the spell
        const table = { x: 3227, y: 3369 };
        const onTable = (kind: 'set' | 'animate', id: number) =>
            sent.locs.find(loc => loc.kind === kind && loc.id === id && loc.x === table.x && loc.y === table.y)?.tick ?? null;
        const spell = onTable('set', 17436);
        const sinceSpell = (tick: number | null) => (tick === null || spell === null ? null : tick - spell);
        const exploding = sent.locs.find(loc => loc.kind === 'animate' && loc.x === table.x && loc.y === table.y);
        seen.explosion = {
            spellSounds: spell === null ? [] : sent.soundsOn(spell),
            spellHeld: sent.strings.some(string => string.text === 'The wizards cast an evil spell...' && string.widget === 215),
            animated: exploding ? { anim: exploding.anim, after: sinceSpell(exploding.tick) } : null,
            rocks: sent.projectiles
                .filter(projectile => projectile.id === 782)
                .map(({ tick, from, to, startHeight, endHeight, flight, slope, offset }) => ({
                    after: sinceSpell(tick),
                    from,
                    to,
                    startHeight,
                    endHeight,
                    flight,
                    slope,
                    offset,
                })),
            blasts: sent.graphics.filter(graphic => graphic.id === 783).map(({ tick, x, y }) => ({ after: sinceSpell(tick), x, y })),
            shakes: sent.shakes.map(({ tick, axis, jitter, amplitude, frequency }) => ({
                after: sinceSpell(tick),
                axis,
                jitter,
                amplitude,
                frequency,
            })),
            risen: sinceSpell(onTable('set', 17437)),
            riseSounds: sent.sounds.filter(sound => sound.tick === onTable('set', 17437)).map(({ id, delay }) => ({ id, delay })),
            broken: sinceSpell(onTable('set', 17438)),
        };
        // Moods and heads (cap1843 t10111-10134): Denath happy; the chorus with wizard 2's head, titled "Dark wizards";
        // Denath laughing; wizard 1 shocked; Denath scared, then shifty
        seen.heads = {
            anims: sent.headAnimations.map(head => head.anim),
            chorus: sent.heads.some(
                head => head.npc === 4659 && sent.strings.some(string => string.tick === head.tick && string.text === 'Dark wizards'),
            ),
        };

        // The fight: the summoning's wizards where they stood; only the first is set on the player, and Denath is gone
        const standing = (key: string) => {
            const npc = inFight(key);
            return npc
                ? { x: npc.position.x, y: npc.position.y, onPlayer: combatStateOf(npc).target === owner(), spawnFacing: npc.faceDirection }
                : null;
        };
        seen.fight = {
            first: standing('rs:dark_wizard:4658'),
            second: standing('rs:dark_wizard:4659'),
            third: standing('rs:dark_wizard:4660'),
            denath: standing('rs:denath:4663'),
        };

        const delrith = inFight('rs:delrith')!;
        const from = { x: delrith.position.x, y: delrith.position.y };
        // The first wizard casts in the very tick the picture is given back, and every fourth from then on (cap1843 t10135, t10139, t10143)
        await time.advance(8);
        const [, givenBack] = sent.minimap;
        const cast = sent.sounds
            .filter(({ id }) => id === WATER_STRIKE_CAST || id === CONFUSE_CAST)
            .map(({ tick }) => tick - givenBack.tick);
        seen.casts = cast.slice(0, 2);

        // The fighting wizard is sent away (see above)
        for (const npc of scene.world.npcList) {
            if (npc && npc.key === 'rs:dark_wizard:4658' && npc.instanceId === owner().instance.instanceId) {
                npc.despawn();
            }
        }
        // Delrith, a player beside him, for as long as recorded: he strolls, and does not strike
        owner().teleport(new Position(3226, 3368, 0), true, true);
        const strikes = jest.spyOn(delrith, 'playAnimation');
        let farthest = 0;
        for (let tick = 0; tick < 23; tick++) {
            await time.advance(1);
            farthest = Math.max(farthest, Math.abs(delrith.position.x - from.x), Math.abs(delrith.position.y - from.y));
        }
        seen.delrith = { from, strikes: strikes.mock.calls.length, onPlayer: combatStateOf(delrith).target !== null, near: farthest <= 2 };
        strikes.mockRestore();
        // Delrith brought to nothing
        const words = incantationOf(owner());
        dealDamage(inFight('rs:delrith')!, { damage: 50, source: owner() });
        // Himself still as the blow lands, and weakened the tick after (cap1843 t10167, t10168)
        const asItLands = Boolean(inFight('rs:delrith'));
        await time.advance(1);
        const theTickAfter = Boolean(inFight('rs:weakened_delrith'));
        await time.advance(2);
        const weakened = inFight('rs:weakened_delrith');
        const askedAt = sent.textTick('Now what was that incantation again?');
        seen.weakened = {
            weakened: Boolean(weakened),
            inTime: asItLands && theTickAfter,
            asked: (await chat.text()).includes('Now what was that incantation again?'),
            // The portal opens as he weakens, and the question is asked angrily (cap1843 t10168)
            portal: sent.sounds.some(sound => sound.id === 2985),
            angry: sent.headAnimations.some(head => head.tick === askedAt && head.anim === 614),
        };

        // A wrong incantation: he rises again at full hitpoints
        const asked: string[] = [];
        const wrongOrder = [...words].reverse();
        await sayWords(chat, time, wrongOrder, asked);
        await readThrough(chat, time, () => readIn(asked, VORTEX), asked, 15);
        const risen = inFight('rs:delrith');
        seen.wrong = {
            said: asked.includes(`${wrongOrder[0]}...`),
            collapsed: readIn(asked, VORTEX),
            risen: Boolean(risen),
            full: risen ? hitpointsOf(risen) === maxHitpointsOf(risen) : false,
        };
        // Left unread, and then read away, he leaves the player beside him alone
        const again = jest.spyOn(risen!, 'playAnimation');
        await time.advance(12);
        seen.unread = { strikes: again.mock.calls.length, onPlayer: combatStateOf(risen!).target !== null };
        await readThrough(chat, time, () => false, asked, 3);
        await time.advance(12);
        seen.read = { strikes: again.mock.calls.length, onPlayer: combatStateOf(risen!).target !== null };
        again.mockRestore();

        // The right one: banished, the fight won, the player back in the shared world
        dealDamage(inFight('rs:delrith')!, { damage: 50, source: owner() });
        await time.advance(3);
        const said: string[] = [];
        const askedFrom = sent.strings.length;
        await sayWords(chat, time, words, said);
        await readThrough(chat, time, () => outcome !== null, said, 60);
        // Each word on its own, without "Click here to continue", and how long to what comes next
        const strings = sent.strings.slice(askedFrom);
        const spokenAt = words.map((word, place) => strings.find(({ text }) => text === `${word}${place === 4 ? '!' : '...'}`)!);
        const nextAfter = (tick: number, text: string) => strings.find(each => each.tick > tick && each.text === text)!.tick - tick;
        seen.aloud = [wrongOrder, words].flatMap(order => order.map((word, place) => `${word}${place === 4 ? '!' : '...'}`));
        seen.words = {
            held: spokenAt.every(line =>
                strings.some(({ tick, widget, text }) => tick === line.tick && widget === line.widget && text === ''),
            ),
            gaps: spokenAt.slice(0, 4).map(({ tick }) => nextAfter(tick, 'Select a word')),
            vortex: nextAfter(spokenAt[4].tick, 'Delrith is sucked into the vortex...'),
        };
        // The message after the fight reaches the client a tick later
        await time.advance(2);
        const banished = sent.sounds.find(sound => sound.id === 2981);
        const whole = sent.locs.find(loc => loc.kind === 'set' && loc.id === 17454 && loc.x === 3227 && loc.y === 3369);
        const raised = acts.animations.find(animation => animation.id === 4604);
        seen.right = {
            outcome,
            sucked: readIn(said, 'Delrith is sucked into the vortex...'),
            dimension: readIn(said, '...back into the dark dimension from which he came.'),
            // From the last word straight to the quest's end, as filmed: nothing about scurrying away
            scurry: (await player.look(1)).chat.some(line => line.text.startsWith('You scurry away')),
            shared: owner().instance.instanceId === scene.world.globalInstance.instanceId,
            at: { x: owner().position.x, y: owner().position.y },
        };
        // cap1843 t10209-10227: the first box without continue, with the banishing sound; 16 ticks on, the table whole
        // again with its sound and the last box; then the player on the circle raising Silverlight
        seen.banishing = {
            held: sent.strings.some(string => string.text === 'Delrith is sucked into the vortex...' && string.widget === 215),
            sound: banished ? { delay: banished.delay } : null,
            whole: whole && banished ? whole.tick - banished.tick : null,
            replaced: whole ? sent.soundsOn(whole.tick).includes(2986) : false,
            lastBox: whole ? sent.textTick('...back into the dark dimension from which he came.') === whole.tick : false,
            pose: raised
                ? {
                      at: { x: raised.x, y: raised.y },
                      glint: acts.graphics.some(graphic => graphic.id === 778 && graphic.tick === raised.tick),
                      sound: sent.soundsOn(raised.tick).includes(2990),
                  }
                : null,
            overheads: acts.overheads,
        };
    }, 600_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('summons Delrith: Denath and the wizards chant, the spell is cast, Denath runs off, the wizards stay', () => {
        expect(seen.failed).toBeUndefined();
        expect(seen.summoned).toEqual({
            ...{ denath: true, spell: true, fled: true, song: true, delrith: true, wizards: 3 },
            // Out between the arches, as filmed (25 December 2006)
            denathStands: false,
            ran: true,
            ranTo: { x: 3239, y: 3368 },
        });
    });

    it('has Delrith step down off the table six ticks after he rises, over two ticks, and stay there', () => {
        const at = seen.delrithAt as string[];
        expect([at.indexOf('3227,3368'), at.indexOf('3227,3367')]).toEqual([6, 7]);
        expect(new Set(at)).toEqual(new Set(['3227,3369', '3227,3368', '3227,3367']));
    });

    it('keeps the player out of the picture while Delrith is summoned, and no longer', () => {
        expect(seen.unseen).toContain(true);
        expect(seen.unseenAfter).toBe(false);
    });

    it('leaves the player where they watch from, moves the camera as recorded, and hides the minimap and tabs', () => {
        expect(seen.watching).toEqual({ moves: ['3225,3375'], at: { x: 3225, y: 3375 } });
        expect(seen.camera).toBe(true);
        expect(seen.ui).toEqual({ minimap: [2, 0], tabsHidden: true });
    });

    it('explodes the stone table as recorded: the rocks, the shake, the sounds, Delrith rising through it, the table broken', () => {
        const corner = (fromX: number, fromY: number, toX: number, toY: number) => ({
            after: 2,
            from: { x: fromX, y: fromY },
            to: { x: toX, y: toY },
            startHeight: 0,
            endHeight: 0,
            flight: 30,
            slope: 0,
            offset: 0,
        });
        expect(seen.explosion).toEqual({
            spellSounds: [188, 2988],
            spellHeld: true,
            animated: { anim: 4622, after: 1 },
            rocks: [
                corner(3227, 3369, 3224, 3366),
                corner(3227, 3370, 3224, 3373),
                corner(3228, 3369, 3231, 3366),
                corner(3228, 3370, 3231, 3373),
            ],
            blasts: [
                { after: 3, x: 3224, y: 3366 },
                { after: 3, x: 3224, y: 3373 },
                { after: 3, x: 3231, y: 3366 },
                { after: 3, x: 3231, y: 3373 },
            ],
            shakes: [
                { after: 2, axis: 0, jitter: 15, amplitude: 0, frequency: 0 },
                { after: 3, axis: 0, jitter: 0, amplitude: 0, frequency: 0 },
            ],
            risen: 6,
            riseSounds: [
                { id: 2974, delay: 10 },
                { id: 2980, delay: 0 },
            ],
            broken: 11,
        });
    });

    it('speaks with the recorded chat heads, the chorus titled "Dark wizards"', () => {
        const heads = seen.heads as { anims: number[]; chorus: boolean };
        expect(inOrder(heads.anims, [568, 567, 607, 571, 596, 592], (a, b) => a === b)).toBe(true);
        expect(heads.chorus).toBe(true);
    });

    it("keeps the summoning's wizards where they stood, only the first set on the player, and no Denath", () => {
        expect(seen.fight).toEqual({
            first: { x: 3226, y: 3371, onPlayer: true, spawnFacing: directionData.SOUTHEAST.index },
            second: { x: 3229, y: 3371, onPlayer: false, spawnFacing: directionData.SOUTHWEST.index },
            third: { x: 3226, y: 3368, onPlayer: false, spawnFacing: directionData.NORTHEAST.index },
            denath: null,
        });
        expect(seen.casts).toEqual([0, 4]);
    });

    it('leaves the player alone as Delrith until he is struck, where recorded', () => {
        expect(seen.delrith).toEqual({ from: { x: 3227, y: 3367 }, strikes: 0, onPlayer: false, near: true });
    });

    it('says each word of the incantation without a click, the next menu three ticks on', () => {
        expect(seen.words).toEqual({ held: true, gaps: [3, 3, 3, 3], vortex: 3 });
    });

    it('weakens Delrith brought to nothing with the portal opening, and asks for the incantation angrily', () => {
        expect(seen.weakened).toEqual({ weakened: true, inTime: true, asked: true, portal: true, angry: true });
    });

    it('raises him at full hitpoints on a wrong incantation', () => {
        expect(seen.wrong).toEqual({ said: true, collapsed: true, risen: true, full: true });
    });

    it('has him leave the player alone after it, the box read or not, until he is struck (films of January and April 2007)', () => {
        expect([seen.unread, seen.read]).toEqual([
            { strikes: 0, onPlayer: false },
            { strikes: 0, onPlayer: false },
        ]);
    });

    it('banishes him on the right one: the fight is won and the player is on the circle in the shared world', () => {
        expect(seen.right).toEqual({
            outcome: 'won',
            sucked: true,
            dimension: true,
            scurry: false,
            shared: true,
            at: { x: 3226, y: 3368 },
        });
    });

    it('banishes him as recorded: a box the game times, 16 ticks, the table whole again, and Silverlight raised', () => {
        expect(seen.banishing).toEqual({
            held: true,
            sound: { delay: 10 },
            whole: 16,
            replaced: true,
            lastBox: true,
            pose: { at: { x: 3226, y: 3368 }, glint: true, sound: true },
            // Each word over the player's head too, the wrong incantation's and then the right one's (films of 2006)
            overheads: seen.aloud,
        });
    });
});

describe('Weakened Delrith left too long', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const owner = (): Player => scene.world.findPlayer(scene.username)!;
    const inFight = (key: string): Npc | undefined =>
        scene.world.npcList.find(npc => npc?.key === key && npc.instanceId === owner().instance.instanceId) ?? undefined;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 104 });
        scene.placePlayer({
            at: { x: 3229, y: 3378 },
            skills: { attack: 70, strength: 70, defence: 70, hitpoints: 90 },
            equipment: { main_hand: SILVERLIGHT },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        void startDelrithEncounter(owner());
        await readThrough(new Conversation(player, time), time, () => inFight('rs:delrith') !== undefined, [], 120);
        for (const npc of scene.world.npcList) {
            if (npc && npc.key === 'rs:dark_wizard:4658' && npc.instanceId === owner().instance.instanceId) {
                npc.despawn();
            }
        }
        const brought = inFight('rs:delrith')!;
        dealDamage(brought, { damage: 50, source: owner() });
        await time.advance(1);
        const { x, y } = brought.position;
        const strayed: string[] = [];
        const watchFor = async (ticks: number) => {
            for (let tick = 0; tick < ticks; tick++) {
                await time.advance(1);
                if (brought.position.x !== x || brought.position.y !== y) {
                    strayed.push(`${scene.world.currentTick}: ${brought.position.x - x},${brought.position.y - y}`);
                }
            }
        };
        await watchFor(2);
        const weakenedAt = scene.world.currentTick;
        seen.weakened = Boolean(inFight('rs:weakened_delrith'));
        // Unanswered: still weakened a tick short of the hundred, himself again after them
        await watchFor(Math.max(0, weakenedAt + 96 - scene.world.currentTick));
        seen.stillWeakened = Boolean(inFight('rs:weakened_delrith'));
        seen.strayed = strayed;
        await time.advance(6);
        const risen = inFight('rs:delrith');
        seen.risen = {
            risen: Boolean(risen),
            full: risen ? hitpointsOf(risen) === maxHitpointsOf(risen) : false,
            onPlayer: risen ? combatStateOf(risen).target === owner() : false,
        };
    }, 600_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it("is himself again after a hundred ticks (Lost City's note on OSRS), at full hitpoints and waiting to be struck", () => {
        // On the tile he sank down on all the while (cap1843 t10167 to t10209)
        expect(seen).toEqual({
            weakened: true,
            stillWeakened: true,
            strayed: [],
            risen: { risen: true, full: true, onPlayer: false },
        });
    });
});

describe('the stone circle cut short', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const owner = (): Player => scene.world.findPlayer(scene.username)!;
    const delriths = (): number =>
        scene.world.npcList.filter(npc => npc?.key === 'rs:delrith' || npc?.key === 'rs:weakened_delrith').length;
    const delrithInFight = (): boolean =>
        scene.world.npcList.some(npc => npc?.key === 'rs:delrith' && npc.instanceId === owner().instance.instanceId);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 103 });
        scene.placePlayer({
            at: { x: 3229, y: 3378 },
            skills: { hitpoints: 10 },
            equipment: { main_hand: SILVERLIGHT },
            inventory: [RUNE_SCIMITAR, MITHRIL_PLATEBODY, IRON_PLATEBODY, LOBSTER, BRONZE_DAGGER],
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        // The world's own Delrith (main's spawns) is not the fight's
        const before = delriths();

        // A logout in the middle of the summoning: the fight is over before it began
        let first: string | null = null;
        void startDelrithEncounter(owner()).then(result => (first = result));
        await time.advance(8);
        await scene.relog(time);
        await time.advance(4);
        seen.loggedOut = { outcome: first, delriths: delriths() - before };

        // Summoned again, read through to the fight, and dead in it
        let second: string | null = null;
        void startDelrithEncounter(owner()).then(result => (second = result));
        await readThrough(new Conversation(player, time), time, delrithInFight, [], 120);
        // The first wizard falls before the player does
        owner().skills.setLevel('hitpoints', 200);
        const wizard = scene.world.npcList.find(
            npc => npc?.key === 'rs:dark_wizard:4658' && npc.instanceId === owner().instance.instanceId,
        )!;
        dealDamage(wizard, { damage: 99, source: owner() });
        for (let tick = 0; tick < 10 && wizard.exists; tick++) {
            await time.advance(1);
        }
        const { x, y, level } = owner().position;
        dealDamage(owner(), { damage: 200 });
        for (let tick = 0; tick < 30 && second === null; tick++) {
            await time.advance(1);
        }
        await time.advance(2);
        const onTheTile = scene.world.globalInstance
            .getTileModifications(new Position(x, y, level))
            .mods.worldItems.map(item => item.itemId);
        seen.died = {
            outcome: second,
            delriths: delriths() - before,
            respawned: { x: owner().position.x, y: owner().position.y },
            kept: owner()
                .inventory.items.filter(item => item !== null)
                .map(item => item!.itemId)
                .sort(),
            dropped: onTheTile.sort(),
            shared: owner().instance.instanceId === scene.world.globalInstance.instanceId,
        };

        // Back at the circle after a new login: the fight, and no summoning before it
        await scene.relog(time);
        owner().teleport(new Position(3229, 3374, 0));
        await time.advance(3);
        void startDelrithEncounter(owner());
        const said: string[] = [];
        for (let tick = 0; tick < 6; tick++) {
            const { observations } = await time.advance(1);
            said.push(...observations.filter(o => o.type === 'npc.chat').map(o => String(o.text ?? o.message)));
        }
        const { interfaces } = await player.look(0);
        const { configs } = owner().metadata;
        seen.back = {
            delrith: delrithInFight(),
            box: interfaces.chatbox,
            said,
            others: scene.world.npcList
                .filter(npc => npc && npc.key !== 'rs:delrith' && npc.instanceId === owner().instance.instanceId)
                .map(npc => npc!.key)
                .sort(),
            table: getVarbitMorphIndex(SUMMONING_SEEN_VARBIT, configs),
            killed: getVarbitMorphIndex(WIZARDS_KILLED_VARBIT, configs),
        };
    }, 900_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('settles as left when the player logs out during the summoning, leaving no Delrith behind', () => {
        expect(seen.loggedOut).toEqual({ outcome: 'left', delriths: 0 });
    });

    it('is not summoned a second time: the fight at once, the table broken, and the wizard killed not there', () => {
        expect(seen.back).toEqual({
            delrith: true,
            box: null,
            said: [],
            others: ['rs:dark_wizard:4659', 'rs:dark_wizard:4660'],
            table: 1,
            killed: 1,
        });
    });

    it('is an ordinary death: Lumbridge, three items kept, the rest on the tile of the death in the shared world', () => {
        expect(seen.died).toEqual({
            outcome: 'died',
            delriths: 0,
            respawned: { x: PLAYER_RESPAWN.x, y: PLAYER_RESPAWN.y },
            kept: [RUNE_SCIMITAR, MITHRIL_PLATEBODY, IRON_PLATEBODY].sort(),
            // Silverlight cannot be traded, so it is gone rather than dropped, as 2004scape's inv_dropall deletes it
            dropped: [LOBSTER, BRONZE_DAGGER, BONES].sort(),
            shared: true,
        });
    });
});
