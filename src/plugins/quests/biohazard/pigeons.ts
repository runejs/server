import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { takeOne } from '@plugins/items/take-one';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { showLocAs } from '@plugins/quests/personal-locs';
import { waitsThere } from '@plugins/quests/waits-there';
import { Item, Stage, WATCHTOWER_MOURNER, carries, gives, goesFrom, stageOf } from './stages';

/** Jerico, his bird feed, and his pigeons let go at the watchtower of West Ardougne. */

const SHOUT = `Maybe you could shout and scream, and call them away?`;
const PIGEONS = `Maybe I could use your messenger pigeons to distract them?`;
const QUIET = `Maybe if I'm really quiet they won't notice me?`;
const NOTHING = `I can't think of anything either.`;
const HAS_NO_IDEAS: DialogueTree = [
    player => [Mood.happy, `Hello Jerico, I need someway to distract the watch tower, any ideas?`],
    jerico => [Mood.neutral, `Hmmm. Nothing springs to mind.`],
    options => [
        SHOUT,
        [
            player => [Mood.quiz, SHOUT],
            jerico => [Mood.neutral, `So they chase after me?`],
            player => [Mood.neutral, `Yes. How quickly can you run?`],
            jerico => [Mood.neutral, `No. I don't like this idea.`],
        ],
        PIGEONS,
        [
            player => [Mood.quiz, PIGEONS],
            jerico => [
                Mood.neutral,
                `You might have some luck with that idea. The pigeons are around the back of my house if you want to try that.`,
            ],
            player => [Mood.happy, `Ok, maybe I'll give it a go.`],
        ],
        QUIET,
        [
            player => [Mood.quiz, QUIET],
            jerico => [Mood.quiz, `And what stops them seeing you?`],
            player => [Mood.quiz, `Well... perhaps I wait till nightfall?`],
            jerico => [Mood.quiz, `There's no time for that.`],
        ],
        NOTHING,
        [player => [Mood.quiz, NOTHING], jerico => [Mood.neutral, `That's too bad.`]],
    ],
];
const tellsOfOmart = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hello Jerico.`],
    jerico => [Mood.neutral, `Hello, I've been expecting you. Elena tells me you need to cross the wall.`],
    player => [Mood.neutral, `That's right.`],
    jerico => [Mood.neutral, `My messenger pigeons help me communicate with friends over the wall.`],
    execute(() => goesFrom(player, Stage.started, Stage.knowsOfOmart)),
    jerico => [
        Mood.neutral,
        `I have arranged for two friends to aid you with a rope ladder. Omart is waiting for you at the south end of the wall.`,
    ],
    jerico => [Mood.shifty, `But be careful, if the mourners catch you the punishment will be severe.`],
    player => [Mood.neutral, `Thanks Jerico.`],
];

/** Lost City has him silent while the feed lies on the tower: UNVERIFIED (CB-121), he has no more ideas than before it. */
export const talkToJerico: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage >= Stage.spoiltStew) {
        player.sendMessage('Jerico is busy looking for his bird feed.');
        return;
    }
    const answer = (): DialogueTree => {
        if (stage === Stage.notStarted) {
            return [
                player => [Mood.happy, `Hello.`],
                jerico => [Mood.quiz, `Can I help you?`],
                player => [Mood.neutral, `Just passing by.`],
            ];
        }
        if (stage === Stage.started) return tellsOfOmart(player);
        if (stage <= Stage.threwFeed) return HAS_NO_IDEAS;
        return stage === Stage.freedPigeons
            ? [
                  player => [Mood.happy, `Hello there.`],
                  jerico => [Mood.neutral, `The guards are distracted by the birds, you must go now, quickly traveller.`],
              ]
            : [
                  player => [Mood.happy, `Hello again Jerico.`],
                  jerico => [Mood.neutral, `So you've returned traveller. Did you get what you wanted?`],
                  player => [Mood.neutral, `Not yet.`],
                  jerico => [Mood.neutral, `Omart will be waiting by the wall, in case you need to cross again.`],
              ];
    };
    await dialogue([player, { npc, key: 'jerico' }], answer());
};

// ---- the cupboard

export const FEED_CUPBOARD = { shut: 2056, open: 2057 };
export const GOWN_CUPBOARD = { shut: 2062, open: 2063 };
const SHUT_AS: Record<number, { shut: number; open: number }> = Object.fromEntries(
    [FEED_CUPBOARD, GOWN_CUPBOARD].flatMap(kind => [
        [kind.shut, kind],
        [kind.open, kind],
    ]),
);
const CUPBOARD_TICKS = standsFor(300);
export const opensCupboard: objectInteractionActionHandler = ({ player, object }) => {
    const { shut, open } = SHUT_AS[object.objectId];
    return afterTheGesture(player, { animation: 536, sound: 'rs:sound/cupboard_open' }, () =>
        showLocAs(player, { ...object, objectId: shut }, open, CUPBOARD_TICKS),
    );
};
export const shutsCupboard: objectInteractionActionHandler = ({ player, object }) => {
    const { shut } = SHUT_AS[object.objectId];
    return afterTheGesture(player, { animation: 535, sound: 'rs:sound/cupboard_close' }, () =>
        showLocAs(player, { ...object, objectId: shut }, shut),
    );
};

export const searchesForFeed: objectInteractionActionHandler = async ({ player }) => {
    const thinks = (): [mood: (typeof Mood)[keyof typeof Mood], text: string] => {
        if (stageOf(player) < Stage.knowsOfOmart) return [Mood.neutral, `I guess pigeons really love this stuff.`];
        if (carries(player, Item.feed) || stageOf(player) >= Stage.threwFeed) return [Mood.neutral, `I don't need any more birdfeed.`];
        return player.bank.has(Item.feed)
            ? [Mood.neutral, `I shouldn't take any more of Jerico's birdfeed - I've already got enough in the bank.`]
            : [Mood.neutral, `Mmm, birdfeed! Now what could I do with that?`];
    };
    const wanted = stageOf(player) === Stage.knowsOfOmart && !carries(player, Item.feed) && !player.bank.has(Item.feed);
    const thought = thinks();
    const heard = await dialogue([player], [item => [Item.feed, `The cupboard is full of birdfeed.`], player => thought]);
    if (heard && wanted && !carries(player, Item.feed)) {
        gives(player, Item.feed);
    }
};

// ---- the tower

const KEEP_AWAY: DialogueTree = [
    mourner => [Mood.neutral, `Keep away civilian.`],
    player => [Mood.neutral, `What's it to you?`],
    mourner => [Mood.neutral, `This tower's here for your protection.`],
];
export const looksAtFence: objectInteractionActionHandler = async ({ player }) => {
    const mourner = npcNear(player, WATCHTOWER_MOURNER, 5);
    if (mourner) {
        await dialogue([player, { npc: mourner, key: 'mourner' }], KEEP_AWAY);
    }
};
export const talkToTowerMourner: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'mourner' }], KEEP_AWAY);
};

/** The lines are on a picture of the older game that Lost City names (runeweb.net, 2006); the three ticks are its p_delay(2). */
export const throwsFeed: itemOnObjectActionHandler = async ({ player }) => {
    if (stageOf(player) !== Stage.knowsOfOmart || !takeOne(player, Item.feed)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    player.sendMessage('You throw a hand full of seeds onto the watch tower');
    goesFrom(player, Stage.knowsOfOmart, Stage.threwFeed);
    await waitsThere(player, 2);
    if (player.inWorld) {
        player.sendMessage('The mourners do not seem to notice');
    }
};

/** Lost City's inzone, beside the fence. */
const BY_THE_FENCE: Area = { x: 2559, y: 3299, w: 7, h: 9, level: 0 };
/** biopigeon_launch, and where each of the three flies: they leave one after another and come in nearly together. */
const BIRD = 72;
const FLIGHTS = [
    { to: [2559, 3303], height: 130, delay: 25, length: 21 },
    { to: [2560, 3304], height: 125, delay: 15, length: 31 },
    { to: [2561, 3305], height: 120, delay: 5, length: 41 },
];
const FROM_HEIGHT = 16;
const ANGLE = 20;
const OFFSET = 10;
const PER_TILE = 20;
/** _ZNalEQB70o, 4:33: five ticks. */
const UNTIL_SEEN = 4;
/** The side of the square whose players have them in view: fifteen tiles every way. */
const VIEW_SIDE = 31;

const flyUp = (player: Player): void => {
    const from = player.position.copy();
    const watching = activeWorld.findNearbyPlayers(from, VIEW_SIDE, player.instance.instanceId);
    for (const {
        to: [x, y],
        height,
        delay,
        length,
    } of FLIGHTS) {
        const [dx, dy] = [x - from.x, y - from.y];
        const lands = delay + length + Math.max(Math.abs(dx), Math.abs(dy)) * PER_TILE;
        for (const { outgoingPackets } of watching) {
            outgoingPackets.sendProjectile(
                new Position(from.x, from.y, from.level),
                dx,
                dy,
                BIRD,
                FROM_HEIGHT,
                height,
                lands,
                0,
                delay,
                ANGLE,
                OFFSET,
            );
        }
    }
};

export const opensCage: itemInteractionActionHandler = async ({ player, itemSlot }) => {
    if (stageOf(player) !== Stage.threwFeed || !areaContains(BY_THE_FENCE, player.position)) {
        player.sendMessage('You open the cage');
        player.sendMessage("The pigeons don't want to leave");
        return;
    }
    player.inventory.set(itemSlot, { itemId: gameId(Item.emptyCage), amount: 1 });
    goesFrom(player, Stage.threwFeed, Stage.freedPigeons);
    player.sendMessage('The pigeons fly towards the watch tower');
    flyUp(player);
    await waitsThere(player, UNTIL_SEEN);
    if (player.inWorld) {
        player.sendMessage('The mourners frantically try to scare them away');
    }
};
