import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import { whenFed } from '@plugins/minigames/chompy-hunt/hunt';
import { classicTalkHooks } from '@plugins/quests/classic-talk';
import { whenOgreArrowsMade } from '@plugins/skills/fletching/ogre-arrows-made';
import { Chest, liftsRock, searchesChest } from './chest';
import { BUGS, FYCIE, talkToBugs, talkToFycie } from './children';
import { CHOMPY_JOURNAL } from './journal';
import { holdsOut, talkToRantz } from './rantz';
import { looksForBirds } from './shoots';
import { SEASONINGS, SPIT, birdOnSpit, seasonsRaw } from './spit';
import { QUEST_ID, Stage, chompyVarps, goesFrom, isDone, update } from './stages';
import { BELLOWS, SWAMP_TOAD, blowsUpToad, fillsBellows } from './toads';
import { BOW, RANTZ, RAW } from './words';

const object = <const Id extends number>(objectId: Id) => `rs:object/${objectId}` as const;
const clicked = { type: 'object_interaction', walkTo: true } as const;

const Cave = { entrance: 3379, exitRight: 3380, exitLeft: 3381 } as const;
const BUBBLES = [object(684), object(735)];
const INSIDE = new Position(2647, 9379, 0);
const OUTSIDE = new Position(2630, 2997, 0);
const entersCave = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('You walk through the cave entrance into a dimly lit cave.');
    player.teleport(INSIDE.copy());
};
/** Of its two halves the left alone says anything, in Lost City's script. */
const leavesCave =
    (line?: string) =>
    ({ player }: ObjectInteractionAction): void => {
        if (line) {
            player.sendMessage(line);
        }
        player.teleport(OUTSIDE.copy());
    };

whenFed(QUEST_ID, hunter => void goesFrom(hunter, Stage.laidToad, Stage.birdHasEaten));
whenOgreArrowsMade(QUEST_ID, maker => {
    if (!isDone(maker)) {
        update(maker, { hasMadeArrows: true });
    }
});

export default {
    pluginId: 'rs:big_chompy_bird_hunting',
    quests: [
        new Quest({
            id: QUEST_ID,
            questTabId: 46,
            name: 'Big Chompy Bird Hunting',
            points: 2,
            journalHandler: CHOMPY_JOURNAL,
            varps: chompyVarps,
            onComplete: {
                /** As on the RuneScape wiki's picture of 18 November 2007, where the lines run on. UNVERIFIED (MT-90): the jingle, which nobody has heard. */
                questCompleteWidget: {
                    title: 'You have completed the Chompy Bird Quest!',
                    pointsText: '2 Quest Points, 262 Fletching',
                    rewardText: ['XP, 1470 Cooking XP, 735', 'Ranged XP', 'Ogre Bow', 'Ability to make Ogre Arrows'],
                    itemId: gameId(BOW),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => {
                    player.skills.addExp('fletching', 262);
                    player.skills.addExp('cooking', 1470);
                    player.skills.addExp('ranged', 735);
                },
            },
        }),
    ],
    hooks: [
        ...classicTalkHooks(RANTZ, QUEST_ID, talkToRantz),
        // In turn after whoever comes to them with a clue scroll
        { type: 'npc_interaction', npcs: FYCIE, options: 'talk', walkTo: true, mayPass: true, handler: talkToFycie },
        { type: 'npc_interaction', npcs: BUGS, options: 'talk', walkTo: true, mayPass: true, handler: talkToBugs },
        { type: 'item_on_npc', npcs: RANTZ, walkTo: true, handler: holdsOut },
        { type: 'npc_init', npcs: RANTZ, handler: looksForBirds },
        // The cave and what is in it
        { ...clicked, objectIds: object(Cave.entrance), options: 'enter', handler: entersCave },
        { ...clicked, objectIds: object(Cave.exitRight), options: 'walk through', handler: leavesCave() },
        {
            ...clicked,
            objectIds: object(Cave.exitLeft),
            options: 'walk through',
            handler: leavesCave('You walk back out of the darkness of the cave into daylight.'),
        },
        { ...clicked, objectIds: object(Chest.shut), options: 'unlock', scriptArriveDelay: true, handler: liftsRock },
        { ...clicked, objectIds: object(Chest.open), options: 'search', handler: searchesChest },
        // Toads
        { type: 'item_on_object', objectIds: BUBBLES, itemIds: BELLOWS, walkTo: true, handler: fillsBellows },
        { type: 'item_on_npc', npcs: SWAMP_TOAD, itemIds: BELLOWS, walkTo: true, handler: blowsUpToad },
        // The bird
        { type: 'item_on_object', objectIds: object(SPIT), walkTo: true, handler: birdOnSpit },
        ...SEASONINGS.map(seasoning => ({ type: 'item_on_item' as const, items: [{ item1: seasoning, item2: RAW }], handler: seasonsRaw })),
    ],
} satisfies ContentPlugin;
