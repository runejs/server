import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { random } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { data, puzzleOf, runOf, showRun, useRandom } from '@plugins/minigames/barrows/barrows';
import type { BarrowsRun } from '@plugins/minigames/barrows/barrows-run';
import type { Interfaces, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { SentToPlayer } from './util/sent';

/**
 * The Barrows minigame through the client: digging into a mound, a brother rising from his sarcophagus for the player
 * alone and laid to rest, the prayer the crypts drain and his face with it, the stairs out, the hidden tunnel's crypt and its ladder, a run
 * kept over a logout; in the tunnels, the doors the run opens, the chest-room door's puzzle (a wrong answer moves the
 * doors, the right one opens the way), the chest bringing out the tunnel's brother, and its loot.
 *
 * The run is laid out by the scene, and the brothers are killed by it (combat is tested on its own), as an author
 * arranging a scene; everything else is done through the client. What the client is sent is held against a real OSRS
 * run (cap3275): the dig's sound, the doors' leaves swinging and their sounds, the puzzle's unlock, the chest's sound,
 * the drain's message, and the stairs and chest answering a tick after the player arrives.
 */
const SPADE = 952;
const INVENTORY_TAB = 3;
const OVERLAY = 24;
const VERAC_SARCOPHAGUS = 'object:6823@3573,9705';
const VERAC_STAIRS = 'object:6707@3578,9703';
const KARIL_SARCOPHAGUS = 'object:6822@3550,9682';
const SE_LADDER = 'object:6712@3568,9678';
const CHEST = 'object:10284@3551,9695';
// The run's two open connections: m (rooms 8 and 5) and j (rooms 5 and 4, the chest room's door)
const M_SOUTH = 'object:6728@3568,9684';
const M_NORTH = 'object:6747@3568,9688';
const M_LEAVES = [M_SOUTH, 'object:6747@3569,9684', M_NORTH, 'object:6728@3569,9688'];
const J_EAST = 'object:6725@3562,9694';
const J_WEST = 'object:6744@3558,9694';
const J_LEAVES = [J_EAST, 'object:6744@3562,9695', J_WEST, 'object:6725@3558,9695'];
// The run's sounds (cap3275) and the leaves a tunnel door swings to
const DIGSPADE = 1470;
const DOOR_OPEN = 62;
const BARROWS_DOOR_OPEN = 41;
const BARROWS_DOOR_UNLOCK = 37;
const COFFIN_OPEN = 54;
const INVISIBLE_WALL = 83;
const OPEN_RIGHT_LEAF = 6713;
const OPEN_LEFT_LEAF = 6732;

/** A seeded random, so the run's rolls are the same every time. */
const seeded = (seed: number) => {
    let state = seed >>> 0;
    return () => {
        state = (state * 1664525 + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
};

/** A run laid out for the scene: the tunnel under Karil's mound, the south-east ladder, the way to the chest. */
const arrangedRun = (overrides: Partial<BarrowsRun> = {}): BarrowsRun => ({
    killed: [],
    tunnelCrypt: 'karil',
    ladder: 3,
    open: ['m', 'j'],
    chestOpen: false,
    looted: false,
    puzzleSolved: false,
    killCount: 0,
    levelSum: 0,
    ...overrides,
});

const visibleTexts = (views: Interfaces): string[] =>
    Object.values(views.widgets)
        .flat()
        .filter(widget => widget?.visible && widget.text)
        .map(widget => widget!.text!);

const clickText = async (player: PlayerChannel, text: string): Promise<void> => {
    const line = Object.values((await player.interfaces()).widgets)
        .flat()
        .find(widget => widget?.visible && widget.text === text);
    if (!line) {
        throw new Error(`No line on screen reads "${text}"`);
    }
    await player.click(line.ref);
};

const lastChat = async (player: PlayerChannel, count = 6): Promise<string[]> =>
    (await player.look(1)).chat.slice(-count).map(line => line.text);

/** Steps the clock a tick at a time until the client shows a screen, or gives up after `maxTicks`. */
const untilScreen = async (player: PlayerChannel, time: Lockstep, screen: number, maxTicks = 12): Promise<boolean> => {
    for (let tick = 0; tick < maxTicks; tick++) {
        if ((await player.look(0)).interfaces.screen === screen) {
            return true;
        }
        await time.advance(1);
    }
    return false;
};

/**
 * Sends away the monsters the doors brought out for the scene's player: a hit closes the screen it lands on, the
 * puzzle's too, and the puzzle is what is tested here (combat is tested on its own).
 */
const clearDoorSpawns = (scene: Scene): void => {
    const owner = scene.world.findPlayer(scene.username)!;
    for (const npc of scene.world.npcList) {
        if (npc && npc.instanceId === owner.personalInstance.instanceId) {
            npc.despawn();
        }
    }
};

/**
 * When the player takes their steps and is teleported: a scene measures an action's answer from the player's last
 * step, as the recordings count it.
 */
class Moves {
    public readonly steps: { tick: number; x: number; y: number; level: number }[] = [];
    public readonly teleports: { tick: number; x: number; y: number; level: number }[] = [];

    public constructor(player: Player, scene: Scene) {
        player.walkingQueue.movementEvent$.subscribe(at =>
            this.steps.push({ tick: scene.world.currentTick, x: at.x, y: at.y, level: at.level }),
        );
        const teleport = player.teleport.bind(player);
        player.teleport = (to: Position, updateRegion?: boolean, withinArena?: boolean) => {
            this.teleports.push({ tick: scene.world.currentTick, x: to.x, y: to.y, level: to.level });
            return teleport(to, updateRegion, withinArena);
        };
    }

    /** The tick of the last step taken on or before a tick. */
    public lastStepBy(tick: number): number | null {
        return [...this.steps].reverse().find(step => step.tick <= tick)?.tick ?? null;
    }
}

const chatHas = async (player: PlayerChannel, text: string): Promise<boolean> =>
    (await player.look(1)).chat.some(line => line.text === text || line.text.includes(text));

/** Where a player stands, as a tile. */
const tileOf = (scene: Scene) => {
    const { x, y, level } = scene.world.findPlayer(scene.username)!.position;
    return { x, y, level };
};

/** The brother risen for the scene's player, if he stands. */
const risen = (scene: Scene, key: string): Npc | undefined => {
    const owner = scene.world.findPlayer(scene.username)!;
    return scene.world.npcList.find(npc => npc?.key === key && npc.instanceId === owner.personalInstance.instanceId) ?? undefined;
};

describe('the Barrows crypts', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const owner = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        useRandom(seeded(5));
        scene = await Scene.create({ seed: 95 });
        scene.placePlayer({
            at: { x: 3557, y: 3297 },
            inventory: [SPADE],
            skills: { prayer: 40, hitpoints: 99, defence: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        owner().savedMetadata.barrows = arrangedRun();
        showRun(owner());
        const sent = new SentToPlayer(owner(), scene.world);
        const moves = new Moves(owner(), scene);
        const animations: { tick: number; id: number }[] = [];
        const playAnimation = owner().playAnimation.bind(owner());
        owner().playAnimation = (animation: Parameters<Player['playAnimation']>[0]) => {
            if (animation !== null) {
                animations.push({ tick: scene.world.currentTick, id: typeof animation === 'number' ? animation : animation.id });
            }
            playAnimation(animation);
        };
        // The faces sent, each with the brothers killed by then and whether its fade was started afresh
        const faces: { child: number; item: number; killed: number; fade: number[] }[] = [];
        const out = owner().outgoingPackets;
        const setItem = out.setItemOnWidget.bind(out);
        out.setItemOnWidget = (widget, child, item, zoom) => {
            if (widget === OVERLAY) {
                faces.push({ child, item, killed: runOf(owner()).killed.length, fade: [] });
            }
            setItem(widget, child, item, zoom);
        };
        const animate = out.playWidgetAnimation.bind(out);
        out.playWidgetAnimation = (widget, child, animation) => {
            if (widget === OVERLAY) {
                faces[faces.length - 1].fade.push(animation);
            }
            animate(widget, child, animation);
        };
        await player.openTab(INVENTORY_TAB);
        await time.advance(2);

        // Into Verac's crypt: the spade's sound with the dig (cap3275 30573)
        await player.click('item:0', 'Dig');
        await time.advance(3);
        const look = await player.look(1);
        const digTick = animations.find(animation => animation.id === 830)?.tick ?? null;
        seen.dug = {
            at: tileOf(scene),
            told: look.chat.some(line => line.text === data.messages.dig),
            overlay: look.interfaces.walkable,
            soundWithTheDig: digTick !== null && sent.soundsOn(digTick).includes(DIGSPADE),
        };
        const prayerBefore = owner().skills.prayer.level;
        const underSince = scene.world.currentTick;

        // Verac rises for the player alone, and is laid to rest
        await player.walkTo(3575, 9706);
        await time.advance(4);
        await player.click(VERAC_SARCOPHAGUS, 'Search');
        await time.advance(4);
        const verac = risen(scene, data.brothers.verac.npc);
        seen.rose = {
            risen: Boolean(verac),
            seenByPlayer: (await player.look(8)).entities.some(entity => entity.name === 'Verac the Defiled'),
            // The sarcophagus is empty even as he rises (cap3275 30577)
            nothing: await chatHas(player, data.messages.nothing),
        };
        const { worldIndex } = verac!;
        dealDamage(verac!, { damage: 500, source: owner() });
        let [fell, counted] = [-1, -1];
        for (let tick = 0; tick < 8; tick++) {
            const { observations } = await time.advance(1);
            // His last animation is his fall
            fell = observations.some(({ type, index }) => type === 'npc.animation' && index === worldIndex) ? tick : fell;
            counted = counted < 0 && (await player.varp(data.varps.kills)).value !== 0 ? tick : counted;
        }
        const { value } = await player.varp(data.varps.kills);
        const { levelSumShift, levelSumBits, killCountShift } = data.kills;
        seen.laidToRest = {
            killed: [...runOf(owner()).killed],
            veracBit: (value >> data.brothers.verac.killedBit) & 1,
            kills: value >> killCountShift,
            levels: (value >> levelSumShift) & ((1 << levelSumBits) - 1),
            afterHisFall: counted - fell,
        };
        await player.click(VERAC_SARCOPHAGUS, 'Search');
        await time.advance(3);
        seen.searchedAgain = await lastChat(player);

        // Once the drain's interval has passed underground: 8 points, and one for Verac
        await time.advance(Math.max(1, data.prayerDrain.intervalTicks + 2 - (scene.world.currentTick - underSince)));
        seen.prayer = {
            before: prayerBefore,
            after: owner().skills.prayer.level,
        };
        seen.faceInTheCrypt = [...faces];

        // Up the stairs to his mound, walked up to: the climb a tick after the last step (cap3275 30814, 30815)
        await player.click(VERAC_STAIRS, 'Climb-up');
        // The client loads the surface's map after the move
        await time.advance(10);
        const climb = moves.teleports.find(teleport => teleport.level === 0);
        seen.climbed = {
            at: tileOf(scene),
            overlay: (await player.look(0)).interfaces.walkable,
            afterLastStep: climb ? climb.tick - (moves.lastStepBy(climb.tick) ?? climb.tick) : null,
        };

        // Karil's mound hides the tunnel
        await player.walkTo(3566, 3276);
        await time.advance(20);
        await player.click('item:0', 'Dig');
        await time.advance(3);
        await player.walkTo(3548, 9683);
        await time.advance(4);
        await player.click(KARIL_SARCOPHAGUS, 'Search');
        await time.advance(4);
        seen.question = visibleTexts(await player.interfaces());
        await clickText(player, 'Click here to continue');
        await time.advance(2);
        await clickText(player, data.messages.tunnelYes);
        await time.advance(3);
        seen.tunnel = { at: tileOf(scene), overlay: (await player.look(0)).interfaces.walkable };
        const facesBefore = faces.length;
        await time.advance(data.prayerDrain.intervalTicks + 1);
        seen.facesInTheTunnel = faces.slice(facesBefore);

        // The ladder leads back to Karil's crypt
        await player.click(SE_LADDER, 'Climb-up');
        await time.advance(5);
        seen.ladder = tileOf(scene);

        // A logout keeps the run
        await scene.relog(time);
        await time.advance(2);
        seen.relogged = {
            killed: [...runOf(owner()).killed],
            veracBit: ((await player.varp(data.varps.kills)).value >> data.brothers.verac.killedBit) & 1,
            overlay: (await player.look(0)).interfaces.walkable,
        };
    }, 600_000);

    afterAll(async () => {
        useRandom(random);
        await scene?.destroy();
    });

    it('digs into the crypt of the mound dug, under the overlay, with the sound of the spade', () => {
        expect(seen.dug).toEqual({ at: data.brothers.verac.crypt, told: true, overlay: OVERLAY, soundWithTheDig: true });
    });

    it("raises the crypt's brother for the player from an empty sarcophagus, and once laid to rest he stays so", () => {
        expect(seen.rose).toEqual({ risen: true, seenByPlayer: true, nothing: true });
        // The client is told as he falls, two ticks before he is gone: a kill, and his level (OSRS 1694)
        expect(seen.laidToRest).toEqual({ killed: ['verac'], veracBit: 1, kills: 1, levels: 115, afterHisFall: 0 });
        expect(seen.searchedAgain).toContain(data.messages.nothing);
    });

    it('drains prayer by 8 and one more for each brother laid to rest', () => {
        const { before, after } = seen.prayer as { before: number; after: number };
        expect(before - after).toBe(9);
    });

    it("haunts the player with the dead brother's face at each drain, red in the crypt and green in the tunnel", () => {
        const { child, inCrypt, inTunnel } = data.faces.brothers.verac;
        const face = { child, killed: 1, fade: [-1, data.faces.animation] };
        expect(seen.faceInTheCrypt).toEqual([{ ...face, item: gameId(inCrypt) }]);
        expect(seen.facesInTheTunnel).toEqual([{ ...face, item: gameId(inTunnel) }]);
    });

    it('climbs out to the mound a tick after the last step, the overlay gone', () => {
        expect(seen.climbed).toEqual({ at: data.brothers.verac.surface, overlay: null, afterLastStep: 1 });
    });

    it("asks before the hidden tunnel, and goes down at the run's ladder", () => {
        expect(seen.question).toContain(data.messages.tunnelQuestion);
        expect(seen.tunnel).toEqual({ at: data.tunnel.ladders[3].landing, overlay: OVERLAY });
    });

    it('climbs the ladder back to the crypt that hid the tunnel', () => {
        expect(seen.ladder).toEqual(data.brothers.karil.crypt);
    });

    it('keeps the run over a logout', () => {
        expect(seen.relogged).toEqual({ killed: ['verac'], veracBit: 1, overlay: OVERLAY });
    });
});

describe('the Barrows tunnels', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const seen: Record<string, unknown> = {};
    const owner = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        useRandom(seeded(9));
        scene = await Scene.create({ seed: 96 });
        scene.placePlayer({
            at: { x: 3568, y: 9683, level: 0 },
            skills: { prayer: 99, hitpoints: 99, defence: 99 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ player, time } = await scene.begin());
        owner().savedMetadata.barrows = arrangedRun({ killed: ['verac'] });
        showRun(owner());
        const actor = owner();
        const sent = new SentToPlayer(actor, scene.world);
        const moves = new Moves(actor, scene);
        await time.advance(2);

        // The doors the run opens offer Open, the others nothing; an open one swings open and is walked through
        seen.doorsOffered = (await player.map(14)).legend
            .filter(entry => entry.name === 'Door' && entry.options.includes('Open'))
            .map(entry => entry.ref);
        const teleportsBefore = moves.teleports.length;
        await player.click(M_SOUTH, 'Open');
        await time.advance(4);
        const opened = sent.soundTick(BARROWS_DOOR_OPEN);
        const locsOn = (tick: number | null) =>
            sent.locs
                .filter(loc => loc.tick === tick && loc.kind === 'set')
                .map(({ id, x, y, rotation }) => ({ id, x, y, rotation }))
                .sort((a, b) => a.id - b.id || a.x - b.x);
        // The south door of corridor m: a right leaf (6728) at 3568,9684 and its left partner (6747) east of it
        const shutAgain = sent.locs.find(loc => loc.kind === 'set' && loc.id === 6728 && loc.x === 3568 && loc.y === 9684);
        seen.passed = {
            at: tileOf(scene),
            walked: moves.teleports.length === teleportsBefore && moves.steps.some(step => step.x === 3568 && step.y === 9684),
            sounds: opened === null ? [] : sent.soundsOn(opened).filter(id => id === DOOR_OPEN || id === BARROWS_DOOR_OPEN),
            swung: locsOn(opened),
            shutAfter: shutAgain && opened !== null ? shutAgain.tick - opened : null,
        };

        // Along the corridor and through room 5 to the chest room's door, where the puzzle asks
        await player.walkTo(3568, 9688);
        await time.advance(5);
        await player.click(M_NORTH, 'Open');
        await time.advance(3);
        await player.walkTo(3563, 9694);
        await time.advance(10);
        await player.click(J_EAST, 'Open');
        await time.advance(3);
        // The puzzle door is clicked from two tiles off: the camera cannot point at a door on the player's own tile
        await player.walkTo(3560, 9694);
        await time.advance(6);
        clearDoorSpawns(scene);
        await time.advance(1);
        await player.click(J_WEST, 'Open');
        const shown = await untilScreen(player, time, data.puzzle.widget);
        const asked = puzzleOf(owner());
        seen.puzzle = { shown, asked: Boolean(asked), told: (await lastChat(player)).includes(data.messages.puzzleLocked) };

        // A wrong answer moves the doors
        if (asked) {
            const wrong = data.puzzle.answers[asked.answers.findIndex(model => model !== asked.right)];
            await player.click(`widget:${(data.puzzle.widget << 16) | wrong}`);
            await time.advance(3);
        }
        seen.wrong = { told: (await lastChat(player)).includes(data.messages.puzzleWrong), at: tileOf(scene) };
        const soundsBeforeRight = sent.sounds.length;

        // Asked again (the doors put back as the scene needs them), the right answer opens the way
        owner().savedMetadata.barrows = { ...runOf(owner()), open: ['m', 'j'] };
        showRun(owner());
        await player.walkTo(3560, 9694);
        await time.advance(4);
        clearDoorSpawns(scene);
        await time.advance(1);
        await player.click(J_WEST, 'Open');
        await untilScreen(player, time, data.puzzle.widget);
        const again = puzzleOf(owner());
        if (again) {
            const right = data.puzzle.answers[again.answers.indexOf(again.right)];
            await player.click(`widget:${(data.puzzle.widget << 16) | right}`);
            await time.advance(3);
        }
        seen.right = {
            told: (await lastChat(player)).includes(data.messages.puzzleSolved),
            unlocked: sent.sounds.slice(soundsBeforeRight).some(sound => sound.id === BARROWS_DOOR_UNLOCK),
            screen: (await player.look(0)).interfaces.screen,
            at: tileOf(scene),
        };

        // Unlocked, the door is opened by the player's own click, as any other
        clearDoorSpawns(scene);
        const soundsBeforeThrough = sent.sounds.length;
        await player.click(J_WEST, 'Open');
        await time.advance(4);
        seen.through = {
            at: tileOf(scene),
            sounds: sent.sounds
                .slice(soundsBeforeThrough)
                .map(sound => sound.id)
                .filter(id => id === DOOR_OPEN || id === BARROWS_DOOR_OPEN),
        };

        // The chest brings out the tunnel's brother; looted, the camera shakes
        await player.walkTo(3553, 9694);
        await time.advance(5);
        await player.click(CHEST, 'Open');
        await time.advance(6);
        const karil = risen(scene, data.brothers.karil.npc);
        const chestSound = sent.soundTick(COFFIN_OPEN);
        seen.opened = {
            chestBit: ((await player.varp(data.varps.kills)).value >> data.tunnel.chest.bit) & 1,
            karil: Boolean(karil),
            // The chest's sound a tick after the last step (cap3275 31102, 31103)
            soundAfterLastStep: chestSound === null ? null : chestSound - (moves.lastStepBy(chestSound) ?? chestSound),
        };
        if (karil) {
            dealDamage(karil, { damage: 500, source: owner() });
        }
        await time.advance(8);
        const before = owner().inventory.items.filter(Boolean).length;
        await player.click(CHEST, 'Search');
        await time.advance(3);
        const jingle = sent.jingles.find(played => played.id === 77);
        seen.looted = {
            killed: [...runOf(owner()).killed].sort(),
            looted: runOf(owner()).looted,
            rewards: owner().inventory.items.filter(Boolean).length - before,
            jingle: Boolean(jingle),
            // cap3275 31105: with the jingle, a shake at random by 5 east-west, and the overlay closed
            shake: sent.shakes
                .filter(shake => shake.tick === jingle?.tick)
                .map(({ axis, jitter, amplitude, frequency }) => ({ axis, jitter, amplitude, frequency })),
            overlay: (await player.look(0)).interfaces.walkable,
        };
        // No collapse is invented: no message and no falling rocks
        clearDoorSpawns(scene);
        const hitpoints = owner().skills.hitpoints.level;
        await time.advance(15);
        seen.after = {
            // Lost, not counting a point regained meanwhile
            lost: Math.max(0, hitpoints - owner().skills.hitpoints.level),
            message: (await player.look(1)).chat.some(line => line.text.includes('collapse')),
        };
    }, 600_000);

    afterAll(async () => {
        useRandom(random);
        await scene?.destroy();
    });

    it('offers Open only on the doors the run opens, and passes them', () => {
        // In view: the m corridor's four leaves and the j corridor's four; the shut o and h doors offer nothing
        expect([...(seen.doorsOffered as string[])].sort()).toEqual([...M_LEAVES, ...J_LEAVES].sort());
        expect(seen.passed).toMatchObject({ at: { x: 3568, y: 9684, level: 0 } });
    });

    it('swings both leaves open with their two sounds, walks the player through, and shuts them two ticks later', () => {
        // cap3275 31027-31029: each leaf's doorway walled off and its inactive leaf swung onto the near tile, the left
        // leaf turned back a quarter and the right on a quarter; SYNTH 62 and 41; a step, not a teleport
        expect(seen.passed).toEqual({
            at: { x: 3568, y: 9684, level: 0 },
            walked: true,
            sounds: [DOOR_OPEN, BARROWS_DOOR_OPEN],
            swung: [
                { id: INVISIBLE_WALL, x: 3568, y: 9684, rotation: 3 },
                { id: INVISIBLE_WALL, x: 3569, y: 9684, rotation: 3 },
                { id: OPEN_RIGHT_LEAF, x: 3568, y: 9683, rotation: 0 },
                { id: OPEN_LEFT_LEAF, x: 3569, y: 9683, rotation: 2 },
            ],
            shutAfter: 2,
        });
    });

    it("locks the chest room's door with the puzzle", () => {
        expect(seen.puzzle).toEqual({ shown: true, asked: true, told: true });
    });

    it('moves the doors on a wrong answer; the right one unlocks the door, which the player then opens', () => {
        expect(seen.wrong).toEqual({ told: true, at: { x: 3558, y: 9694, level: 0 } });
        // cap3275 31026: the message and SYNTH 37 as the puzzle closes, the player where they stood
        expect(seen.right).toEqual({ told: true, unlocked: true, screen: null, at: { x: 3558, y: 9694, level: 0 } });
        expect(seen.through).toEqual({ at: { x: 3557, y: 9694, level: 0 }, sounds: [DOOR_OPEN, BARROWS_DOOR_OPEN] });
    });

    it("brings out the tunnel's brother when the chest opens, a tick after the player arrives, with its sound", () => {
        expect(seen.opened).toEqual({ chestBit: 1, karil: true, soundAfterLastStep: 1 });
    });

    it('has the doors let out the kinds recorded at them, by id: bloodworm, crypt rat and the two skeletons', () => {
        const ids = data.doorSpawns.npcs.map(entry => findNpc(entry.npc)?.gameId).sort();
        expect(ids).toEqual([2031, 2032, 2036, 2037]);
    });

    it('gives a roll and one per brother laid to rest, plays the jingle, shakes the camera and closes the overlay', () => {
        const { rewards, ...looted } = seen.looted as { rewards: number };
        expect(looted).toEqual({
            killed: ['karil', 'verac'],
            looted: true,
            jingle: true,
            shake: [{ axis: 0, jitter: 5, amplitude: 0, frequency: 0 }],
            overlay: null,
        });
        expect(rewards).toBeGreaterThanOrEqual(1);
        expect(rewards).toBeLessThanOrEqual(3);
    });

    it('invents no collapse: no message and no falling rocks after looting', () => {
        expect(seen.after).toEqual({ lost: 0, message: false });
    });
});
