import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { BOLT, flightCycles } from '@plugins/combat/core/projectiles';
import { throwsStone } from '@plugins/npcs/gnome-village/siege';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { NUMBERS, Stage, goesFrom, heard, heardAllTrackers, stageOf, xOf } from './stages';

/**
 * The gnomes' ballista, which breaks into Khazard's stronghold once x is right: 0001 to 0004, "if you get the number wrong, just guess again"
 * (tip.it 50, 10 May 2006). Its words are Old School's transcript; how it shoots is quest_tree.rs2's.
 *
 * UNVERIFIED (CQ-120): those words, the ticks, that it is silent as in Lost City (its two sounds of today, treevillage_catabow_launch and _hit,
 * are not in the 435), and what comes to somebody who has not heard all three trackers, which RuneScape's transcript alone has. A film would settle it.
 */
export const BALLISTA = 2181;
/** catabow_launch and ballista_travel. */
const LAUNCH = 730;
/**
 * It is let go as the bow's first frame has stood its 101 cycles. Its script is lost in Lost City, whose spear lands in the cycle it sets off in and is
 * never seen. UNVERIFIED (CQ-120): that it flies as every arrow and bolt of the game, five cycles and five for each tile.
 */
const NORTH = 41;
const SPEAR = {
    id: 182,
    from: new Position(2509, 3213, 0),
    startHeight: 23,
    endHeight: 0,
    delay: 110,
    slope: 7,
    lands: flightCycles({ ...BOLT, delay: 110 }, NORTH),
    offset: 0,
};

const damaged: DialogueTree = [text => `The ballista is damaged. It cannot be used until the gnomes have finished their repairs.`];
const breached: DialogueTree = [text => `The Khazard stronghold has already been breached.`];
const misses = `The huge spear completely misses the Khazard stronghold!`;
const hits =
    'The huge spear flies through the air and screams down directly into the Khazard stronghold. A deafening crash echoes over the battlefield as the front entrance is reduced to rubble.';

/** What comes of it without the third tracker, by what the other two have told. */
const wide = (player: Player): { enters: string; says: DialogueTree } => {
    const [knowsHeight, knowsY] = (['height', 'y'] as const).map(each => heard(player).includes(each));
    if (knowsHeight && knowsY) {
        return {
            enters: `You enter the height and y coordinates you got from the tracker gnomes.`,
            says: [player => [Mood.neutral, `Maybe I should ask the other tracker gnome for the x-coordinate.`]],
        };
    }
    if (knowsHeight) {
        return {
            enters: `You enter the height coordinate you got from the tracker gnome.`,
            says: [
                player => [
                    Mood.sad,
                    `I'm not going to be able to hit the stronghold while I only know its height coordinate. Maybe I should ask Montai's other tracker gnomes for more coordinates.`,
                ],
            ],
        };
    }
    return {
        enters: `You enter some random coordinates.`,
        // Of y alone nobody tells
        says: heard(player).length
            ? []
            : [
                  player => [
                      Mood.sad,
                      `I've got no hope of hitting the stronghold without knowing any of the coordinates. Maybe I should ask Montai's tracker gnomes for more coordinates.`,
                  ],
              ],
    };
};

/** The number the player settles on for x, or none. */
const asksForX = async (player: Player): Promise<number | undefined> => {
    let entered: number | undefined;
    const enters = NUMBERS.flatMap((number, nth) => [
        number,
        [
            execute(() => {
                entered = nth;
            }),
            text => `You enter the height and y coordinates you got from the tracker gnomes.`,
        ],
    ]);
    const isDone = await dialogue(
        [player],
        [
            player => [Mood.confused, `That tracker gnome was a bit vague about the x coordinate! What could it be?`],
            options => titled('Enter the x-coordinate of the stronghold', enters),
        ],
    );
    return isDone ? entered : undefined;
};

const shoots = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        player.instance.animateGameObject(object, LAUNCH);
        throwsStone(player.instance, SPEAR, new Position(SPEAR.from.x, SPEAR.from.y + NORTH, 0));
        await pDelay(1);
    });

export const firesBallista = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    const stage = stageOf(player);
    if (stage !== Stage.seeksTrackers) {
        await dialogue([player], stage < Stage.seeksTrackers ? damaged : breached);
        return;
    }
    if (!heardAllTrackers(player)) {
        const { enters, says } = wide(player);
        if (await dialogue([player], [text => enters])) {
            await shoots(action);
            await dialogue([player], [text => misses, ...says]);
        }
        return;
    }
    const x = await asksForX(player);
    if (x === undefined) {
        return;
    }
    await shoots(action);
    if (x !== xOf(player)) {
        await dialogue([player], [text => misses, player => [Mood.sad, `Evidently that wasn't the right x coordinate.`]]);
        return;
    }
    goesFrom(player, Stage.seeksTrackers, Stage.firedBallista);
    await dialogue([player], [text => hits]);
};
