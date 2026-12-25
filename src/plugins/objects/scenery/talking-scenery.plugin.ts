import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, Emote, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { knowsOfRobbery } from '@plugins/npcs/draynor/bank-robbery/robbery-state';
import { Mood } from '@plugins/quests/mesanim';
import { bestAxe } from '@plugins/skills/woodcutting/axes';

/**
 * Objects that talk back: the guard up a tree in Draynor Village (17 October 2005), who watches the Wise Old Man, and
 * Zanaris' dairy cow.
 *
 * The guard's lines, faces, sounds and ticks are OSRS capture 3202's; the lines it does not have are the OSRS wiki's
 * Transcript:Tree (Draynor guard). A player whom the guard by the bank has told of the robbery gets a menu instead of
 * "What's this all about?".
 *
 * UNVERIFIED (OO-11): the faces of the lines the capture does not have; the face for seven of the eight cries at the axe,
 * all shown as the recorded one's; that each player's stew is their own guard's; and the tile the bowl falls on, which the
 * wiki only has "near the tree". A recording of each would settle them. The cow's line is the wiki's Transcript:Dairy cow,
 * its face unknown and so still.
 */
const GUARDED_TREE = 'rs:object/10041';
const GUARD = { npc: 'rs:bank_guard', key: 'guard', name: 'Guard' };
const STEW = 'rs:stew';
const BOWL = 'rs:bowl';
const STEW_PRICE = 30;
const EATING_TICKS = 25;
const BOWL_FALLS_AT = new Position(3086, 3242, 0);
const BOWL_TICKS = 200;
const EAT_SOUND = 'rs:sound/eat';
const BOWL_SOUND = 'rs:sound/put_down';

const CHOP_TICKS = 2;
const CHOP_SOUND = 'rs:sound/human_hit';
const CRIES = [
    `Ooooch!`,
    `Oi!`,
    `Watch what you're doing with that axe, you nit!`,
    `You'll blow my cover! I'm meant to be hidden!`,
    `Will you stop that?`,
    `Don't draw attention to me!`,
    `Hey - gerroff me!`,
    `Ow! That really hurt!`,
];

/** The players whose stew he is eating. */
const eating = new WeakSet<Player>();

const eatStew = async (player: Player): Promise<void> => {
    if (player.removeFirstItem(gameId(STEW)) === -1) {
        return;
    }
    eating.add(player);
    giveOrDrop(player, { itemId: gameId('rs:coins'), amount: STEW_PRICE });
    player.playSound(EAT_SOUND);
    await schedule(EATING_TICKS);
    eating.delete(player);
    player.instance.spawnWorldItem(gameId(BOWL), BOWL_FALLS_AT, { owner: player, expires: BOWL_TICKS });
    player.playSound(BOWL_SOUND);
    player.sendMessage('The guard drops the empty bowl out of the tree!');
};

const thanks: DialogueTree = [guard => [Mood.happy, `Gosh, that's very kind of you! Here, have a few coins for your trouble...`]];

const leaveInPeace = (player: Player): boolean => {
    if (!eating.has(player)) {
        return false;
    }
    void dialogue([player], [player => [Mood.neutral, `I think I should leave him in peace to finish his stew!`]]);
    return true;
};

const BEFORE_THE_ROBBERY: DialogueTree = [
    player => [Mood.quiz, `What's this all about?`],
    guard => [
        Mood.neutral,
        `Hadn't you heard? You'd better go and talk to the other guard, the one by the bank door. He'll tell you all about it.`,
    ],
    guard => [Mood.neutral, `Go on, ask him what's wrong with the bank wall. He loves when people ask him that.`],
    player => [Mood.neutral, `Ok, if you say so..`],
];

const AFTER_THE_ROBBERY: DialogueTree = [
    options =>
        titled('What would you like to say?', [
            `This is about the bank robbery, right?`,
            [
                player => [Mood.neutral, `This is about the bank robbery, right?`],
                guard => [Mood.neutral, `Yes, that's right. We're keeping the suspect under tight observation for the moment.`],
                player => [Mood.confused, `Can't you just... I dunno... arrest him?`],
                guard => [Mood.neutral, `I'm not meant to discuss the case. You know what confidentiality rules are like.`],
                player => [Mood.neutral, `Fair enough.`],
            ],
            `You're not being very subtle up there.`,
            [
                player => [Mood.laugh, `You're not being very subtle up there.`],
                guard => [Mood.angry, `I'd be doing a lot better if nits like you didn't come crowding around me all day!`],
                player => [Mood.laugh, `But your legs are hanging down!`],
                guard => [Mood.angry, `Go away!`],
                player => [Mood.sad, `Please yourself!`],
            ],
            `Can I do anything to help?`,
            [
                player => [Mood.quiz, `Can I do anything to help?`],
                guard => [
                    Mood.quiz,
                    `That's very kind of you. I'd rather like a nice bowl of stew, if you could fetch me one. I don't get many meal breaks.`,
                ],
                player => [Mood.confused, `You want a bowl of stew?`],
                guard => [Mood.happy, `If you wouldn't mind...`],
                player => [Mood.shifty, `I'll think about it!`],
            ],
        ]),
];

const talkToTree: objectInteractionActionHandler = async ({ player }) => {
    if (leaveInPeace(player)) {
        return;
    }
    const participants = [player, GUARD];
    if (!player.inventory.has(gameId(STEW))) {
        await dialogue(participants, [
            player => [Mood.quiz, `Hello?`],
            guard => [Mood.angry, `Ssshhh! What do you want?`],
            player => [Mood.quiz, `Well, it's not every day you see a man up a tree.`],
            guard => [Mood.angry, `I'm trying to observe a suspect. Leave me alone!`],
            ...(knowsOfRobbery(player) ? AFTER_THE_ROBBERY : BEFORE_THE_ROBBERY),
        ]);
        return;
    }
    let given = false;
    await dialogue(participants, [
        player => [Mood.quiz, `Hello?`],
        guard => [Mood.neutral, `Yes, what do you... I say, is that stew for me?`],
        options => [
            `Ok, take the stew!`,
            [player => [Mood.happy, `Ok, take the stew!`], ...thanks, execute(() => (given = true))],
            `No, I want to keep this stew!`,
            [
                player => [Mood.neutral, `No, I want to keep this stew!`],
                guard => [Mood.sad, `Fair enough. But if you change your mind, I'll probably still be here.`],
            ],
        ],
    ]);
    if (given) {
        await eatStew(player);
    }
};

const useOnTree: itemOnObjectActionHandler = async ({ player, item }) => {
    if (leaveInPeace(player)) {
        return;
    }
    if (item.itemId === gameId(STEW)) {
        if (await dialogue([player, GUARD], [player => [Mood.neutral, `Here's some stew.`], ...thanks])) {
            await eatStew(player);
        }
        return;
    }
    await dialogue(
        [player, GUARD],
        [
            guard => [Mood.neutral, `Why the demoninikin are you waving THAT at me?`],
            player => [Mood.neutral, `Sorry, I thought you'd like it.`],
            guard => [Mood.neutral, `Erm... No thanks! Now, if you don't mind, I'm trying to observe this suspect!`],
            player => [Mood.neutral, `Sorry!`],
        ],
    );
};

const chopTree: objectInteractionActionHandler = async ({ player }) => {
    const axe = bestAxe(player);
    if (!axe) {
        player.sendMessage('You need an axe to chop down this tree.');
        player.sendMessage('You do not have an axe which you have the woodcutting level to use.');
        return;
    }
    player.playAnimation(axe.animationId);
    await player.delayManager.applyDelay(CHOP_TICKS);
    player.stopAnimation();
    player.playSound(CHOP_SOUND);
    await dialogue([player, GUARD], [guard => [Mood.shock, CRIES[randomBetween(0, CRIES.length - 1)]]]);
};

const talkToCow: objectInteractionActionHandler = ({ player }) =>
    void dialogue(
        [player, { npc: 'rs:cow:3309', key: 'cow', name: 'Dairy cow' }],
        [cow => [Emote.NONE, `What are yooo interrupting me for? Can't you see I'm working here?`]],
    );

const plugin: ContentPlugin = {
    pluginId: 'rs:talking_scenery',
    hooks: [
        { type: 'object_interaction', objectIds: GUARDED_TREE, options: 'talk to', walkTo: true, handler: talkToTree },
        { type: 'object_interaction', objectIds: GUARDED_TREE, options: 'chop down', walkTo: true, handler: chopTree },
        { type: 'item_on_object', objectIds: GUARDED_TREE, walkTo: true, handler: useOnTree },
        { type: 'object_interaction', objectIds: 'rs:object/12111', options: 'talk-to', walkTo: true, handler: talkToCow },
    ],
};

export default plugin;
