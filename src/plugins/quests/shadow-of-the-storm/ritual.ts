import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { activeWorld } from '@engine/world';
import { Emote, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { CutsceneOptions } from '@engine/world/actor/player/cutscene/runner';
import { playCutscene, playCutscenes } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { fightsDemon, risesInRoom } from './demon';
import { type Places, type Room, onFloor, roomOf } from './room';
import {
    CIRCLE_DRAWN,
    DEMON_STANDS,
    DENATH_IS_GONE,
    FIRST_OWN_PLACE,
    FIRST_PLACES,
    LOOKS,
    type Name,
    PORTAL_CLOSES,
    SECOND_OWN_PLACE,
    SECOND_PLACES,
    demonComes,
    denathGoesHome,
    matthewDies,
} from './scenes';
import { laysDenathsSigil } from './sigils';
import { songOfTheStorm } from './song';
import { BLACK_SILVERLIGHT, Dave, Stage, WORDS, carries, setStage, stageOf, stateOf, update } from './stages';
import { walksBy } from './steps';

/** The two rituals: 572 t1087 to 1184 and t1328 to 1385, 3333 t2034 to 2120 and t2429 on. */

/** From the sword shown to Matthew until Denath calls: 572 t1087 and 1103, 3333 t2034 and 2050, whatever is said and done between. */
const DENATH_IS_READY = 16;
/** From there until he says who leads them, unless they have begun (572 t1118; begun at t2064 in 3333, a tick before). */
const NAMES_THE_LEADER = 15;
const DAVE_COMES_IN = { x: 2720, y: 4883 };

const waitsForDenath = new WeakSet<Room>();

const isStill = (room: Room, stage: number): boolean =>
    room.isOpen && activeWorld.playerOnline(room.player) && stageOf(room.player) === stage;

export const callsThemTogether = async (room: Room): Promise<void> => {
    const { player } = room;
    if (waitsForDenath.has(room)) {
        return;
    }
    waitsForDenath.add(room);
    await activeWorld.ticks(DENATH_IS_READY);
    waitsForDenath.delete(room);
    if (!isStill(room, Stage.bookRead) || !carries(player, BLACK_SILVERLIGHT)) {
        return;
    }
    setStage(player, Stage.firstRitual);
    songOfTheStorm(player);
    await room.comes('dave', DAVE_COMES_IN, 'NORTH');
    player.interfaceState.closeAllSlots();
    void dialogue([player, { npc: LOOKS.denath[0], key: 'denath' }], [denath => [Mood.happy, `It is time for the ritual to commence!`]]);
    await activeWorld.ticks(1);
    if (!isStill(room, Stage.firstRitual)) {
        return;
    }
    room.takePlaces(FIRST_PLACES);
    await activeWorld.ticks(NAMES_THE_LEADER - 1);
    const isWaited = (): boolean => isStill(room, Stage.firstRitual) && !isChanting.has(room);
    if (isWaited() && !isOn(player, FIRST_OWN_PLACE)) {
        // UNVERIFIED (CQ-121): both games' words, so of August 2007. In the recordings the player stands there by now: that he says it once, and names
        // the leader as they come, is ours
        room.get('denath')?.say(`${player.displayName}, please take your place in the circle!`);
        while (isWaited() && !isOn(player, FIRST_OWN_PLACE)) {
            await activeWorld.ticks(1);
        }
    }
    if (isWaited()) {
        room.get('denath')?.say(`${player.displayName} will lead us in the incantation.`);
    }
};

export const takesPlacesAgain = (room: Room): void => room.takePlaces(SECOND_PLACES);

const isChanting = new WeakSet<Room>();

const CHANT = 2879;
const GOLEMS_CHANT = 2884;
/** From one word to the next menu (572 t1124, 1127). */
const WORD_TICKS = 3;
const SNAP = { base: 232, scale: 232 };
const SLOW = { base: 1, scale: 1 };

interface Ritual {
    places: Places;
    ownPlace: { x: number; y: number };
    looksAt: { x: number; y: number };
    /** Where the camera stands before the first word, and where each word takes it. */
    begins: readonly [number, number, number];
    moves: readonly (readonly [number, number, number])[];
    /** It shakes harder with every word. */
    shakes: boolean;
}

const FIRST: Ritual = {
    places: FIRST_PLACES,
    ownPlace: FIRST_OWN_PLACE,
    looksAt: { x: 2720, y: 4900 },
    begins: [2726, 4901, 550],
    moves: [
        [2726, 4903, 600],
        [2725, 4904, 650],
        [2724, 4905, 700],
        [2723, 4906, 750],
        [2722, 4907, 800],
    ],
    shakes: false,
};
const SECOND: Ritual = {
    places: SECOND_PLACES,
    ownPlace: SECOND_OWN_PLACE,
    looksAt: { x: 2720, y: 4899 },
    begins: [2720, 4893, 550],
    moves: [
        [2719, 4893, 600],
        [2718, 4894, 650],
        [2717, 4895, 700],
        [2716, 4896, 750],
        [2715, 4898, 800],
    ],
    shakes: true,
};
const LOOKS_AT_HEIGHT = 150;

const picksWord = async (player: Player): Promise<number | null> => {
    let picked: number | null = null;
    const choices = WORDS.flatMap((word, place) => [word, [execute(() => (picked = place))]]);
    const isAnswered = await dialogue([player], [(options: unknown) => titled('Select a word.', choices)]);
    return isAnswered ? picked : null;
};

/** Each holds their sigil from the first word on. */
const sigilsOut = (room: Room, areOut: boolean): void => {
    for (const [name, npc] of room.everybody) {
        npc.transformInto(LOOKS[name][areOut ? 1 : 0]);
    }
};

/**
 * The five words, said with everybody; the places in the menu that were picked, or null if the player was taken out of it.
 *
 * UNVERIFIED (CQ-110 d): that the player's own words stand in the chatbox alone. The recordings have them there alone, but they have
 * Delrith's incantation so too, and four films of 2006 show that one over the player's head as well. A film of either ritual would settle it.
 */
const chants = async (room: Room, { looksAt, begins, moves, shakes }: Ritual): Promise<number[] | null> => {
    const { player } = room;
    const { camera } = player;
    const from = ([x, y, height]: readonly [number, number, number]) => ({ x, y, height });
    camera.lookAt({ ...looksAt, height: LOOKS_AT_HEIGHT }, SNAP);
    camera.moveTo(from(begins), SNAP);
    const said: number[] = [];
    for (const [turn, move] of moves.entries()) {
        const place = await picksWord(player);
        if (place === null || !room.isOpen) {
            return null;
        }
        // Held while a word is said, and not while one is chosen: from the menu they may walk away, or log out, and the ritual is broken off
        const hold = player.lock.hold('cutscene');
        try {
            const line = `${WORDS[place]}${turn === moves.length - 1 ? '!' : '...'}`;
            said.push(place);
            if (turn === 0) {
                sigilsOut(room, true);
            }
            player.playAnimation(CHANT);
            for (const [name, npc] of room.everybody) {
                npc.playAnimation(name === 'golem' ? GOLEMS_CHANT : CHANT);
            }
            camera.moveTo(from(move), SLOW);
            if (shakes) {
                camera.shake('height', turn + 1, 0, 0);
            }
            void dialogue([player], [(player: unknown) => [Emote.GENERIC, line]], { held: true });
            await activeWorld.ticks(1);
            for (const [, npc] of room.everybody) {
                npc.say(line);
            }
            await activeWorld.ticks(WORD_TICKS - 1);
        } finally {
            hold.release();
        }
        if (!room.isOpen) {
            return null;
        }
    }
    player.interfaceState.closeAllSlots();
    return said;
};

const saysAgain = async (room: Room, name: Name, isFirst: boolean): Promise<void> => {
    room.player.camera.reset();
    sigilsOut(room, false);
    const npc = room.get(name);
    if (npc) {
        await dialogue(
            [room.player, { npc, key: name }],
            isFirst
                ? [denath => [Mood.angry, `You fool! Do it again, and get it right!`]]
                : [matthew => [Mood.scared, `No, we need to perform the ritual forwards, as it appears in the book!`]],
        );
    }
};

const isThe = (words: number[], said: number[]): boolean => words.every((place, turn) => place === said[turn]);

const LAST_WORDS = (name: string) =>
    `Quick, ${name}, you've got to get those three to come back! And you'd better take Denath's sigil and find one more person to help.`;

const FLEES_TO = [
    [2720, 4896],
    [2720, 4884],
] as const;
const PORTAL_REACHED = 4886;
const FLEEING_TICKS = 16;

/** Out by the portal, one after the other, while the player hears Matthew out. */
const flees = async (room: Room, name: Name): Promise<void> => {
    const npc = room.get(name);
    if (!npc) {
        return;
    }
    npc.haltRandomMovement();
    walksBy(npc, npc.position.y > FLEES_TO[0][1] ? FLEES_TO : [FLEES_TO[1]]);
    for (let tick = 0; tick < FLEEING_TICKS && room.isOpen && npc.position.y > PORTAL_REACHED; tick++) {
        await activeWorld.ticks(1);
    }
    room.leaves(name);
};

const sendsDenathHome = async (room: Room): Promise<void> => {
    const { player } = room;
    setStage(player, Stage.denathGone);
    update(player, { dave: Dave.inPassage });
    const onTick: CutsceneOptions['onTick'] = tick => {
        if (tick === CIRCLE_DRAWN) {
            room.drawCircle();
        } else if (tick === DENATH_IS_GONE) {
            laysDenathsSigil(room);
        } else if (tick === PORTAL_CLOSES) {
            room.leaves('denath');
            room.showPortal(true);
        }
    };
    const outcome = await playCutscene(player, denathGoesHome, { cast: room.asCast, onTick });
    if (outcome !== 'finished') {
        return;
    }
    for (const name of ['dave', 'tanya', 'eric'] as const) {
        void flees(room, name);
    }
    room.strollAgain();
    const matthew = room.get('matthew');
    if (matthew) {
        await dialogue([player, { npc: matthew, key: 'matthew' }], [matthew => [Mood.scared, LAST_WORDS(player.displayName)]]);
    }
};

const callsDemon = async (room: Room): Promise<void> => {
    const { player } = room;
    setStage(player, Stage.demonHere);
    room.showPortal(false);
    room.drawCircle();
    const cast = room.asCast;
    const outcome = await playCutscenes(player, [
        {
            cutscene: demonComes,
            options: {
                cast,
                onTick: tick => {
                    if (tick === DEMON_STANDS) {
                        songOfTheStorm(player);
                        void risesInRoom(room).then(demon => (cast.demon = demon));
                    }
                },
            },
        },
        { cutscene: matthewDies, options: { cast } },
    ]);
    if (outcome === 'finished') {
        room.leaves('matthew');
        sigilsOut(room, false);
        fightsDemon(room);
    }
};

const isOn = (player: Player, { x, y }: { x: number; y: number }): boolean => player.position.equals(onFloor({ x, y }));

export const chant: itemInteractionActionHandler = async ({ player }) => {
    const room = roomOf(player);
    const stage = stageOf(player);
    const isFirst = stage === Stage.firstRitual;
    const ritual = isFirst ? FIRST : SECOND;
    if (!room || isChanting.has(room) || !(isFirst || stage === Stage.eightAgain)) {
        // UNVERIFIED (CQ-110 d): no source has what is said to one who chants where there is no ritual
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (!isOn(player, ritual.ownPlace)) {
        // UNVERIFIED (CQ-110 d): RuneScape's transcript alone, on a page without a date
        await dialogue([player], [text => `You should take your place in the circle first.`]);
        return;
    }
    isChanting.add(room);
    let said: number[] | null = null;
    try {
        room.stand(ritual.places);
        said = await chants(room, ritual);
    } finally {
        isChanting.delete(room);
        if (said === null) {
            player.camera.reset();
            sigilsOut(room, false);
        }
    }
    if (said === null) {
        return;
    }
    const { words } = stateOf(player);
    if (!isThe(isFirst ? [...words].reverse() : words, said)) {
        await saysAgain(room, isFirst ? 'denath' : 'matthew', isFirst);
        return;
    }
    await (isFirst ? sendsDenathHome(room) : callsDemon(room));
};
