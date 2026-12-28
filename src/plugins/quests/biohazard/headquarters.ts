import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { isPlayer } from '@engine/world/actor/util';
import { turnOn } from '@plugins/combat/core/turn-on';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, walkThroughDoor, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { Item, Stage, carries, gives, goesFrom, hasOne, isBetween, stageOf, wearsGown } from './stages';

/** The mourners' headquarters in West Ardougne: the stew, the doctor's gown, the sick mourner upstairs with the key, and the distillator. */

// ---- the stew

/** Four ticks and three, Lost City's p_delay(3) and p_delay(2). An apple thrown in at any other time is gone for nothing. */
export const spoilsStew: itemOnObjectActionHandler = async ({ player }) => {
    if (!takeOne(player, Item.apple)) {
        return;
    }
    player.sendMessage('You place the rotten apple in the pot...');
    const spoils = goesFrom(player, Stage.overTheWall, Stage.spoiltStew);
    if (!(await waitsThere(player, 3))) {
        return;
    }
    if (spoils) {
        player.sendMessage('and it quickly dissolves into the stew.');
        if (!(await waitsThere(player, 2))) {
            return;
        }
    }
    player.sendMessage("That wasn't very nice.");
};

// ---- the gown

/** RuneScape's transcript has a box here, of a later time; the 435 has a cupboard, as Lost City. */
export const searchesForGown: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('You search the cupboard...');
    if (stageOf(player) < Stage.spoiltStew || hasOne(player, Item.gown)) {
        player.sendMessage('but you find nothing of interest.');
        return;
    }
    player.sendMessage("and find a doctors' gown.");
    gives(player, Item.gown);
};

const NURSE_AT_WORK: DialogueTree = [
    player => [Mood.happy, `Hello there.`],
    nurse => [Mood.happy, `Hello my dear, how are you feeling?`],
    player => [Mood.happy, `I'm okay thanks.`],
    nurse => [Mood.happy, `Well in that case I'd better get back to work. Take care.`],
    player => [Mood.happy, `You too.`],
];
export const talkToNurse: npcInteractionActionHandler = async ({ player, npc }) => {
    const says: Record<number, DialogueTree> = {
        [Stage.overTheWall]: [
            player => [Mood.happy, `Hello nurse.`],
            nurse => [Mood.sad, `I don't know how much longer I can cope here.`],
            player => [Mood.quiz, `What? Is the plague getting to you?`],
            nurse => [
                Mood.confused,
                `No, strangely enough the people here don't seem to be affected. It's just the awful living conditions that is making people ill.`,
            ],
            player => [Mood.confused, `I was under the impression that everyone here was affected.`],
            nurse => [Mood.confused, `Me too, but that doesn't seem to be the case.`],
        ],
        [Stage.spoiltStew]: [
            player => [Mood.happy, `Hello nurse.`],
            nurse => [
                Mood.neutral,
                `Oh hello there. I'm afraid I can't stop and talk, a group of mourners have become ill with food poisoning. I need to go over and see what I can do.`,
            ],
            player => [Mood.shifty, `Hmmm, strange that!`],
        ],
    };
    await dialogue([player, { npc, key: 'nurse' }], says[stageOf(player)] ?? NURSE_AT_WORK);
};

// ---- the doors

const DOOR_LEAF = 2037;
const UPSTAIRS_LEAF = 2035;
/** Heard through the door; no mourner is there for it. */
const BEHIND_THE_DOOR = { npc: 'rs:mourner:357', key: 'mourner' };

/**
 * In at the front or the back while the mourners are ill, dressed as a doctor. Lost City has it locked again once the distillator is given,
 * and for good: whoever is inside gets out at any time.
 */
export const opensHeadquarters: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (!entering) {
        await walkThroughDoor(player, object, DOOR_LEAF, false);
        return;
    }
    if (isBetween(player, Stage.spoiltStew, Stage.hasDistillator)) {
        if (!wearsGown(player)) {
            await dialogue(
                [player, BEHIND_THE_DOOR],
                [
                    mourner => [Mood.neutral, `Stay away from there.`],
                    player => [Mood.quiz, `Why?`],
                    mourner => [Mood.neutral, `Several mourners are ill with food poisoning, we're waiting for a doctor.`],
                ],
            );
        } else if (await dialogue([player, BEHIND_THE_DOOR], [mourner => [Mood.neutral, `In you go doc.`]])) {
            await walkThroughDoor(player, object, DOOR_LEAF, true);
        }
        return;
    }
    await dialogue(
        [player, BEHIND_THE_DOOR],
        stageOf(player) >= Stage.overTheWall
            ? [text => `The door is locked. You can hear the mourners eating... You need to distract them from their stew.`]
            : [mourner => [Mood.angry, `Who are you? Go away!`]],
    );
};

export const opensUpstairs: objectInteractionActionHandler = async ({ player, object }) => {
    // It hangs on the inside: whoever stands on its tile is with the sick already
    const isInside = onDoorAxis(player, object);
    if (!isInside && !wearsGown(player)) {
        player.sendMessage('The mourner is refusing to open the door.');
        return;
    }
    await walkThroughDoor(player, object, UPSTAIRS_LEAF, isInside);
};

const GATE = { left: 2058, right: 2060, leftOpen: 2059, rightOpen: 2061 };
const throughGate = ({ player, object }: Pick<ObjectInteractionAction, 'player' | 'object'>): Promise<void> =>
    walkThroughDoubleDoor(player, object, GATE, onDoorAxis(player, object), 'rs:sound/grate_open');

export const opensGate: objectInteractionActionHandler = async ({ player, object }) => {
    if (onDoorAxis(player, object) && !carries(player, Item.key)) {
        player.sendMessage('The gate is locked.');
        if (await waitsThere(player, 3)) {
            player.sendMessage('You need a key.');
        }
        return;
    }
    await throughGate({ player, object });
};
export const usesKeyOnGate: itemOnObjectActionHandler = async ({ player, object }) => {
    player.sendMessage('The key fits the gate.');
    if (await waitsThere(player, 3)) {
        await throughGate({ player, object });
    }
};

/** Down to where Mourning's Ends goes, which is not built. */
export const triesTrapdoor: objectInteractionActionHandler = ({ player }) => {
    player.sendMessage('The trapdoor is bolted on the other side.');
};

/** The crate among the others upstairs. Whoever has lost the distillator finds another, for as long as Elena waits for it. */
export const searchesCrate: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the crate...');
    if (!(await waitsThere(player, 3))) {
        return;
    }
    if (hasOne(player, Item.distillator) || !isBetween(player, Stage.spoiltStew, Stage.hasDistillator)) {
        player.sendMessage("It's empty.");
        return;
    }
    goesFrom(player, Stage.spoiltStew, Stage.hasDistillator);
    gives(player, Item.distillator);
    player.sendMessage("and find Elena's distillator.");
};

// ---- the mourners inside

/** Downstairs, the one who sends the doctor up (371). */
export const talkToIllMourner: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) !== Stage.spoiltStew) {
        player.sendMessage(`The mourner doesn't feel like talking.`);
        return;
    }
    await dialogue(
        [player, { npc, key: 'mourner' }],
        [
            player => [Mood.neutral, `Hello there.`],
            mourner => [Mood.sad, `Oh dear oh dear. I feel terrible, I think it was the stew.`],
            player => [Mood.neutral, `You should be more careful with your ingredients.`],
            ...(wearsGown(player)
                ? [
                      mourner => [Mood.sad, `There is one mourner, who's really sick, resting upstairs. You should see to him first.`],
                      player => [Mood.neutral, `Ok, I'll see what I can do.`],
                  ]
                : [
                      mourner => [
                          Mood.sad,
                          `I need a doctor. The nurse's hut is to the south west. Go now and bring us a doctor, that's an order.`,
                      ],
                  ]),
        ],
    );
};

const HOLD_BREATH = `Just hold your breath and count to ten.`;
const PRAY = `The best I can do is pray for you.`;
const FATAL = `There's nothing I can do, it's fatal.`;
const NO_DOCTOR = `You're no doctor!`;
const isExamined = (attacks: () => void): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    mourner => [Mood.sad, `You're here at last! I don't know what I've eaten but I feel like I'm on death's door.`],
    player => [Mood.neutral, `Hmm... interesting, sounds like food poisoning.`],
    mourner => [Mood.sad, `Yes, I'd figured that out already. What can you give me to help.`],
    options => [
        HOLD_BREATH,
        [
            player => [Mood.neutral, HOLD_BREATH],
            mourner => [Mood.confused, `What? How will that help? What kind of doctor are you?`],
            player => [Mood.shifty, `Erm... I'm new, I just started.`],
            mourner => [Mood.angry, NO_DOCTOR],
            execute(attacks),
        ],
        PRAY,
        [player => [Mood.neutral, PRAY], mourner => [Mood.angry, `Pray for me? You're no doctor... You're an imposter!`], execute(attacks)],
        FATAL,
        [
            player => [Mood.neutral, FATAL],
            mourner => [Mood.shock, `No, I'm too young to die! I've never even had a girlfriend.`],
            player => [Mood.neutral, `That's life for you.`],
            mourner => [Mood.confused, `Wait a minute, where's your equipment?`],
            player => [Mood.shifty, `It's erm... at home.`],
            mourner => [Mood.angry, NO_DOCTOR],
            execute(attacks),
        ],
    ],
];
/** Upstairs, the one with the key (370, level 13), whom one may as well attack at once. */
export const talkToSickMourner: npcInteractionActionHandler = async ({ player, npc }) => {
    if (stageOf(player) !== Stage.spoiltStew || !wearsGown(player)) {
        player.sendMessage(`The mourner doesn't feel like talking.`);
        return;
    }
    await dialogue(
        [player, { npc, key: 'mourner' }],
        isExamined(() => turnOn(npc, player)),
    );
};

export const sickMournerDies: npcDeathActionHandler = ({ killer }) => {
    if (!killer || !isPlayer(killer) || carries(killer, Item.key)) {
        return;
    }
    killer.sendMessage('You search the mourner...');
    killer.sendMessage('and find a key.');
    gives(killer, Item.key);
};
