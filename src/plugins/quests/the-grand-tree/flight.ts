import { PASS } from '@engine/action/hook/action-hook';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { makesRoomFor } from '@plugins/quests/makes-room';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { nearestTo } from './people';
import { TOP_OF_TREE } from './prison';
import { ERRDO, Stage, stageOf } from './stages';

/** Captain Errdo flies whoever is let out of the prison to Karamja, and no farther: gnome_glider.rs2. UNVERIFIED (CQ-119). */
const CRASHES_AT = new Position(2917, 3058, 0);
const [WEST, EAST] = [2909, 2926];
const isAtWreck = ({ x, y }: Position): boolean => x >= WEST && x <= EAST && y >= 3050 && y <= 3066;

/**
 * As Old School has it since: that Penwie is on Karamja, charting it, came with him on 7 August 2006. Lost City, of May 2006, has "Looks like
 * we'll be heading back by foot." alone.
 */
const HAS_CRASHED: DialogueTree = [
    pilot => [Mood.sad, `Sorry about that.`],
    pilot => [
        Mood.angry,
        `That turbulence over the Karamja Volcano was a bit unexpected, and the area round here isn't well suited for emergency landing. Still! we're still alive that's the main thing. Are you OK?`,
    ],
    player => [Mood.neutral, `I'm fine, I can't say the same for your glider!`],
    pilot => [
        Mood.sad,
        `I don't think I can fix this. Looks like we'll be heading back by foot. I might see if I can find Penwie while I'm here, I believe he's charting the area.`,
    ],
    player => [Mood.neutral, `Where's the shipyard from here?`],
    pilot => [Mood.neutral, `I think I saw some buildings on the coast east of here while we were crashing. I'd have a look there.`],
    pilot => [Mood.neutral, `Take care adventurer!`],
    player => [Mood.neutral, `Take care little man.`],
];

const fliesOff = async (player: Player): Promise<void> => {
    // He strolls about his wreck, and would speak from under whoever lands on him
    if (!(await makesRoomFor(player, CRASHES_AT))) {
        return;
    }
    const lands = evenIfTheyLeave(player, () => player.teleport(CRASHES_AT.copy()));
    lands();
    await onObstacle(player, () => pDelay(4));
    if (player.inWorld) {
        await dialogue([player, { npc: nearestTo(CRASHES_AT, player, ERRDO, 8) ?? ERRDO, key: 'pilot', minds: 'any' }], HAS_CRASHED);
    }
};

const offersFlight = (flies: () => void): DialogueTree => [
    pilot => [Mood.neutral, `Hi, the King said that you need to leave?`],
    player => [Mood.sad, `Apparently humans are invading!`],
    pilot => [Mood.angry, `I find that hard to believe!\nI have lots of human friends.`],
    player => [Mood.sad, `I don't understand it either!`],
    pilot => [Mood.neutral, `So where to?`],
    options => [
        `Take me to Karamja please!`,
        [
            player => [Mood.happy, `Take me to Karamja please!`],
            // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has "OK! You're the boss!" and "a rough ride!"
            pilot => [Mood.happy, `Okay, you're the boss!\nHold on tight, it'll be a rough ride.`],
            execute(flies),
        ],
        `Not anywhere for now!`,
        [player => [Mood.neutral, `Not anywhere for now!`], pilot => [Mood.neutral, `Okay. I'll be here for when you're ready.`]],
    ],
];

/** Asked before Gnome Air's own talk. */
export const talkToErrdo: npcInteractionActionHandler = ({ player, npc }) => {
    const people = [player, { npc, key: 'pilot' }];
    const stage = stageOf(player);
    if (stage === Stage.outOfPrison && areaContains(TOP_OF_TREE, npc.position)) {
        let isOff = false;
        return dialogue(
            people,
            offersFlight(() => (isOff = true)),
        ).then(isOver => (isOver && isOff ? fliesOff(player) : undefined));
    }
    if (!isAtWreck(npc.position) || stage < Stage.outOfPrison) {
        return PASS;
    }
    return dialogue(
        people,
        stage === Stage.outOfPrison
            ? [
                  player => [Mood.neutral, `Where's the shipyard from here?`],
                  pilot => [Mood.neutral, `It's east of here. I think I saw some buildings on the coast while we were crashing...`],
              ]
            : [pilot => [Mood.sad, `I don't think I can fix this.\nLooks like I'll be heading back by foot.`]],
    );
};
