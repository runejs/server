import { PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { PlayerInitAction } from '@engine/action/pipe/player-init.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setVarbit } from '@engine/util/varbits';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { homeOf } from './home';
import { houseOf } from './owned-house';
import { SERVANTS, type Servant, forWhom, servantOf, servantsRoom } from './servants';

/**
 * The Servants' Guild in East Ardougne, north of the market, where the five may be hired (Jagex's manual, article 2576, 2 November 2006). Whom the player
 * has hired is not to be seen there: the cache's own doing, by poh_servant_type.
 *
 * UNVERIFIED (MF-138): the words are the OSRS wiki's transcripts, less the chief's offer to dismiss a servant, which came on 22 November 2018; the moods
 * are ours. A film of 2006-07 of the guild would settle them.
 */
const SERVANT_TYPE = 2190;
const BOW = 858;

/** Has the client know who works for the player, whom the guild then does not show them. */
export const showHired = (player: Player): void => {
    const servant = houseOf(player)?.servant;
    setVarbit(player, SERVANT_TYPE, servant ? servantOf(servant).type : 0);
};

/** What keeps the player from hiring, said in a box, or null. */
const hindrance = (player: Player): string | null => {
    const house = houseOf(player);
    if (house?.servant) {
        return 'You already have a servant.';
    }
    // A player without a house has no bedrooms either
    return house && servantsRoom(house) ? null : 'You need a second bedroom with a bed for your servant to sleep in.';
};

const hire = (player: Player, { key, level, wages, says }: Servant): DialogueTree => {
    const has = player.skills.getLevel('construction', true);
    if (has < level) {
        return [servant => [Mood.neutral, forWhom(says.tooLow(has), player)]];
    }
    const box = hindrance(player);
    if (box) {
        return [text => box];
    }
    if (coinsHeld(player) < wages) {
        return [
            player => [Mood.quiz, `You're hired... well, I don't have the money on me, but can I owe you? I'm good for it, honest.`],
            servant => [Mood.neutral, forWhom(says.noCash, player)],
        ];
    }
    return [
        execute(() => {
            // The coins gone and the servant taken on: one step, so a save has both or neither
            payCoins(player, wages);
            houseOf(player)!.servant = { kind: key, trips: 0 };
        }),
        player => [Mood.happy, `You're hired!`],
        servant => [Mood.happy, forWhom(says.hired, player)],
        execute(() => showHired(player)),
    ];
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const shown = player.getMorphedNpcDetails(npc)?.key ?? npc.key;
    const one = SERVANTS.find(({ npc: key }) => key === shown);
    if (!one || homeOf(player)) {
        return PASS;
    }
    if (one.bows) {
        npc.playAnimation(BOW);
    }
    const { offer, skills, past } = one.says;
    await dialogue(
        [player, { npc, key: 'servant' }],
        [
            servant => [Mood.happy, forWhom(offer, player)],
            options => [
                `What can you do?`,
                [
                    player => [Mood.quiz, `What can you do?`],
                    ...skills.map((line): DialogueTree[number] => servant => [Mood.happy, forWhom(line, player)]),
                ],
                `Tell me about your previous jobs`,
                [
                    player => [Mood.quiz, `Tell me about your previous jobs.`],
                    ...past.map((line): DialogueTree[number] => servant => [Mood.neutral, forWhom(line, player)]),
                ],
                `You're hired!`,
                hire(player, one),
            ],
        ],
    );
};

const WHY_NOT_HIRE = {
    noHouse: `Do you even own a house? These are strictly domestic servants; they won't follow you around the world!`,
    noRoom: `First you'll need to make sure you have a servant's room. A servant will automatically take the second-best bedroom, leaving the best for yourself, of course! So you will need to build two bedrooms in your house.`,
    hasOne: `According to our records, one of our people is already working for you. If you want to hire a different one you will have to dismiss them.`,
    may: `Certainly! We have a number of servants here now looking for work. Why not have a chat to them and see which one you would like to hire?`,
};

const askTheChief: npcInteractionActionHandler = async ({ player, npc }) => {
    const house = houseOf(player);
    const why = !house ? 'noHouse' : house.servant ? 'hasOne' : servantsRoom(house) ? 'may' : 'noRoom';
    await dialogue(
        [player, { npc, key: 'chief' }],
        [
            chief => [Mood.happy, `Welcome to the Ardougne Domestic Service Agency!`],
            options => [
                `Tell me about servants.`,
                [
                    player => [Mood.quiz, `Tell me about servants.`],
                    chief => [Mood.happy, `Do you need help around your house? Our trained, efficient workers are ready to serve you.`],
                    chief => [
                        Mood.happy,
                        `They can cook meals for you and your friends, make tea, serve drinks, greet guests, and even take items to and from the bank for you.`,
                    ],
                    chief => [
                        Mood.happy,
                        `The more expensive servants will be able to make trips to the bank more quickly. Some of them can also go to the sawmill to change logs to planks for you.`,
                    ],
                    chief => [
                        Mood.happy,
                        `Remember, you'll need to keep paying your servant. You pay them once when you hire them, and then they'll periodically ask for wages. You can dismiss your servant at any time.`,
                    ],
                ],
                `Can I hire a servant?`,
                [player => [Mood.quiz, `Can I hire a servant?`], chief => [Mood.neutral, WHY_NOT_HIRE[why]]],
                `Thank you.`,
                [player => [Mood.happy, `Thank you.`]],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:servants_guild',
    hooks: [
        { type: 'player_init', handler: ({ player }: PlayerInitAction) => showHired(player) },
        {
            type: 'npc_interaction',
            npcs: SERVANTS.map(({ npc }) => npc),
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:chief_servant',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: askTheChief,
        },
    ],
} satisfies ContentPlugin;
