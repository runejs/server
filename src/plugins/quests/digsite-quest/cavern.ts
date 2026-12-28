import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setDropRule } from '@plugins/items/item-rules';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { PICKAXES } from '@plugins/skills/mining/pickaxes';
import { takeExactly } from '@plugins/travel/fare';
import { BANG, Chemical } from './chemistry';
import { QUEST_ID, ROCK_PICK, Stage, TABLET, TINDERBOX, goesFrom, stageOf, tabletIsGone } from './stages';

/** The bricks between the shaft and the altar, the bang, and the tablet behind: area_digsite.rs2. */
export const BRICKS = 2362;
/** 17367 with the tablet on it and 17368 without, by varbit 2548. */
export const TABLET_PLACE = 17369;

export const searchesBricks = async ({ player }: Pick<ObjectInteractionAction, 'player'>): Promise<void> => {
    await dialogue(
        [player],
        [
            stageOf(player) >= Stage.compoundPoured
                ? player => [Mood.neutral, `The brick is covered with the chemicals I made.`]
                : player => [
                      Mood.neutral,
                      `Hmmm, there's a room past these bricks. If I could move them out of the way then I could find out what's inside. Maybe there's someone around here who can help...`,
                  ],
        ],
    );
};

/**
 * Off from the bricks, a stretch of the way a tick, to where one stands when it goes up; then everything shakes, and one stands there still, the way open.
 *
 * UNVERIFIED (MF-200): the way, its ticks and the shaking are Lost City's; that the bang is heard as it shakes is ours, as no source gives it a sound at all
 * ("The sound of an explosion plays", RuneScape's page of 2019). A film would settle it.
 */
export const RUNS: [x: number, y: number][] = [
    [3379, 9828],
    [3379, 9829],
    [3377, 9830],
    [3375, 9830],
    [3373, 9831],
    [3371, 9831],
    [3369, 9831],
    [3368, 9831],
];
/** Whence they are lit, and it all begins: anywhere else the first stretch would be longer than two tiles, which the client draws as a flash. */
const LIT_FROM = new Position(3379, 9826, 0);
const BRICKS_AT = new Position(3378, 9824, 0);
const AXES = [0, 1, 2, 3, 4] as const;
const SHAKES = 20;
const SHAKES_FOR = 2;
const STANDS_AFTER = new Position(3368, 9767, 0);

const runsFromBang = async (player: Player): Promise<void> => {
    for (const [x, y] of RUNS) {
        player.jumpTo(new Position(x, y, 0));
        if (!(await waitsThere(player, 0))) {
            return;
        }
    }
    AXES.forEach(axis => player.outgoingPackets.shakeCamera(axis, SHAKES, 0, 0));
    player.playSound(BANG);
    const isThere = await waitsThere(player, SHAKES_FOR);
    if (activeWorld.playerOnline(player)) {
        player.outgoingPackets.resetCamera();
    }
    if (!isThere) {
        return;
    }
    player.teleport(STANDS_AFTER.copy());
    goesFrom(player, Stage.compoundPoured, Stage.wayIsOpen);
    await dialogue(
        [player],
        [player => [Mood.shock, `Wow, that was a big explosion! What's that noise I can hear? Sounds like bones moving or something...`]],
    );
};

const pours = async (player: Player): Promise<void> => {
    if (stageOf(player) !== Stage.mayGoDown) {
        await searchesBricks({ player });
        return;
    }
    player.sendMessage('You pour the compound over the bricks...');
    player.playAnimation(827);
    takeExactly(player, [Chemical.compound, 1]);
    goesFrom(player, Stage.mayGoDown, Stage.compoundPoured);
    await dialogue(
        [player],
        [player => [Mood.happy, `Okay, the mixture is all over the bricks. I need some way to ignite this compound.`]],
    );
};

const strikes = async (player: Player): Promise<void> => {
    if (stageOf(player) !== Stage.compoundPoured) {
        player.forceChat('Now, what am I trying to achieve here?');
        return;
    }
    if (!player.position.equals(LIT_FROM)) {
        player.jumpTo(LIT_FROM.copy());
        if (!(await waitsThere(player, 0))) {
            return;
        }
        player.face(BRICKS_AT.copy());
    }
    player.sendMessage('You strike the tinderbox...');
    player.sendMessage('Fizz...');
    if (await dialogue([player], [player => [Mood.shock, `Whoa! This is going to blow! I'd better run!`]])) {
        await runsFromBang(player);
    }
};

const says =
    (line: string) =>
    async (player: Player): Promise<void> => {
        await dialogue([player], [player => [Mood.neutral, line]]);
    };
const ON_BRICKS: Record<string, (player: Player) => Promise<void>> = {
    [Chemical.compound]: pours,
    [TINDERBOX]: strikes,
    [ROCK_PICK]: says(`That would be like cutting the lawn with nail scissors! It would take a year to chip away these rocks!`),
};
const triesPickaxe = says(
    `That was a good idea, but these blocks are huge. I'm going to need something much more powerful to shift these...`,
);
export const usesOnBricks = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const uses = PICKAXES.some(({ itemId }) => itemId === item.itemId) ? triesPickaxe : ON_BRICKS[findItem(item.itemId)?.key ?? ''];
    if (uses) {
        await uses(player);
    } else {
        player.sendMessage(NOTHING_INTERESTING);
    }
};

/** Off the floor, for whoever has it neither with them nor in the bank. */
export const takesTablet = ({ player }: ObjectInteractionAction): void => {
    if (tabletIsGone(player)) {
        // Taken up again off the ground since it was dropped: the altar is still to hear of it
        player.sendQuestVarps(QUEST_ID);
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    if (!player.giveItem({ itemId: gameId(TABLET), amount: 1 })) {
        player.sendMessage("You don't have enough space in your inventory to do that.");
        return;
    }
    player.sendMessage('You pick the stone tablet up.');
    player.sendQuestVarps(QUEST_ID);
};

/** Dropped, it lies on the altar again too, for whoever stands there: as soon as it has left the pack. */
export const showsDroppedTablet = (): void =>
    setDropRule('digsite-tablet', (player, item) => {
        if (item.itemId === gameId(TABLET)) {
            void activeWorld.ticks(1).then(() => {
                if (activeWorld.playerOnline(player)) {
                    player.sendQuestVarps(QUEST_ID);
                }
            });
        }
        return false;
    });
