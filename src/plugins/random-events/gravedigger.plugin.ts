import { objectNumber } from '@engine/action/hook/hook-refs';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { tabIndex } from '@engine/interface/interface-state';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { unlockEmote } from '@plugins/buttons/player-emotes.plugin';
import { setKeepRule } from '@plugins/items/item-rules';
import { openDepositBoxInterface } from '@plugins/objects/bank/deposit-box.plugin';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { addRandomEvent } from './core/events';
import { FOR_ONE_WHO_HAS_ALL, owns, single } from './core/rewards';
import { type Gift, type Stay, UPPER_TABS, awaited, roomEvent, stayIn, things } from './core/rooms';
import { tumbles } from './core/turning';

/**
 * Leo the gravedigger, who has put five coffins into the wrong graves and takes one who buries bones to his graveyard to have them put
 * right. A gravestone shows a sign of who belongs under it, and a coffin has things of its owner's among the bones. His mausoleum takes
 * to the bank what the pack has no room for (Jagex's article, 2 November 2006).
 *
 * The graveyard, what each coffin holds, the ticks and the page that says what to do are recorded in OSRS (1150). What comes together,
 * the shirt with the boots and the trousers with the gloves, and that "everyone seems to be getting them in the same order", are
 * Salmoneus's (7 November 2006); the 500 coins for one who has it all the RuneScape wiki's (29 July 2007).
 *
 * What he says as they come and when all is right, the page, and the lines at grave and stone are on films of 27 July and 20 October 2006
 * (r49lAWIWDHY, iE7c1l4I3e8).
 *
 * UNVERIFIED (MR-69): his words of the task and to one who is not done yet, which are OSRS's; and which of the two emotes comes first.
 */
const KEY = 'gravedigger';
const LEO = 'rs:leo';

interface Dead {
    coffin: string;
    /** The sign on the gravestone, a small slab with it. */
    sign: string;
    things: string[];
}
/** The lumberjack, the cook, the miner, the farmer and the potter. */
const DEAD: Dead[] = [
    { coffin: 'rs:coffin', sign: 'rs:item:7614', things: ['rs:item:7603', 'rs:item:7605', 'rs:item:7612'] },
    { coffin: 'rs:coffin:7588', sign: 'rs:item:7615', things: ['rs:item:7604', 'rs:item:7601', 'rs:item:7600'] },
    { coffin: 'rs:coffin:7589', sign: 'rs:item:7616', things: ['rs:item:7606', 'rs:item:7607', 'rs:item'] },
    { coffin: 'rs:coffin:7590', sign: 'rs:item:7617', things: ['rs:item:7610', 'rs:item:7609', 'rs:item:7602'] },
    { coffin: 'rs:coffin:7591', sign: 'rs:item:7618', things: ['rs:item:7613', 'rs:item:7599', 'rs:item:7608'] },
];
const COFFINS = DEAD.map(({ coffin }) => coffin);
const SKULL = 'rs:item:7611';
const BONES = 'rs:item:7598';
const COFFIN_HOLDS = 9;

/** The graves west to east, filled and empty, and each one's stone. */
const GRAVES = ['rs:object/12721', 'rs:object/12722', 'rs:object/12723', 'rs:object/12724', 'rs:object/12725'];
const EMPTY_GRAVES = ['rs:object/12726', 'rs:object/12727', 'rs:object/12728', 'rs:object/12729', 'rs:object/12730'];
const STONES = ['rs:object/12716', 'rs:object/12717', 'rs:object/12718', 'rs:object/12719', 'rs:object/12720'];
/** Which of them an object is. */
const placeIn = (row: string[], { objectId }: LandscapeObject): number => row.findIndex(key => objectNumber(key) === objectId);

const COFFIN_WINDOW = 141;
const FIRST_HELD = 3;
const HELD_ZOOM = 200;
/**
 * The bare stone, in all of the view, with its sign tumbling before it (the film of 27 July 2006, 1:18 to 1:30 and 2:00 to 2:06).
 *
 * UNVERIFIED (MR-69): the sign's size, measured on four stills of that film by the slab's corners (within some four parts in a hundred),
 * and that it turns as fast as the strange box, which fits the two of them that are six seconds apart. A film at a higher rate would
 * settle both.
 */
const STONE_WINDOW = 143;
const STONE_SIGN = 2;
const SIGN_ZOOM = 550;
const PAGE = 220;
const PAGE_LINES = 12;
const FIRST_LINE = 4;
const WHAT_TO_DO = [
    'You need to:',
    'Pick up the coffins.',
    'Check the body inside.',
    'Find out where they need to be buried.',
    'Put all five coffins in the correct graves.',
    'Then talk to Leo to get a reward.',
    'You can store items in the mausoleum if you need more',
    'inventory space.',
];

const BENDS = 827;

interface Graveyard {
    /** Who belongs in each grave, and whose coffin is in it. */
    stones: number[];
    graves: (number | null)[];
}
const graveyards = new WeakMap<Stay, Graveyard>();
const graveyardOf = (player: Player): Graveyard | undefined => {
    const stay = stayIn(player, KEY);
    return stay && graveyards.get(stay);
};

const shuffled = (): number[] =>
    DEAD.map((_, dead) => ({ dead, order: random() }))
        .sort((a, b) => a.order - b.order)
        .map(({ dead }) => dead);

/** Five stones and five coffins, none of them where it belongs. */
export const muddle = (): Graveyard => {
    const stones = shuffled();
    for (;;) {
        const graves = shuffled();
        if (graves.every((dead, grave) => dead !== stones[grave])) {
            return { stones, graves };
        }
    }
};

const isRight = ({ stones, graves }: Graveyard): boolean => stones.every((dead, grave) => graves[grave] === dead);

const showsPage = (player: Player): void => {
    player.interfaceState.openWidget(PAGE, { slot: 'screen' });
    for (let line = 1; line <= PAGE_LINES; line++) {
        player.outgoingPackets.updateWidgetString(PAGE, line, WHAT_TO_DO[line - FIRST_LINE] ?? '');
    }
};

const talks = (player: Player, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc: LEO, key: 'leo' }], tree);
const TASK = "I need you to pick up the coffin from each grave, see who's inside it, and bury it in the grave with the correct gravestone.";

const PEERS: DialogueTree = [text => 'Leo peers at the graves.', leo => [Mood.neutral, "Oh, let's have a look."]];

const isDone = awaited<void>();

const emote = (name: string, shown: string) => ({
    has: (player: Player): boolean => (player.savedMetadata.unlockedEmotes ?? []).includes(name),
    gives: ((player: Player) => {
        unlockEmote(player, name);
        return () => void dialogue([player], [text => `You can now use the ${shown} emote!`]);
    }) satisfies Gift,
});
const clothes = (...pieces: string[]) => ({
    has: (player: Player): boolean => pieces.every(piece => owns(player, piece)),
    gives: ((player: Player) => things(...pieces.filter(piece => !owns(player, piece)).map(single))(player)) satisfies Gift,
});
/** In the order they come. */
const REWARDS = [
    clothes('rs:zombie_shirt', 'rs:zombie_boots'),
    clothes('rs:zombie_trousers', 'rs:zombie_gloves'),
    clothes('rs:zombie_mask'),
    emote('ZOMBIE WALK', 'Zombie Walk'),
    emote('ZOMBIE DANCE', 'Zombie Dance'),
];

addRandomEvent(
    roomEvent({
        key: KEY,
        comesOf: turn => turn.work === 'burying',
        taker: { npc: LEO, says: player => `I need your help, ${player.displayName}!` },
        lands: new Position(1928, 5002, 0),
        landsInSilence: true,
        bounds: { x: 1921, y: 4993, w: 14, h: 14, level: 0 },
        cast: [{ npc: LEO, at: new Position(1928, 5003, 0), face: 'SOUTH' }],
        // The coffins are carried, and what the pack has no room for is put into the mausoleum: above, only the pack is there, and below, all but the
        // emotes (films of 27 July and 20 October 2006: r49lAWIWDHY, iE7c1l4I3e8)
        shuts: [...UPPER_TABS.filter(tab => tab !== tabIndex.inventory), tabIndex.emotes],
        takenBack: COFFINS,
        plays: async stay => {
            const { player } = stay;
            graveyards.set(stay, muddle());
            void talks(player, [
                leo => [Mood.scared, `You have to help me dig these graves ${player.displayName}, I don't know who else to turn to!`],
                leo => [Mood.sad, "I've put the wrong coffins into these graves."],
                leo => [Mood.sad, TASK],
            ]).then(isHeard => isHeard && showsPage(player));
            await isDone.next(stay);
            await stay.until(
                talks(player, [
                    ...PEERS,
                    leo => [Mood.happy, "Wonderful! That's taken care of all of them."],
                    leo => [Mood.happy, "Here, I'll take you back to where I found you, and give you your reward."],
                ]),
            );
            return REWARDS.find(({ has }) => !has(player))?.gives ?? things(FOR_ONE_WHO_HAS_ALL);
        },
    }),
);

const talksToLeo: npcInteractionActionHandler = async ({ player }) => {
    const graveyard = graveyardOf(player);
    if (!graveyard) {
        return;
    }
    let asked: 'finished' | 'reminder' | undefined;
    await dialogue(
        [player],
        [
            options => [
                'There, finished!',
                [player => [Mood.happy, 'There, finished!'], execute(() => (asked = 'finished'))],
                "Remind me what I'm supposed to do.",
                [player => [Mood.quiz, "Remind me what I'm supposed to do."], execute(() => (asked = 'reminder'))],
            ],
        ],
    );
    if (asked === 'reminder') {
        if (await talks(player, [leo => [Mood.neutral, TASK]])) {
            showsPage(player);
        }
    } else if (asked === 'finished' && isRight(graveyard)) {
        isDone.does(player, KEY, undefined);
    } else if (asked === 'finished') {
        await talks(player, [
            ...PEERS,
            leo => [
                Mood.sad,
                "That's a good attempt, but it's just not right. Try looking in the coffins to learn who is in them, and read the gravestones to see who is supposed to be buried there.",
            ],
            player => [Mood.neutral, "All right, I'll give it another shot."],
        ]);
    }
};

/** They bend over the grave, and it is done a tick later. */
const bends = async (player: Player): Promise<boolean> => {
    player.playAnimation(BENDS);
    player.playSound('rs:sound/bones_down');
    try {
        await player.delayManager.applyDelay(1);
        return true;
    } catch {
        return false;
    }
};

const takesCoffin: objectInteractionActionHandler = async ({ player, object }) => {
    const graveyard = graveyardOf(player);
    const grave = placeIn(GRAVES, object);
    const dead = graveyard?.graves[grave];
    if (!graveyard || dead === null || dead === undefined) {
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough inventory space to hold that item.");
        return;
    }
    if (await bends(player)) {
        graveyard.graves[grave] = null;
        player.giveItem(gameId(DEAD[dead].coffin));
        player.sendMessage('You take the coffin from the grave.');
        void player.instance.replaceGameObject(objectNumber(EMPTY_GRAVES[grave])!, object);
    }
};

const putsCoffin: itemOnObjectActionHandler = async ({ player, object, item }) => {
    const graveyard = graveyardOf(player);
    const grave = placeIn(EMPTY_GRAVES, object);
    const dead = COFFINS.findIndex(coffin => gameId(coffin) === item.itemId);
    if (!graveyard || graveyard.graves[grave] !== null || dead === -1) {
        return;
    }
    if ((await bends(player)) && player.removeFirstItem(item.itemId) !== -1) {
        graveyard.graves[grave] = dead;
        player.sendMessage('You put the coffin into the grave.');
        const full: LandscapeObject = { ...object, objectId: objectNumber(GRAVES[grave])! };
        void player.instance.replaceGameObject(full, object);
    }
};

const readsStone: objectInteractionActionHandler = ({ player, object }) => {
    const graveyard = graveyardOf(player);
    if (!graveyard) {
        return;
    }
    const { sign } = DEAD[graveyard.stones[placeIn(STONES, object)]];
    player.sendMessage('You examine the gravestone. It shows...');
    player.interfaceState.openWidget(STONE_WINDOW, { slot: 'screen' });
    player.outgoingPackets.setItemOnWidget(STONE_WINDOW, STONE_SIGN, gameId(sign), SIGN_ZOOM);
    tumbles(player, STONE_WINDOW, [STONE_SIGN]);
};

// Neither into the mausoleum nor into coins: he needs them all
setKeepRule(KEY, (player, itemId) => {
    const isCoffin = COFFINS.some(coffin => gameId(coffin) === itemId);
    if (isCoffin && player.interfaceState.findWidget(widgets.bank.depositBoxWidget.widgetId)) {
        player.sendMessage('A magical force prevents you from banking this item!');
    }
    return isCoffin;
});

/** What lies in a coffin, in any order: its owner's three things, the skull, and bones. */
export const contentsOf = (dead: number): string[] =>
    [SKULL, ...DEAD[dead].things, ...Array.from({ length: COFFIN_HOLDS - 1 - DEAD[dead].things.length }, () => BONES)]
        .map(thing => ({ thing, order: random() }))
        .sort((a, b) => a.order - b.order)
        .map(({ thing }) => thing);

const checksCoffin = ({ player, itemId }: { player: Player; itemId: number }): void => {
    const dead = COFFINS.findIndex(coffin => gameId(coffin) === itemId);
    player.interfaceState.openWidget(COFFIN_WINDOW, { slot: 'screen' });
    player.playSound('rs:sound/coffin_open');
    contentsOf(dead).forEach((thing, place) =>
        player.outgoingPackets.setItemOnWidget(COFFIN_WINDOW, FIRST_HELD + place, gameId(thing), HELD_ZOOM),
    );
};

export default {
    pluginId: 'rs:random_event_gravedigger',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: LEO,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talksToLeo,
        },
        { type: 'object_interaction', objectIds: GRAVES, options: 'take-coffin', walkTo: true, handler: takesCoffin },
        {
            type: 'item_on_object',
            objectIds: EMPTY_GRAVES,
            itemIds: COFFINS,
            walkTo: true,
            handler: putsCoffin,
        },
        { type: 'object_interaction', objectIds: STONES, options: 'read', walkTo: true, handler: readsStone },
        { type: 'object_interaction', objectIds: 'rs:object/12731', options: 'deposit', walkTo: true, handler: openDepositBoxInterface },
        { type: 'item_interaction', itemIds: COFFINS, options: 'check', handler: checksCoffin },
    ],
} satisfies ContentPlugin;
