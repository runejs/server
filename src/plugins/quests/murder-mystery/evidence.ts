import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { SpawnedItemInteractionAction } from '@engine/action/pipe/spawned-item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { ItemContainer } from '@engine/world/items/item-container';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import {
    SUSPECTS,
    type Suspect,
    THREAD,
    findsThread,
    hasFoundThread,
    isDone,
    isMurderer,
    isUnderWay,
    matchesPrints,
    murdererOf,
    owns,
} from './case';

/** What is found in the mansion, and how a finger print is taken: quest_murder.rs2 and the lines its things carry. UNVERIFIED (MT-89). */
export const DAGGER = 'rs:criminal_s_dagger';
export const PUNGENT_POT = 'rs:pungent_pot';
const FLYPAPER = 'rs:flypaper';
const UNKNOWN_PRINT = 'rs:unknown_print';
const KILLERS_PRINT = 'rs:killer_s_print';
const FLOUR = 'rs:pot_of_flour';
const EMPTY_POT = 'rs:pot';

/** A shiny thing: what it is with flour on it, and whose print it bears. */
interface Shiny {
    clean: string;
    floured: string;
    print: string;
    /** As it is flour is sprinkled on it, and as the flypaper is laid on the flour. */
    lines: { sprinkled: string; coated: string; laid: string; taken: string };
}

/** A suspect's silver thing, in a barrel of their own. */
interface Silver extends Shiny {
    barrel: number;
    already: string;
    found: string;
}
/** The things coated with flour, which the game calls by the names of the clean ones: their ids tell them apart. */
const FLOURED_IDS = { necklace: 1797, cup: 1799, bottle: 1801, book: 1803, needle: 1805, pot: 1807 } as const;

const silver = (
    barrel: number,
    of: Suspect,
    thing: keyof typeof FLOURED_IDS,
    { called = thing, asFound = thing }: { called?: string; asFound?: string } = {},
): Silver => {
    const { name } = SUSPECTS[of];
    return {
        barrel,
        clean: `rs:silver_${thing}`,
        floured: `rs:silver_${thing}:${FLOURED_IDS[thing]}`,
        print: `rs:${of}_s_print`,
        already: `I already have ${name}'s ${called}.`,
        found: `There's something shiny hidden at the bottom.\nYou take ${name}'s ${asFound}.`,
        lines: {
            sprinkled: `You sprinkle the flour on ${name}'s ${thing}.`,
            // The game's own capitals, three of six
            coated: `The ${['book', 'needle', 'pot'].includes(thing) ? thing[0].toUpperCase() + thing.slice(1) : thing} is now coated with a thin layer of flour.`,
            laid: `You use the flypaper on the flour covered ${thing}.`,
            taken: `You have a clean impression of ${name}'s finger prints.`,
        },
    };
};
export const SILVER: Record<Suspect, Silver> = {
    anna: silver(2656, 'anna', 'necklace', { called: 'Necklace', asFound: 'Silver Necklace' }),
    bob: silver(2657, 'bob', 'cup', { asFound: 'silver cup' }),
    carol: silver(2658, 'carol', 'bottle', { asFound: 'silver bottle' }),
    david: silver(2659, 'david', 'book', { asFound: 'silver book' }),
    elizabeth: silver(2660, 'elizabeth', 'needle', { asFound: 'silver needle' }),
    frank: silver(2661, 'frank', 'pot', { asFound: 'silver pot' }),
};
const SILVERS = Object.entries(SILVER) as [Suspect, Silver][];

const WEAPON: Shiny = {
    clean: DAGGER,
    floured: 'rs:criminal_s_dagger:1814',
    print: UNKNOWN_PRINT,
    lines: {
        // Lost City writes the name of the thing in its own code, "murderweapon"; both transcripts have two words
        sprinkled: 'You sprinkle a small amount of flour on the murder weapon.',
        coated: 'The murder weapon is now coated with a thin layer of flour.',
        laid: 'You use the flypaper on the floury dagger.',
        taken: `You have a clean impression of the murderer's finger prints.`,
    },
};
const SHINY: Shiny[] = [WEAPON, ...SILVERS.map(([, thing]) => thing)];

const box = (player: Player, line: string): Promise<boolean> => dialogue([player], [text => line]);
const shows = (player: Player, tree: DialogueTree): Promise<boolean> => dialogue([player], tree);

const NOT_WITHOUT_LEAVE = `I need the guards' permission to do that.`;
/** For who has been asked to help alone; anybody else is told so. */
export const ifAsked = (player: Player, line = NOT_WITHOUT_LEAVE): boolean => {
    if (isUnderWay(player)) {
        return true;
    }
    player.sendMessage(line);
    return false;
};

export const searchesBarrel = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const thing = SILVERS.find(([, { barrel }]) => barrel === object.objectId)?.[1];
    if (!thing || !ifAsked(player)) {
        return;
    }
    if (owns(player, thing.clean)) {
        player.sendMessage(thing.already);
        return;
    }
    // It comes as the box is read: whoever walks off has it still to find
    if ((await box(player, thing.found)) && !owns(player, thing.clean)) {
        giveOrDrop(player, { itemId: gameId(thing.clean), amount: 1 });
    }
};

// --- The study ---

/** Whoever takes one of the two takes one like it: it stays where it lies, for the next. */
const takesFromFloor =
    (itemKey: string, lines: { called: string; tooLate: string; taken: string }) =>
    async ({ player }: SpawnedItemInteractionAction): Promise<void> => {
        if (isDone(player)) {
            await box(player, lines.tooLate);
        } else if (player.inventory.has(itemKey)) {
            player.sendMessage(`I already have the ${lines.called}.`);
        } else if (player.bank.has(itemKey)) {
            player.sendMessage(`I already have the ${lines.called} in my bank.`);
        } else if (!player.giveItem(itemKey)) {
            player.sendMessage(`You don't have enough inventory space to hold that item.`);
        } else {
            await box(player, lines.taken);
        }
    };
export const takesDagger = takesFromFloor(DAGGER, {
    called: 'murder weapon',
    tooLate: 'I cannot take the flimsy dagger.\nThe Guards will need it as evidence.',
    taken: `This knife doesn't seem sturdy enough to have killed Lord Sinclair.`,
});
export const takesPot = takesFromFloor(PUNGENT_POT, {
    called: 'poisoned pot',
    tooLate: 'I cannot take the poisoned pot.\nThe Guards will need it for evidence.',
    taken: 'It seems like Lord Sinclair was drinking from this before he died.',
});

export const looksAtWindow = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!ifAsked(player, `You need the guards' permission to do that.`)) {
        return;
    }
    if (!(await box(player, 'Some thread seems to have been caught on a loose nail on the window.'))) {
        return;
    }
    const colour = SUSPECTS[murdererOf(player)].thread;
    if (owns(player, THREAD[colour])) {
        await box(player, 'You have already taken the thread.');
        return;
    }
    if (hasFoundThread(player)) {
        await box(player, `Lucky for you there's some thread left.\nYou should be less careless in future.`);
        if (owns(player, THREAD[colour])) {
            return;
        }
    } else {
        findsThread(player);
        player.sendMessage('You take the thread.');
    }
    giveOrDrop(player, { itemId: gameId(THREAD[colour]), amount: 1 });
};

/** Whether what lies there is not taken as other things are: the two of the study stay for the next, a dropped thread where it is. */
export const staysOnFloor = (itemId: number): boolean =>
    [DAGGER, PUNGENT_POT, ...Object.values(THREAD)].some(key => gameId(key) === itemId);

/** Threads that have been dropped: nobody picks one up. */
export const leavesThread = async ({ player, worldItem }: SpawnedItemInteractionAction): Promise<void> => {
    for (const [colour, key] of Object.entries(THREAD)) {
        if (gameId(key) === worldItem.itemId) {
            await box(player, `Some ${colour} thread. Not enough to be worth taking.`);
        }
    }
};

export const looksAtGate = async ({ player }: ObjectInteractionAction): Promise<void> => {
    // "guard's", here alone
    if (ifAsked(player, `I need the guard's permission to do that.`)) {
        await box(
            player,
            'As you approach the gate the Guard Dog starts barking loudly at you. There is no way an intruder could have committed the murder. It must have been someone the dog knew to get past it quietly.',
        );
    }
};

// --- Flour and flypaper ---

export const looksInSacks = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!ifAsked(player)) {
        return;
    }
    let takes = false;
    await shows(player, [
        text => `There's some flypaper in there.\nShould I take it?`,
        options => [
            'Yes, it might be useful.',
            [
                execute(() => {
                    takes = true;
                }),
            ],
            `No, I don't see any need for it.`,
            [],
        ],
    ]);
    if (takes) {
        giveOrDrop(player, { itemId: gameId(FLYPAPER), amount: 1 });
        await box(player, 'You take a piece of fly paper.\nThere is still plenty of fly paper left.');
    }
};

const fillsPot = (player: Player): void => {
    const slot = player.inventory.findIndex(EMPTY_POT);
    if (slot === -1) {
        player.sendMessage('A barrel full of finely sifted flour.');
        player.sendMessage('You need something to put the flour in.');
        return;
    }
    player.inventory.set(slot, { itemId: gameId(FLOUR), amount: 1 });
    player.sendMessage('You take some flour from the barrel.');
    player.sendMessage(`There's still plenty of flour left.`);
};
export const takesFlour = ({ player }: ObjectInteractionAction): void => {
    if (ifAsked(player)) {
        fillsPot(player);
    }
};
export const EVIDENCE_POTS = [PUNGENT_POT, SILVER.frank.clean];
export const potOnFlour = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId === gameId(EMPTY_POT)) {
        takesFlour({ player } as ObjectInteractionAction);
        return;
    }
    await box(player, `You probably shouldn't use evidence from a crime\nscene to keep flour in...`);
};

/** The slots of the two things one was used on the other in, whichever way round, if both still lie there. */
const slotsOf = (
    { player, usedItem, usedSlot, usedWithItem, usedWithSlot }: ItemOnItemAction,
    one: string,
): [one: number, other: number] | null => {
    const { items } = player.inventory;
    if (items[usedSlot]?.itemId !== usedItem.itemId || items[usedWithSlot]?.itemId !== usedWithItem.itemId) {
        return null;
    }
    return usedItem.itemId === gameId(one) ? [usedSlot, usedWithSlot] : [usedWithSlot, usedSlot];
};
/** One thing for another in each of two slots, in one step. */
const changes = ({ inventory }: Player, ...put: [slot: number, itemKey: string | null][]): void =>
    put.forEach(([slot, itemKey]) => inventory.set(slot, itemKey ? { itemId: gameId(itemKey), amount: 1 } : null));

const thingIn = (player: Player, slot: number, as: 'clean' | 'floured'): Shiny | undefined =>
    SHINY.find(thing => gameId(thing[as]) === player.inventory.items[slot]?.itemId);

export const flourOnThing = (action: ItemOnItemAction): void => {
    const { player } = action;
    const slots = slotsOf(action, FLOUR);
    const thing = slots && thingIn(player, slots[1], 'clean');
    if (thing) {
        changes(player, [slots[0], EMPTY_POT], [slots[1], thing.floured]);
        player.sendMessage(thing.lines.sprinkled);
        player.sendMessage(thing.lines.coated);
    }
};
export const FLOUR_ON_THING = SHINY.map(({ clean }) => ({ item1: FLOUR, item2: clean }));

/** Old School's alone: Lost City has nothing for it. UNVERIFIED (MT-89). */
export const flourOnPungentPot = ({ player }: ItemOnItemAction): void => {
    player.sendMessage('You sprinkle a small amount of flour on the strange smelling pot.');
    player.sendMessage(`The surface isn't shiny enough to take a fingerprint from.`);
};
export const FLOUR_ON_PUNGENT_POT = [{ item1: FLOUR, item2: PUNGENT_POT }];

export const flypaperOnThing = (action: ItemOnItemAction): void => {
    const { player } = action;
    const slots = slotsOf(action, FLYPAPER);
    const thing = slots && thingIn(player, slots[1], 'floured');
    if (thing) {
        changes(player, [slots[0], thing.print], [slots[1], thing.clean]);
        player.sendMessage(thing.lines.laid);
        player.sendMessage(thing.lines.taken);
    }
};
export const FLYPAPER_ON_THING = SHINY.map(({ floured }) => ({ item1: FLYPAPER, item2: floured }));

export const comparesPrints = async (action: ItemOnItemAction): Promise<void> => {
    const { player } = action;
    const slots = slotsOf(action, UNKNOWN_PRINT);
    const suspect = slots && SILVERS.find(([, { print }]) => gameId(print) === player.inventory.items[slots[1]]?.itemId)?.[0];
    if (!suspect || !isUnderWay(player)) {
        return;
    }
    const { name } = SUSPECTS[suspect];
    if (isMurderer(player, suspect)) {
        matchesPrints(player);
        changes(player, [slots[0], KILLERS_PRINT]);
        player.sendMessage(`The finger prints are an exact match to ${name}'s.`);
        return;
    }
    changes(player, [slots[1], null]);
    await box(player, `They don't seem to be the same.\nI guess that clears ${name} of the crime.\nYou destroy the useless fingerprint.`);
};
export const PRINT_ON_PRINT = SILVERS.map(([, { print }]) => ({ item1: UNKNOWN_PRINT, item2: print }));

// --- Handed over ---

const EVIDENCE = [
    ...SHINY.flatMap(({ clean, floured, print }) => [clean, floured, print]),
    ...Object.values(THREAD),
    KILLERS_PRINT,
    PUNGENT_POT,
    FLYPAPER,
];
/** Whatever belongs to the case goes: out of the pack and the bank, and off the neck. */
export const handsOverEvidence = (player: Player): void => {
    const evidence = new Set(EVIDENCE.map(key => gameId(key)));
    const goesFrom = (container: ItemContainer): void =>
        container.items.forEach((item, slot) => {
            if (item && evidence.has(item.itemId)) {
                container.remove(slot);
            }
        });
    const isWorn = player.equipment.items.some(item => item && evidence.has(item.itemId));
    [player.inventory, player.bank, player.equipment].forEach(goesFrom);
    if (isWorn) {
        player.equipmentChanged();
    }
};
