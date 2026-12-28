import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { hasMetHim, sendsStrangerOff } from '../wise-old-man/acquaintance';
import { hasConfession, hasWatchedTape, heardConfession } from './robbery-state';
import { throughTheTelescope } from './telescope';

/**
 * The telescope upstairs in the Wise Old Man's house, and what is said about it downstairs, where the player finds themselves after it.
 * Who has watched the bank's recording has the truth out of him: those words and faces are OSRS recording 3202's (11449 to 11469). What
 * the others say is the OSRS wiki's Transcript:Wise Old Man (rev 15393729).
 *
 * UNVERIFIED (SQ-7): the faces of the lines only the transcript has; and that he counts as having owned up from "I certainly hope so!",
 * after which the guard at the bank hears of it and he is not asked a second time. A recording of a second talk would settle both.
 */
/** He stands there as an NPC that differs from player to player; the key is of the one he is for everybody here. */
const OLD_MAN = 'rs:wise_old_man';
const AT_HOME = 'rs:unnamed_3820';
/** human_use_wom_telecope */
const LOOKS = 2171;
const NEAR = 10;
/** Before him, three steps from where the light comes back: the first is taken as they begin to speak (OSRS recording 3202, three looks alike). */
const BEFORE_HIM = { x: 3088, y: 3254, steps: 3 };

const ACCUSED: DialogueTree = [
    player => [Mood.angry, "Well, you robbed a bank, and I bet you're now planning something to do with that Tower!"],
];
const confession = (player: Player): DialogueTree => [
    ...ACCUSED,
    man => [Mood.shock, 'Robbed a bank? What in the world could make you think I robbed a bank?'],
    player => [
        Mood.angry,
        "I've seen the bank's security recording! You broke into the bank, killed a load of people and you even stole that party hat! And I bet that's how you got all this fancy furniture!",
    ],
    man => [Mood.shifty, 'The bank showed you their security recording?'],
    man => [Mood.sad, "Oh well, at least you'll never be able to tell the bank about me. They'll never listen."],
    player => [Mood.quiz, "So you're just going to get away with it?"],
    man => [Mood.happy, 'I certainly hope so!'],
    execute(() => heardConfession(player)),
    player => [Mood.sad, "But that's... well, it's WRONG!"],
    man => [Mood.angry, "Wrong? WRONG? I'll tell you what's wrong!"],
    man => [
        Mood.angry,
        "I've spent my whole life travelling the world, doing quests for people, saving lives, saving villages from terrifying monsters and all that sort of thing.",
    ],
    man => [
        Mood.angry,
        "Now I'm old, and where do I have to live? In this freezing old house next to a pig-sty, with a bunch of yobs outside who can't keep their hands off the market stalls! What sort of reward is that?",
    ],
    man => [Mood.angry, "So don't talk to me about right and wrong!"],
    player => [Mood.angry, 'Maybe someone SHOULD talk to you about right and wrong...'],
    man => [Mood.angry, 'Bah!'],
];
const ASKED_AGAIN: DialogueTree = [
    ...ACCUSED,
    man => [Mood.neutral, "No, no. I'm not planning anything like that again."],
    player => [Mood.angry, "Well I'll be watching you..."],
];
const WONDERED: DialogueTree = [
    player => [Mood.neutral, 'It just seems a bit odd.'],
    man => [
        Mood.neutral,
        "Odd? There's nothing odd about a fascination with the magical arts. Besides, the architecture of that Tower is truly remarkable, for one who studies such things.",
    ],
    player => [Mood.quiz, "So you're not planning to attack the Tower?"],
    man => [Mood.neutral, "No, I wouldn't dream of doing anything of the sort!"],
    player => [Mood.neutral, 'Hmmm...'],
];

const answerFor = (player: Player): DialogueTree => {
    if (hasConfession(player)) {
        return ASKED_AGAIN;
    }
    return hasWatchedTape(player) ? confession(player) : WONDERED;
};

/** At a walk though they have run switched on. */
const walksUpToHim = async ({ walkingQueue }: Player): Promise<void> => {
    walkingQueue.clear();
    walkingQueue.valid = true;
    walkingQueue.speed = 'walk';
    walkingQueue.add(BEFORE_HIM.x, BEFORE_HIM.y);
    await activeWorld.ticks(BEFORE_HIM.steps);
    walkingQueue.speed = null;
};

const asksHim = async (player: Player): Promise<void> => {
    void walksUpToHim(player);
    const man = activeWorld
        .findNearbyNpcs(player.position, NEAR, player.instance.instanceId)
        .find(({ key, position }) => key === AT_HOME && position.level === player.position.level);
    if (man) {
        player.face(man, false, false);
    }
    await dialogue(
        [player, { npc: man ?? OLD_MAN, key: 'man' }],
        [
            player => [Mood.quiz, "I see you've got your telescope pointing at the Wizards' Tower."],
            man => [Mood.shifty, 'Oh, do I? Well, why does that interest you?'],
            ...answerFor(player),
        ],
    );
};

const looks: objectInteractionActionHandler = async ({ player }) => {
    if (!hasMetHim(player)) {
        await sendsStrangerOff(player);
        return;
    }
    player.playAnimation(LOOKS);
    // He is spoken to as the light comes back
    await playCutscene(player, throughTheTelescope, { onPutBack: () => void asksHim(player) });
};

export default {
    pluginId: 'rs:wise_old_mans_telescope',
    hooks: [{ type: 'object_interaction', objectIds: 'rs:object/7092', options: 'observe', walkTo: true, handler: looks }],
} satisfies ContentPlugin;
