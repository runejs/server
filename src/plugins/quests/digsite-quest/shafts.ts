import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { takeExactly } from '@plugins/travel/fare';
import { workmanSays } from './people';
import { CHEST_KEY, INVITATION, QUEST_ID, ROPE, Stage, type Winch, carries, goesFrom, isDone, stageOf, stateOf, update } from './stages';

/**
 * The two winches, and who is met below: area_digsite.rs2, digsite_workman.rs2 and private_dig_worker.rs2, with the ticks of OSRS recording 3231.
 *
 * What is below stands twice on the map, 64 tiles apart. In the northern the bricks are whole, and there one lands until one has blown them up.
 */
interface Shaft {
    winch: number;
    rope: number;
    name: Winch;
    /** Where one lands once the way is open. */
    lands: Position;
    comesUpAt: Position;
}
export const SHAFTS: Shaft[] = [
    // To the bricks
    { name: 'south', winch: 2350, rope: 2353, lands: new Position(3369, 9763, 0), comesUpAt: new Position(3354, 3417, 0) },
    // To Doug
    { name: 'north', winch: 2351, rope: 2352, lands: new Position(3353, 9754, 0), comesUpAt: new Position(3370, 3427, 0) },
];
/** How much further north the copy with the bricks in it is. */
export const WITH_BRICKS = 64;

const AGILITY = 10;
const GOES_DOWN_XP = 2;
const REACHES = 832;
const CLIMBS_UP = 828;
/** Down and up take three ticks each, as recorded. */
const CLIMBS_FOR = 2;

const keepsOut = (player: Player): Promise<void> =>
    workmanSays(
        player,
        [
            workman => [
                Mood.neutral,
                `Sorry, this area is private. The only way you'll get to use these is by impressing the archaeological expert up at the centre.`,
            ],
            workman => [Mood.bored, `Find something worthwhile and he might let you use the winches. Until then, get lost!`],
        ],
        'There is a sign on the winch.',
        'Private area - invitation only.',
    );

const goesDown = async (player: Player, { lands }: Shaft): Promise<void> => {
    player.sendMessage('You try to climb down the rope.');
    if (player.skills.getLevel('agility') < AGILITY) {
        player.sendMessage(`You need an Agility level of ${AGILITY} to squeeze down the shaft.`);
        return;
    }
    player.sendMessage('You lower yourself into the shaft.');
    player.playAnimation(REACHES);
    if (!(await waitsThere(player, CLIMBS_FOR))) {
        return;
    }
    player.skills.addExp('agility', GOES_DOWN_XP);
    // Whoever has lost the tablet since is to see it lie there again
    player.sendQuestVarps(QUEST_ID);
    player.teleport(new Position(lands.x, lands.y + (stageOf(player) < Stage.wayIsOpen ? WITH_BRICKS : 0), 0));
    player.sendMessage('You find yourself in a cavern...');
};

const shaftOf = (objectId: number): Shaft => SHAFTS.find(({ winch, rope }) => winch === objectId || rope === objectId)!;
const mayUse = (player: Player): boolean => stageOf(player) >= Stage.mayGoDown;

export const operatesWinch = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const shaft = shaftOf(object.objectId);
    if (!mayUse(player)) {
        await keepsOut(player);
    } else if (stateOf(player).ropes.includes(shaft.name)) {
        await goesDown(player, shaft);
    } else {
        player.sendMessage('You operate the winch.');
        player.sendMessage('The bucket descends, but does not reach the bottom.');
        player.playAnimation(REACHES);
        await dialogue(
            [player],
            [player => [Mood.quiz, `Hey, I think I could fit down here. I need something to help me get all the way down.`]],
        );
    }
};

export const usesRopeOnWinch = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    const shaft = shaftOf(object.objectId);
    const { ropes } = stateOf(player);
    if (!mayUse(player)) {
        await keepsOut(player);
    } else if (ropes.includes(shaft.name)) {
        await goesDown(player, shaft);
    } else {
        player.sendMessage('You tie the rope to the bucket...');
        player.playAnimation(REACHES);
        takeExactly(player, [ROPE, 1]);
        update(player, { ropes: [...ropes, shaft.name] });
    }
};

/** Up again whoever it is, and whatever they have or have done: nobody is to stay below. */
export const climbsUp = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (await waitsThere(player, CLIMBS_FOR)) {
        player.teleport(shaftOf(object.objectId).comesUpAt.copy());
        player.playAnimation(CLIMBS_UP);
    }
};

// --- The expert's letter ---

export const showsInvitation = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'workman' }],
        stageOf(player) === Stage.needsFind
            ? [
                  player => [Mood.happy, `Here, have a look at this...`],
                  execute(() => {
                      takeExactly(player, [INVITATION, 1]);
                      goesFrom(player, Stage.needsFind, Stage.mayGoDown);
                  }),
                  workman => [
                      Mood.bored,
                      `I give permission... blah de blah... etc. Okay, that's all in order; you may use the mineshaft now. I'll hang onto this scroll, shall I?`,
                  ],
              ]
            : [workman => [Mood.confused, `What on earth are you giving me another scroll for?`]],
    );
};

/** One of them once the altar is found: each of today's kinds of workman has his own words for it, and 2006 had one (Lost City's choice). */
export const talkAfterFind = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'workman' }],
        [
            player => [Mood.happy, `Hello!`],
            workman => [Mood.neutral, `Oh wow! You're the archaeologist who found that altar in the mines aren't you!`],
            player => [Mood.neutral, `Um, yes.`],
            workman => [Mood.happy, `So glad to meet you! Well done!`],
        ],
    );
};

// --- Doug Deeping ---

const tellsOfRocks = (player: Player): DialogueTree => [
    player => [Mood.quiz, `How do you move a large pile of rocks?`],
    doug => [
        Mood.neutral,
        `There used to be this chap that worked in the other shaft. He was working on an explosive chemical mixture to be used for clearing blocked areas underground.`,
    ],
    doug => [Mood.neutral, `He left in a hurry one day; something in the shaft scared him to death, but he didn't say what.`],
    player => [Mood.quiz, `Oh?`],
    doug => [
        Mood.neutral,
        `Rumour has it he'd been writing a book on his chemical mixture. I'm not sure what goes in it but I'm sure you'll find the stuff he was using scattered around the digsite. He left so quickly he didn't take anything with him. In fact, I still have a chest key he gave me to look after; perhaps it's more useful to you.`,
    ],
    ...(carries(player, CHEST_KEY)
        ? [player => [Mood.happy, `It's ok, I already have one.`]]
        : [execute(() => giveOrDrop(player, { itemId: gameId(CHEST_KEY), amount: 1 })), item => [CHEST_KEY, `Doug hands you a key.`]]),
];
export const talkToDoug = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc, key: 'doug' }],
        isDone(player)
            ? [doug => [Mood.neutral, `Well, hello again. Congratulations on your finds.`]]
            : [
                  player => [Mood.happy, `Hello.`],
                  doug => [Mood.confused, `Well, well... I have a visitor. What are you doing here?`],
                  options => [
                      `I have been invited to research here.`,
                      [
                          player => [Mood.happy, `I have been invited to research here.`],
                          doug => [Mood.happy, `Indeed, you must be someone special to be allowed down here.`],
                          options => [
                              `Do you know where to find a specimen jar?`,
                              [
                                  player => [Mood.neutral, `Do you know where to find a specimen jar?`],
                                  doug => [Mood.quiz, `Hmmm, let me think... Nope, can't help you there I'm afraid.`],
                              ],
                              `I have things to do...`,
                              [
                                  player => [Mood.neutral, `I have things to do...`],
                                  doug => [Mood.neutral, `Of course, don't let me keep you.`],
                              ],
                          ],
                      ],
                      `I am not sure really.`,
                      [player => [Mood.confused, `I am not sure really.`], doug => [Mood.happy, `A miner without a clue - how funny!`]],
                      `I'm here to get rich, rich, rich!`,
                      [
                          player => [Mood.happy, `I'm here to get rich, rich, rich!`],
                          doug => [Mood.happy, `Oh, well, don't forget that wealth and riches aren't everything.`],
                      ],
                      `How could I move a large pile of rocks?`,
                      tellsOfRocks(player),
                  ],
              ],
    );
};

export const readsTablet = async ({ player }: ItemInteractionAction): Promise<void> => {
    await dialogue([player], [player => [Mood.shock, `It says: Tremble mortal, before the altar of our dread lord Zaros.`]]);
};
