import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnItemAction, ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction, ItemOnObjectActionHook } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { PluginHook } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { showStage } from '@plugins/objects/staged-object';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { climb } from '@plugins/skills/agility/obstacles';
import { PEER, ofTheHouse } from './peer';
import { isFremennik, isUnderWay, stateOf, trialOf, update, wins } from './stages';
import { bothAs } from './trades';

/**
 * Peer the Seer's house, a puzzle to be walked through from one door to the other: viking_peer.rs2, held against OSRS's transcript. Two disks
 * into the mural for the lid of a vase, four fifths of a bucket on the scales for the vase, and water frozen in it with the lid on bursts it,
 * for the key inside.
 */
const HEARS = 7;
const LEAF = 4249;
const nothing = 'You find nothing of interest.';

const BUCKETS = [
    'rs:empty_bucket',
    'rs:1_5ths_full_bucket',
    'rs:2_5ths_full_bucket',
    'rs:3_5ths_full_bucket',
    'rs:4_5ths_full_bucket',
    'rs:full_bucket',
];
const JUGS = ['rs:empty_jug', 'rs:1_3rds_full_jug', 'rs:2_3rds_full_jug', 'rs:full_jug'];
const FROZEN_BUCKET = 'rs:frozen_bucket';
const FROZEN_JUG = 'rs:frozen_jug';
const VASE = 'rs:vase:3734';
const VASE_OF_WATER = 'rs:vase_of_water';
const FROZEN_VASE = 'rs:frozen_vase';
const LID = 'rs:vase_lid';
const SEALED = 'rs:sealed_vase';
const SEALED_FROZEN = 'rs:sealed_vase:3739';
const SEALED_WITH_WATER = 'rs:sealed_vase:3740';
const FROZEN_KEY = 'rs:frozen_key';
const KEY = 'rs:seer_s_key';
const HERRING = 'rs:red_herring';
const GOOP = 'rs:sticky_red_goop';
const WOODEN_DISK = 'rs:wooden_disk';
const RED_DISK = 'rs:red_disk:3743';
const MAGNET = 'rs:magnet:3718';
const THREAD = 'rs:blue_thread';
const PICK = 'rs:small_pick';
const SHIP = 'rs:toy_ship';

/** Whatever belongs to the house stays in it. */
const OF_THE_HOUSE = [
    ...BUCKETS,
    ...JUGS,
    FROZEN_BUCKET,
    FROZEN_JUG,
    VASE,
    VASE_OF_WATER,
    FROZEN_VASE,
    LID,
    SEALED,
    SEALED_FROZEN,
    SEALED_WITH_WATER,
    FROZEN_KEY,
    KEY,
    HERRING,
    GOOP,
    WOODEN_DISK,
    RED_DISK,
    MAGNET,
    THREAD,
    PICK,
    SHIP,
];
const leavesAllBehind = (player: Player): void => {
    for (const key of OF_THE_HOUSE) {
        for (let slot = player.inventory.findIndex(key); slot !== -1; slot = player.inventory.findIndex(key)) {
            player.inventory.remove(slot);
        }
    }
};

const isOne = (item: { itemId: number }, key: string): boolean => item.itemId === gameId(key);
const gives = (player: Player, key: string): void => giveOrDrop(player, { itemId: gameId(key), amount: 1 });
const box = (player: Player, line: string): Promise<boolean> => dialogue([player], [text => line]);
const disksIn = (player: Player): number => stateOf(player).house?.disks ?? 0;
const changes = (player: Player, change: { isSolved?: true; disks?: number; hasOpenedChest?: true }): void =>
    update(player, { house: { ...stateOf(player).house, ...change } });

const peerSays = async (player: Player, tree: DialogueTree): Promise<void> => {
    const peer = npcNear(player, PEER, HEARS);
    if (peer) {
        await dialogue([player, ...bothAs(peer, 'peer')], tree);
    }
};

/** Each answer after its riddle, which no box says: the word its letters make. */
export const RIDDLES: [answer: string, letters: string, whole: string][] = [
    [
        'MIND',
        'My first is in mage, but not in wizard.\nMy second in goblin, and also in lizard.\nMy third in night, but not in the day.\nMy last is in fields, but not in the hay.',
        'My whole is the most powerful\ntool you will possess.\n\nWhat am I?',
    ],
    [
        'TREE',
        'My first is in tar, but not in a swamp.\nMy second in fire, but not in a camp.\nMy third is in eagle, but never in air.\nMy last is in hate, but also in care.',
        'My whole wears more rings the older I get.\nWhat am I?',
    ],
    [
        'LIFE',
        "My first is in the well, but not at sea.\nMy second in 'I', but not in 'me'.\nMy third in flies, but insects not found.\nMy last is in earth, but not in the ground.",
        'My whole when stolen from you causes you death.\nWhat am I?',
    ],
    [
        'FIRE',
        'My first is in fish, but not in the sea.\nMy second in birds, but not in a tree.\nMy third is in doors, but not in a hall.\nMy last is everything, but nothing at all.',
        'My whole cannot die as long as it has food.\nWhat am I?',
    ],
    [
        'TIME',
        'My first is in water, and also in tea.\nMy second is in fish, but not in the sea.\nMy third is in mountains, but not underground.\nMy last is in strike, but not like in pound.',
        'My whole crushes mountains, drains rivers, and destroys civilisations.\nAll that live fear my passing.\nWhat am I?',
    ],
    [
        'WIND',
        'My first is in wizard, but not in a mage.\nMy second in jail, but not in a cage.\nMy third is in anger, but not in a rage.\nMy last in a drawing, but not on a page.',
        'My whole helps to make bread, let birds fly and boats sail.\nWhat am I?',
    ],
];
const riddleOf = (player: Player): (typeof RIDDLES)[number] => RIDDLES[stateOf(player).riddle ?? 0];

/** The window of the lock: four letters, a button to either side of each, and Enter. */
const LOCK = { widgetId: 298, letters: [43, 44, 45, 46], back: [47, 49, 51, 53], forth: [48, 50, 52, 54], enter: 57 } as const;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** AAAA whenever it is opened. */
const turnedTo = new WeakMap<Player, number[]>();
const showLetter = (player: Player, place: number, letter: number): void =>
    player.modifyWidget(LOCK.widgetId, { childId: LOCK.letters[place], text: ALPHABET[letter] });

const opensLock = (player: Player): void => {
    const letters = LOCK.letters.map(() => 0);
    turnedTo.set(player, letters);
    letters.forEach((letter, place) => showLetter(player, place, letter));
    player.interfaceState.openWidget(LOCK.widgetId, { slot: 'screen', multi: false });
};

const pressesLock = ({ player, buttonId }: ButtonAction): void => {
    const letters = turnedTo.get(player);
    if (!letters) {
        return;
    }
    if (buttonId === LOCK.enter) {
        player.interfaceState.closeAllSlots();
        if (letters.map(letter => ALPHABET[letter]).join('') === riddleOf(player)[0]) {
            changes(player, { isSolved: true });
            player.sendMessage('You have solved the riddle!');
        } else {
            player.sendMessage('You have failed to solve the riddle.');
        }
        return;
    }
    const isForth = (LOCK.forth as readonly number[]).includes(buttonId);
    const place = (isForth ? LOCK.forth : LOCK.back).findIndex(button => button === buttonId);
    letters[place] = (letters[place] + (isForth ? 1 : ALPHABET.length - 1)) % ALPHABET.length;
    showLetter(player, place, letters[place]);
};

const meetsLock = async (player: Player): Promise<void> => {
    let chosen: 'read' | 'solve' | undefined;
    await dialogue(
        [player],
        [
            text =>
                `There is a combination lock on this door. Above the lock you can see that there is a metal plaque with a riddle on it.`,
            options =>
                titled('What would you like to do?', [
                    `Read the riddle`,
                    [execute(() => (chosen = 'read'))],
                    `Solve the riddle`,
                    [execute(() => (chosen = 'solve'))],
                    `Forget it`,
                    [execute(() => player.sendMessage('You leave the riddle for later.'))],
                ]),
        ],
    );
    if (chosen === 'read') {
        const [, letters, whole] = riddleOf(player);
        if (!(await dialogue([player], [text => letters, text => whole]))) {
            return;
        }
    }
    if (chosen) {
        opensLock(player);
    }
};

const throughFirstDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (!onDoorAxis(player, object)) {
        if (await box(player, 'If you leave by this door you will fail this trial.\nPress continue to go through the door anyway.')) {
            leavesAllBehind(player);
            await walkThroughDoor(player, object, LEAF, false);
        }
        return;
    }
    const state = trialOf(player, 'peer');
    if (isFremennik(player) || state === 'won') {
        const now = isFremennik(player) ? 'I am a member of the Fremennik.' : "I have the Seer's vote.";
        await dialogue(
            [player],
            [player => [Mood.neutral, `I don't really fancy going through that annoying puzzle room again now that ${now}`]],
        );
    } else if (!isUnderWay(player) || !state) {
        await peerSays(player, [
            peer => [Mood.angry, `Hey! Outerlander! That is my house! Who do you think you are to just barge into my home without asking?`],
            player => [Mood.neutral, `Um... My name is ${player.displayName}.`],
            peer => [Mood.angry, `It was a rhetorical question, outerlander. Now get lost. I do not appreciate intruders in my home.`],
        ]);
    } else if (!stateOf(player).house?.isSolved) {
        await meetsLock(player);
    } else if ([...player.inventory.items, ...player.equipment.items].some(item => item)) {
        await peerSays(player, ofTheHouse());
    } else {
        await walkThroughDoor(player, object, LEAF, true);
    }
};

const throughLastDoor = async ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    if (onDoorAxis(player, object) || !player.inventory.has(KEY)) {
        player.sendMessage('This door is locked tightly shut.');
        return;
    }
    leavesAllBehind(player);
    player.sendMessage('You unlock the door with your key.');
    await walkThroughDoor(player, object, LEAF, false);
    wins(player, 'peer');
    if (await waitsThere(player, 0)) {
        await peerSays(player, [
            peer => [Mood.shock, `Incredible! To have solved my puzzle so quickly! I have no choice but to vote in your favour!`],
        ]);
    }
};

const UPSTAIRS = 2;
const climbsLadder: objectInteractionActionHandler = async ({ player }) =>
    climb(player, 0, new Position(player.position.x, player.position.y, UPSTAIRS));
const downTrapdoor: objectInteractionActionHandler = async ({ player }) => {
    if (await waitsThere(player, 0)) {
        player.teleport(new Position(player.position.x, player.position.y, 0));
    }
};

const TRAPDOOR = { open: 'rs:object/4173', shut: 'rs:object/4174' } as const;
const CHEST = { open: 'rs:object/4168', shut: 'rs:object/4167' } as const;
const CUPBOARD = { open: 'rs:object/4178', shut: 'rs:object/4177' } as const;
const numberOf = (object: string): number => Number(object.slice('rs:object/'.length));

const movesTrapdoor =
    (to: keyof typeof TRAPDOOR): objectInteractionActionHandler =>
    ({ player, object }) => {
        player.sendMessage(to === 'open' ? 'The trapdoor opens...' : 'The trapdoor closes...');
        player.playSound('rs:sound/door_open');
        void showStage(player.instance, object, numberOf(TRAPDOOR[to]), standsFor(500));
    };

const moves =
    (to: string, animation: number, sound: string): objectInteractionActionHandler =>
    ({ player, object }) =>
        afterTheGesture(player, { animation, sound }, () => void showStage(player.instance, object, numberOf(to), standsFor(300)));

interface Hidden {
    where: string;
    what: string;
    found: string;
    /** Whether there is no more need of it. */
    isDone?: (player: Player) => boolean;
}
const searches =
    ({ where, what, found, isDone }: Hidden): objectInteractionActionHandler =>
    async ({ player }) => {
        player.sendMessage(`You search the ${where}...`);
        if (!(await waitsThere(player, 3))) {
            return;
        }
        if (player.inventory.has(what) || isDone?.(player)) {
            player.sendMessage(nothing);
            return;
        }
        gives(player, what);
        player.sendMessage(found);
    };

interface Head {
    eye: 'left' | 'right';
    of: string;
    named: string;
    disk: string;
    gone: string;
    is: string;
    /** How many disks in the mural leave its hole empty for good. */
    until: number;
}
const studies =
    ({ eye, of, named, disk, gone, is, until }: Head): objectInteractionActionHandler =>
    async ({ player }) => {
        if (disksIn(player) >= until) {
            await box(player, `There is a hole in this ${of} head where a ${eye} eye should be.`);
            return;
        }
        if (!(await box(player, `You notice there is something unusual about the ${eye} eye of this ${named} head...`))) {
            return;
        }
        if (player.inventory.has(disk)) {
            player.sendMessage(gone);
            return;
        }
        gives(player, disk);
        await box(player, `It is not an eye at all, but some kind of ${is}. You take it from the head.`);
    };

/** The mural's window: its middle, and the eight disks round it, the last two of which it lacks at first. */
const MURAL = { widgetId: 376, middle: 1, disks: [9, 10, 11, 12, 13, 14, 15, 16] } as const;
const DISK_THERE = { item: 'rs:red_disk', size: 116 } as const;
const DISK_MISSING = { item: 'rs:red_disk:3716', size: 116 } as const;
const MIDDLE_MISSING = { item: 'rs:unnamed_3717', size: 10 } as const;
const MISSING_AT_FIRST = 2;

const studiesMural: objectInteractionActionHandler = ({ player }) => {
    const disks = disksIn(player);
    if (disks === MISSING_AT_FIRST && !player.inventory.has(LID)) {
        if (!player.inventory.hasSpace()) {
            player.sendMessage("There's a vase lid here, but you don't have room to take it.");
            return;
        }
        player.sendMessage('You take the vase lid back out of the mural.');
        gives(player, LID);
    }
    player.sendMessage('You study the mural... it appears to be missing something...');
    const shows = (child: number, { item, size }: { item: string; size: number }): void =>
        player.outgoingPackets.setItemOnWidget(MURAL.widgetId, child, gameId(item), size);
    if (disks === MISSING_AT_FIRST) {
        shows(MURAL.middle, MIDDLE_MISSING);
    }
    MURAL.disks.forEach((child, place) => shows(child, place < MURAL.disks.length - MISSING_AT_FIRST + disks ? DISK_THERE : DISK_MISSING));
    player.interfaceState.openWidget(MURAL.widgetId, { slot: 'screen', multi: false });
};

const diskIntoMural = ({ player, item }: ItemOnObjectAction): void => {
    if (isOne(item, WOODEN_DISK)) {
        // UNVERIFIED (FT-15): Old School's; a film of 2006 would settle it
        player.sendMessage('You put the wooden disk into the empty hole in the mural.');
        player.sendMessage('It is slightly too small, and falls back out.');
        return;
    }
    player.sendMessage('You put the red disk into the empty hole on the mural.');
    player.sendMessage('It is a perfect fit!');
    player.inventory.removeFirst(RED_DISK);
    const disks = Math.min(disksIn(player) + 1, MISSING_AT_FIRST);
    changes(player, { disks });
    if (disks === MISSING_AT_FIRST) {
        player.sendMessage('The center of the mural falls out!');
        gives(player, LID);
    }
};

/** What an item becomes at the tap, the drain, the icy table and the range, with what is said of it. */
interface Becomes {
    of: string[];
    into?: string;
    says: string[];
}
const water = (vessels: string[]): string[] => vessels.slice(1);
const notFull = (vessels: string[]): string[] => vessels.slice(0, -1);

const AT_THE_TAP: Becomes[] = [
    { of: notFull(JUGS), into: 'rs:full_jug', says: ['You fill the jug from the tap.'] },
    { of: notFull(BUCKETS), into: 'rs:full_bucket', says: ['You fill the bucket from the tap.'] },
    { of: [VASE], into: VASE_OF_WATER, says: ['You fill the strange looking vase with water.'] },
    { of: ['rs:full_bucket'], says: ['Your bucket is already full of water.'] },
    { of: ['rs:full_jug'], says: ['Your jug is already full of water.'] },
    // UNVERIFIED (FT-15): the line is Old School's alone; a film of 2006 would settle it
    { of: [MAGNET], says: ['You use the magnet on the tap. It gets a bit wet.'] },
];
const DOWN_THE_DRAIN: Becomes[] = [
    { of: water(JUGS), into: 'rs:empty_jug', says: ['You empty the jug down the drain.'] },
    { of: water(BUCKETS), into: 'rs:empty_bucket', says: ['You empty the bucket down the drain.'] },
    { of: [VASE_OF_WATER], into: VASE, says: ['You empty the strange looking vase of water.'] },
    { of: ['rs:empty_bucket'], says: ['Your bucket is already empty.'] },
    { of: ['rs:empty_jug'], says: ['Your jug is already empty.'] },
    { of: [VASE], says: ['The vase is already empty.'] },
    { of: [MAGNET], says: ["You use the magnet on the drain. It doesn't do anything."] },
    { of: [SHIP], says: ["It won't fit through the grating."] },
];
const ON_THE_TABLE: Becomes[] = [
    { of: [MAGNET], says: ['You use the magnet on the table. It gets slightly colder.'] },
    { of: ['rs:empty_bucket'], says: ['Your empty bucket gets very cold on the icy table.'] },
    { of: ['rs:empty_jug'], says: ['Your empty jug gets very cold on the icy table.'] },
    // UNVERIFIED (FT-15): the line is Old School's alone; a film of 2006 would settle it
    { of: [VASE], says: ['Your empty vase gets very cold on the icy table.'] },
    { of: water(BUCKETS), into: FROZEN_BUCKET, says: ['The icy table immediately freezes the water in your bucket.'] },
    { of: water(JUGS), into: FROZEN_JUG, says: ['The icy table immediately freezes the water in your jug.'] },
    { of: [VASE_OF_WATER], into: FROZEN_VASE, says: ['The icy table immediately freezes the water in your vase.'] },
    {
        of: [SEALED_WITH_WATER],
        into: FROZEN_KEY,
        says: ['The water expands as it freezes, and shatters the vase.', 'You are left with a key encased in ice.'],
    },
    { of: [FROZEN_BUCKET, FROZEN_JUG, FROZEN_VASE, SEALED_FROZEN], says: ["It's not gonna get any colder!"] },
];
const ON_THE_RANGE: Becomes[] = [
    { of: [SHIP], into: 'rs:ashes', says: ['You put the toy ship on the range. It burns.'] },
    { of: [THREAD], into: 'rs:ashes', says: ['You put the thread on the range. It burns.'] },
    { of: [MAGNET], says: ['You use the magnet on the range. It gets slightly warmer.'] },
    { of: [FROZEN_BUCKET], into: 'rs:empty_bucket', says: ['You place the frozen bucket on the range. The ice turns to steam.'] },
    { of: [FROZEN_JUG], into: 'rs:empty_jug', says: ['You place the frozen jug on the range. The ice turns to steam.'] },
    { of: [FROZEN_VASE], into: VASE, says: ['You place the frozen vase on the range. The ice turns to steam.'] },
    { of: [FROZEN_KEY], into: KEY, says: ['The heat of the range melts the ice around the key.'] },
];

const usedOn = (
    objectIds: string,
    all: Becomes[],
    alongside?: (action: ItemOnObjectAction) => void,
): (ItemOnObjectActionHook & { type: 'item_on_object' })[] =>
    all.map(({ of, into, says }) => ({
        type: 'item_on_object',
        objectIds,
        itemIds: of,
        walkTo: true,
        handler: action => {
            const { player, item } = action;
            alongside?.(action);
            if (into) {
                const slot = player.inventory.findIndex(item.itemId);
                if (slot === -1) {
                    return;
                }
                player.inventory.set(slot, { itemId: gameId(into), amount: 1 });
            }
            for (const line of says) {
                player.sendMessage(line);
            }
        },
    }));

const POURS = 1077;
const poursOut = ({ player, item }: ItemOnObjectAction): void => {
    if ([...water(JUGS), ...water(BUCKETS)].some(key => isOne(item, key))) {
        player.playAnimation(POURS);
        player.playSound('rs:sound/holy_water_pour');
    }
};

const cooksHerring = async ({ player }: ItemOnObjectAction): Promise<void> => {
    player.inventory.removeFirst(HERRING);
    gives(player, 'rs:herring');
    gives(player, GOOP);
    await box(player, 'As you cook the herring on the stove, the colouring on it peels off separately as a red sticky goop...');
};

/** Four fifths of the bucket hold its lid's weight. */
const WEIGHS_RIGHT = 4;
const LIFTS_LID = 536;
const takesVase = (player: Player): void => {
    player.sendMessage('You take a strange looking vase out of the chest.');
    gives(player, VASE);
};
const opensLockedChest: objectInteractionActionHandler = async ({ player }) => {
    if (!stateOf(player).house?.hasOpenedChest) {
        await box(
            player,
            'This chest is securely locked shut. There is some kind of balance attached to the lock, and a number four is painted just above it.',
        );
    } else if (player.inventory.has(VASE)) {
        player.sendMessage('There is nothing left inside the chest.');
    } else {
        takesVase(player);
    }
};
const ontoTheScale = ({ player, item }: ItemOnObjectAction): void => {
    const fifths = BUCKETS.findIndex(key => isOne(item, key));
    player.sendMessage(`You place the ${fifths === -1 ? 'jug' : 'bucket'} on the scale.`);
    player.playAnimation(LIFTS_LID);
    if (fifths !== WEIGHS_RIGHT) {
        player.sendMessage(`It is too ${fifths > WEIGHS_RIGHT ? 'heavy' : 'light'} to balance it properly.`);
        return;
    }
    player.sendMessage('It is a perfect counterweight and balances precisely.');
    takesVase(player);
    changes(player, { hasOpenedChest: true });
};
const ON_THE_CHEST: Becomes[] = [
    {
        of: [PICK],
        says: [
            'You might be able to break the chest open using this pick...',
            '...if you stood here tapping at it for twenty years or so.',
        ],
    },
    { of: [MAGNET], says: ['You use the magnet on the chest. The scales wobble a bit.'] },
];

/** From the one vessel into the other, as much as it takes. */
export const pours = (from: number, into: number, holds: number): { from: number; into: number } => {
    const poured = Math.min(from, holds - into);
    return { from: from - poured, into: into + poured };
};
const VESSELS = { bucket: BUCKETS, jug: JUGS } as const;
type Vessel = keyof typeof VESSELS;
const isVessel = (item: { itemId: number }, vessel: Vessel): boolean => VESSELS[vessel].some(key => isOne(item, key));

const poursOver = ({ player, usedItem, usedSlot, usedWithItem, usedWithSlot }: ItemOnItemAction): void => {
    const one: Vessel = isVessel(usedItem, 'jug') ? 'jug' : 'bucket';
    const other: Vessel = one === 'jug' ? 'bucket' : 'jug';
    const has = VESSELS[one].findIndex(key => isOne(usedItem, key));
    const holds = VESSELS[other].length - 1;
    const held = VESSELS[other].findIndex(key => isOne(usedWithItem, key));
    if (has === 0) {
        player.sendMessage(`The ${one} is empty.`);
        return;
    }
    if (held === holds) {
        player.sendMessage(`You cannot put any more water into the ${other}.`);
        return;
    }
    const after = pours(has, held, holds);
    player.inventory.set(usedSlot, { itemId: gameId(VESSELS[one][after.from]), amount: 1 });
    player.inventory.set(usedWithSlot, { itemId: gameId(VESSELS[other][after.into]), amount: 1 });
    player.sendMessage(after.into === holds ? `You fill the ${other} to the brim.` : `You empty the ${one} into the ${other}.`);
};

/** One item used on another, whichever was picked up first: what becomes of the two, and what is said. */
interface Joined {
    these: string[];
    with: string[];
    /** What the first and the second become; without it, both stay as they are. */
    into?: string[];
    says: string[];
}
const VASES = [VASE, VASE_OF_WATER, FROZEN_VASE];
const JOINED: Joined[] = [
    {
        these: [MAGNET],
        with: VASES,
        says: [
            'You use the magnet on the vase. The metallic object inside moves.',
            'The neck of the vase is too thin for the object to come out of the vase.',
        ],
    },
    { these: [PICK], with: VASES, says: ["This pick wouldn't be strong enough to break the vase open."] },
    { these: [SHIP], with: VASES, says: ["It won't fit in there!"] },
    { these: BUCKETS.slice(3), with: [VASE], into: ['rs:empty_bucket', VASE_OF_WATER], says: ['You fill the vase with water.'] },
    { these: ['rs:full_jug'], with: [VASE], into: ['rs:empty_jug', VASE_OF_WATER], says: ['You fill the vase with water.'] },
    // A jug, of the bucket too
    {
        these: [...JUGS.slice(1, 3), ...BUCKETS.slice(1, 3)],
        with: [VASE],
        says: ["There isn't enough water in the jug to fill the vase."],
    },
    { these: [LID], with: [VASE], into: [SEALED], says: ['You screw the lid on tightly.'] },
    { these: [LID], with: [VASE_OF_WATER], into: [SEALED_WITH_WATER], says: ['You screw the lid on tightly.'] },
    { these: [LID], with: [FROZEN_VASE], says: ['The ice prevents you screwing on the lid.'] },
    { these: [MAGNET], with: [LID], says: ["You use the magnet on the vase lid. It doesn't seem to be magnetic."] },
    { these: [GOOP], with: [WOODEN_DISK], into: [RED_DISK], says: ['You coat the wooden coin with the sticky red goop.'] },
];
const joins =
    ({ into, says }: Joined) =>
    ({ player, usedSlot, usedWithSlot }: ItemOnItemAction): void => {
        if (into) {
            player.inventory.remove(usedSlot);
            player.inventory.remove(usedWithSlot);
            for (const key of into) {
                gives(player, key);
            }
        }
        for (const line of says) {
            player.sendMessage(line);
        }
    };
const pairs = (these: string[], those: string[]): ItemOnItemActionHook['items'] =>
    these.flatMap(item1 => those.map(item2 => ({ item1, item2 })));

const SHAKEN: Record<string, string> = {
    [VASE]: 'You shake the strangely shaped Vase. From the sound of it there is something metallic inside, but the neck of the vase is too narrow for it to come out.',
    [VASE_OF_WATER]:
        'You shake the strangely shaped Vase. The water inside it sloshes around a little. Some spills out of the neck of the vase.',
    [FROZEN_VASE]: 'You shake the strangely shaped Vase. Whatever is at the bottom of it is packed with ice and does not rattle.',
};
const UNSEALED: Record<string, string> = { [SEALED]: VASE, [SEALED_WITH_WATER]: VASE_OF_WATER, [SEALED_FROZEN]: FROZEN_VASE };
const unscrewsLid = ({ player, itemId, itemSlot }: ItemInteractionAction): void => {
    const sealed = Object.keys(UNSEALED).find(key => gameId(key) === itemId);
    if (sealed) {
        player.sendMessage('You unscrew the lid of the vase.');
        player.inventory.remove(itemSlot);
        gives(player, UNSEALED[sealed]);
        gives(player, LID);
    }
};

const clicked = (objectIds: string, options: string, handler: objectInteractionActionHandler, waits = false) =>
    ({ type: 'object_interaction', objectIds, options, walkTo: true, scriptArriveDelay: waits, handler }) as const;
const inThePack = { type: 'item_interaction', widgets: widgets.inventory } as const;

const FIRST_DOOR = 'rs:object/4165';
const LAST_DOOR = 'rs:object/4166';
const LADDERS = ['rs:object/4163', 'rs:object/4164'];
const TABLE = 'rs:object/4169';
const LOCKED_CHEST = 'rs:object/4170';
const BOOKCASE = 'rs:object/4171';
const RANGE = 'rs:object/4172';
const DRAIN = 'rs:object/4175';
const TAP = 'rs:object/4176';
const MURAL_ON_THE_WALL = 'rs:object/4179';

const HIDING_PLACES: Record<string, Hidden> = {
    [BOOKCASE]: {
        where: 'bookcase',
        what: HERRING,
        found: 'Hidden behind some old books, you find a red herring.',
        isDone: player => disksIn(player) === MISSING_AT_FIRST,
    },
    'rs:object/4185': { where: 'boxes', what: PICK, found: 'You find a small pick hidden inside.' },
    'rs:object/4186': { where: 'boxes', what: SHIP, found: 'You find a toy ship hidden inside.' },
    'rs:object/4183': { where: 'boxes', what: MAGNET, found: 'You find a magnet hidden inside.' },
    'rs:object/4184': { where: 'boxes', what: THREAD, found: 'You find some thread hidden inside.' },
    [CHEST.open]: { where: 'chest', what: 'rs:empty_jug', found: 'You find a jug with a number three painted on it.' },
    [CUPBOARD.open]: { where: 'cupboard', what: 'rs:empty_bucket', found: 'You find a bucket with a number five painted on it.' },
};

export const HOUSE = [
    clicked(FIRST_DOOR, 'open', throughFirstDoor),
    clicked(LAST_DOOR, 'open', throughLastDoor),
    { type: 'item_on_object', objectIds: LAST_DOOR, itemIds: KEY, walkTo: true, handler: throughLastDoor },
    { type: 'button', widgetId: LOCK.widgetId, buttonIds: [...LOCK.back, ...LOCK.forth, LOCK.enter], handler: pressesLock },
    ...LADDERS.map(ladder => clicked(ladder, 'climb-up', climbsLadder, true)),
    clicked(TRAPDOOR.open, 'climb-down', downTrapdoor),
    clicked(TRAPDOOR.open, 'close', movesTrapdoor('shut')),
    clicked(TRAPDOOR.shut, 'open', movesTrapdoor('open')),
    clicked(CHEST.shut, 'open', moves(CHEST.open, LIFTS_LID, 'rs:sound/chest_open'), true),
    clicked(CHEST.open, 'close', moves(CHEST.shut, 535, 'rs:sound/chest_close'), true),
    clicked(CUPBOARD.shut, 'open', moves(CUPBOARD.open, 542, 'rs:sound/cupboard_open'), true),
    clicked(CUPBOARD.open, 'shut', moves(CUPBOARD.shut, 541, 'rs:sound/cupboard_close'), true),
    ...Object.entries(HIDING_PLACES).map(([place, hidden]) => clicked(place, 'search', searches(hidden))),
    clicked(
        'rs:object/4181',
        'study',
        studies({
            eye: 'left',
            of: 'unicorn',
            named: 'unicorn',
            disk: RED_DISK,
            // UNVERIFIED (FT-15): Old School's; RuneScape's transcript has "because you removed it already!", Lost City 289 the other head's
            // words for both. A film of 2006 would settle it
            gone: "It's unusual because you've removed it already!",
            is: 'red coloured disk',
            until: 1,
        }),
    ),
    clicked(
        'rs:object/4182',
        'study',
        studies({
            eye: 'right',
            of: 'bull',
            named: "bulls'",
            disk: WOODEN_DISK,
            gone: "It's unusual because you've already taken it!",
            is: 'disk made of wood',
            until: 2,
        }),
    ),
    clicked(MURAL_ON_THE_WALL, 'study', studiesMural),
    {
        type: 'item_on_object',
        objectIds: MURAL_ON_THE_WALL,
        itemIds: [RED_DISK, WOODEN_DISK],
        walkTo: true,
        scriptArriveDelay: true,
        handler: diskIntoMural,
    },
    ...usedOn(TAP, AT_THE_TAP),
    ...usedOn(DRAIN, DOWN_THE_DRAIN, poursOut),
    ...usedOn(TABLE, ON_THE_TABLE),
    ...usedOn(RANGE, ON_THE_RANGE),
    { type: 'item_on_object', objectIds: RANGE, itemIds: HERRING, walkTo: true, handler: cooksHerring },
    clicked(LOCKED_CHEST, 'open', opensLockedChest),
    { type: 'item_on_object', objectIds: LOCKED_CHEST, itemIds: [...BUCKETS, ...JUGS], walkTo: true, handler: ontoTheScale },
    ...usedOn(LOCKED_CHEST, ON_THE_CHEST),
    { type: 'item_on_item', items: pairs(BUCKETS, JUGS), handler: poursOver },
    ...JOINED.map(joined => ({ type: 'item_on_item', items: pairs(joined.these, joined.with), handler: joins(joined) }) as const),
    ...Object.entries(SHAKEN).map(
        ([itemIds, says]) =>
            ({
                ...inThePack,
                itemIds,
                options: 'shake',
                handler: ({ player }: ItemInteractionAction) => void box(player, says),
            }) as const,
    ),
    { ...inThePack, itemIds: Object.keys(UNSEALED), options: 'remove-lid', handler: unscrewsLid },
] satisfies PluginHook[];
