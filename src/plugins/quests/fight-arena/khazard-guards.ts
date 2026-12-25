import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { turnOn } from '@plugins/combat/core/turn-on';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { enterArena, guardAvengesBouncer } from './arena';
import {
    CELL_KEYS,
    GUARD,
    KHALI_BREW,
    KHAZARD_ARMOUR,
    KHAZARD_HELMET,
    Stage,
    carried,
    giveOrDrop,
    npcNear,
    setStage,
    stageOf,
    wearsKhazardArmour,
} from './stages';

/**
 * The Khazard guards: 377's khazard_guard.rs2 (arena_guard1 to arena_guard4) and the prison's outer doors
 * (quest_arena.rs2 `[oploc1,fightarena_door1]`), in the transcript's words. Where 377 runs on past a conversation the
 * transcript ends, the transcript stands: the busy guard's warning ends there, and the drunk guard hands over his
 * spare keys and is done (377 has the player say "...and I'm drunk", the transcript the guard).
 */

/** The stages after which the guards know the player killed Bouncer (377's cases for them). */
const KILLED_BOUNCER: number[] = [Stage.freedServils, Stage.complete, Stage.completeDefeatedGeneral];

/** A guard who has the measure of the player's uniform: both pieces worn, and past the chest. */
const passesAsGuard = (player: Player): boolean => wearsKhazardArmour(player) && stageOf(player) > Stage.obtainedArmour;

const talk = (player: Player, guard: Npc | string, tree: DialogueTree): Promise<boolean> =>
    dialogue([player, { npc: guard, key: 'guard' }], tree);

/** 377's `[label,khazard_guard_restricted]`. */
const restricted: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    guard => [Mood.angry, `This area is restricted, leave now!`],
    guard => [Mood.angry, `OUT! And don't come back.`],
];

/** 377's `[label,khazard_guard_generals_pet]`. */
const avengeThePet = async (player: Player, guard: Npc, opening: DialogueTree): Promise<void> => {
    const pronoun = player.appearance.gender === 0 ? 'him' : 'her';
    await talk(player, guard, [...opening, guard => [Mood.shock, `You're ${pronoun}. The one who murdered the General's pet.`]]);
    turnOn(guard, player);
    guard.overhead(`You'll pay for that mistake!`);
};

/** arena_guard1, about the prison and the arena's cells. */
export const talkToGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (KILLED_BOUNCER.includes(stage)) {
        await avengeThePet(player, npc, [player => [Mood.happy, `Hi.`]]);
        return;
    }
    if (stage === Stage.enteredOgreFight || stage === Stage.defeatedOgre) {
        await talk(
            player,
            npc,
            wearsKhazardArmour(player)
                ? [
                      player => [Mood.neutral, `Hello.`],
                      guard => [Mood.angry, `I hope you're keeping busy.`],
                      player => [Mood.neutral, `Of course.`],
                      guard => [
                          Mood.angry,
                          `General Khazard doesn't tolerate the lazy. If you're not keeping busy I'll practice my combat skills on your hide.`,
                      ],
                  ]
                : restricted,
        );
        return;
    }
    if (!passesAsGuard(player)) {
        await talk(player, npc, restricted);
        return;
    }
    await talk(player, npc, [
        player => [Mood.neutral, `Hello.`],
        guard => [Mood.angry, `I've never seen you around here before!`],
        player => [Mood.happy, `Long live General Khazard!`],
        guard => [Mood.confused, `Erm.. yes.. soldier, I take it you're new around here?`],
        player => [Mood.happy, `You could say that.`],
        guard => [
            Mood.neutral,
            `Khazard died two hundred years ago. However his dark spirit remains in the form of the undead maniac General Khazard. Remember he is your master, always watching.`,
        ],
        guard => [Mood.angry, `Got that newbie?`],
        player => [Mood.happy, `Undead, maniac, master. Got it, loud and clear.`],
    ]);
};

const HUMAN_EAT = 829;

/** arena_guard2's Khali brew: the drink handed over, the keys taken (377's `[label,arena_guard2_interested]`). */
const brewForKeys = (player: Player, npc: Npc): DialogueTree => [
    player => [Mood.quiz, `Do you still fancy a drink?`],
    guard => [Mood.neutral, `I really shouldn't... oh... ok then just the one.`],
    text => `You hand a bottle of Khali brew to the guard. He takes a mouthful of the drink.`,
    guard => [Mood.happy, `Blimey this stuff is pretty good. It's not too strong is it?`],
    player => [Mood.happy, `No, not at all. You'll be fine.`],
    // Seen on Oltfw1gvWjQ (17 March 2013), 5:02.6 to 5:04.0, and not at the first mouthful; nothing is heard
    execute(() => npc.playAnimation(HUMAN_EAT)),
    text => `The guard quickly finishes the rest of the bottle and begins to sway slightly.`,
    guard => [Mood.happy, `That is some gooood stuff... yeah... wooh yeah!`],
    player => [Mood.quiz, `Are you alright?`],
    guard => [Mood.drunk, `Yeesshh, hiccup! Oooh, maybe I sshould relax for a while.`],
    player => [Mood.happy, `Good idea. I'll look after the prisoners.`],
    execute(() => {
        if (stageOf(player) === Stage.spokenDrunkGuard && player.removeFirstItem(KHALI_BREW) !== -1) {
            setStage(player, Stage.givenKhaliBrew);
            giveOrDrop(player, CELL_KEYS);
        }
    }),
    guard => [
        Mood.drunk,
        `Yeesh, yes that shounds reasonable. Here, 'hiccup', take the keysch. Any trouble, you give... you givem a good beating.`,
    ],
    player => [Mood.happy, `No problem, I'll keep them in line.`],
];

/** The stages at which the guard by the stairs has drunk the brew (377's cases from ^arena_given_khali_brew on). */
const DRUNK: number[] = [
    Stage.givenKhaliBrew,
    Stage.enteredOgreFight,
    Stage.defeatedOgre,
    Stage.sentToJail,
    Stage.defeatedScorpion,
    Stage.defeatedBouncer,
    Stage.freedServils,
    Stage.defeatedGeneral,
];

/**
 * arena_guard2, by the prison's stairs, who wants a decent drink. 377 gives him nothing to say before the armour and
 * after the quest; he is as restricted as the others then.
 */
export const talkToDrunkGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (DRUNK.includes(stage)) {
        if (!wearsKhazardArmour(player)) {
            await talk(player, npc, [
                player => [Mood.neutral, `Hello.`],
                guard => [
                    Mood.drunk,
                    `Go away. Thish areash resh... restricted! We don't like strangersh, 'specially ones who sway. Oooh!`,
                ],
            ]);
            return;
        }
        // 377: no spare keys once Jeremy is out
        if (carried(player, CELL_KEYS) === 0 && stage < Stage.enteredOgreFight) {
            await talk(player, npc, [
                player => [Mood.quiz, `Hi, er.. I lost the keys.`],
                guard => [Mood.angry, `What?! You're foolish...`],
                guard => [Mood.drunk, `...and I'm drunk. Here, take my spare set.`],
                execute(() => giveOrDrop(player, CELL_KEYS)),
            ]);
            return;
        }
        await talk(player, npc, [
            player => [Mood.quiz, `Hello, how's the job?`],
            guard => [Mood.drunk, `Please, leave me alone. I'm sure the walls never used to sway that much.`],
        ]);
        return;
    }
    if (stage === Stage.spokenDrunkGuard && wearsKhazardArmour(player)) {
        const greeting: DialogueTree = [
            player => [Mood.neutral, `Hello again.`],
            guard => [Mood.bored, `Bored, bored, bored. You'd think the slaves would be more entertaining. Selfish the lot of them.`],
        ];
        await talk(
            player,
            npc,
            carried(player, KHALI_BREW) > 0
                ? [...greeting, ...brewForKeys(player, npc)]
                : [...greeting, guard => [Mood.bored, `I used to enjoy this job, but now all I want is a decent drink.`]],
        );
        return;
    }
    if (stage === Stage.obtainedArmour && wearsKhazardArmour(player)) {
        await talk(player, npc, [
            player => [Mood.happy, `Long live General Khazard!`],
            guard => [Mood.confused, `Erm.. yes.. quite right.`],
            guard => [
                Mood.bored,
                `Have you come to laugh at the fight slaves? I used to really enjoy it, but after a while they become quite boring.`,
            ],
            guard => [Mood.bored, `Now I just want a decent drink. Mind you, too much Khali brew and I'll fall asleep.`],
            execute(() => {
                if (stageOf(player) === Stage.obtainedArmour) {
                    setStage(player, Stage.spokenDrunkGuard);
                }
            }),
        ]);
        return;
    }
    // UNVERIFIED (FAR-5): neither Lost City nor the transcript has a line of his before the armour or after the quest; the other guards'
    await talk(player, npc, restricted);
};

/** arena_guard3, in the house with the armour chest. */
export const talkToHouseGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    if (KILLED_BOUNCER.includes(stageOf(player))) {
        await talk(player, npc, [player => [Mood.happy, `Hi.`], guard => [Mood.shock, `You're the fiend who killed Bouncer.`]]);
        npc.overhead('En garde fiend!');
        turnOn(npc, player);
        return;
    }
    if (passesAsGuard(player)) {
        await talk(player, npc, [
            player => [Mood.neutral, `Hello.`],
            guard => [Mood.angry, `Despicable thieving scum, that was good armour. Did you see anyone around here soldier?`],
            player => [Mood.shock, `Me? No, no one!`],
            guard => [Mood.angry, `Hmmmm.`],
        ]);
        return;
    }
    await talk(player, npc, [
        player => [Mood.neutral, `Hi.`],
        guard => [Mood.angry, `Who goes there?`],
        player => [Mood.confused, `Er... I... um...`],
        guard => [Mood.angry, `I don't know who you are. Get out of my house stranger.`],
    ]);
};

/** arena_guard4, about the town and at the arena's door. */
export const talkToTownGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    if (KILLED_BOUNCER.includes(stageOf(player))) {
        await guardAvengesBouncer(player, npc, [player => [Mood.neutral, `Hello.`]]);
        return;
    }
    await talk(
        player,
        npc,
        passesAsGuard(player)
            ? [
                  player => [Mood.neutral, `Hello.`],
                  guard => [Mood.angry, `Can I help you stranger?`],
                  guard => [Mood.neutral, `Oh, you're a guard as well. That's ok then. We don't like strangers around here.`],
              ]
            : [player => [Mood.neutral, `Hello.`], guard => [Mood.angry, `I don't know you stranger. Get off our land.`]],
    );
};

/** The stages at which the guard at the outer doors takes a fighter back to the arena. */
const FIGHTING: number[] = [Stage.sentToJail, Stage.defeatedScorpion, Stage.defeatedBouncer];
const AFTER_THE_FIGHTS: number[] = [Stage.freedServils, Stage.defeatedGeneral, Stage.complete, Stage.completeDefeatedGeneral];

/** The open leaf of the prison's outer doors (377's loc_1532). */
const DOOR_LEAF = 1532;
/** How near a guard must be to answer at the outer doors (377's npc_find distance). */
const DOOR_GUARD_REACH = 5;

/**
 * The prison's outer doors (377's fightarena_door1): open from inside; locked from outside, unless a guard is by
 * and lets in one who wears a piece of the uniform, takes a fighter back to the arena, or knows the player for
 * Bouncer's killer.
 */
export const openPrisonDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (onDoorAxis(player, object)) {
        await walkThroughDoor(player, object, DOOR_LEAF, true);
        return;
    }
    // 377: no locked sound (OSRS has one)
    const said = await dialogue([player], [player => [Mood.neutral, `This door appears to be locked.`]]);
    const guard = said ? npcNear(player, GUARD, DOOR_GUARD_REACH) : undefined;
    if (!guard) {
        return;
    }
    const stage = stageOf(player);
    if (AFTER_THE_FIGHTS.includes(stage)) {
        await avengeThePet(player, guard, []);
        return;
    }
    if (FIGHTING.includes(stage)) {
        if (await talk(player, guard, [guard => [Mood.shifty, `So you're back for more are you? General Khazard will be pleased.`]])) {
            await enterArena(player);
        }
        return;
    }
    // 377 lets in a player who wears either piece
    if (stage < Stage.obtainedArmour || (!player.isItemEquipped(KHAZARD_HELMET) && !player.isItemEquipped(KHAZARD_ARMOUR))) {
        await talk(player, guard, [guard => [Mood.angry, `Yeah, it's to prevent people like you bothering us. Get out of here.`]]);
        return;
    }
    if (
        await talk(player, guard, [
            guard => [Mood.bored, `Nice observation guard. You could have just asked to be let in like a normal person.`],
        ])
    ) {
        await walkThroughDoor(player, object, DOOR_LEAF, false);
    }
};
