import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Imperial Guard's camp in Burthorpe, which goes on by itself: ten soldiers drill as one with their sergeant, two beat dummies while
 * another sergeant shouts at them, and three eat round a fire. Lost City 377's death_soldier.rs2, with the times and movements of eight
 * OSRS recordings (3247 and 3250 for a thousand ticks and more): the drill every fifth tick with a block Lost City does not have, a blow
 * at a dummy every 4 to 6, a bite every 5 to 10, and a shout every 26 to 46, though of 78 turns to shout 20 went by without one. The nearer
 * of the two answers it two ticks later. What the soldiers in training say to a click is recorded in 3250, as is the Latin of those who
 * walk about, with three of its lines and two of its answers.
 */
const DRILL_SERGEANT = 'rs:sergeant';
const DRILLING = 'rs:soldier:1063';
const TRAINING_SERGEANT = 'rs:sergeant:1062';
const TRAINING = 'rs:soldier:1064';
const EATING = ['rs:soldier:1066', 'rs:soldier:1067', 'rs:soldier:1068'];
const WALKING_ABOUT = 'rs:soldier:1065';
const WOUNDED = 'rs:soldier:1069';

/** human_unarmedpunch, human_unarmedkick, human_unarmedblock and human_unarmed_def */
const PUNCH = 422;
const KICK = 423;
const DRILL = [PUNCH, KICK, 424, 425];
const DRILL_TICKS = 5;
/** The soldiers do it after the sergeant, in the client's cycles. */
const DRILL_FOLLOWS = 40;

const BLOW_TICKS = [4, 6] as const;
/** sitting_eating */
const EATS = 1145;
const EATS_TICKS = [5, 10] as const;

const SHOUTS = [
    'I want to see you sweat soldier!',
    'Put your back into it soldier!',
    'That dummy is the enemy. Kill it!',
    'Keep it up soldier!',
    'Good work soldier!',
    "You're not out for a sunday stroll soldier!",
    'Work it!',
    'My daughter can hit harder than that!',
    'Push it!',
    'Well done soldier!',
];
/** emote_yes */
const NODS = 855;
const SILENT_ONE_IN = 4;
const TURNS_FIRST = 2;
const ANSWERS_AFTER = 2;
/** From one shout to the next, less what the shout itself takes. */
const SHOUT_TICKS = [26 - TURNS_FIRST - ANSWERS_AFTER, 46 - TURNS_FIRST - ANSWERS_AFTER] as const;

/** As far as a sergeant's men are from them. */
const WITHIN = 5;

const pick = <T>(from: readonly T[]): T => from[randomBetween(0, from.length - 1)];
const waits = (npc: Npc, ticks: number): Promise<void> => npc.tickQueue.requestTicks({ ticks, pausable: true });
const menOf = (sergeant: Npc, key: string): Npc[] =>
    activeWorld.findNearbyNpcs(sergeant.position, WITHIN * 2 + 1, sergeant.instance.instanceId).filter(npc => npc.key === key);

/** Has an NPC do something again and again, for as long as it is there: a wait, and then the thing. */
const byItself =
    ([least, most]: readonly [number, number], does: (npc: Npc) => void | Promise<void>): npcInitActionHandler =>
    async ({ npc }) => {
        try {
            for (;;) {
                await waits(npc, randomBetween(least, most));
                await does(npc);
            }
        } catch {
            // Gone from the world
        }
    };

const drills = (sergeant: Npc): void => {
    const id = pick(DRILL);
    sergeant.playAnimation(id);
    menOf(sergeant, DRILLING).forEach(soldier => soldier.playAnimation({ id, delay: DRILL_FOLLOWS }));
};

const shouts = async (sergeant: Npc): Promise<void> => {
    const [soldier] = menOf(sergeant, TRAINING).sort(
        (a, b) =>
            a.position.distanceBetween(sergeant.position) - b.position.distanceBetween(sergeant.position) || a.position.y - b.position.y,
    );
    if (!soldier || randomBetween(1, SILENT_ONE_IN) === 1) {
        return;
    }
    // Stands still for it
    sergeant.haltRandomMovement();
    sergeant.face(soldier.position);
    try {
        await waits(sergeant, TURNS_FIRST);
        sergeant.say(pick(SHOUTS));
        await waits(sergeant, ANSWERS_AFTER);
        soldier.say('Yes sir!');
        soldier.playAnimation(NODS);
    } finally {
        sergeant.resumeWandering();
    }
};

/** Talk-to with one who does not turn to the player; a quest that speaks through them answers alone. */
const unturned = (npcs: string | string[], handler: NpcInteractionActionHook['handler']): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    priority: -20,
    mayPass: true,
    handler,
});
const isBusy = (npcs: string | string[], line: string): NpcInteractionActionHook =>
    unturned(npcs, ({ player }) => player.sendMessage(line));

const LATIN = [
    [Mood.neutral, 'Furnulum pani nolo.'],
    [Mood.angry, 'Ne auderis delere orbem rigidum meum!'],
    [Mood.neutral, 'Mihi ignosce. Cum homine de cane debeo congredi.'],
    [Mood.neutral, 'Carpe Diem!'],
    [Mood.angry, 'Vacca foeda.'],
    [Mood.scared, 'Di! Ecce hora! Uxor mea me necabit!'],
    [Mood.confused, 'Te audire non possum. Musa sapientum fixa est in aure.'],
    [Mood.neutral, 'Nemo dat quod non habet.'],
    [Mood.neutral, 'Die dulci fruere.'],
    [Mood.neutral, 'Da mihi sis bubulae frustrum assae, solana tuberosa in modo Gallico fricta, ac quassum lactatum coagulatum crassum.'],
    [Mood.neutral, 'Cogito Ergo Sum.'],
    [Mood.angry, 'Utinam barbari spatium proprium tuum invadant!'],
    [Mood.angry, 'Corripe Cervisiam!'],
    [Mood.neutral, 'Vescere bracis meis.'],
    [Mood.laugh, 'Braccae tuae aperiuntur.'],
    [Mood.neutral, 'Meliora Cogito.'],
    [Mood.neutral, 'Noli me vocare, ego te vocabo.'],
    [Mood.angry, 'Fac ut vivas.'],
    [Mood.neutral, 'Cave ne ante ullas catapultas ambules.'],
    [Mood.confused, 'Latine loqui coactus sum.'],
    [Mood.neutral, 'Raptus regaliter.'],
    [Mood.neutral, 'Sona si Latine loqueris.'],
    [Mood.neutral, 'Quantum materiae materietur marmota monax si marmota monax materiam possit materiari?'],
    [Mood.neutral, 'Errare humanum est.'],
    [Mood.angry, 'Fac ut gaudeam.'],
] as const;
const PUZZLED: DialogueTree[] = [
    [player => [Mood.confused, 'Are you insulting me in Latin?'], npc => [Mood.happy, 'Yes!'], player => [Mood.sad, 'Hmm...']],
    [player => [Mood.confused, 'Er...']],
    [player => [Mood.confused, 'OK...']],
    [player => [Mood.confused, 'What?!']],
    [player => [Mood.confused, 'Huh?!']],
];

const latin = (): DialogueTree => {
    const [face, line] = pick(LATIN);
    return [player => [Mood.neutral, 'Hi!'], npc => [face, line], ...pick(PUZZLED)];
};

const wounded: DialogueTree = [
    player => [Mood.confused, 'Are you OK?'],
    npc => [Mood.sad, 'Urrrgggh.....'],
    npc => [Mood.neutral, "I'll be OK, the trolls only leave the plateau at nightfall. The guys are bringing a stretcher shortly."],
    player => [Mood.neutral, "As long as you're sure."],
    npc => [
        Mood.sad,
        "It's my own fault really, I was having a walk and wandered past the danger sign. The trolls throw rocks down at any one who goes up the path!",
    ],
    npc => [Mood.shock, "Don't go up there!"],
    player => [Mood.neutral, 'OK, thanks for the warning.'],
];

export default {
    pluginId: 'rs:burthorpe_training_camp',
    hooks: [
        { type: 'npc_init', npcs: DRILL_SERGEANT, handler: byItself([DRILL_TICKS, DRILL_TICKS], drills) },
        { type: 'npc_init', npcs: TRAINING_SERGEANT, handler: byItself(SHOUT_TICKS, shouts) },
        { type: 'npc_init', npcs: TRAINING, handler: byItself(BLOW_TICKS, soldier => soldier.playAnimation(pick([PUNCH, KICK]))) },
        { type: 'npc_init', npcs: EATING, handler: byItself(EATS_TICKS, soldier => soldier.playAnimation(EATS)) },
        isBusy([DRILL_SERGEANT, TRAINING_SERGEANT], 'The Sergeant is busy training the soldiers.'),
        isBusy([DRILLING, TRAINING], 'The soldier is busy training.'),
        isBusy(EATING, 'The soldier is busy eating.'),
        plainTalk(WALKING_ABOUT, latin),
        unturned(WOUNDED, async ({ player, npc }) => {
            await dialogue([player, { npc, key: 'npc', minds: 'no' }], wounded);
        }),
    ],
} as ContentPlugin;
