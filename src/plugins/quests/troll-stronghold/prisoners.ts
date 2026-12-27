import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { Stage, hasMark, stageOf } from './stages';

/** Godric and Eadgar through the bars, from four tiles off (OSRS 740 t1789 and t1851, 741 t68); and Eadgar at home. troll_godric.rs2, troll_eadgar.rs2. */
export const THROUGH_THE_BARS = 4;

export const talkToGodric: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'godric', minds: 'any' }],
        stageOf(player) >= Stage.freedGodric
            ? [godric => [Mood.happy, `Don't worry about me, I'll be out again soon enough.`]]
            : [
                  player => [Mood.happy, `How are you doing in there?`],
                  godric => [
                      Mood.happy,
                      `I'm a little weakened by my stay, but nothing serious. How soon can you get me out of here?`,
                  ],
                  player => [Mood.neutral, `I haven't found the key yet.`],
                  godric => [Mood.confused, `One of the guards is bound to have it. Find a way to get it off them!`],
              ],
    );
};

const inHisCell = (player: Player): DialogueTree =>
    hasMark(player, 'freedEadgar')
        ? [eadgar => [Mood.happy, `Don't worry about me, I'll be out in a jiffy. Talk to me at my home.`]]
        : [
              player => [Mood.happy, `How are you doing in there?`],
              eadgar => [
                  Mood.scared,
                  `I'm fine! Just dandy! A bit cold, I keep asking them to install a fireplace but they don't listen.`,
              ],
              player => [Mood.neutral, `I haven't found the key.`],
              eadgar => [Mood.scared, `It's on the guard's belt, silly. Free me and I can cook you something good!`],
          ];

/** Recorded word for word (OSRS 739 t50). */
const WELCOMES = [
    `Welcome to Mad Eadgar's! Happiness in a bowl!`,
    `Welcome to Mad Eadgar's! You'll never want to leave!`,
    `Welcome to Mad Eadgar's! We don't serve trolls!`,
    `Welcome to Mad Eadgar's! Serving all day, every day!`,
];
const NO_THANKS = `No thanks, Eadgar.`;
const noThanks: DialogueTree = [player => [Mood.neutral, NO_THANKS], eadgar => [Mood.happy, `Your loss!`]];
const EATS = 829;
const EAT_SOUND = 'rs:sound/eat';
const HEALS = 20;

/** The stew for the first logs in the pack, of whatever wood: eaten where one stands. */
const servesStew = async (player: Player, talk: (tree: DialogueTree) => Promise<boolean>): Promise<void> => {
    const slot = player.inventory.items.findIndex(item => item !== null && LOGS.has(item.itemId));
    if (slot === -1) {
        await talk([eadgar => [Mood.angry, `You don't have any logs! I may be mad, but I'm not stupid!`]]);
        return;
    }
    player.removeItem(slot);
    await talk([eadgar => [Mood.happy, `Here you go! Enjoy!`]]);
    player.sendMessage('You get a bowl of mountain goat stew.');
    player.playAnimation(EATS);
    player.playSound(EAT_SOUND);
    if (!(await waitsThere(player, 1))) {
        return;
    }
    player.sendMessage('You eat the mountain goat stew.');
    const { hitpoints } = player.skills;
    if (hitpoints.level < hitpoints.levelForExp) {
        player.sendMessage('It heals some health.');
        player.skills.setHitpoints(Math.min(hitpoints.levelForExp, hitpoints.level + HEALS));
    }
};

const STEW = `I'd like some mountain goat stew, please.`;
/**
 * At home, level 2 of his cave, where he is once somebody has freed him.
 *
 * UNVERIFIED (CB-107): that his stew is to be had now; Jagex's list of rewards (article 1760) has it under Eadgar's Ruse, Lost City asks for nothing.
 */
const atHome = async (player: Player, talk: (tree: DialogueTree) => Promise<boolean>): Promise<void> => {
    let orders = false;
    await talk([
        player => [Mood.happy, `Hi!`],
        eadgar => [Mood.happy, WELCOMES[randomBetween(0, WELCOMES.length - 1)]],
        eadgar => [Mood.happy, `Would you care to sample our delicious home cooking?`],
        options => [
            `Why do you live so close to the trolls?`,
            [
                player => [Mood.confused, `Why do you live so close to the trolls? Isn't it dangerous?`],
                eadgar => [
                    Mood.happy,
                    `Well, I suppose I do keep getting captured by the trolls and thrown in prison...But they always release me in the end, I'm far too old and skinny for their tastes.`,
                ],
                eadgar => [Mood.happy, `In any case, this is my home, and I'm not leaving it. And this area has the tastiest goats!`],
            ],
            `What do you have to offer?`,
            [
                player => [Mood.confused, `What do you have to offer?`],
                eadgar => [
                    Mood.happy,
                    `The chef's recommendation for today is mountain goat stew. I'll give some stew in exchange for logs for my fire. They're hard to come by around here.`,
                ],
                options => [
                    STEW,
                    [player => [Mood.neutral, STEW], execute(() => (orders = true))],
                    NO_THANKS,
                    [leadTo(() => noThanks)],
                ],
            ],
            NO_THANKS,
            [leadTo(() => noThanks)],
        ],
    ]);
    if (orders) {
        await servesStew(player, talk);
    }
};

/** His cell lies in the map square to the west of his cave. */
const CAVE_FROM_X = 2880;
export const talkToEadgar: npcInteractionActionHandler = async ({ player, npc }) => {
    if (npc.position.x < CAVE_FROM_X) {
        await dialogue([player, { npc, key: 'eadgar', minds: 'any' }], inHisCell(player));
        return;
    }
    await atHome(player, tree => dialogue([player, { npc, key: 'eadgar' }], tree));
};
