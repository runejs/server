import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { isDone } from '@plugins/quests/the-grand-tree/stages';
import { CLIMB, onObstacle, pDelay } from '@plugins/skills/agility/obstacles';

/**
 * The spirit trees of the Gnome Stronghold, the Tree Gnome Village, the woods north of Varrock and the Battlefield of Khazard, by Lost City
 * 377's spirit_tree.rs2 and the OSRS wiki's transcript. They carry only the gnomes' friends. The Stronghold's does so for whoever has finished
 * The Grand Tree; the others wait for Tree Gnome Village, which is not built, and so nobody comes back by them yet.
 *
 * The box before the journey, clicked on, is on a film of 16 August 2006 (Yb53SKVt7z8, 427 s). That one is there two ticks after reaching for the
 * tree is OSRS's, 27 journeys of 27, as is where one stands then (recordings 1694, 1698, 3998); Lost City has one tick.
 */
const STRONGHOLD = 1293;
const OTHERS = ['rs:object/1294', 'rs:object/1317'] as const;

const TREES = {
    'Tree Gnome Village.': new Position(2542, 3170, 0),
    'Forest north of Varrock.': new Position(3179, 3507, 0),
    'Battlefield of Khazard.': new Position(2555, 3259, 0),
} as const;

const isSilent = ({ player }: ObjectInteractionAction): Promise<boolean> =>
    dialogue([player], [text => "The tree doesn't feel like talking."]);

const travels = async (player: Player, to: Position): Promise<void> => {
    const lands = evenIfTheyLeave(player, () => player.teleport(to.copy()));
    await onObstacle(player, async () => {
        player.playAnimation(CLIMB);
        await pDelay(1);
        lands();
    });
};

const talksToFriend = async (player: Player): Promise<void> => {
    let to: Position | undefined;
    const goes = Object.entries(TREES).flatMap(([name, at]) => [name, [execute(() => (to = at))]]);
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
    if (!(await dialogue([player], tree)) || !to) {
        return;
    }
    const isOff = await dialogue(
        [player],
        [text => `You place your hands on the dry tough bark of the spirit tree, and\nfeel a surge of energy run through your veins.`],
    );
    if (isOff) {
        await travels(player, to);
    }
};

const clicked = { type: 'object_interaction', options: 'talk-to', walkTo: true } as const;

export default {
    pluginId: 'rs:spirit_trees',
    hooks: [
        {
            ...clicked,
            objectIds: `rs:object/${STRONGHOLD}`,
            handler: action => (isDone(action.player) ? talksToFriend(action.player) : isSilent(action)),
        },
        { ...clicked, objectIds: [...OTHERS], handler: isSilent },
    ],
} satisfies ContentPlugin;
