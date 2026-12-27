import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { standDown, turnOn } from '@plugins/combat/core/turn-on';
import { INVISIBLE_WALL, stepThrough } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import type { LandscapeObject } from '@runejs/filestore';
import { nearestTo } from './people';
import { Stage, stageOf } from './stages';

/** The shipyard on Karamja: its gate, the man at it who wants a word, and its workers. shipyardworker.rs2, quest_grandtree.rs2. UNVERIFIED (CQ-119). */
export const GATE = { left: 2438, right: 2439 } as const;
export const GATE_WORKER = 'rs:shipyard_worker:675';
export const WORKERS = ['rs:shipyard_worker', 'rs:shipyard_worker:39', GATE_WORKER];
/** Who looks the same, and can fight: he at the gate has no Attack among his options, and Old School has him become another for it too. */
const FIGHTS_AS = 'rs:shipyard_worker';

const SWUNG = { near: 49, far: 50 } as const;
const SOUTH = 3;
const STANDS_OPEN = standsFor(3);
const SEES_WITHIN = 5;

const passesGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { instance } = player;
    const isOutside = player.position.x < object.x;
    const at = (id: number): LandscapeObject | null => {
        const y = object.y + (id === object.objectId ? 0 : id === GATE.left ? -1 : 1);
        return activeWorld.findObjectAtLocation(player, id, new Position(object.x, y, 0)).object;
    };
    const [left, right] = [at(GATE.left), at(GATE.right)];
    stepThrough(player, new Position(isOutside ? object.x : object.x - 1, object.y, 0));
    const swung = left
        ? ([
              { ...left, objectId: SWUNG.near, x: left.x - 1, orientation: SOUTH },
              { ...left, objectId: SWUNG.far, x: left.x - 2, orientation: SOUTH },
          ] as LandscapeObject[])
        : [];
    const shut = [left, right].filter(leaf => leaf !== null);
    const walls = shut.map(leaf => ({ ...leaf, objectId: INVISIBLE_WALL }) as LandscapeObject);
    shut.forEach(leaf => instance.hideGameObject(leaf));
    [...walls, ...swung].forEach(each => instance.spawnGameObject(each));
    void activeWorld.ticks(STANDS_OPEN).then(() => {
        [...swung, ...walls].forEach(each => instance.despawnGameObject(each));
        shut.forEach(leaf => instance.showGameObject(leaf));
    });
    await waitsThere(player, 0);
};

const PASSWORD = ['Ka.', 'Lu.', 'Min.'];
const SYLLABLES = [
    ['Ka.', 'Ko.', 'Ke.'],
    ['Lo.', 'Lu.', 'Le.'],
    ['Mon.', 'Min.', 'Men.'],
];
type Answer = 'passes' | 'angers';

/** Syllable by syllable; what is wrong with it he says at the end. */
const asksPassword = (said: string[], answers: (answer: Answer) => void): DialogueTree => [
    options =>
        SYLLABLES[said.length].flatMap(syllable => {
            const all = [...said, syllable];
            const goesOn = (): DialogueTree => {
                if (all.length < SYLLABLES.length) {
                    return asksPassword(all, answers);
                }
                return all.join() === PASSWORD.join()
                    ? [worker => [Mood.neutral, `Sorry to have kept you.`], execute(() => answers('passes'))]
                    : [worker => [Mood.angry, `You have no idea!`], execute(() => answers('angers'))];
            };
            return [syllable, [player => [Mood.neutral, syllable], leadTo(goesOn)] as DialogueTree];
        }),
];

const holdsUp = (answers: (answer: Answer) => void): DialogueTree => [
    worker => [Mood.angry, `Hey you! What are you up to?`],
    player => [Mood.confused, `I'm trying to open the gate!`],
    worker => [Mood.neutral, `I can see that! Why?`],
    options => [
        `I'm from the Ministry of Health and Safety.`,
        [
            player => [Mood.neutral, `I'm from the Ministry of Health and Safety.`],
            worker => [Mood.neutral, `Never 'erd of 'em.`],
            player => [Mood.angry, `You will respect my authority!`],
            worker => [Mood.angry, `Get out of here before I give you a beating!`],
        ],
        `Glough sent me.`,
        [
            player => [Mood.neutral, `Glough sent me.`],
            worker => [Mood.confused, `Hmm...really? What for?`],
            player => [Mood.angry, `You're wasting my time! Take me to your superior!`],
            worker => [Mood.neutral, `OK. Password.`],
            ...asksPassword([], answers),
        ],
        `I'm just looking around.`,
        [
            player => [Mood.neutral, `I'm just looking around.`],
            worker => [Mood.angry, `This ain't a museum!\nLeave now!`],
            player => [Mood.angry, `I'll leave when I choose!`],
            worker => [Mood.angry, `Well you're not on the list so you're not coming in. Go away.`],
            player => [Mood.angry, `Well I'll just stand here then until you let me in.`],
            worker => [Mood.angry, `You do that!`],
            player => [Mood.angry, `I will!`],
            worker => [Mood.angry, `Yeah?`],
            player => [Mood.angry, `Yeah!`],
            worker => [Mood.angry, `....`],
            player => [Mood.angry, `...`],
            player => [Mood.angry, `So are you going to let me in then?`],
            worker => [Mood.angry, `No.`],
            player => [Mood.angry, `...`],
            worker => [Mood.angry, `....`],
            player => [Mood.neutral, `You bored yet?`],
            worker => [Mood.angry, `No. I can stand here all day.`],
            player => [Mood.angry, `...`],
            worker => [Mood.angry, `....`],
            player => [Mood.neutral, `Alright you win. I'll find another way in.`],
            worker => [Mood.angry, `No you won't.`],
            player => [Mood.angry, `Yes I will.`],
            worker => [Mood.angry, `I'm not starting that again. Maybe if I ignore you you'll go away...`],
        ],
    ],
];

/** Whom the man at the gate has been set upon last, while he is another for it. */
const angeredBy = new WeakMap<Npc, Player>();

/** Himself again once it is over, if he has not been killed: then he comes back as himself. Set upon another meanwhile, he is theirs. */
const setsUpon = async (worker: Npc, player: Player): Promise<void> => {
    if (!turnOn(worker, player, { as: FIGHTS_AS })) {
        return;
    }
    angeredBy.set(worker, player);
    do {
        await activeWorld.ticks(1);
    } while (worker.exists && !isDying(worker) && combatStateOf(worker).target === player);
    if (angeredBy.get(worker) !== player) {
        return;
    }
    angeredBy.delete(worker);
    if (worker.exists && !isDying(worker)) {
        standDown(worker, player, { as: GATE_WORKER });
    }
};

/** The man at the gate, whoever he fights just then. */
const gateMan = (player: Player): Npc | undefined => {
    const workers = [GATE_WORKER, FIGHTS_AS].map(key => nearestTo(player.position, player, key, SEES_WITHIN));
    return workers.find(worker => worker && (worker.key === GATE_WORKER || angeredBy.has(worker)));
};

export const opensGate = async (action: ObjectInteractionAction): Promise<void> => {
    const { player, object } = action;
    // Out by it anybody may, whom a charter ship brought say, though Lost City locks it from within as well
    const isOutside = player.position.x < object.x;
    if (isOutside && stageOf(player) < Stage.outOfPrison) {
        await dialogue([player], [text => `The gate is locked.`]);
        return;
    }
    const worker = isOutside ? gateMan(player) : undefined;
    if (!worker) {
        await passesGate(action);
        return;
    }
    let answer: Answer | null = null;
    const isOver = await dialogue(
        [player, { npc: worker, key: 'worker' }],
        holdsUp(given => (answer = given)),
    );
    if (!isOver || !answer) {
        return;
    }
    if (answer === 'angers') {
        await setsUpon(worker, player);
    } else if (await waitsThere(player, 3)) {
        await passesGate(action);
    }
};

/** What one of them says, at whatever stage: one of fifteen. OSRS's transcript matches. */
const TALKS: DialogueTree[] = [
    [player => [Mood.neutral, `You look busy!`], worker => [Mood.sad, `We need double the men to get\nthis order out on time!`]],
    [
        worker => [Mood.neutral, `What do you want?`],
        player => [Mood.angry, `Is that any way to talk to your new superior?`],
        worker => [Mood.shock, `Oh, I'm sorry, I didn't realise!`],
    ],
    [
        player => [Mood.neutral, `Quite an impressive set up!`],
        worker => [Mood.neutral, `It needs to be.\nThere's no other way to build a fleet of this size!`],
    ],
    [
        worker => [Mood.angry, `Ouch!`],
        player => [Mood.confused, `What's wrong?!`],
        worker => [Mood.sad, `I cut my finger!`],
        worker => [Mood.sad, `Do you have a bandage?`],
        player => [Mood.sad, `I'm afraid not.`],
        worker => [Mood.neutral, `That's ok, I'll use my shirt.`],
    ],
    [
        worker => [Mood.neutral, `Hello there. I haven't seen you before?`],
        player => [Mood.happy, `I'm new!`],
        worker => [Mood.neutral, `Well it's hard work, but the pay is good.`],
    ],
    [player => [Mood.neutral, `Looks like hard work?`], worker => [Mood.neutral, `I like to keep busy.`]],
    [
        player => [Mood.happy, `Quite a few ships you're building!`],
        worker => [Mood.happy, `This is just the start!\nThe completed fleet will be awesome!`],
    ],
    [
        worker => [Mood.happy, `Hello matey!`],
        player => [Mood.neutral, `How are you?`],
        worker => [Mood.sad, `Tired!`],
        player => [Mood.neutral, `You shouldn't work so hard!`],
    ],
    [
        player => [Mood.neutral, `What are you building?`],
        worker => [Mood.laugh, `Are you serious?`],
        player => [Mood.laugh, `Of course not!\nYou're obviously building a boat.`],
    ],
    [
        player => [Mood.neutral, `How are you?`],
        worker => [Mood.angry, `Too busy to waste time gossiping!`],
        player => [Mood.shock, `Touchy!`],
    ],
    [
        // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has "I've had enough of this!"
        worker => [Mood.angry, `I'm getting tired of this!`],
        player => [Mood.shock, `What?`],
        worker => [Mood.angry, `Breaking my back for pennies! It's just not on!`],
    ],
    [
        worker => [Mood.neutral, `Hello there,\nare you too lazy to work as well?`],
        player => [Mood.confused, `Something like that.`],
        worker => [Mood.happy, `I'm just sun bathing!`],
    ],
    [worker => [Mood.neutral, `No time to talk\nwe've a fleet to build!`]],
    [worker => [Mood.neutral, `Can I help you?`], player => [Mood.neutral, `I'm just looking around.`]],
    [
        player => [Mood.neutral, `So where are you sailing?`],
        worker => [Mood.neutral, `What do you mean?`],
        player => [Mood.laugh, `Don't worry, just kidding!`],
        worker => [Mood.neutral, `Well there's plenty of work to be done,\nso if you don't mind...`],
        player => [Mood.neutral, `Of course. Sorry to have disturbed you.`],
    ],
];
export const talkToWorker = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'worker' }], [player => [Mood.neutral, `Hello.`], ...TALKS[Math.floor(random() * TALKS.length)]]);
};
