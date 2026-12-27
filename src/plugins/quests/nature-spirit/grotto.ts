import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { freeTileAround } from '@plugins/combat/core/squares';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { comeDown, comes, notUnderstood, talkToFilliman, talksWith } from './filliman';
import { changes } from './ritual';
import {
    BLESSED_SICKLE,
    EMPTY_POUCH,
    FILLED_POUCH,
    FILLIMAN,
    NATURE_SPIRIT,
    QUEST_ID,
    SICKLE,
    Stage,
    isDone,
    reach,
    stageOf,
    stepsOn,
    understandsGhosts,
} from './stages';
import { type Star, flies } from './stars';

/**
 * Filliman's grotto, below his tree: he is called there by searching the water, and is changed, blesses the sickle and ends it all. Each
 * player calls one of their own, whom nobody else sees: his looks are that player's stage (the coordinator, 27 December 2026). Whatever cuts
 * one of the three short leaves the stage as it was, and calling him again begins it anew.
 *
 * quest_druidspirit.rs2 and filliman.rs2, which says of its stars that they do set out from fixed tiles. UNVERIFIED (CQ-113), all of it.
 */
export const GROTTO = { enter: 3516, water: 3520, altar: 3521, exits: [3525, 3526] } as const;
const INSIDE = { x: 3442, y: 9734 };
const OUTSIDE = new Position(3440, 3337, 0);
/** The altar is a level up, on the same tiles. */
const ALTARS_LEVEL = 1;

const STANDS_FOR = 100;
const APPEARS = 'rs:sound/ghast_appear';
const COMES_WITHIN = 5;

const CASTS = 811;
const DIPS = 827;
const BLOOMS = 1100;
const OVER_PLAYER = { id: 264, height: 200 };
const Sound = {
    transform: 'rs:sound/spirit_transform',
    pears: 'rs:sound/bloom_pears',
    fire: 'rs:sound/fire_bolt_all',
} as const;

const star = (landsAt: number): Star => ({ height: 0, landsAt, delay: 30, slope: 180, flight: 46 });
type From = [x: number, y: number, landsAt: number];
const FOR_THE_CHANGE: From[] = [
    [3444, 9742, 32],
    [3444, 9738, 48],
    [3444, 9736, 48],
    [3438, 9742, 32],
    [3439, 9736, 48],
    [3439, 9738, 48],
    [3442, 9735, 48],
];
const FOR_THE_SICKLE: From[] = [
    [3441, 9741, 32],
    [3442, 9741, 48],
    [3441, 9740, 48],
    [3442, 9740, 32],
];
const FOR_THE_END: From[] = [
    [3444, 9742, 42],
    [3442, 9737, 42],
    [3438, 9742, 42],
];
const starsFly = (from: From[], to: Position, player: Player): void =>
    from.forEach(([x, y, landsAt]) => flies(star(landsAt), new Position(x, y, to.level), to, player.personalInstance));

/** The spirit each player has called. */
const called = new WeakMap<Player, Npc>();
/** The world's tick in which each goes, unless somebody is talking with him. */
const goesAt = new WeakMap<Npc, number>();
const isBusy = new WeakSet<Npc>();

const stays = (spirit: Npc): void => {
    goesAt.set(spirit, activeWorld.currentTick + STANDS_FOR);
};

const goes = (player: Player): void => {
    const spirit = called.get(player);
    called.delete(player);
    if (spirit?.exists) {
        spirit.despawn();
    }
};

const goesInTime = async (player: Player, spirit: Npc): Promise<void> => {
    while (isBusy.has(spirit) || activeWorld.currentTick < goesAt.get(spirit)!) {
        await schedule(1);
    }
    if (called.get(player) === spirit) {
        goes(player);
    }
};

const calls = async (player: Player, looks: string, within = COMES_WITHIN): Promise<Npc> => {
    const present = called.get(player);
    if (present?.exists && present.key === looks) {
        return present;
    }
    goes(player);
    const at = freeTileAround(player, player.position, 1, within) ?? player.position;
    const spirit = await activeWorld.spawnNpc(looks, at.copy(), 'SOUTH', 0, player.personalInstance, { respawn: false });
    called.set(player, spirit);
    stays(spirit);
    spirit.face(player);
    player.playSound(APPEARS);
    void goesInTime(player, spirit);
    return spirit;
};

const isIn = ({ position: { x, y } }: Player): boolean => x >= 3434 && x < 3449 && y >= 9728 && y < 9746;

export const entersGrotto = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage("You prepare to enter the Druid's grotto.");
    if (stageOf(player) < Stage.stonesWorked) {
        await talkToFilliman({ player, npc: await comes(player) });
        return;
    }
    player.sendMessage('You see a beautifully tended small grotto area.');
    player.teleport(new Position(INSIDE.x, INSIDE.y, isDone(player) ? ALTARS_LEVEL : 0));
    stepsOn(player, Stage.stonesWorked, Stage.enteredGrotto);
};

export const leavesGrotto = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage("You prepare to exit the Druid's grotto.");
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.sendMessage('You crawl back out of the grotto.');
    goes(player);
    player.teleport(OUTSIDE.copy());
};

/** What goes on between two boxes: the player stands and watches. False when it has been cut short. */
const watches = async (player: Player, scene: () => Promise<boolean>): Promise<boolean> => {
    const hold = player.lock.hold('cutscene');
    try {
        return await scene();
    } finally {
        hold.release();
    }
};

const thanksThen: DialogueTree = [player => [Mood.quiz, `Ok thanks.`]];

const ofTheSickle = (player: Player): DialogueTree => [
    options => [
        `Where would I get a silver sickle?`,
        [
            player => [Mood.neutral, `Where would I get a silver sickle?`],
            filliman => [
                Mood.neutral,
                `You could make one yourself if you're artisan enough. I've heard of a distant sandy place where you can buy the mould that you require, it's similar in many respects to the creating of a holy symbol.`,
            ],
            leadTo(ofTheSickle),
        ],
        `What will you do to the silver sickle?`,
        [
            player => [Mood.neutral, `What will you do to the silver sickle?`],
            filliman => [
                Mood.neutral,
                `Why, I will give it my blessings so that the very swamp in which you stand will blossom and bloom!`,
            ],
            leadTo(ofTheSickle),
        ],
        `How can a blessed sickle help me to defeat the Ghasts?`,
        [
            player => [Mood.neutral, `How can a blessed sickle help me to defeat the Ghasts?`],
            filliman => [
                Mood.neutral,
                `My blessings will entice nature to bloom in Mort Myre! And then with natures harvest you can fill a druids pouch and release the Ghasts from their torment.`,
            ],
            leadTo(ofTheSickle),
        ],
        `Ok, thanks.`,
        thanksThen,
    ],
];

/**
 * UNVERIFIED (CQ-113 d): that he gives another to whoever has lost theirs. Lost City has no way to one, and the quest would end there for good
 * (settled, coordinator, 27 December 2026). A film of somebody who asks him without a pouch would settle it.
 */
const anotherPouch = (player: Player): DialogueTree =>
    [EMPTY_POUCH, FILLED_POUCH].some(pouch => player.inventory.has(pouch) || player.bank.has(pouch))
        ? []
        : [
              execute(() => giveOrDrop(player, { itemId: gameId(EMPTY_POUCH), amount: 1 })),
              item => [EMPTY_POUCH, `The nature spirit gives you an empty pouch.`],
          ];

const ofTheGhasts = (player: Player): DialogueTree => [
    options => [
        `How do I get to attack the Ghasts?`,
        [
            player => [Mood.neutral, `How do I get to attack the Ghasts?`],
            filliman => [
                Mood.neutral,
                `Go forth and with the sickle make the swamp bloom. Collect natures bounty to fill a druids pouch. So armed will the Ghasts be bound to you until, you flee or they are defeated.`,
            ],
            leadTo(ofTheGhasts),
        ],
        `What's this pouch for?`,
        [
            player => [Mood.neutral, `What's this pouch for?`],
            filliman => [
                Mood.neutral,
                `It is for collecting natures bounty, once it contains the blossomed items of the swamp, it will make the Ghasts appear and you can then attack them.`,
            ],
            ...anotherPouch(player),
            leadTo(ofTheGhasts),
        ],
        `What can I do with this sickle?`,
        [
            player => [Mood.neutral, `What can I do with this sickle?`],
            filliman => [
                Mood.neutral,
                `You may use it wisely within the area of Mort Myre to affect natures balance and bring forth a bounty of natures harvest. Once collected into the druid pouch will the Ghast be apparent.`,
            ],
            leadTo(ofTheGhasts),
        ],
        `I've lost my sickle.`,
        [
            player => [Mood.neutral, `I've lost my sickle!`],
            filliman => [
                Mood.neutral,
                `If you should lose the blessed sickle, simply bring another to my altar of nature and refresh it in the grotto waters.`,
            ],
            leadTo(ofTheGhasts),
        ],
        `Ok, thanks.`,
        thanksThen,
    ],
];

/** Filliman becomes the Nature Spirit. */
const isChanged = async (player: Player, spirit: Npc): Promise<void> => {
    const isHeardOut = await talksWith(player, spirit, [
        filliman => [
            Mood.neutral,
            `Well, hello there again, I was just enjoying the grotto. Many thanks for your help, I couldn't have become a Spirit of nature without you.`,
        ],
        filliman => [
            Mood.neutral,
            `I must complete the transformation now. Just stand there and watch the show, apparently it's quite good!`,
        ],
    ]);
    if (!isHeardOut || !spirit.exists) {
        return;
    }
    const at = spirit.position;
    const isSeen = await watches(player, async () => {
        if (!(await waitsThere(player, 0))) {
            return false;
        }
        spirit.playAnimation({ id: CASTS, delay: 5 });
        starsFly(FOR_THE_CHANGE, at, player);
        player.playSound(Sound.transform, 1, 30);
        if (!(await waitsThere(player, 0))) {
            return false;
        }
        changes(player.personalInstance, at, [40, 35, 30]);
        if (!(await waitsThere(player, 0))) {
            return false;
        }
        spirit.changeType(NATURE_SPIRIT);
        stays(spirit);
        stepsOn(player, Stage.enteredGrotto, Stage.transformed);
        return true;
    });
    if (!isSeen) {
        return;
    }
    await talksWith(player, spirit, [
        filliman => [
            Mood.neutral,
            `Hmmm, good, the transformation is complete. Now, my friend, in return for your assistance, I will help you to kill the Ghasts. First bring to me a silver sickle so that I can bless it for you.`,
        ],
        player => [Mood.neutral, `A silver sickle? What's that?`],
        filliman => [
            Mood.neutral,
            `The sickle is the symbol and weapon of the Druid, you need to construct one of silver so that I can bless it, with its powers you will be able to defeat the Ghasts of Mort Myre.`,
        ],
        leadTo(ofTheSickle),
    ]);
};

const blessesSickle = async (player: Player, spirit: Npc): Promise<void> => {
    const hasSickle = player.inventory.has(SICKLE);
    const isHeardOut = await talksWith(player, spirit, [
        filliman => [Mood.neutral, `Have you brought me the silver sickle?`],
        ...(hasSickle
            ? ([
                  player => [Mood.neutral, `Yes, here it is. What are you going to do with it?`],
                  filliman => [
                      Mood.neutral,
                      `My friend, I will bless it for you and you will then be able to accomplish great things. Now then, I must cast the enchantment. You can bless a new sickle by dipping it in the holy water of the grotto.`,
                  ],
              ] as DialogueTree)
            : ([
                  player => [Mood.neutral, `No sorry, not yet!`],
                  filliman => [Mood.neutral, `Well, come to me when you have it.`],
                  leadTo(ofTheSickle),
              ] as DialogueTree)),
    ]);
    if (!isHeardOut || !hasSickle || !spirit.exists) {
        return;
    }
    const isBlessed = await watches(player, async () => {
        starsFly(FOR_THE_SICKLE, player.position, player);
        if (!(await waitsThere(player, 1))) {
            return false;
        }
        player.playAnimation({ id: BLOOMS, delay: 30 });
        if (!(await waitsThere(player, 0)) || player.removeFirstItem(SICKLE) === -1) {
            return false;
        }
        giveOrDrop(player, { itemId: gameId(BLESSED_SICKLE), amount: 1 });
        // The pouch is his in the same moment, though he is told of it later: a logout in between would lose it
        giveOrDrop(player, { itemId: gameId(EMPTY_POUCH), amount: 1 });
        stepsOn(player, Stage.transformed, Stage.sickleBlessed);
        return waitsThere(player, 2);
    });
    if (!isBlessed) {
        return;
    }
    await talksWith(player, spirit, [
        item => [
            BLESSED_SICKLE,
            `Your sickle has been blessed!\n\n<col=0000ff>~ If you lose the blessed sickle, you can bless ~\n<col=0000ff>~ a new sickle by dipping it in the grotto waters. ~`,
        ],
        filliman => [
            Mood.neutral,
            `Now you can go forth and make the swamp bloom. Collect natures bounty to fill a druids pouch. So armed will the Ghasts be bound to you until, you flee or they are defeated.`,
        ],
        filliman => [
            Mood.neutral,
            `Before I can make this grotto into an Altar of Nature, I need to be sure that the Ghasts will be kept at bay. Go forth into Mort Myre and slay three Ghasts. You'll be releasing their souls from Mort Myre.`,
        ],
        item => [EMPTY_POUCH, `The nature spirit gives you an empty pouch.`],
        filliman => [
            Mood.neutral,
            `You'll need this in order to collect together natures bounty. When it contains items, it will bind the Ghast to you until you flee or it is defeated.`,
        ],
    ]);
};

/** Heard when the scroll is shut. */
const saysFarewell = async (player: Player): Promise<void> => {
    if (!isIn(player)) {
        return;
    }
    const spirit = await calls(player, NATURE_SPIRIT);
    await talksWith(player, spirit, [
        filliman => [Mood.neutral, `Welcome to my Altar to Nature! Farewell my friend, and keep those Ghasts at bay!`],
    ]);
};

/** The grotto becomes an altar, and the quest is done. The scroll is there though the player has gone meanwhile: he sees it all again. */
const endsIt = async (player: Player, spirit: Npc): Promise<void> => {
    const isHeardOut = await talksWith(player, spirit, [
        player => [Mood.neutral, `Yes, I've killed all three and their spirits have been released!`],
        filliman => [
            Mood.neutral,
            `Many thanks my friend, you have completed your quest! I can now change this place into a holy sanctuary! And forever will it now be an Altar of Nature!`,
        ],
    ]);
    if (!isHeardOut || !spirit.exists) {
        return;
    }
    const at = spirit.position;
    const isSeen = await watches(player, async () => {
        if (!(await waitsThere(player, 0))) {
            return false;
        }
        spirit.playAnimation(CASTS);
        if (!(await waitsThere(player, 1))) {
            return false;
        }
        starsFly(FOR_THE_END, at, player);
        if (!(await waitsThere(player, 0))) {
            return false;
        }
        changes(player.personalInstance, at, [106, 106, 106]);
        player.playSound(Sound.pears, 1, 30);
        player.playSound(Sound.fire, 1, 30);
        player.playSound(Sound.fire, 1, 30);
        if (!(await waitsThere(player, 2))) {
            return false;
        }
        spirit.playAnimation(CASTS);
        return waitsThere(player, 2);
    });
    if (!isSeen || stageOf(player) !== Stage.killedThree) {
        return;
    }
    player.sendMessage('You see a beautifully tended small grotto area.');
    const { x, y } = player.position;
    goes(player);
    player.teleport(new Position(x, y, ALTARS_LEVEL));
    player.setQuestProgress(QUEST_ID, 'complete');
    // Behind the scroll in the line of what is shown
    void player.showWhenFree(() => void saysFarewell(player), { wait: 0 });
};

const answers = async (player: Player, spirit: Npc): Promise<void> => {
    const stage = stageOf(player);
    if (isDone(player)) {
        player.sendMessage('This spirit seems to be busy.');
        return;
    }
    if (!understandsGhosts(player)) {
        await talksWith(player, spirit, notUnderstood);
        return;
    }
    if (stage <= Stage.stonesWorked) {
        await talksWith(player, spirit, comeDown);
    } else if (stage === Stage.enteredGrotto) {
        await isChanged(player, spirit);
    } else if (stage === Stage.transformed) {
        await blessesSickle(player, spirit);
    } else {
        const isThrough = stage === Stage.killedThree;
        const isHeardOut = await talksWith(player, spirit, [
            filliman => [Mood.neutral, `Hello again my friend, have you defeated three Ghasts as I asked you?`],
            ...(isThrough
                ? []
                : ([
                      player => [Mood.neutral, `Not yet.`],
                      filliman => [Mood.neutral, `Well, when you do, please come to me and I'll reward you!`],
                      leadTo(ofTheGhasts),
                  ] as DialogueTree)),
        ]);
        if (isHeardOut && isThrough) {
            await endsIt(player, spirit);
        }
    }
};

/** He does not go from before one who talks with him. */
const talkToSpirit = async (player: Player, spirit: Npc): Promise<void> => {
    isBusy.add(spirit);
    try {
        await answers(player, spirit);
    } finally {
        isBusy.delete(spirit);
    }
};

/** Clicked upon, below or at his camp. */
export const talkToEither = async (action: NpcInteractionAction): Promise<void> =>
    isIn(action.player) ? talkToSpirit(action.player, action.npc) : talkToFilliman(action);

export const searchesWater = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await talkToSpirit(player, await calls(player, stageOf(player) >= Stage.transformed ? NATURE_SPIRIT : FILLIMAN));
};

const ownsBlessed = (player: Player): boolean =>
    player.inventory.has(BLESSED_SICKLE) || player.bank.has(BLESSED_SICKLE) || player.isItemEquipped(BLESSED_SICKLE);

/** A new sickle dipped into the water, or held to the altar, by whoever has lost the first. */
export const dipsSickle = async ({ player }: ItemOnObjectAction): Promise<void> => {
    if (stageOf(player) < Stage.sickleBlessed) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (ownsBlessed(player)) {
        player.sendMessage('You already have a blessed sickle.');
        return;
    }
    player.playAnimation(DIPS);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.playAnimation({ id: BLOOMS, delay: 30 });
    if (!(await waitsThere(player, 0)) || player.removeFirstItem(SICKLE) === -1) {
        return;
    }
    player.playGraphics({ ...OVER_PLAYER, delay: 40 });
    giveOrDrop(player, { itemId: gameId(BLESSED_SICKLE), amount: 1 });
    await dialogue([player], [item => [BLESSED_SICKLE, `You dip the sickle into the grotto water to bless it.`]]);
};
