import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { Mood } from '@plugins/quests/mesanim';
import { GHOST_APPEAR, GHOST_VANISH, GHOST_VANISH_CYCLES, WHIRLWIND, WHIRLWIND_CYCLES, ticksOf } from './animations';
import { AMULET, QUEST_ID, SKULL, Stage, stageOf } from './stages';

/**
 * The restless ghost in Lumbridge graveyard: rises when its coffin is opened, closed or searched, and talks sense only to
 * a player wearing the amulet of ghostspeak. Lines: the OSRS wiki's transcript of the 2006 rework.
 */
export const GHOST = 'rs:restless_ghost';
/**
 * How it rises, as OSRS recorded it (recordings 3171, r232, and 2392, r229, of another player opening the coffin):
 * the whirlwind (spot anim 668) flies from the coffin, 3250,3192, to 3250,3195, set off at client cycle 28 and landing
 * at 56, from a height of 40 (the byte the 435 also sends; 160 in world units) to the ground, angle 15, progress 32;
 * two ticks later the ghost is there, 3250,3195, playing restless_ghost_appear. It is out for 100 ticks (2004scape's
 * npc_add). The recordings carry no sound for a watcher; the player who opened it hears RG_ghost_approach.
 */
const GHOST_AT = new Position(3250, 3195, 0);
const RISES_FROM = new Position(3250, 3192, 0);
const RISING = { gfx: 668, startHeight: 40, endHeight: 0, delay: 28, duration: 56, slope: 15, offset: 32 };
const RISING_TICKS = 2;
const VIEW_SIDE = 15;
const GHOST_TICKS = 100;
const APPROACH_SOUND = 'rs:sound/rg_ghost_approach';

/** Ghosts on their way to the River Lum: no longer there to be raised, and gone by the ending's own clock. */
const released = new WeakSet<Npc>();

const ghostNear = (at: Position): Npc | undefined =>
    activeWorld.findNpcsByKey(GHOST).find(npc => npc.exists && !released.has(npc) && npc.position.withinInteractionDistance(at, 4));

/** The ghost by its coffin, if it is out. */
export const presentGhost = (): Npc | undefined => ghostNear(GHOST_AT);

/** After its while out the ghost vanishes (restless_ghost_vanish) and is gone once the animation has run. */
const vanishLater = async (ghost: Npc): Promise<void> => {
    await schedule(GHOST_TICKS);
    if (!ghost.exists || released.has(ghost)) {
        return;
    }
    ghost.playAnimation(GHOST_VANISH);
    await schedule(ticksOf(GHOST_VANISH_CYCLES));
    if (ghost.exists && !released.has(ghost)) {
        ghost.despawn();
    }
};

/**
 * The ghost comes out unless the quest is done (2004scape's check_restlessghost_spawn), or is there already, and goes
 * again after a while. It emerges with the rework's restless_ghost_appear and RG_ghost_approach. Returns it either way,
 * or nothing once the quest is done.
 */
export const raiseGhost = async (player: Player): Promise<Npc | undefined> => {
    if (stageOf(player) === 'complete') {
        return undefined;
    }
    const present = presentGhost();
    if (present) {
        return present;
    }
    for (const viewer of activeWorld.findNearbyPlayers(RISES_FROM, VIEW_SIDE, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            RISES_FROM,
            GHOST_AT.x - RISES_FROM.x,
            GHOST_AT.y - RISES_FROM.y,
            RISING.gfx,
            RISING.startHeight,
            RISING.endHeight,
            RISING.duration,
            0,
            RISING.delay,
            RISING.slope,
            RISING.offset,
        );
    }
    await schedule(RISING_TICKS);
    if (presentGhost()) {
        return presentGhost();
    }
    const ghost = await activeWorld.spawnNpc(GHOST, GHOST_AT, 'SOUTH', 0, null, { respawn: false });
    ghost.playAnimation(GHOST_APPEAR);
    player.playSound(APPROACH_SOUND);
    void vanishLater(ghost);
    return ghost;
};

/**
 * The ghost freed: it turns into the whirlwind (restless_ghost_travel_spotanim) and is gone once the whirlwind's own
 * animation has run. Its flight into the River Lum has no source yet, so it leaves from where it stands.
 */
export const releaseGhost = async (ghost: Npc): Promise<void> => {
    released.add(ghost);
    // UNVERIFIED (CQ-4): the ending is unrecorded. The height is ours, and each step lasts its own animation's length. A
    // video or a recording of the ending would settle it.
    ghost.playGraphics({ id: WHIRLWIND, delay: 0, height: 0 });
    await schedule(ticksOf(WHIRLWIND_CYCLES));
    if (ghost.exists) {
        ghost.despawn();
    }
};

const goodbye: DialogueTree = [player => [Mood.neutral, `Goodbye. Thanks for the chat.`], ghost => [Mood.neutral, `Wooo wooo?`]];

const insist: DialogueTree = [
    player => [Mood.neutral, `Hmm... I'm not so sure about that.`],
    ghost => [Mood.neutral, `Wooo woo?`],
    player => [Mood.neutral, `Well, if you INSIST.`],
    ghost => [Mood.neutral, `Wooooooooo!`],
    player => [Mood.neutral, `Ah well, better be off now...`],
    ghost => [Mood.neutral, `Woo.`],
    player => [Mood.neutral, `Bye.`],
];

const dontSpeakGhost: DialogueTree = [
    player => [Mood.neutral, `Sorry, I don't speak ghost.`],
    ghost => [Mood.neutral, `Woo woo?`],
    player => [Mood.neutral, `Nope, still don't understand you.`],
    ghost => [Mood.neutral, `WOOOOOOOOO!`],
    player => [Mood.neutral, `Never mind.`],
];

/** Without the amulet the ghost only says woo; the player's half of the talk is the transcript's. */
const woo: DialogueTree = [
    player => [Mood.neutral, `Hello ghost, how are you?`],
    ghost => [Mood.neutral, `Wooo wooo wooooo!`],
    options => [
        `Sorry, I don't speak ghost.`,
        dontSpeakGhost,
        `Ooh, THAT'S interesting.`,
        [
            player => [Mood.neutral, `Ooh, THAT'S interesting.`],
            ghost => [Mood.neutral, `Woo wooo. Woooooooooooooooooo!`],
            options => [
                `Did he really?`,
                [
                    player => [Mood.neutral, `Did he really?`],
                    ghost => [Mood.neutral, `Woo.`],
                    options => [
                        `My brother had EXACTLY the same problem.`,
                        [
                            player => [Mood.neutral, `My brother had EXACTLY the same problem.`],
                            ghost => [Mood.neutral, `Woo Wooooo!`],
                            ghost => [Mood.neutral, `Wooooo Woo woo woo!`],
                            options => [
                                `Goodbye. Thanks for the chat.`,
                                goodbye,
                                `You'll have to give me the recipe some time...`,
                                [
                                    player => [Mood.neutral, `You'll have to give me the recipe some time...`],
                                    ghost => [Mood.neutral, `Wooooooo woo woooooooo.`],
                                    options => [`Goodbye. Thanks for the chat.`, goodbye, `Hmm... I'm not so sure about that.`, insist],
                                ],
                            ],
                        ],
                        `Goodbye. Thanks for the chat.`,
                        goodbye,
                    ],
                ],
                `Yeah, that's what I thought.`,
                [
                    player => [Mood.neutral, `Yeah, that's what I thought.`],
                    ghost => [Mood.neutral, `Wooo woooooooooooooo...`],
                    options => [`Goodbye. Thanks for the chat.`, goodbye, `Hmm I'm not sure about that.`, insist],
                ],
            ],
        ],
        `Any hints where I can find some treasure?`,
        [
            player => [Mood.neutral, `Any hints where I can find some treasure?`],
            ghost => [Mood.neutral, `Wooooooo woo! Wooooo woo wooooo woowoowoo woo Woo wooo. Wooooo woo woo? Woooooooooooooooooo!`],
            options => [
                `Sorry, I don't speak ghost.`,
                dontSpeakGhost,
                `Thank you. You've been very helpful.`,
                [player => [Mood.neutral, `Thank you. You've been very helpful.`], ghost => [Mood.neutral, `Wooooooo.`]],
            ],
        ],
    ],
];

/** The ghost's tale, once understood: it ends with the player promising the skull (stage 3). */
const theSkull = (player: Player): DialogueTree => [
    player => [Mood.neutral, `But have you any idea WHY you're doomed to be a ghost?`],
    ghost => [Mood.neutral, `Well, to be honest... I'm not sure.`],
    player => [Mood.neutral, `I've been told a certain task may need to be completed so you can rest in peace.`],
    ghost => [
        Mood.neutral,
        `I should think it is probably because a warlock has come along and stolen my skull. If you look inside my coffin there, you'll find my corpse without a head on it.`,
    ],
    player => [Mood.neutral, `Do you know where this warlock might be now?`],
    ghost => [Mood.neutral, `I think it was one of the warlocks who lives in the big tower by the sea south-west from here.`],
    player => [Mood.neutral, `Ok. I will try and get the skull back for you, then you can rest in peace.`],
    execute(() => {
        if (stageOf(player) === Stage.spokenUrhney) {
            player.setQuestProgress(QUEST_ID, Stage.spokenGhost);
        }
    }),
    ghost => [Mood.happy, `Ooh, thank you. That would be such a great relief!`],
    ghost => [Mood.sad, `It is so dull being a ghost...`],
];

const whyAGhost = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Yes, ok. Do you know WHY you're a ghost?`],
    ghost => [Mood.neutral, `Nope. I just know I can't do much of anything like this!`],
    ...theSkull(player).slice(1),
];

const scary: DialogueTree = [
    player => [Mood.scared, `No, you're scary!`],
    ghost => [Mood.sad, `Great.`],
    ghost => [Mood.sad, `The first person I can speak to in ages...`],
    ghost => [Mood.sad, `..and they're an idiot.`],
];

const understood = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello ghost, how are you?`],
    ghost => [Mood.sad, `Not very good actually.`],
    player => [Mood.neutral, `What's the problem then?`],
    ghost => [Mood.shock, `Did you just understand what I said???`],
    options => [
        `Yep, now tell me what the problem is.`,
        [
            player => [Mood.neutral, `Yep, now tell me what the problem is.`],
            ghost => [Mood.shock, `WOW! This is INCREDIBLE! I didn't expect anyone to ever understand me again!`],
            player => [Mood.neutral, `Ok, Ok, I can understand you!`],
            ...theSkull(player),
        ],
        `No, you sound like you're speaking nonsense to me.`,
        [
            player => [Mood.neutral, `No, you sound like you're speaking nonsense to me.`],
            ghost => [Mood.sad, `Oh that's a pity. You got my hopes up there.`],
            player => [Mood.neutral, `Yeah, it is a pity. Sorry about that.`],
            ghost => [Mood.shock, `Hang on a second... you CAN understand me!`],
            options => [
                `No I can't.`,
                [
                    player => [Mood.neutral, `No I can't.`],
                    ghost => [Mood.angry, `Great. The first person I can speak to in ages...and they're a moron.`],
                ],
                `Yep, clever aren't I?`,
                [
                    player => [Mood.happy, `Yep, clever aren't I?`],
                    ghost => [Mood.neutral, `I'm impressed. You must be very powerful. I don't suppose you can stop me being a ghost?`],
                    options => [`Yes, ok. Do you know WHY you're a ghost?`, whyAGhost(player), `No, you're scary!`, scary],
                ],
            ],
        ],
        `Wow, this amulet works!`,
        [
            player => [Mood.happy, `Wow, this amulet works!`],
            ghost => [
                Mood.neutral,
                `Oh! It's your amulet that's doing it! I did wonder. I don't suppose you can help me? I don't like being a ghost.`,
            ],
            options => [`Yes, ok. Do you know why you're a ghost?`, whyAGhost(player), `No, you're scary!`, scary],
        ],
    ],
];

const findingTheSkull = (player: Player): DialogueTree => {
    const asked: DialogueTree = [
        player => [Mood.neutral, `Hello ghost, how are you?`],
        ghost => [Mood.neutral, `How are you doing finding my skull?`],
    ];
    if (player.inventory.has(SKULL)) {
        return [
            ...asked,
            player => [Mood.happy, `I have found it!`],
            ghost => [Mood.happy, `Hurrah! Now I can stop being a ghost! You just need to put it in my coffin there, then I'll be free!`],
        ];
    }
    return [
        ...asked,
        player => [Mood.sad, `Sorry, I can't find it at the moment.`],
        ghost => [Mood.neutral, `Ah well. Keep on looking.`],
        ghost => [
            Mood.neutral,
            `I'm pretty sure it's somewhere in the tower south-west from here. There's a lot of levels to the tower, though. I suppose it might take a little while to find.`,
        ],
    ];
};

export const talkToGhost: npcInteractionActionHandler = ({ player, npc }) => {
    let tree: DialogueTree;
    if (!player.isItemEquipped(AMULET)) {
        tree = woo;
    } else {
        const stage = stageOf(player);
        tree = typeof stage === 'number' && stage >= Stage.spokenGhost ? findingTheSkull(player) : understood(player);
    }
    dialogue([player, { npc, key: 'ghost' }], tree);
};

export const skullOnGhost: itemOnNpcActionHandler = ({ player, npc }) => {
    dialogue(
        [player, { npc, key: 'ghost' }],
        [
            text => `I can't give it to him. It goes right through him.`,
            ghost => [Mood.neutral, `If you just put it in my coffin that should do the trick...`],
        ],
    );
};
