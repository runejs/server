import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import {
    BANANA,
    CrateRum,
    Employer,
    KARAMJAN_RUM,
    PICKUP_TABLE,
    Stage,
    WHITE_APRON,
    WYDIN,
    employ,
    stageOf,
    stateOf,
    tilesApart,
    updateState,
    worksFor,
} from './stages';

/**
 * Wydin's food store in Port Sarim: 2004scape's wydin.rs2 and food_store.rs2. Wydin takes on a player who has a
 * white apron while they hunt for the rum, lets only an employee wearing it into his back room (the door, 2069),
 * and the crate in there (2071) holds the bananas from Karamja, the smuggled rum among them. Three more hold potatoes, cabbages and
 * raw chickens.
 */

const WYDIN_SHOP = 'rs:shop/wydinstore';
/** The back room's door swung open: 2004scape's wydindooropen. */
const OPEN_DOOR_LEAF = 2070;
/** How far from his door Wydin still minds it (npc_find, 10). */
const WYDIN_WATCHES = 10;
const PICK = 'rs:sound/pick2';
/**
 * Searching the crate, p_delay(3), and as long again after finding the rum: SInMQzx1K1I (15 May 2007) 4:27.8, 4:30.3 and 4:32.7.
 *
 * UNVERIFIED (CW-109): Lost City 377 has p_delay(1) after the rum. A film of 2006 would settle it.
 */
const SEARCHING = 3;
const FOUND_RUM = 3;

type Label = 'shop' | 'no' | 'recommend' | 'tryOne' | 'notForMe' | 'job';

const openShop = (player: Player): void => {
    findShop(WYDIN_SHOP)?.open(player);
};

const ownsApron = (player: Player): boolean => player.inventory.has(WHITE_APRON) || player.isItemEquipped(WHITE_APRON);

const askForJob = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Can I get a job here?`],
    // SInMQzx1K1I (15 May 2007), 4:12 to 4:14; a comma after "Okay" by 2013 (Gk55SKrpRGE, 4:55)
    wydin => [Mood.neutral, `Well, you're keen, I'll give you that. Okay. I'll give you a go. Have you got your own white apron?`],
    ...(ownsApron(player)
        ? [
              player => [Mood.happy, `Yes, I have one right here.`],
              execute(() => employ(player, Employer.foodStore)),
              wydin => [Mood.happy, `Wow - you are well prepared! You're hired. Go through to the back and tidy up for me, please.`],
          ]
        : [
              player => [Mood.sad, `No, I haven't.`],
              wydin => [
                  Mood.neutral,
                  `Well, you can't work here unless you have a white apron. Health and safety regulations, you understand.`,
              ],
              // UNVERIFIED (CQ-96): Gk55SKrpRGE (25 February 2013), 4:58 to 5:05; Lost City 377 ends before it. UNVERIFIED (CQ-98):
              // the player's face, as at their other questions here
              player => [Mood.quiz, `Where can I get one of those?`],
              wydin => [Mood.neutral, `Well, I get all of mine over at the clothing shop in Varrock. They sell them cheap there.`],
              wydin => [
                  Mood.neutral,
                  `Oh, and I'm sure that I've seen a spare one over in Gerrant's fish store somewhere. It's the little place just north of here.`,
              ],
          ]),
];

const parts = (player: Player, shopping: () => void): Parts<Label> => ({
    shop: (): DialogueTree => [player => [Mood.happy, `Yes please.`], execute(shopping)],
    no: (): DialogueTree => [player => [Mood.neutral, `No, thank you.`]],
    recommend: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `What can you recommend?`],
        wydin => [Mood.happy, `We have this really exotic fruit all the way from Karamja. It's called a banana.`],
        options => [`Hmm, I think I'll try one.`, [goTo('tryOne')], `I don't like the sound of that.`, [goTo('notForMe')]],
    ],
    tryOne: (): DialogueTree => [
        player => [Mood.neutral, `Hmm, I think I'll try one.`],
        wydin => [Mood.neutral, `Great. You might as well take a look at the rest of my wares as well.`],
        execute(shopping),
    ],
    notForMe: (): DialogueTree => [
        player => [Mood.neutral, `I don't like the sound of that.`],
        wydin => [Mood.neutral, `Well, it's your choice, but I do recommend them.`],
    ],
    job: (): DialogueTree => askForJob(player),
});

/**
 * Wydin's talk: his employee is asked about the back room; anyone else is offered the shop, and a job while
 * looking for the rum. 2004scape gives no menu at all past stage 1; the shop's menu stands there as before it.
 */
export const talkToWydin: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'wydin' }];
    let shopping = false;
    const shop = () => (shopping = true);
    if (worksFor(stateOf(player), Employer.foodStore)) {
        await dialogue(participants, [
            wydin => [Mood.quiz, `Is it nice and tidy round the back now?`],
            options => [
                `Yes, can I work out front now?`,
                [player => [Mood.happy, `Yes, can I work out front now?`], wydin => [Mood.neutral, `I'm the one who works here.`]],
                `Yes, are you going to pay me yet?`,
                [player => [Mood.happy, `Yes, are you going to pay me yet?`], wydin => [Mood.shifty, `Umm... No, not yet.`]],
                `No, it's a complete mess`,
                [
                    player => [Mood.sad, `No, it's a complete mess.`],
                    wydin => [Mood.neutral, `Ah well, it'll give you something to do, won't it.`],
                ],
                `Can I buy something please?`,
                [player => [Mood.quiz, `Can I buy something please?`], wydin => [Mood.happy, `Yes, of course.`], execute(shop)],
            ],
        ]);
    } else {
        await converse(
            participants,
            {
                ...parts(player, shop),
                start: (goTo: GoTo<Label | 'start'>) => [
                    wydin => [Mood.happy, `Welcome to my food store! Would you like to buy anything?`],
                    options => [
                        `Yes please.`,
                        [goTo('shop')],
                        `No, thank you.`,
                        [goTo('no')],
                        `What can you recommend?`,
                        [goTo('recommend')],
                        ...(stageOf(player) === Stage.fetchRum ? [`Can I get a job here?`, [goTo('job')]] : []),
                    ],
                ],
            },
            'start',
        );
    }
    if (shopping) {
        openShop(player);
    }
};

const sorry: DialogueTree = [player => [Mood.neutral, `Sorry, I didn't realise.`]];

const wydinNear = (player: Player): Npc | undefined =>
    activeWorld
        .findNpcsByKey(WYDIN, player.instance.instanceId)
        .find(
            npc => npc.exists && npc.position.level === player.position.level && tilesApart(npc.position, player.position) <= WYDIN_WATCHES,
        );

/**
 * The back room's door (2069): with Wydin about, only an employee in a white apron goes in; anyone comes out. The
 * door swings shut behind the player, as 2004scape's ~open_and_close_door has it.
 */
export const openBackRoomDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    const wydin = entering ? wydinNear(player) : undefined;
    if (wydin) {
        const participants = [player, { npc: wydin, key: 'wydin' }];
        if (!worksFor(stateOf(player), Employer.foodStore)) {
            await dialogue(participants, [
                wydin => [Mood.neutral, `Hey, you can't go in there. Only employees of the grocery store can go in.`],
                // UNVERIFIED (CW-115): the choice, on film while the rum is wanted (vR0OxHCkSeg, 18 November 2007, 2:55.5); Lost City 377 has them
                // say sorry, as for anybody else here. A film of 2006 would settle it.
                ...(stageOf(player) === Stage.fetchRum
                    ? [options => [`Well, can I get a job here?`, askForJob(player), `Sorry, I didn't realise.`, sorry]]
                    : sorry),
            ]);
            return;
        }
        if (!player.isItemEquipped(WHITE_APRON)) {
            // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has it without "white"; OSRS 465, t6320, has the word
            await dialogue(participants, [wydin => [Mood.neutral, `Can you put your white apron on before going in there, please?`]]);
            return;
        }
    }
    await walkThroughDoor(player, object, OPEN_DOOR_LEAF, entering);
};

/** One out of a crate of the store's, if the player wants one and has room: as recorded of all four (OSRS 465 t7190 to t7505). */
const offersOne = async (player: Player, { item, name }: { item: string; name: string }): Promise<void> => {
    let takes = false;
    await dialogue([player], [options => titled(`Do you want to take a ${name}?`, [`Yes.`, [execute(() => (takes = true))], `No.`, []])]);
    if (!takes) {
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage(`You do not have enough free space to take a ${name}.`);
        return;
    }
    player.sendMessage(`You take a ${name}.`);
    player.playAnimation(PICKUP_TABLE);
    player.playSound(PICK);
    player.inventory.add(gameId(item));
};

/** The other crates of the back room, by what is in them. */
export const FOOD_CRATES: Record<number, { item: string; name: string; many: string }> = {
    15030: { item: 'rs:potato', name: 'potato', many: 'potatoes' },
    15031: { item: 'rs:cabbage', name: 'cabbage', many: 'cabbages' },
    15032: { item: 'rs:raw_chicken', name: 'raw chicken', many: 'raw chickens' },
};

export const searchFoodCrate: objectInteractionActionHandler = async ({ player, object }) => {
    const food = FOOD_CRATES[object.objectId];
    player.sendMessage(`There are a lot of ${food.many} in the crate.`);
    if (await waitsThere(player, SEARCHING)) {
        await offersOne(player, food);
    }
};

/** The crate in the back room (2071): the rum shipped from Karamja, then a banana if the player wants one. */
export const searchBackRoomCrate: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('There are a lot of bananas in the crate.');
    if (!(await waitsThere(player, SEARCHING))) {
        return;
    }
    if (stateOf(player).crateRum === CrateRum.shipped) {
        player.sendMessage('You find your bottle of rum in amongst the bananas.');
        player.playAnimation(PICKUP_TABLE);
        updateState(player, { crateRum: CrateRum.none });
        giveOrDrop(player, { itemId: gameId(KARAMJAN_RUM), amount: 1 });
        player.playSound(PICK);
        if (!(await waitsThere(player, FOUND_RUM))) {
            return;
        }
    }
    await offersOne(player, { item: BANANA, name: 'banana' });
};
