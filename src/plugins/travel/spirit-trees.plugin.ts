import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { breakFragile } from '@plugins/items/teleports/crossing';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { isDone } from '@plugins/quests/the-grand-tree/stages';
import { isFriendOfGnomes } from '@plugins/quests/tree-gnome-village/stages';
import { CLIMB, onObstacle, pDelay } from '@plugins/skills/agility/obstacles';

/**
 * The spirit trees of the Gnome Stronghold, the Tree Gnome Village, the woods north of Varrock and the Battlefield of Khazard, by Lost City
 * 377's spirit_tree.rs2 and the OSRS wiki's transcript. They carry only the gnomes' friends: the village's and the young ones whoever has
 * finished Tree Gnome Village, and "you can't use the Gnome Stronghold Spirit Tree until you've completed the Grand Tree Quest" (salmoneus.net,
 * 7 November 2006). The young ones go to the village alone.
 *
 * The box before the journey, clicked on, is on a film of 16 August 2006 (Yb53SKVt7z8, 427 s). That one is there two ticks after reaching for the
 * tree is OSRS's, 27 journeys of 27, as is where one stands then (recordings 1694, 1698, 3998); Lost City has one tick.
 */
const STRONGHOLD = 'rs:object/1293';
const VILLAGE = 'rs:object/1294';
const YOUNG = 'rs:object/1317';

const AT = {
    village: new Position(2542, 3170, 0),
    varrock: new Position(3179, 3507, 0),
    battlefield: new Position(2555, 3259, 0),
    stronghold: new Position(2461, 3444, 0),
} as const;
const FROM_STRONGHOLD = {
    'Tree Gnome Village.': AT.village,
    'Forest north of Varrock.': AT.varrock,
    'Battlefield of Khazard.': AT.battlefield,
};
const FROM_VILLAGE = {
    'Battlefield of Khazard.': AT.battlefield,
    'Forest north of Varrock.': AT.varrock,
    'Gnome stronghold.': AT.stronghold,
};

const isSilent = ({ player }: ObjectInteractionAction): Promise<boolean> =>
    dialogue([player], [text => "The tree doesn't feel like talking."]);

const travels = async (player: Player, to: Position): Promise<void> => {
    const lands = evenIfTheyLeave(player, () => {
        player.teleport(to.copy());
        // Lost City's spirit_tree.rs2 breaks the plague sample here too
        breakFragile(player);
    });
    await onObstacle(player, async () => {
        player.playAnimation(CLIMB);
        await pDelay(1);
        lands();
    });
};

/** Hands on the bark, and off. */
const touches = async (player: Player, to: Position): Promise<void> => {
    const isOff = await dialogue(
        [player],
        [text => `You place your hands on the dry tough bark of the spirit tree, and\nfeel a surge of energy run through your veins.`],
    );
    if (isOff) {
        await travels(player, to);
    }
};

const talksToFriend = async (player: Player, trees: Record<string, Position>): Promise<void> => {
    let to: Position | undefined;
    const goes = Object.entries(trees).flatMap(([name, at]) => [name, [execute(() => (to = at))]]);
    const tree: DialogueTree = [
        text => `The tree talks in an old tired voice...`,
        text => `You friend of gnome people, you friend of mine.\nWould you like me to take you somewhere?`,
        options => [
            `No thanks, old tree.`,
            [player => [Mood.neutral, `No thanks, old tree.`]],
            `Where can I go?`,
            [
                player => [Mood.quiz, `Where can I go?`],
                text => `The tree talks again...`,
                text => `You can travel to the trees\nwhich are related to me.`,
                options => goes,
            ],
        ],
    ];
    if ((await dialogue([player], tree)) && to) {
        await touches(player, to);
    }
};

const talksToYoung = async (player: Player): Promise<void> => {
    let goes = false;
    const tree: DialogueTree = [
        text => `The young spirit tree talks...`,
        text => `Hello gnome friend. Would you like to\ntravel to the home of the tree gnomes?`,
        options => [
            `Yes please.`,
            [
                player => [Mood.neutral, `Yes please.`],
                execute(() => {
                    goes = true;
                }),
            ],
            `No thank you.`,
            [player => [Mood.neutral, `No thank you.`]],
        ],
    ];
    if ((await dialogue([player], tree)) && goes) {
        await touches(player, AT.village);
    }
};

const clicked = { type: 'object_interaction', options: 'talk-to', walkTo: true } as const;

export default {
    pluginId: 'rs:spirit_trees',
    hooks: [
        {
            ...clicked,
            objectIds: STRONGHOLD,
            handler: action => (isDone(action.player) ? talksToFriend(action.player, FROM_STRONGHOLD) : isSilent(action)),
        },
        {
            ...clicked,
            objectIds: VILLAGE,
            handler: action => (isFriendOfGnomes(action.player) ? talksToFriend(action.player, FROM_VILLAGE) : isSilent(action)),
        },
        {
            ...clicked,
            objectIds: YOUNG,
            handler: action => (isFriendOfGnomes(action.player) ? talksToYoung(action.player) : isSilent(action)),
        },
    ],
} satisfies ContentPlugin;
