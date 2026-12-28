import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import type { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { FINDS, type FindTable, givesFind, rollFind } from './finds';
import { workmanSays } from './people';
import { BRUSH, EMPTY_TRAY, JAR, ROCK_PICK, Stage, TROWEL, carries, stageOf } from './stages';

/** The digging, and the trays of what others dug: area_digsite.rs2, with the ticks and movements of OSRS recordings 90 and 3231. */
export const SOIL = [2376, 2377, 2378];
export const SPECIMEN_TRAY = 2375;

type SiteName = 'training' | 'level1' | 'level2' | 'level3';
interface Site {
    name: SiteName;
    /** From the south-west tile to the north-east one. */
    plots: [x: number, y: number, toX: number, toY: number][];
    tool: string;
    xp: number;
    exam?: { level: number; passedAt: number };
}
/** inzone(...) of the 377, which have every tile of soil on our map in one of them. */
export const SITES: Site[] = [
    {
        name: 'training',
        plots: [
            [3352, 3396, 3357, 3400],
            [3367, 3397, 3372, 3400],
        ],
        tool: TROWEL,
        xp: 5,
    },
    {
        name: 'level1',
        plots: [
            [3360, 3402, 3363, 3414],
            [3367, 3403, 3372, 3414],
        ],
        tool: TROWEL,
        xp: 6,
        exam: { level: 1, passedAt: Stage.secondExam },
    },
    {
        name: 'level2',
        plots: [
            [3350, 3415, 3355, 3418],
            [3350, 3424, 3363, 3430],
            [3367, 3423, 3372, 3430],
        ],
        tool: ROCK_PICK,
        xp: 7,
        exam: { level: 2, passedAt: Stage.thirdExam },
    },
    // By Lost City a workman says "level 1" of it, a slip of its author's
    {
        name: 'level3',
        plots: [
            [3350, 3404, 3357, 3412],
            [3370, 3437, 3377, 3442],
        ],
        tool: TROWEL,
        xp: 8,
        exam: { level: 3, passedAt: Stage.needsFind },
    },
];
export const siteAt = ({ x, y }: Pick<Position, 'x' | 'y'>): Site | undefined =>
    SITES.find(({ plots }) => plots.some(([fromX, fromY, toX, toY]) => x >= fromX && x <= toX && y >= fromY && y <= toY));

/**
 * farming_trowel_digging, and qip_digisite_rockpick_anim. UNVERIFIED (MF-200): that the pick has that movement, by its name alone, as nobody dug at level 2 in
 * a recording; and that both are silent, as the trowel is in all twenty digs recorded, though our cache has a digsite_dig_trowel and a digsite_dig_pick (2376
 * and 2373) that nothing plays. A film with sound would settle both.
 */
const DIGS: Record<string, number> = { [TROWEL]: 2272, [ROCK_PICK]: 4592 };
/** The find comes six ticks on, twenty times of twenty. */
const DIGS_FOR = 5;

/** What keeps the player from digging: his words, and the line where no workman is near. */
type Refusal = [says: DialogueTree, line: string];
const FULL = "You don't have enough space in your inventory to do that.";
const NO_ROCK_PICKS: Refusal = [
    [workman => [Mood.confused, `No, no; rock picks should only be used to dig at a level 2 site.`]],
    'Rock picks should only be used at a level 2 site.',
];
const NO_TROWELS: Refusal = [
    [workman => [Mood.neutral, `Sorry, you must use a rock pick to dig at a level 2 site.`]],
    'You must use a rock pick to dig at a level 2 site.',
];
const notPassed = (level: number): Refusal => [
    [workman => [Mood.confused, `Sorry, you haven't passed the level ${level} Earth Sciences exam; I can't let you dig here.`]],
    `You haven't passed the level ${level} Earth Sciences exam; You can't dig here.`,
];

/** What one digs with, or keeps off the soil: whoever is told so by his own line is at any plot, before their exams are asked for. */
const NEVER: Record<string, (player: Player) => Promise<unknown>> = {
    [EMPTY_TRAY]: player => dialogue([player], [player => [Mood.confused, `No, I'd better not. It may damage the tray...`]]),
    'rs:spade': async player =>
        workmanSays(
            player,
            [workman => [Mood.angry, `Oi! Don't use that spade! What are you trying to do, destroy everything of value?`]],
            "You can't use a spade here.",
        ),
    [BRUSH]: player =>
        workmanSays(
            player,
            [workman => [Mood.laugh, `Use your brush on specimens to clean them, not the dirt!`]],
            'Use your brush on specimens to clean them, not the dirt!',
        ),
};

/** What has to be on or with them there, asked for in this order. */
const lackingAt: Partial<Record<SiteName, (player: Player) => Refusal | undefined>> = {
    level1: player => {
        if (!player.isItemEquipped('rs:leather_gloves')) {
            return [
                [
                    workman => [Mood.angry, `Hey, where are your leather gloves?`],
                    player => [Mood.confused, `Err... I haven't got any.`],
                    workman => [Mood.neutral, `Well get some and put them on first!`],
                ],
                'You need to be wearing leather gloves to dig here.',
            ];
        }
        return player.isItemEquipped('rs:leather_boots')
            ? undefined
            : [
                  [workman => [Mood.angry, `Oi! No boots! No leather boots: no digging!`]],
                  'You need to be wearing leather boots to dig here.',
              ];
    },
    level3: player => {
        if (!carries(player, JAR)) {
            return [
                [workman => [Mood.angry, `Ahem! I don't see your specimen jar; you must carry one to be able to dig here.`]],
                'You need a sample jar to dig here.',
            ];
        }
        return carries(player, BRUSH)
            ? undefined
            : [
                  [
                      workman => [
                          Mood.angry,
                          `Wait just a minute. I can't let you dig here unless you have a specimen brush with you. Rules are rules!`,
                      ],
                  ],
                  "You can't dig here unless you have a specimen brush.",
              ];
    },
};

const refusalAt = (player: Player, { name, exam }: Site, tool: string): Refusal | undefined => {
    if (exam && stageOf(player) < exam.passedAt) {
        return notPassed(exam.level);
    }
    if (name === 'level2' && tool === TROWEL) {
        return NO_TROWELS;
    }
    return name !== 'level2' && tool === ROCK_PICK ? NO_ROCK_PICKS : undefined;
};

const digsUp = async (player: Player, { name }: Site, table: FindTable): Promise<void> => {
    if (name === 'training' && !player.inventory.hasSpace()) {
        player.sendMessage('You find nothing of interest.');
        return;
    }
    const find = rollFind(player, table);
    givesFind(player, find);
    if (find.inBox) {
        await dialogue([player], [item => [find.item, find.says]]);
    } else {
        player.sendMessage(find.says);
    }
    if (name === 'level3' && find.item) {
        player.sendMessage('You carefully clean your find with the specimen brush.');
    }
};

export const usesOnSoil = async ({ player, object, item }: ItemOnObjectAction): Promise<void> => {
    const tool = findItem(item.itemId)?.key ?? '';
    if (NEVER[tool]) {
        await NEVER[tool](player);
        return;
    }
    const site = siteAt(object);
    if (!site) {
        return;
    }
    const refusal = refusalAt(player, site, tool);
    if (refusal) {
        await workmanSays(player, ...refusal);
        return;
    }
    if (tool !== site.tool) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    if (site.name !== 'training' && !player.inventory.hasSpace()) {
        player.sendMessage(FULL);
        return;
    }
    const lacking = lackingAt[site.name]?.(player);
    if (lacking) {
        await workmanSays(player, ...lacking);
        return;
    }
    player.sendMessage('You dig through the earth...');
    player.playAnimation(DIGS[tool]);
    player.skills.addExp('mining', site.xp);
    if (await waitsThere(player, DIGS_FOR)) {
        await digsUp(player, site, FINDS[site.name]);
    }
};

// --- The trays ---

const SIFTS = { movement: 827, sound: 'rs:sound/grind', xp: 0.5 };
/** Four ticks, twenty-three times of twenty-three. */
const SIFTS_FOR = 3;
const NO_JAR: DialogueTree = [
    workman => [Mood.angry, `Oi! What are you doing?`],
    options => [
        `I am on an errand.`,
        [
            player => [Mood.happy, `I am on an errand.`],
            workman => [Mood.quiz, `Oh yeah? And whose errand is that then? Where is your specimen jar?`],
            player => [Mood.confused, `Oh I don't have one.`],
            workman => [
                Mood.confused,
                `And you reckon you have been sent on an errand - without a specimen jar? Sorry, I can't let you do that!`,
            ],
        ],
        `I am searching this tray.`,
        [
            player => [Mood.neutral, `I am searching this tray.`],
            workman => [Mood.neutral, `Oh you are, are you? Well where's your specimen jar?`],
            player => [Mood.shifty, `Ah... I don't have one.`],
            workman => [
                Mood.neutral,
                `Well how can you handle the specimens without it? As you should know, specimens are to be kept in specimen jars to keep them safe and preserved. Next time bring it along!`,
            ],
        ],
    ],
];

export const searchesTray = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!carries(player, JAR)) {
        await workmanSays(player, NO_JAR, 'You need a sample jar to search this tray.');
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage(FULL);
        return;
    }
    player.sendMessage('You sift through the earth in the tray.');
    player.playAnimation(SIFTS.movement);
    player.playSound(SIFTS.sound);
    player.skills.addExp('mining', SIFTS.xp);
    if (!(await waitsThere(player, SIFTS_FOR))) {
        return;
    }
    const find = rollFind(player, FINDS.specimenTray);
    givesFind(player, find);
    player.sendMessage(find.says);
};
