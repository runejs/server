import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import type { DropRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { SMOKE_SOUND, puffOfSmoke } from '@plugins/random-events/core/smoke';
import { hurt } from '@plugins/skills/agility/obstacles';
import { buriesZadimus } from './burial';
import { RASHILIYIA } from './queen';
import { Item, carries, gives, isDone, notes, notesOf, says } from './stages';

/** What is read, worked and thrown away of what Shilo Village's quest has one carry: quest_zombiequeen.rs2, scroll.rs2. */

// Read

const SCROLL = { screen: 220, firstLine: 1, lines: 12 };
const PAGES = {
    tattered: [
        '',
        'Bervirius, son of King Danthalas, was killed in battle. His',
        'devout Mother Rashiliyia was so heartbroken that she swore',
        'fealty to Zamorak if he would return her son to her. Bervirius',
        'returned as an undead creature and terrorized the King and',
        'Queen. Many guards died fighting the Undead Bervirius.',
        'Eventually the undead Bervirius was set on fire and soon only',
        'the bones remained.His remains were taken far to the South,',
        'and then towards the setting sun to a tomb that is surrounded',
        'by and level with the sea. The only remedy for containing the',
        'spirits of witches and undead.',
    ],
    crumpled: [
        '',
        '',
        "Rashiliyia's rage went unchecked. She killed",
        "without mercy for revenge of her son's life. Like",
        'a spectre through the night she entered houses',
        'and one by one quietly strangled life from the',
        'occupants. It is said that only a handful survived,',
        'protected by necklace wards to keep the Witch',
        'Queen at bay.',
    ],
    yellow: [
        '',
        '',
        '',
        '...and rest like your mother who is silent in the',
        'peace of her tomb far to the North of Ah Za',
        'Rhoon. Near the sea, and under the hills deep in',
        'the underground to watch all of nature from the',
        'darkness of her final resting place.',
    ],
    white: [
        '',
        '',
        '',
        '',
        '...Rashiliyia did so love objects of beauty. Her',
        'tomb was adorned with crystals that glowed',
        'brightly when near to each other.',
    ],
    orange: [
        '',
        '',
        '',
        '',
        '...the sphere is activated when power of a spiritual',
        'nature is expended upon it, this can be very',
        'draining on the body...',
    ],
};
const opens = (player: Player, page: keyof typeof PAGES): void => {
    for (let line = 0; line < SCROLL.lines; line++) {
        player.modifyWidget(SCROLL.screen, { childId: SCROLL.firstLine + line, text: PAGES[page][line] ?? '' });
    }
    player.interfaceState.openWidget(SCROLL.screen, { slot: 'screen', multi: false });
};

export const readsPlaque: itemInteractionActionHandler = ({ player }) =>
    void says(
        player,
        notesOf(player).readPlaque
            ? `You remember what Trufitus told you about this. <col=0000ff>'Here lies the traitor Zadimus, let his spirit be forever tormented.'</col>`
            : `The markings are very intricate. It's a very strange language. The meaning of it evades you though. Perhaps Trufitus can decipher the markings?`,
    );

const readsScroll =
    (asks: string, page: 'tattered' | 'crumpled', keepsIt: DialogueTree): itemInteractionActionHandler =>
    async ({ player }) => {
        let reads = false;
        await dialogue([player], [text => asks, options => [`Yes please.`, [execute(() => (reads = true))], `No thanks.`, keepsIt]]);
        if (reads) {
            notes(player, page === 'tattered' ? { readTattered: true } : { readCrumpled: true });
            opens(player, page);
        }
    };
export const readsTattered = readsScroll(
    `This looks like part of a scroll about someone called Bervirius. Would you like to read it?`,
    'tattered',
    [text => `You decide not to open the scroll. But instead place it carefully back in your inventory.`],
);
export const readsCrumpled: itemInteractionActionHandler = action =>
    readsScroll(`This looks like a scroll about Rashiliyia. Would you like to read it?`, 'crumpled', [
        execute(() => action.player.sendMessage('You decide to leave the scroll well alone.')),
    ])(action);

export const readsNotes: itemInteractionActionHandler = async ({ player }) => {
    let page: 'yellow' | 'white' | 'orange' | undefined;
    await dialogue(
        [player],
        [
            item => [
                Item.notes,
                `This scroll is a collection of writings. Some of them are just scraps of papyrus with what looks like random scribblings. Which would you like to read?`,
            ],
            options => [
                `Tattered Yellow papyrus.`,
                [execute(() => (page = 'yellow'))],
                `Decayed White papyrus.`,
                [execute(() => (page = 'white'))],
                `Crusty Orange papyrus.`,
                [execute(() => (page = 'orange'))],
            ],
        ],
    );
    if (page) {
        opens(player, page);
    }
};

const ZADIMUS_SAID = `'I am the key, but only kin may approach her.'`;
export const inspectsShard: itemInteractionActionHandler = ({ player }) =>
    void says(player, `You look at the shard of bone. The words of Zadimus come back to you. <col=0000ff>${ZADIMUS_SAID}</col>`);

// The crystal

const THE_HILL = new Position(2916, 3092, 0);
const FAR = "There is nothing different about the crystal. You're most likely not close enough for it to be active.";
/** UNVERIFIED (CB-129): how near, which is Lost City's; Old School's wiki calls it unknown, and has only that it glows within 200. */
const GLOWS = [
    { within: 10, crystal: 'rs:locating_crystal:615', says: 'The crystal blazes brilliantly.' },
    { within: 50, crystal: 'rs:locating_crystal:614', says: '<col=ffff00>The crystal is very bright.</col>' },
    { within: 100, crystal: 'rs:locating_crystal:613', says: '<col=ff0000>The crystal glows brightly.</col>' },
    { within: 200, crystal: 'rs:locating_crystal:612', says: '<col=0000ff>The crystal glows faintly.</col>' },
];
const PRAYER_NEEDED = 10;
const drawsOn = (player: Player): Promise<unknown> => {
    const { prayer } = player.skills;
    const drawn = Math.floor((prayer.levelForExp * randomBetween(2, 4)) / 100);
    player.skills.setLevel('prayer', Math.max(0, prayer.level - drawn));
    const { x, y, level } = player.position;
    const away = level === THE_HILL.level ? Math.max(Math.abs(x - THE_HILL.x), Math.abs(y - THE_HILL.y)) : Number.POSITIVE_INFINITY;
    const glow = GLOWS.find(({ within }) => away < within) ?? { crystal: Item.crystal, says: FAR };
    return dialogue([player], [item => [glow.crystal, glow.says]]);
};
export const activatesCrystal: itemInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage('The crystal does not respond anymore.');
        return;
    }
    if (player.skills.getLevel('prayer') < PRAYER_NEEDED) {
        await dialogue(
            [player],
            [
                item => [
                    Item.crystal,
                    `You feel the crystal trying to draw upon your spiritual energy, but you have no spiritual energy at the moment. You need a Prayer level of at least 10 for it to work.`,
                ],
            ],
        );
        return;
    }
    let isLet = notesOf(player).alwaysDraws === true;
    if (!isLet) {
        const lets = execute(() => (isLet = true));
        await dialogue(
            [player],
            [
                item => [Item.crystal, `You feel the crystal trying to draw upon your spiritual energy. Do you want to let it?`],
                options => [
                    `Yes, just this once.`,
                    [lets],
                    `Yes, always let it draw from my spiritual energy.`,
                    [execute(() => notes(player, { alwaysDraws: true })), lets],
                    `No, it sounds a bit dangerous.`,
                    [text => `You decide not to allow the crystal to draw on your spiritual energy.`],
                ],
            ],
        );
    }
    if (isLet) {
        await drawsOn(player);
    }
};

// Worked

const isSkilled = (player: Player, needed: number): boolean => player.skills.getLevel('crafting') >= needed;

export const carvesPommel: itemOnItemActionHandler = async ({ player }) => {
    await dialogue([player], [item => [Item.pommel, `You prepare the ivory pommel and the chisel to start crafting...`]]);
    if (!isSkilled(player, 15)) {
        await says(player, `You need a Crafting level of at least 15 to complete this task.`);
        return;
    }
    if (player.removeFirstItem(Item.pommel) === -1) {
        return;
    }
    gives(player, Item.boneBeads);
    player.skills.addExp('crafting', 4);
    await dialogue(
        [player],
        [item => [Item.boneBeads, `You successfully craft some of the ivory into beads.\nThey may look good as part of a necklace.`]],
    );
};

export const stringsBeads: itemOnItemActionHandler = async ({ player }) => {
    if (!notesOf(player).readCrumpled) {
        player.sendMessage(`You're not really sure how this would fit together.`);
        player.sendMessage('Maybe Ah Za Rhoon has some instructions on this?');
        return;
    }
    if (!isSkilled(player, 16)) {
        player.sendMessage('You need a Crafting level of at least 16 to complete this task.');
        return;
    }
    player.removeFirstItem(Item.boneBeads);
    player.removeFirstItem(Item.wire);
    gives(player, Item.beads);
    player.skills.addExp('crafting', 3);
    await dialogue(
        [player],
        [item => [Item.beads, `You successfully craft the beads and bronze wire into a necklace which you name, 'Beads of the Dead'`]],
    );
};

export const carvesKey: itemOnItemActionHandler = async ({ player }) => {
    if (!isSkilled(player, 20)) {
        await says(player, `You need to have a Crafting level of at least 20 to work this material.`);
        return;
    }
    if (!notesOf(player).foundLock) {
        await says(
            player,
            `You're not quite sure what to make with this. Perhaps it will come to you as you discover more about Rashiliyia?`,
        );
        return;
    }
    player.removeFirstItem(Item.shard);
    gives(player, Item.key);
    player.skills.addExp('crafting', 3);
    await says(
        player,
        `Remembering Zadimus' words and the strange bone lock, you start to craft the bone. You successfully make a key out of the bone shard.`,
    );
};

// Thrown away. Our cache has no "Destroy" on any of them: that came in November 2006

/** The thing off the player: false if they have it no longer. */
const loses = (player: Player, thing: string): boolean => player.removeFirstItem(thing) !== -1;

const THROWN: Record<string, string> = {
    [Item.tattered]: 'it falls down a narrow crevice, never to be seen again.',
    [Item.crumpled]: 'it gets carried away by the wind, never to be seen again.',
    [Item.plaque]: 'it bounces into a stream, never to be seen again.',
};
const throwsAway = (player: Player, thing: string): Promise<unknown> =>
    dialogue(
        [player],
        [
            text => `This looks quite important, are you sure you want to drop it?`,
            options => [
                `Yes, I'm quite sure.`,
                [
                    text => `You decide to throw the item away${thing === Item.crumpled ? '.' : '...'}`,
                    execute(() => loses(player, thing)),
                    text => `As you drop the item, ${THROWN[thing]}`,
                ],
                `No, I think I'll keep it.`,
                [execute(() => player.sendMessage('You decide against throwing the item away.'))],
            ],
        ],
    );

const CRUMBLES: Record<string, string> = {
    [Item.pommel]: 'You drop the sword pommel on the floor. It turns to dust as soon as it hits the ground.',
    [Item.notes]: 'As you drop the delicate scrolls onto the floor, they disintegrate immediately.',
    [Item.boneBeads]: 'As the beads hit the floor, they disintegrate into puffs of white powder.',
};
const crumbles = async (player: Player, thing: string): Promise<void> => {
    if (loses(player, thing)) {
        await dialogue([player], [item => [thing, CRUMBLES[thing]]]);
    }
};

const dropsCrystal = async (player: Player): Promise<void> => {
    let isBroken = false;
    await dialogue(
        [player],
        [
            item => [Item.crystal, `Are you sure you want to drop this crystal?\nIt looks very delicate and it may break.`],
            options =>
                titled('Drop the Locating Crystal?', [
                    `Yes I am sure.`,
                    [execute(() => (isBroken = loses(player, Item.crystal)))],
                    `No, I've reconsidered, I'll keep it!`,
                    [item => [Item.crystal, `You decide to keep the Locating Crystal tucked into your inventory safe and sound.`]],
                ]),
        ],
    );
    if (isBroken && player.inWorld) {
        const left = player.skills.getLevel('hitpoints');
        hurt(player, left < 15 ? Math.floor(left / 2) : 10);
        await dialogue(
            [player],
            [item => [Item.crystal, `As you drop the crystal, it hits a rock and explodes. You are lascerated by shards of glass.`]],
        );
    }
};

const BONES = {
    [Item.shard]: {
        asks: `You remember the words that Zadimus said when he appeared in front of you. <col=0000ff>${ZADIMUS_SAID}</col> Are you sure you want to drop this?`,
        called: 'Bone Shard',
    },
    [Item.key]: {
        asks: `This looks quite valuable. As you go to throw the item away Zadimus' words come to you again. ${ZADIMUS_SAID}`,
        called: 'Bone Key',
    },
};
const dropsBone = (player: Player, thing: keyof typeof BONES): Promise<unknown> => {
    const { asks, called } = BONES[thing];
    return dialogue(
        [player],
        [
            text => asks,
            options =>
                titled(`Drop the ${called}?`, [
                    `Yes, I'll drop it.`,
                    [
                        item => [thing, `You decide to drop the ${called}.`],
                        execute(() => {
                            if (loses(player, thing)) {
                                player.sendMessage(`The ${called} crumbles into dust as soon as it hits the floor.`);
                            }
                        }),
                    ],
                    `No, I'll keep the ${called}.`,
                    [item => [thing, `You decide to keep the ${called}.`]],
                ]),
        ],
    );
};

const dropsBeads = (player: Player): Promise<unknown> =>
    dialogue(
        [player],
        [
            item => [Item.beads, `Are you sure you want to drop the Beads of the Dead?\nIt looks very rare and unique.`],
            options =>
                titled('Drop the Beads of the Dead?', [
                    `Yes, I'm sure.`,
                    [
                        execute(() => loses(player, Item.beads)),
                        item => [
                            Item.beads,
                            `As the necklace hits the floor, it disintigrates\ninto a puff of white powder.\nand you start to wonder if it ever really existed?`,
                        ],
                    ],
                    `Nope, I've had second thoughts.`,
                    [item => [Item.beads, `You decide not to drop the Beads of the Dead.`]],
                ]),
        ],
    );

const REACHES_DOWN = 827;
/** Out of her remains she goes free, and away. */
const goesFree = async (player: Player): Promise<void> => {
    const { instance } = player;
    const at = freeTileAround(player, player.position, 1, 1) ?? player.position.copy();
    player.playAnimation(REACHES_DOWN);
    if (!loses(player, Item.remains) || !(await waitsThere(player, 0))) {
        return;
    }
    const lying = instance.spawnWorldItem({ itemId: gameId(Item.remains), amount: 1 }, at.copy(), { owner: player, expires: 5 });
    const isThere = await waitsThere(player, 1);
    puffOfSmoke(instance, at);
    player.playSound(SMOKE_SOUND.comes);
    const isStillThere = isThere && (await waitsThere(player, 1));
    if (!lying.removed) {
        instance.despawnWorldItem(lying);
    }
    if (!isStillThere) {
        return;
    }
    const queen = await activeWorld.spawnNpc(RASHILIYIA, at, 'SOUTH', 0, instance, { respawn: false });
    try {
        await dialogue(
            [player, { npc: queen, key: 'queen' }],
            [
                queen => [
                    Mood.angry,
                    `You have my gratitude for releasing me, there is still much that needs to be done before Shilo Village is utterly destroyed. Please excuse me, I have plans and people to execute!`,
                ],
            ],
        );
    } finally {
        if (queen.exists) {
            puffOfSmoke(instance, queen.position);
            queen.despawn();
        }
    }
    await says(player, `The figure turns and soars away, quickly disappearing into the distance.`);
};
const dropsRemains = async (player: Player): Promise<void> => {
    let isSure = false;
    await dialogue(
        [player],
        [
            item => [
                Item.remains,
                `The remains of Rashiliyia look quite delicate. You sense that a spirit needs to be put to rest. Are you sure that you want to drop the remains?`,
            ],
            options => [
                `Yes, I am sure.`,
                [execute(() => (isSure = true))],
                `No, I'll keep hold of the remains.`,
                [execute(() => player.sendMessage(`You decide to keep hold of Rashiliyia's remains.`))],
            ],
        ],
    );
    if (isSure && carries(player, Item.remains)) {
        await goesFree(player);
    }
};

const DROPS: Record<string, (player: Player) => Promise<unknown>> = {
    ...Object.fromEntries(Object.keys(THROWN).map(thing => [thing, (player: Player) => throwsAway(player, thing)])),
    ...Object.fromEntries(Object.keys(CRUMBLES).map(thing => [thing, (player: Player) => crumbles(player, thing)])),
    [Item.zadimus]: buriesZadimus,
    [Item.crystal]: dropsCrystal,
    [Item.shard]: player => dropsBone(player, Item.shard),
    [Item.key]: player => dropsBone(player, Item.key),
    [Item.beads]: dropsBeads,
    [Item.remains]: dropsRemains,
};
export const dropsThing: DropRule = (player, item) => {
    const drops = Object.entries(DROPS).find(([thing]) => gameId(thing) === item.itemId)?.[1];
    if (!drops) {
        return false;
    }
    void drops(player);
    return true;
};
