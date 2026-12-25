import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, isDying, setHitpoints } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The killerwatts' plane, through the rift in Professor Oddenstein's portal machine on Draynor Manor's top floor, there
 * to be seen once Ernest the Chicken is done. His warnings are the OSRS wiki's Transcript:Professor Oddenstein, its
 * "Historical dialogue" with them (the one on flashing lights went on 21 February 2024); the tiles are 2009scape's.
 *
 * UNVERIFIED (KW-1): the faces, neutral; no recording has the talk. A video of anybody entering would settle them.
 */
const ODDENSTEIN = 'rs:professor_oddenstein';
const PLANE = new Position(2677, 5215, 2);
const MANOR = new Position(3110, 3363, 2);
/** Kept in the save: the player asked not to be warned of the flashing lights again. */
const WARNED_KEY = 'killerwattPlaneWarned';

const wearsBoots = (player: Player): boolean =>
    player.equipment.items.some(worn => worn?.itemId === findItem('rs:insulated_boots')?.gameId);

/** The professor's warnings; true when the player still wants to go in. */
const warned = async (player: Player): Promise<boolean> => {
    const professor =
        activeWorld.npcList.find(
            npc =>
                npc?.key === ODDENSTEIN &&
                npc.instanceId === player.instance.instanceId &&
                npc.position.withinInteractionDistance(player.position, 14),
        ) ?? ODDENSTEIN;
    let goes = false;
    const go = execute(() => (goes = true));
    const say = (tree: DialogueTree) => dialogue([player, { npc: professor, key: 'oddenstein' }], tree);

    if (!player.savedMetadata[WARNED_KEY]) {
        await say([
            oddenstein => [
                Mood.neutral,
                `${player.username} before you go through there I must warn you that there are flashing lights and strobe effects on the other side. If you are an epilepsy sufferer you must NOT enter! Do you still want to go through?`,
            ],
            options => [
                'Yes I still want to go in.',
                [player => [Mood.neutral, 'Yes I still want to go in.'], oddenstein => [Mood.neutral, 'All right. Good luck then.'], go],
                "Yes I want to go in and don't show me this message again.",
                [
                    player => [Mood.neutral, "Yes I want to go in and don't show me this message again."],
                    execute(() => (player.savedMetadata[WARNED_KEY] = true)),
                    oddenstein => [Mood.neutral, 'All right. Good luck then.'],
                    go,
                ],
                'No, I dont want to go in.',
                [
                    player => [Mood.neutral, 'No, I dont want to go in.'],
                    oddenstein => [Mood.neutral, "That's a good decision, if you ask me."],
                ],
            ],
        ]);
        if (!goes) {
            return false;
        }
    }
    if (wearsBoots(player)) {
        return true;
    }
    goes = false;
    await say([
        oddenstein => [Mood.neutral, 'Errr, just before you go through there...'],
        player => [Mood.neutral, "What's the problem?"],
        oddenstein => [
            Mood.neutral,
            'That portal opens into a plane populated with some very shocking creatures. You should wear some kind of insulated armour before going there.',
        ],
        options => [
            'Where can I get insulated armour from?',
            [
                player => [Mood.neutral, 'Where can I get insulated armour from?'],
                oddenstein => [
                    Mood.neutral,
                    'Well there were some pretty tough people here last week. Said they were Slayer Masters. They were planning on making some protective boots. You should speak to one of them.',
                ],
                options => [
                    "Thanks, I'll do that.",
                    [player => [Mood.neutral, "Thanks, I'll do that."], oddenstein => [Mood.neutral, 'No problem. See you later.']],
                    "I don't want to run around after Slayer Masters, I'm going through.",
                    [
                        player => [Mood.neutral, "I don't want to run around after Slayer Masters, I'm going through."],
                        oddenstein => [Mood.neutral, "Fair enough, just don't say I didn't warn you"],
                        go,
                    ],
                ],
            ],
            "Thanks, I think I'll stay here for a while then.",
            [player => [Mood.neutral, "Thanks, I think I'll stay here for a while then."]],
            "Thanks for the warning, but I'm not scared of any monster.",
            [
                player => [Mood.neutral, "Thanks for the warning, but I'm not scared of any monster."],
                oddenstein => [Mood.neutral, "Ok. Just don't say I didn't warn you"],
                go,
            ],
        ],
    ]);
    return goes;
};

const enterRift: objectInteractionActionHandler = async ({ player }) => {
    if (await warned(player)) {
        player.teleport(PLANE.copy());
    }
};

const goHome: objectInteractionActionHandler = ({ player }) => player.teleport(MANOR.copy());

/**
 * A killerwatt drifts as a ball (3202) until somebody strikes it; then it is a biped (3201) that fights, with what the
 * blow left it, and with nobody to fight it is a ball again (2009scape; the sound by its name, killerwatt_transforms).
 */
const BALL = 'rs:killerwatt:3202';
const BIPED = 'rs:killerwatt';
// UNVERIFIED (MT-64), heard in no recording and on no film: killerwatt_transforms by Jagex's name for the sound alone.
const TRANSFORM_SOUND = 582;

const calmDown = async (killerwatt: Npc): Promise<void> => {
    try {
        do {
            await killerwatt.tickQueue.requestTicks({ ticks: 1, type: QueueType.SOFT });
        } while (combatStateOf(killerwatt).target !== null || isDying(killerwatt));
        killerwatt.changeType(BALL);
    } catch {
        // Killed
    }
};

const rouse: combatHitActionHandler = ({ source, target }) => {
    if (!isNpc(target) || target.key !== BALL || !source || !isPlayer(source) || hitpointsOf(target) <= 0) {
        return;
    }
    const left = hitpointsOf(target);
    source.playSound(TRANSFORM_SOUND);
    if (turnOn(target, source, { as: BIPED })) {
        setHitpoints(target, left);
        void calmDown(target);
    }
};

export default {
    pluginId: 'rs:killerwatts',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: ['rs:object/11354', 'rs:object/11355'],
            options: ['enter'],
            walkTo: true,
            handler: enterRift,
        },
        { type: 'object_interaction', objectIds: 'rs:object/11356', options: ['enter'], walkTo: true, handler: goHome },
        { type: 'combat_hit', targets: 'npc', sources: 'player', npcs: BALL, handler: rouse },
    ],
};
