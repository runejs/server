import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { atHisCamp, comes, talksWith, whileHeard } from './filliman';
import { FUNGUS, SPELL, Stage, USED_SPELL, reach, stageOf, stateOf, update } from './stages';
import { type Star, flies } from './stars';

/** The three stones about Filliman, and the spell he casts over them: quest_druidspirit.rs2. UNVERIFIED (CQ-113), all of it. */
export const STONES = { nature: 3527, faith: 3528, spirit: 3529 } as const;
const FAITH_AT = new Position(3440, 3335, 0);
/** What each stone takes. */
const TAKES = { [STONES.nature]: [FUNGUS], [STONES.spirit]: [SPELL, USED_SPELL] } as const;
const LIES_FOR = 3;
const REACHES_DOWN = 827;

const CASTS = { id: 811, delay: 30 };
const STAR: Star = { height: 0, landsAt: 48, delay: 30, slope: 180, flight: 80 };
/** From two tiles south, east and west of him, where the stones have their light. */
const STARS_FROM = [
    [0, -2],
    [2, 0],
    [-2, 0],
];

/** The change itself, seen on whoever is changed: three at once, one over the other. */
const EFFECT = 266;
export const changes = (instance: WorldInstance, at: Position, delays: [number, number, number]): void =>
    [128, 64, 0].forEach((height, nth) => instance.playGraphic(at, EFFECT, height, delays[nth]));

const isPast = (player: Player): boolean => stageOf(player) >= Stage.stonesWorked;

const SEARCHED = 'You search the stone and find that it has some sort of';
export const searchesStone = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { onNatureStone, onSpiritStone } = stateOf(player);
    const isDone = isPast(player);
    const told: Record<number, string> = {
        [STONES.faith]: `${SEARCHED} faith symbol scratched into it.${
            isDone || player.position.equals(FAITH_AT) ? ' This stone seems to be complete somehow.' : ''
        }`,
        [STONES.nature]: `${SEARCHED} nature symbol scratched into it.${isDone || onNatureStone ? ' This stone seems to be complete in some way.' : ''}`,
        [STONES.spirit]: `${SEARCHED} spirit symbol scratched into it.${isDone || onSpiritStone ? ' This stone seems to be complete in some way.' : ''}`,
    };
    await dialogue([player], [text => told[object.objectId]]);
};

const says = async (player: Player, filliman: Npc | undefined, tree: DialogueTree): Promise<void> => {
    if (filliman) {
        await whileHeard(player, filliman, () => talksWith(player, filliman, tree));
    }
};

const isDriedUp = async (player: Player): Promise<void> => {
    player.sendMessage('The fungus seems to be quite old and dry, not fresh.');
    const wasThere = !!atHisCamp();
    const filliman = await comes(player);
    await says(player, filliman, [
        ...(wasThere ? [] : ([text => `<col=0000ff>~ Filliman Tarlock suddenly appears! ~`] as DialogueTree)),
        filliman => [
            Mood.neutral,
            `Hmm, that dried up fungus doesn't really represent nature does it? Did you pick it yourself? Go and get a fresh one!`,
        ],
    ]);
};

/** Something laid upon the nature stone or the spirit stone. */
export const laysOnStone = async ({ player, object, item }: ItemOnObjectAction): Promise<void> => {
    const isNature = object.objectId === STONES.nature;
    const isTaken = TAKES[isNature ? STONES.nature : STONES.spirit].some(key => gameId(key) === item.itemId);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.playAnimation(REACHES_DOWN);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    const { onNatureStone, onSpiritStone } = stateOf(player);
    if (isPast(player) || (isNature ? onNatureStone : onSpiritStone)) {
        player.sendMessage('This stone seems to be complete already.');
        return;
    }
    if (!isTaken) {
        player.sendMessage('You try to place the item onto the stone, but it just moves off.');
        await says(player, atHisCamp(), [filliman => [Mood.neutral, `Hmm, that doesn't seem quite right.`]]);
        return;
    }
    if (isNature && stageOf(player) < Stage.pickedFungus) {
        await isDriedUp(player);
        return;
    }
    if (player.removeFirstItem(item.itemId) === -1) {
        return;
    }
    update(player, isNature ? { onNatureStone: true } : { onSpiritStone: true });
    // It lies there for a moment, and may be taken back up
    player.instance.spawnWorldItem({ itemId: item.itemId, amount: 1 }, new Position(object.x, object.y, object.level), {
        owner: player,
        expires: LIES_FOR,
    });
    const what = isNature ? 'the fungus' : item.itemId === gameId(SPELL) ? 'the spell scroll' : 'the used spell scroll';
    player.sendMessage(`The stone seems to absorb ${what}.`);
    // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has him say nothing to it
    await says(player, atHisCamp(), [filliman => [Mood.happy, `Aha, yes, that seems right well done!`]]);
};

/** "I think I've solved the puzzle!": the third thing is the player, blessed, upon the stone of faith. */
export const solvesPuzzle = async (player: Player, filliman: Npc): Promise<void> => {
    if (stageOf(player) !== Stage.shownFungus) {
        return;
    }
    const { onNatureStone, onSpiritStone } = stateOf(player);
    filliman.playAnimation(CASTS);
    const isRight = onNatureStone && onSpiritStone && player.position.equals(FAITH_AT);
    player.playSound('rs:sound/spirit_transform_start', 1, isRight ? 30 : 0);
    if (!isRight) {
        await activeWorld.ticks(2);
        if (player.inWorld) {
            await talksWith(player, filliman, [
                filliman => [
                    Mood.neutral,
                    `Hmm, something still doesn't seem right. I think we need something more before we can continue.`,
                ],
            ]);
        }
        return;
    }
    const at = filliman.position;
    for (const [dx, dy] of STARS_FROM) {
        flies(STAR, new Position(at.x + dx, at.y + dy, at.level), at, filliman.instance);
    }
    if (!(await waitsThere(player, 1))) {
        return;
    }
    reach(player, Stage.stonesWorked);
    changes(filliman.instance, at, [40, 35, 30]);
    player.playSound('rs:sound/bloom_pears', 1, 30);
    await talksWith(player, filliman, [
        filliman => [
            Mood.happy,
            `Aha, everything seems to be in place! You can come through now into the grotto for the final section of my transformation.`,
        ],
    ]);
};
