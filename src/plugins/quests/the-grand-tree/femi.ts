import { PASS } from '@engine/action/hook/action-hook';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { INVISIBLE_WALL } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle, pDelay, tick } from '@plugins/skills/agility/obstacles';
import { walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import type { LandscapeObject } from '@runejs/filestore';
import { comesFor, nearestTo } from './people';
import { FEMI, GUARD, Stage, THICK, answersFemi, femiWas, stageOf } from './stages';

/** Femi with her cart before the Stronghold's gate, and the guards at it: femi.rs2 and gnome_gate.rs2. UNVERIFIED (CQ-119). */
export const STRONGHOLD_GATE = 190;

const CART = { empty: 307, loaded: 308, at: new Position(2458, 3378, 0) } as const;
const BOXES = { id: 361, at: new Position(2460, 3380, 0) } as const;
const BY_BOXES = new Position(2461, 3380, 0);
const STAND_SO = standsFor(200);
const STOOPS = 827;

const thing = (player: Player, id: number, at: Position): LandscapeObject | null => activeWorld.findObjectAtLocation(player, id, at).object;

/** Her boxes onto the cart, which others see too, and for a while. */
const loadsCart = (player: Player): Promise<void> =>
    onObstacle(player, async () => {
        await tick();
        await walkUpTo(player, BY_BOXES);
        await tick();
        player.face(BOXES.at.copy());
        await tick();
        player.playAnimation(STOOPS);
        await tick();
        const boxes = thing(player, BOXES.id, BOXES.at);
        if (boxes) {
            void showStage(player.instance, boxes, INVISIBLE_WALL, STAND_SO);
        }
        player.face(CART.at.copy());
        await tick();
        player.playAnimation(STOOPS);
        await tick();
        const cart = thing(player, CART.empty, CART.at);
        if (cart) {
            void showStage(player.instance, cart, CART.loaded, STAND_SO);
        }
        await tick();
    });

const asksForHelp = async (player: Player, femi: Npc): Promise<void> => {
    const gone = thing(player, INVISIBLE_WALL, BOXES.at);
    if (gone) {
        void showStage(player.instance, gone, BOXES.id, STAND_SO);
    }
    let helps = false;
    const people = [player, { npc: femi, key: 'femi', minds: 'any' as const }];
    const isOver = await dialogue(people, [
        femi => [Mood.happy, `Hello there.`],
        player => [Mood.happy, `Hi!`],
        femi => [Mood.quiz, `Could you help me lift these boxes?\nThey are really heavy!`],
        options => [
            `Sorry, I'm a bit busy.`,
            [
                execute(() => answersFemi(player, 'refused')),
                player => [Mood.neutral, `Sorry, I'm a bit busy.`],
                femi => [Mood.sad, `Oh, OK, I'll do it myself.`],
            ],
            `OK then.`,
            [player => [Mood.happy, `OK then.`], femi => [Mood.happy, `Thanks traveller!`], execute(() => (helps = true))],
        ],
    ]);
    if (!isOver || !helps) {
        return;
    }
    await loadsCart(player);
    if (player.inWorld) {
        answersFemi(player, 'helped');
        await dialogue(people, [femi => [Mood.happy, `Thanks again friend!`]]);
    }
};

const mayNotLeave: DialogueTree = [
    guard => [Mood.angry, `Halt, human!`],
    player => [Mood.shock, `What?, why?`],
    guard => [Mood.angry, `By order of the head tree guardian!\nYou can not leave!`],
    player => [Mood.shock, `That's crazy! Why?!`],
    guard => [Mood.angry, `Humans are planning to attack our stronghold.\nYou could be a spy!`],
    player => [Mood.angry, `That's ridiculous!`],
    guard => [Mood.neutral, `Maybe, but that's the orders, I'm sorry.`],
];
const mayNotEnter: DialogueTree = [
    guard => [Mood.neutral, `I'm afraid that we have orders not to let you in.`],
    player => [Mood.angry, `Orders from who?`],
    guard => [Mood.neutral, `The head tree guardian, he say's you're a spy!`],
    player => [Mood.angry, `Glough!`],
    guard => [Mood.neutral, `I'm sorry but you'll have to leave.`],
];
const FEMI_WITHIN = 6;

/** The gate asks this first: Glough's orders to the guards, and Femi, who asks everybody once. */
export const opensStrongholdGate: objectInteractionActionHandler = (({ player, object }: ObjectInteractionAction) => {
    const isLeaving = player.position.y > object.y;
    const stage = stageOf(player);
    const orders = isLeaving && stage === Stage.outOfPrison ? mayNotLeave : !isLeaving && stage === Stage.hasOrder ? mayNotEnter : null;
    if (orders) {
        return dialogue([player, { npc: GUARD, key: 'guard' }], orders);
    }
    const femi = isLeaving || femiWas(player) ? undefined : nearestTo(player.position, player, FEMI, FEMI_WITHIN);
    return femi ? asksForHelp(player, femi) : PASS;
}) as objectInteractionActionHandler;

// --- Under the food, past the guards ---

const BEHIND_CART = new Position(2461, 3379, 0);
const INSIDE = new Position(2459, 3409, 0);
const CART_INSIDE = new Position(2458, 3410, 0);
const SHE_INSIDE = new Position(2458, 3409, 0);
const CLIMBS = 828;
const STAYS = 200;
const FARE = 1000;

const sneaksIn = async (player: Player): Promise<void> => {
    await onObstacle(player, async () => {
        await Promise.all([walkUpTo(player, BEHIND_CART), pDelay(4)]);
        // UNVERIFIED (CQ-119): Lost City turns them east, away from the cart, as nowhere else in the script
        player.face(CART.at.copy());
        player.playAnimation(CLIMBS);
        await tick();
        player.teleport(INSIDE.copy());
    });
    if (!player.inWorld) {
        return;
    }
    if (!thing(player, CART.loaded, CART_INSIDE)) {
        const { x, y, level } = CART_INSIDE;
        const cart = { objectId: CART.loaded, x, y, level, type: 10, orientation: 0 } as LandscapeObject;
        void player.instance.spawnTemporaryGameObject(cart, CART_INSIDE.copy(), STAND_SO);
    }
    const femi = nearestTo(INSIDE, player, FEMI, 5) ?? (await comesFor(player, FEMI, SHE_INSIDE, 'EAST', STAYS));
    await dialogue(
        [player, { npc: femi, key: 'femi' }],
        [
            femi => [Mood.neutral, `OK, traveller, you'd better get going.`],
            player => [Mood.happy, `Thanks again!`],
            femi => [Mood.neutral, `That's OK, all the best.`],
        ],
    );
};

const wantsMoney = (player: Player, goes: () => void): DialogueTree =>
    [
        femi => [Mood.quiz, `Why should I help you?\nYou wouldn't help me!`],
        player => [Mood.shock, `Erm I know, but this is an emergency!`],
        femi => [Mood.angry, `So was lifting that barrel!`],
        femi => [Mood.shifty, `Tell you what, call it a round 1000 gold pieces.`],
        player => [Mood.shock, `1000 gold pieces!`],
        femi => [Mood.shifty, `That's right, 1000 and I'll sneak you in.`],
        ...(coinsHeld(player) < FARE
            ? [player => [Mood.sad, `I haven't got that much.`], femi => [Mood.bored, `That's a shame.`]]
            : [
                  options => [
                      `No chance!`,
                      [player => [Mood.neutral, `No chance!`]],
                      // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has "I'll pay."
                      `OK then, here you go.`,
                      [
                          player => [Mood.neutral, `OK then, here you go.`],
                          femi => [Mood.neutral, `Alright, jump in the back of the cart. It's a food delivery, we should be fine.`],
                          item => ['rs:coins:stack_250', `You give Femi 1000 coins`, THICK],
                          execute(() => {
                              if (coinsHeld(player) >= FARE) {
                                  payCoins(player, FARE);
                                  goes();
                              }
                          }),
                      ],
                  ],
              ]),
    ] as DialogueTree;

const isShutOut = (player: Player, goes: () => void): DialogueTree => [
    player => [Mood.angry, `I can't believe they won't let me in!`],
    femi => [Mood.neutral, `I don't believe all this rubbish about an invasion. If mankind wanted to, they could have invaded before now.`],
    player => [Mood.neutral, `I really need to see King Narnode. Could you help sneak me in?`],
    ...(femiWas(player) === 'refused'
        ? wantsMoney(player, goes)
        : ([
              femi => [
                  Mood.neutral,
                  `Well, as you helped me I suppose I could. We'll have to be careful. If I get caught I'll be in the cage!`,
              ],
              player => [Mood.neutral, `OK, what should I do?`],
              femi => [Mood.neutral, `Jump in the back of the cart.\nIt's a food delivery, we should be fine`],
              execute(goes),
          ] as DialogueTree)),
];

const isInside: DialogueTree = [
    femi => [Mood.neutral, `Now, to get this lot to the Grand Tree!`],
    options => [
        `Can I help?`,
        [player => [Mood.happy, `Can I help?`], femi => [Mood.happy, `No, you're OK, traveller.\nI can manage from here.`]],
        `I'd better get going!`,
        [player => [Mood.neutral, `I'd better get going!`]],
    ],
];

const INSIDE_FROM = 3400;
export const talkToFemi = async ({ player, npc: femi }: NpcInteractionAction): Promise<void> => {
    if (stageOf(player) !== Stage.hasOrder) {
        player.sendMessage('The little gnome is too busy to talk.');
        return;
    }
    const people = [player, { npc: femi, key: 'femi' }];
    if (femi.position.y > INSIDE_FROM) {
        await dialogue(people, isInside);
        return;
    }
    let goes = false;
    const isOver = await dialogue(
        people,
        isShutOut(player, () => (goes = true)),
    );
    if (isOver && goes) {
        await sneaksIn(player);
    }
};
