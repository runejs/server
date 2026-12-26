import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { type Player, SidebarTab } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { depart } from '@plugins/combat/core/departure';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { addRandomEvent, eventOver, isFree, mayBeVisited } from './core/events';
import { isWoman, tells } from './core/manners';
import { oneOf, single } from './core/rewards';
import { SHUT, addRoom, awaited, sendTo, stayIn } from './core/rooms';
import { SMOKE_SOUND, puffOfSmoke } from './core/smoke';
import { type Visit, appears, bringCaller, visitorTicks, whileThere } from './core/visitors';

/**
 * The frogs: a crier with a small army of them, one of whom wears a crown. Kissed, that one is a princess again, or a prince for a
 * woman, and leaves a token that Thessalia of Varrock takes for a costume. One who ignores them, or will not kiss, is made a frog, and
 * is in Frogland until they have said they are sorry.
 *
 * How many come, the ticks between the crier's words, the kiss and the change are recorded in OSRS (1098, 1134, 1702 and 1723), as is
 * what the other frogs say. The crier's words are the RuneScape wiki's of 17 July 2007, the royal frog's the OSRS wiki's of 2020, when
 * "only a kiss" would do.
 *
 * Frogland is on a film of 14 June 2006 (qWXGTYFe12s): everybody is in it together, what is said there, the tabs a frog has, and that
 * they are back in the same second, with nothing said and nothing given.
 *
 * UNVERIFIED (MR-65): the royal frog's words before the kiss for 2006, where a player lands in Frogland, and how they are taken.
 */
const KEY = 'frogs';
const CRIER = 'rs:frog:2472';
const COURTIER = 'rs:frog:2471';
const ROYAL = 'rs:frog:2469';
const COURTIERS = 4;
/** How far from the crier the others are. */
const COURT_RADIUS = 3;
const LEFT_BEHIND = 10;
const EVERY_TICKS = 10;
const CROAKS = 'rs:sound/giant_toad_attack';

const KISS = { player: 2376, frog: 2374, sound: 'rs:sound/kiss' };
/** Each change begins so many client cycles into its tick, and is done two ticks on. */
const CHANGE_DELAY = 17;
const TURNS_HUMAN = { id: 2375, delay: CHANGE_DELAY };
const TURNS_FROG = { id: 2377, delay: CHANGE_DELAY };
const CHANGE_TICKS = 2;
const CHANGED = { id: 85, height: 124 };
/** emote_blow_kiss, and emote_bow of the prince. */
const FAREWELL = { princess: 1374, prince: 858 };

const TOKEN = 'rs:frog_token';

interface Royal {
    title: 'princess' | 'prince';
    npc: string;
    them: string;
    they: string;
}
const royalFor = (player: Player): Royal =>
    isWoman(player)
        ? { title: 'prince', npc: 'rs:frog_prince', them: 'him', they: 'he' }
        : { title: 'princess', npc: 'rs:frog_princess', them: 'her', they: 'she' };

/** Every frog that came, and the visit it came on. */
interface Court {
    visit: Visit;
    frogs: Npc[];
    isGone?: true;
}
const courts = new WeakMap<Npc, Court>();

/**
 * The royal one in a puff of smoke of its own, the crier with it, and a tick later the others, in a puff where the crier stood: he is gone
 * before it, so in OSRS too (rsprox 75 tick 5466, 1134 tick 8547, 1702 tick 2039 and 1723 tick 11045; the two puffs in a fifth, 1723 tick
 * 1126).
 */
const goAway = (court: Court): void => {
    if (court.isGone) {
        return;
    }
    court.isGone = true;
    const { visit, frogs } = court;
    const { player, npc: crier } = visit;
    const puffs = (at: Npc, delay: number): void => {
        puffOfSmoke(at.instance, at.position);
        if (!player.hasLeft && player.instance === at.instance) {
            player.playSound(SMOKE_SOUND.comes, 1, delay);
        }
    };
    const there = ({ exists, hasLeft }: Npc): boolean => exists && !hasLeft;
    const royal = frogs.find(({ key }) => key !== CRIER && key !== COURTIER);
    if (royal && there(royal)) {
        puffs(royal, 3);
        royal.despawn();
    }
    void activeWorld.ticks(1).then(() => {
        puffs(crier, 0);
        frogs.filter(there).forEach(frog => frog.despawn());
    });
};

/** Tiles about the crier that a player could walk to from there. */
const tilesAround = ({ player, npc }: Visit): Position[] => {
    const reached = [npc.position.copy()];
    const known = new Set(reached.map(({ key }) => key));
    for (const from of reached) {
        for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ]) {
            const to = new Position(from.x + dx, from.y + dy, from.level);
            const near = Math.max(Math.abs(to.x - npc.position.x), Math.abs(to.y - npc.position.y)) <= COURT_RADIUS;
            if (near && !known.has(to.key) && player.pathfinding.canStep(from, to)) {
                known.add(to.key);
                reached.push(to);
            }
        }
    }
    // Where there is no room they share a tile, as recorded ones do
    return reached.length > 1 ? reached.slice(1) : reached;
};

/** The others come a tick after the crier. */
const gathers = async (visit: Visit): Promise<void> => {
    const { npc: crier, player } = visit;
    const court: Court = { visit, frogs: [crier] };
    courts.set(crier, court);
    crier.onLeave(() => goAway(court));
    const tiles = tilesAround(visit);
    for (const key of [ROYAL, ...Array.from({ length: COURTIERS }, () => COURTIER)]) {
        const frog = await activeWorld.spawnNpc(key, oneOf(tiles).copy(), 'SOUTH', COURT_RADIUS, player.instance, { respawn: false });
        if (court.isGone) {
            frog.despawn();
            return;
        }
        court.frogs.push(frog);
        courts.set(frog, court);
        puffOfSmoke(frog.instance, frog.position);
    }
};

/** Those the crier has left behind, in following the player, are about him again. */
const gathersAgain = (visit: Visit): void => {
    const { npc: crier } = visit;
    const { level, x, y } = crier.position;
    const isLeft = ({ exists, position }: Npc): boolean =>
        exists && (position.level !== level || Math.max(Math.abs(position.x - x), Math.abs(position.y - y)) > LEFT_BEHIND);
    const left = courts.get(crier)?.frogs.filter(isLeft) ?? [];
    if (left.length === 0) {
        return;
    }
    const tiles = tilesAround(visit);
    for (const frog of left) {
        frog.teleport(oneOf(tiles).copy());
        puffOfSmoke(frog.instance, frog.position);
    }
};

const cries =
    (words: (player: Player, royal: Royal) => string) =>
    (visit: Visit): void => {
        const { npc, player } = visit;
        gathersAgain(visit);
        player.playSound(CROAKS);
        npc.say(words(player, royalFor(player)));
    };

const sorry = awaited<void>();

const FROGLAND_FROGS: [x: number, y: number][] = [
    [2455, 4784],
    [2458, 4773],
    [2463, 4778],
    [2464, 4770],
    [2467, 4774],
    [2468, 4789],
    [2474, 4781],
];
const SULKING = 'rs:frog:2470';

/** The room's name in a save. It is not the event's: the frogs come again to one who left while they waited, not to one who was here. */
const FROGLAND = 'frogland';

const frogland = addRoom({
    key: FROGLAND,
    shared: true,
    lands: new Position(2464, 4774, 0),
    bounds: { x: 2453, y: 4768, w: 24, h: 23, level: 0 },
    cast: [
        { npc: SULKING, at: new Position(2463, 4782, 0), face: 'SOUTH' },
        ...FROGLAND_FROGS.map(([x, y]) => ({ npc: COURTIER, at: new Position(x, y, 0), face: 'SOUTH' as const, roams: 5 })),
    ],
    looks: 'rs:frog:2473',
    // In the same second, on the film
    givesAtOnce: true,
    // Friends, ignores, logout and music are all a frog has
    shuts: [...SHUT.filter(tab => tab !== SidebarTab.MUSIC), SidebarTab.SETTINGS],
    plays: async stay => {
        await sorry.next(stay);
        stay.player.playGraphics({ ...CHANGED, delay: 0 });
        return () => undefined;
    },
});

/** Makes a frog of them, and has them in Frogland. A trade or a bank is let finish first. */
const makesAFrogOf = async (visit: Visit): Promise<void> => {
    const { npc: crier, player } = visit;
    visit.over = true;
    visit.done = true;
    while (mayBeVisited(player) && !isFree(player)) {
        await visitorTicks(crier, 1);
    }
    if (mayBeVisited(player)) {
        const back = player.position.copy();
        const arrived = depart(player);
        player.walkingQueue.clear();
        player.playAnimation(TURNS_FROG);
        await player.delayManager
            .scriptDelay(CHANGE_TICKS - 1)
            .catch(() => undefined)
            .finally(arrived);
        if (mayBeVisited(player)) {
            player.playGraphics({ ...CHANGED, delay: 0 });
            player.playSound(SMOKE_SOUND.comes);
            sendTo(player, frogland, back);
            crier.despawn();
            return;
        }
    }
    eventOver(player);
    crier.despawn();
};

addRandomEvent({
    key: KEY,
    general: true,
    comesBack: true,
    begin: player =>
        bringCaller(player, {
            npc: CRIER,
            smoke: true,
            greets: visit => {
                cries(who => `Hello, ${who.displayName}`)(visit);
                player.playSound(SMOKE_SOUND.comes);
                whileThere(visitorTicks(visit.npc, 1).then(() => gathers(visit)));
            },
            everyTicks: EVERY_TICKS,
            reminders: [
                cries((who, { title }) => `${who.displayName}, the frog ${title} desires your attention!`),
                cries((who, { them, they }) => `If you kiss ${them}, ${who.displayName}, ${they} will turn into a human!`),
                cries((who, { them }) => `But if you ignore ${them}, ${who.displayName}, we will turn you into a frog!`),
            ],
            ignored: visit => {
                cries(who => `That's IT, ${who.displayName}, you're a frog!`)(visit);
                whileThere(makesAFrogOf(visit));
            },
            loses: async ({ npc }) => npc.despawn(),
        }),
});

/** The kiss, the change, and the royal frog's thanks. */
const kisses = async (visit: Visit, frog: Npc): Promise<void> => {
    const { npc: crier, player } = visit;
    visit.over = true;
    visit.done = true;
    crier.interaction.cancel();
    const { title, npc: human } = royalFor(player);
    player.face(frog, false, false);
    frog.face(player, false, false);
    player.playAnimation(KISS.player);
    frog.playAnimation(KISS.frog);
    player.playSound(KISS.sound);
    await visitorTicks(frog, CHANGE_TICKS);
    frog.playAnimation(TURNS_HUMAN);
    await visitorTicks(frog, CHANGE_TICKS);
    frog.transformInto(human);
    frog.playGraphics({ ...CHANGED, delay: 0 });
    if (!player.hasLeft) {
        player.playSound(SMOKE_SOUND.comes);
        giveOrDrop(player, single(TOKEN));
        await tells(
            player,
            frog,
            Mood.happy,
            `Thank you so much, ${player.displayName}. I must return to my fairytale kingdom. But take this as a reward. You can exchange it at the Varrock clothes store for a costume.`,
        );
    }
    eventOver(player);
    frog.playAnimation(FAREWELL[title]);
    await visitorTicks(frog, 3);
    crier.despawn();
};

const YES = ['Okay.', 'Alright.', 'Sure, I will.', 'Yeah, okay.', 'I suppose so, sure.'];
const NO = ["No way, I'm not kissing you.", "I'd rather not.", 'Eww, no way!', "I don't want to.", 'Leave me alone.'];

const asksForAKiss = async (visit: Visit, frog: Npc): Promise<void> => {
    const { player } = visit;
    if (visit.asking) {
        return;
    }
    visit.asking = true;
    let answer: 'yes' | 'no' | undefined;
    const says = (words: string, means: 'yes' | 'no'): [string, DialogueTree] => [
        words,
        [player => [Mood.neutral, words], execute(() => (answer = means))],
    ];
    const answers = [says(oneOf(YES), 'yes'), says(oneOf(NO), 'no')];
    if (random() < 0.5) {
        answers.reverse();
    }
    await dialogue(
        [player, { npc: frog, key: 'royal' }],
        [
            royal => [
                Mood.sad,
                'Please help me. I was transformed into a frog by a well-meaning but sadly frog-obsessed old wizard. Only a kiss can turn me back. Will you help me?',
            ],
            options => answers.flat(),
        ],
    );
    visit.asking = false;
    if (answer === 'yes') {
        whileThere(kisses(visit, frog));
    } else if (answer === 'no') {
        whileThere(makesAFrogOf(visit));
    }
};

const talksToRoyal: npcInteractionActionHandler = ({ player, npc }) => {
    const visit = courts.get(npc)?.visit;
    if (visit?.player !== player) {
        return void tells(player, npc, Mood.neutral, "Don't look at me, I'm just a frog. Ribbit! Ribbit!");
    }
    if (!visit.over) {
        void asksForAKiss(visit, npc);
    }
};

/** The other frogs, by what each says to the player it came for and to anyone else; those in Frogland know no other. */
const talksToFrog =
    (toItsOwn: (title: string) => string, toOthers: string): npcInteractionActionHandler =>
    ({ player, npc }) => {
        const isTheirs = courts.get(npc)?.visit.player === player || stayIn(player, FROGLAND) !== undefined;
        void tells(player, npc, Mood.happy, isTheirs ? toItsOwn(royalFor(player).title) : toOthers);
    };

const saysSorry: npcInteractionActionHandler = async ({ player, npc }) => {
    const isSorry = await dialogue(
        [player, { npc, key: 'royal' }],
        [
            royal => [Mood.angry, 'Hmph. Have you come to apologize for ignoring me?'],
            player => [Mood.sad, "I'm very sorry. Please change me back!"],
            royal => [Mood.neutral, 'All right. But in future be more polite.'],
        ],
    );
    if (isSorry) {
        sorry.does(player, FROGLAND, undefined);
    }
};

const talkTo = (npcs: string, handler: npcInteractionActionHandler) => ({
    type: 'npc_interaction' as const,
    npcs,
    options: 'talk-to',
    priority: -20,
    mayPass: true,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:random_event_frogs',
    hooks: [
        talkTo(ROYAL, talksToRoyal),
        talkTo(SULKING, saysSorry),
        talkTo(
            COURTIER,
            talksToFrog(title => `Hurrah for the frog ${title}!`, 'The frogs do not need your help right now.'),
        ),
        talkTo(
            CRIER,
            talksToFrog(title => `Don't talk to me! Speak to the frog ${title}!`, "Don't look at me, I'm just a frog. Ribbit! Ribbit!"),
        ),
    ],
} satisfies ContentPlugin;
