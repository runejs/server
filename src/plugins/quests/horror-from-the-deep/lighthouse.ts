import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { climb } from '@plugins/skills/agility/obstacles';
import { LARRISSA } from './larrissa';
import { type Done, Stage, does, hasDone, isComplete, reaches, stageOf } from './stages';

/**
 * Within the lighthouse: its light, its books, its stairs and its ladders, quest_horror.rs2. There are two of it, and of the cellar under it: one
 * whose light is out, for whoever has not mended it and has yet to save Jossik, and the one that all others see.
 */
const TO_THE_LIT_ONE = { x: 64, y: -960 };

/** What the light wants, and says as it gets it. */
const MENDS: { item: string; part: Done; isKept?: true; says: string; again: string }[] = [
    {
        item: 'rs:swamp_tar',
        part: 'tar',
        says: 'You use the swamp tar to make the torch flammable again.',
        again: 'You have already put tar on the torch.',
    },
    {
        item: 'rs:tinderbox',
        part: 'light',
        isKept: true,
        says: 'You light the torch with your tinderbox.',
        /** UNVERIFIED (HD-8): Lost City 289's, "recheck this". A film or a recording of it tried would settle it. */
        again: 'You have already lit the torch.',
    },
    {
        item: 'rs:molten_glass',
        part: 'glass',
        says: 'You use the molten glass to repair the lens.',
        again: 'You have already repaired the lens.',
    },
];
export const MENDED_WITH = MENDS.map(({ item }) => item);
export const BROKEN_LIGHT = 'rs:object/4588';

export const mendsLight: itemOnObjectActionHandler = ({ player, item }) => {
    const mend = MENDS.find(each => gameId(each.item) === item.itemId);
    if (!mend) {
        return;
    }
    if (mend.part === 'light' && !hasDone(player, 'tar')) {
        player.sendMessage('The torch does not seem to be flammable...');
        return;
    }
    if (hasDone(player, mend.part)) {
        player.sendMessage(mend.again);
        return;
    }
    if (!mend.isKept) {
        player.removeFirstItem(mend.item);
    }
    does(player, mend.part);
    player.sendMessage(mend.says);
    if (!hasDone(player, 'tar', 'light', 'glass')) {
        return;
    }
    reaches(player, Stage.repaired);
    player.sendMessage('You have managed to repair the lighthouse torch!');
    const { x, y, level } = player.position;
    player.teleport(new Position(x + TO_THE_LIT_ONE.x, y + TO_THE_LIT_ONE.y, level));
};

const BOOKS = { manual: 'rs:manual', diary: 'rs:diary:3846', journal: 'rs:journal:3845' } as const;
export const BOOKCASE = 'rs:object/4617';
export const searchesBookcase: objectInteractionActionHandler = async ({ player }) => {
    const takes = (...books: string[]): DialogueTree => [
        execute(() => {
            if (player.inventory.getOpenSlotCount() < books.length) {
                player.sendMessage(`You don't have enough space to take ${books.length > 1 ? 'all three' : 'that'}.`);
                return;
            }
            for (const book of books) {
                player.giveItem(book);
            }
        }),
    ];
    await dialogue(
        [player],
        [
            text => `There are three books here that look important... What would you like to do?`,
            options => [
                `Take the Lighthouse Manual`,
                takes(BOOKS.manual),
                `Take the ancient Diary`,
                takes(BOOKS.diary),
                `Take Jossiks' Journal`,
                takes(BOOKS.journal),
                `Take all three books`,
                takes(BOOKS.journal, BOOKS.diary, BOOKS.manual),
            ],
        ],
    );
};

/** The stairs between the one's first floor and the other's lamp, once that is mended and until Jossik is home. */
export const STAIRS = {
    middle: { object: 'rs:object/4569', at: { x: 2442, y: 4600, level: 1 } },
    top: { object: 'rs:object/4570', at: { x: 2506, y: 3641, level: 2 } },
    whileAt: [Stage.repaired, Stage.beatenYoung],
} as const;
const AT_THE_LAMP = new Position(2505, 3641, 2);
const ON_THE_FIRST_FLOOR = new Position(2442, 4602, 1);
const ON_THE_GROUND_FLOOR = new Position(2442, 4602, 0);
export const upToTheLamp: objectInteractionActionHandler = ({ player }) => player.teleport(AT_THE_LAMP.copy());
export const downFromTheLamp: objectInteractionActionHandler = ({ player }) => player.teleport(ON_THE_FIRST_FLOOR.copy());
export const whichWay: objectInteractionActionHandler = async ({ player }) => {
    let to: Position | undefined;
    await dialogue(
        [player],
        [options => [`Climb Up.`, [execute(() => (to = AT_THE_LAMP))], `Climb Down.`, [execute(() => (to = ON_THE_GROUND_FLOOR))]]],
    );
    if (to) {
        player.teleport(to.copy());
    }
};

/** The iron ladders: down to the ledge before the strange wall and up again, and from behind it to the cave's floor. */
export const LADDERS = { down: 'rs:object/4383', up: 'rs:object/4412', toCave: 'rs:object/4485', fromCave: 'rs:object/4413' } as const;
const WAY = {
    dark: { top: new Position(2446, 4604, 0), ledge: new Position(2518, 4618, 1) },
    lit: { top: new Position(2510, 3644, 0), ledge: new Position(2518, 9994, 1) },
};
const wayOf = (player: Player): (typeof WAY)[keyof typeof WAY] => (isComplete(player) ? WAY.lit : WAY.dark);
const LARRISSA_SEES = 5;

export const climbsDown: objectInteractionActionHandler = async ({ player }) => {
    if (stageOf(player) >= Stage.repaired) {
        await climb(player, 0, wayOf(player).ledge.copy());
        return;
    }
    // Before she has asked for the light it is a line, and after it she who says so: OSRS's transcript
    const larrissa = stageOf(player) === Stage.fixing && npcNear(player, LARRISSA.inside, LARRISSA_SEES);
    if (larrissa) {
        await dialogue(
            [player, { npc: larrissa, key: 'larrissa' }],
            [
                larrissa => [
                    Mood.neutral,
                    `Please adventurer... Do not let curiosity get the better of you! We Have to fix the lighthouse before any accidents happen!`,
                ],
            ],
        );
        return;
    }
    player.sendMessage('You must fix the lighthouse before any ships crash!');
};
export const climbsUp: objectInteractionActionHandler = ({ player }) => climb(player, 0, wayOf(player).top.copy());
export const climbsToCave: objectInteractionActionHandler = ({ player, position: { x, y } }) => climb(player, 0, new Position(x, y + 2, 0));
export const climbsFromCave: objectInteractionActionHandler = ({ player, position: { x, y } }) =>
    climb(player, 0, new Position(x, y - 2, 1));
