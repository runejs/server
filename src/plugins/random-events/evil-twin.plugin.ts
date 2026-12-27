import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { tabIndex } from '@engine/interface/interface-state';
import { MinimapState } from '@engine/net/outbound-packet-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { CameraSpeed } from '@engine/world/actor/player/camera';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { filter, take } from 'rxjs';
import { addRandomEvent } from './core/events';
import { oneOf } from './core/rewards';
import { type Stay, UPPER_TABS, awaited, roomEvent, stayIn, things } from './core/rooms';
import { SMOKE_SOUND } from './core/smoke';
import { farPlace } from './core/thrown';
import { visitorTicks } from './core/visitors';

/**
 * Molly and her evil twin, who is locked in with four who have done nothing: the player works a claw from a panel and drops the one who
 * looks like Molly into the cage. The claw has the strength for two people. One who picks the wrong two is thrown far away (Jagex's
 * article, 2 November 2006).
 *
 * What is said, what the claw says of nobody, of an innocent and of its edge, that one who catches nobody has lost nothing by it, that the
 * panel shuts as anybody is caught, that an innocent is put into the cage as she is (2:00) and stays there until she has joined them (2:30),
 * the tries left and the one gem in the end are on a film of 29 September 2006 (wxhAwZKPhIc). The rooms, the camera and every tick from the panel to the cage are
 * recorded in OSRS (75 and 1104); the panel with its parts, and the five shapes in four colours of Molly, of those behind the wall and of
 * those in the claw, are the cache's. That it is Molly herself who comes for the player is the RuneScape wiki's (26 July 2007).
 *
 * UNVERIFIED (MR-71): what Molly says as she comes; what she says to one who asks again, opens the door too soon or has failed, which is
 * OSRS's; and how far the claw goes.
 */
const KEY = 'evil twin';
const SHAPES = 5;
const COLOURS = 4;
/** The first of twenty each: Molly, those behind the wall, and those hanging in the claw. */
const FIRST = { molly: 3892, suspect: 3852, inClaw: 3872 };

const lookOf = (shape: number, colour: number): number => shape * COLOURS + colour;
const mollyKey = (look: number): string => (look === 0 ? 'rs:molly' : `rs:molly:${FIRST.molly + look}`);
const suspectKey = (look: number): string => (look === 0 ? 'rs:suspect' : `rs:suspect:${FIRST.suspect + look}`);
const inClawKey = (look: number): string => `rs:suspect:${FIRST.inClaw + look}`;
const LOOKS = Array.from({ length: SHAPES * COLOURS }, (_, look) => look);

const DOOR = { object: 'rs:object/14982', open: 14983, at: { x: 1864, y: 5137, level: 0 } } as const;
const PANEL = 'rs:object/14978';
const TRIES = 2;

/** The claw and the mark on the floor beneath it, as they hang at first. */
const CLAW_HOME = new Position(1870, 5132, 0);
const claw = ({ x, y }: Position): LandscapeObject[] => [
    { objectId: 14976, x, y, level: 0, type: 10, orientation: 0 },
    { objectId: 14977, x, y, level: 0, type: 22, orientation: 0 },
];
const CAGE = new Position(1866, 5124, 0);
/** Where the claw goes: over the floor behind the railing, but not over the cage. */
export const clawReaches = ({ x, y }: Position): boolean => x >= 1865 && x <= 1875 && y >= 5124 && y <= 5132 && !(x <= 1867 && y <= 5125);

const SUSPECTS_AT = [
    [1866, 5129],
    [1869, 5128],
    [1871, 5131],
    [1873, 5125],
    [1873, 5129],
].map(([x, y]) => new Position(x, y, 0));
const ROAMS = 5;

/** The panel's parts: with the camera in the north, away from it is south. */
const WINDOW = 240;
const TRIES_LEFT = 27;
const GRAB = 28;
const LEVERS: Record<number, [dx: number, dy: number]> = { 29: [0, -1], 30: [0, 1], 31: [1, 0], 32: [-1, 0] };

const Seq = { WORKS: 4004, IS_GRABBED: 4001, FALLS: 4003, RAGES: 859 };
const Gfx = { GRAB: 666, DROP: 667, GONE: { id: 188, height: 124 } };

/** Ticks from the grab, for her and, in the end, for an innocent: nine seconds on the film. */
const Grab = { LIFTED: 5, OVER_CAGE: 8, DROPPED: 10, BACK: 11, SETTLED: 16, TOLD: 20, PANEL_AGAIN: 15 };

const CAMERA = { x: 1870, y: 5140, height: 675 };
const AT_ONCE: CameraSpeed = { base: 100, scale: 100 };
const DRIFTS: CameraSpeed = { base: 1, scale: 10 };
const GLIDES: CameraSpeed = { base: 10, scale: 10 };
const lookAt = ({ x, y }: Position, height = 50) => ({ x, y, height });

interface Case {
    look: number;
    /** Molly has told them all, or they know it already. */
    isTold: boolean;
    claw: Position;
    tries: number;
    suspects: Npc[];
    twin: Npc | undefined;
    /** The panel is open. */
    atPanel: boolean;
    /** They see what the claw sees: from when they open the panel, and on for as long as it carries somebody, though that shuts the panel. */
    watches: boolean;
    /** The claw is at work. */
    busy: boolean;
    outcome?: 'caught' | 'failed';
}
/** Which Molly a player has met. */
const mollies = new WeakMap<Player, number>();
const meetsMolly = (player: Player): number => {
    const look = Math.floor(random() * LOOKS.length);
    mollies.set(player, look);
    return look;
};

const cases = new WeakMap<Stay, Case>();
const caseOf = (player: Player): { stay: Stay; twins: Case } | undefined => {
    const stay = stayIn(player, KEY);
    const twins = stay && cases.get(stay);
    return twins && { stay, twins };
};

const over = awaited<'caught' | 'failed'>();

const GEMS = ['sapphire', 'emerald', 'ruby', 'diamond'];
const CAUGHT_JINGLE = 'rs:jingle_101';

/** The twin among them, one of each shape and all in Molly's colour. */
export const lineUp = (look: number): { looks: number[]; twin: number } => {
    const colour = look % COLOURS;
    return { looks: Array.from({ length: SHAPES }, (_, shape) => lookOf(shape, colour)), twin: Math.floor(look / COLOURS) };
};

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: {
            npc: player => mollyKey(meetsMolly(player)),
            says: player => `I need your help, ${player.displayName}!`,
        },
        lands: new Position(1860, 5137, 0),
        bounds: { x: 1859, y: 5123, w: 17, h: 17, level: 0 },
        // The options stay (the film of 29 September 2006, wxhAwZKPhIc)
        shuts: [...UPPER_TABS, tabIndex.emotes],
        // Another, perhaps, for one who comes back to the room
        cast: player => [
            { npc: mollyKey(mollies.get(player) ?? meetsMolly(player)), at: new Position(1860, 5135, 0), face: 'NORTH' as const },
        ],
        // OSRS, rsprox 75 tick 23680 and 1104 tick 2137, her jingle alone
        backInSilence: true,
        landsInSilence: true,
        plays: async stay => {
            const { player } = stay;
            const look = mollies.get(player) ?? 0;
            const twins: Case = {
                look,
                isTold: false,
                claw: CLAW_HOME.copy(),
                tries: TRIES,
                suspects: [],
                twin: undefined,
                atPanel: false,
                watches: false,
                busy: false,
            };
            cases.set(stay, twins);
            const { looks, twin } = lineUp(look);
            const places = SUSPECTS_AT.map(at => ({ at, order: random() })).sort((a, b) => a.order - b.order);
            for (const [shape, each] of looks.entries()) {
                const suspect = await stay.adds(suspectKey(each), places[shape].at, 'NORTH', ROAMS);
                twins.suspects.push(suspect);
                if (shape === twin) {
                    twins.twin = suspect;
                }
            }
            mollies.delete(player);
            player.outgoingPackets.setMinimapState(MinimapState.BLACK);
            const outcome = await over.next(stay).finally(() => player.outgoingPackets.setMinimapState(MinimapState.NORMAL));
            if (outcome === 'failed') {
                stay.goesTo(farPlace());
                return () => undefined;
            }
            const gem = oneOf(GEMS);
            const key = `rs:uncut_${gem}:noted`;
            player.music.jingle(CAUGHT_JINGLE);
            return back => {
                things({ itemId: gameId(key), amount: 1 })(back);
                const named = `${gem.charAt(0).toUpperCase()}${gem.slice(1)}`;
                return () => void dialogue([back], [item => [key, `You receive a note for 1 Uncut ${named}`]]);
            };
        },
    }),
);

const talks = (stay: Stay, tree: DialogueTree): Promise<boolean> => dialogue([stay.player, { npc: stay.host, key: 'molly' }], tree);

const TASK: DialogueTree = [
    molly => [Mood.neutral, 'Through that door is a room with a cage and a control panel that operates a giant mechanical claw.'],
    molly => [
        Mood.neutral,
        'I lured my sister into the room so I could imprison her in the cage by using the claw. The problem is my sister managed to herd some innocent civilians in there with her.',
    ],
    player => [Mood.quiz, 'So what do you need me to do?'],
    molly => [Mood.neutral, 'I need you to go next door and use the claw to catch my sister.'],
    molly => [Mood.angry, "Once she's in prison, she won't be causing me anymore bother!"],
    player => [Mood.neutral, 'Sounds easy enough to me.'],
    molly => [
        Mood.happy,
        'Fabulous! Now take a good long look at me because the door will be locked behind you. My twin looks exactly like me, even her clothes!',
    ],
    molly => [
        Mood.neutral,
        "One more thing to make your life difficult; the magic powering the claw is running low so you'll only have two attempts to catch her.",
    ],
    player => [Mood.neutral, "I'll do my best then!"],
    molly => [Mood.neutral, "By the way, would you like me to run through the controls for you, or do you think you'll manage?"],
    options => [
        'Yes please.',
        [
            player => [Mood.neutral, "Yes please. I mean, it's always best to be prepared, right?"],
            molly => [
                Mood.neutral,
                "Oh, when you turn the machine on you'll see the glowing mark on the floor where the claw is currently aiming, and you'll see a lever and button on the right hand side of your screen.",
            ],
            molly => [
                Mood.neutral,
                "To move the claw's current location, click on the direction you want it to move in, as indicated on the right hand panel.",
            ],
            molly => [Mood.happy, "You'll know which way the claw will go as the lever will point that way to show you."],
            molly => [
                Mood.neutral,
                'When you see someone on top of the glowing mark, then hit the button on the right hand panel, as this will send the claw down to pick them up.',
            ],
            molly => [Mood.neutral, 'Do be careful and make sure that there is someone on the mark, and not just walking past it.'],
            molly => [Mood.neutral, "Oh, and make sure that the person is my sister, so you don't end up catching a random civilian."],
            molly => [Mood.quiz, 'Does that help?'],
            player => [Mood.happy, 'Yes, that covers everything. Thanks!'],
        ],
        'No thanks.',
        [player => [Mood.neutral, 'No, thanks. I should be able to work it out.']],
    ],
    molly => [Mood.happy, 'Good luck!'],
];
const firstTalk = (name: string): DialogueTree => [
    molly => [Mood.happy, 'Thanks for coming!'],
    player => [Mood.angry, "It's not like I had a lot of choice you know!"],
    molly => [Mood.sad, `I'm sorry for abducting you like that, but I really need your help ${name}.`],
    player => [Mood.neutral, "What's the problem then?"],
    molly => [
        Mood.angry,
        "It's my evil twin sister! She's been galavanting around RuneScape committing crimes and now I'm getting the blame!",
    ],
    player => [Mood.quiz, "Well what's all this got to do with me then?"],
    molly => [Mood.happy, "I'm glad you asked!"],
    ...TASK,
];
const TALK_AGAIN: DialogueTree = [
    player => [Mood.quiz, 'What do I have to do again?'],
    molly => [Mood.neutral, 'One more time then.'],
    ...TASK,
];

const talksToMolly: npcInteractionActionHandler = async ({ player }) => {
    const found = caseOf(player);
    if (!found) {
        return;
    }
    const { stay, twins } = found;
    if (twins.outcome === 'caught') {
        // It is done whether they hear her out or not
        await talks(stay, [
            player => [Mood.neutral, "Well, I've managed to get her into the cage."],
            molly => [Mood.laugh, "Fantastic! For so many years I've had to put up with her and now she's locked up for good."],
            molly => [Mood.happy, 'Thank you for all your help. Take this as a reward.'],
        ]);
        over.does(player, KEY, 'caught');
    } else if (twins.outcome === 'failed') {
        await talks(stay, [
            player => [Mood.sad, 'Err, sorry. I seem to have messed it up a little.'],
            molly => [Mood.angry, 'Such incompetence! I should never have asked a baboon like you to do a complex task like this!'],
            molly => [Mood.angry, 'Get out of my sight!'],
        ]);
        over.does(player, KEY, 'failed');
    } else if (await talks(stay, twins.isTold ? TALK_AGAIN : firstTalk(player.displayName))) {
        twins.isTold = true;
    }
};

const throughDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const found = caseOf(player);
    if (!found) {
        return;
    }
    const { stay, twins } = found;
    const isWithMolly = player.position.x <= DOOR.at.x;
    if (!isWithMolly && !twins.outcome) {
        await talks(stay, [molly => [Mood.neutral, 'You need to finish grabbing my twin before you come back through!']]);
        return;
    }
    if (isWithMolly && !twins.isTold && !twins.outcome) {
        await talks(stay, [
            molly => [Mood.neutral, "Wait! Do you know what you're doing here?"],
            options => [
                'Yes, I know.',
                [
                    player => [Mood.neutral, "Yes, I know, I've been here before."],
                    molly => [Mood.neutral, 'Well good luck then!'],
                    execute(() => (twins.isTold = true)),
                ],
                "Erm, no I don't actually.",
                [
                    player => [Mood.sad, "Erm, no I don't actually."],
                    molly => [Mood.happy, "Well, come on over and I'll fill you in on what happened."],
                ],
            ],
        ]);
        return;
    }
    await walkThroughDoor(player, object, DOOR.open, isWithMolly);
};

const seesTheClaw = ({ player }: Stay, twins: Case): void => {
    if (twins.watches) {
        player.camera.lookAt(lookAt(twins.claw), AT_ONCE);
    }
};
const looksAway = ({ player }: Stay, twins: Case): void => {
    if (twins.watches) {
        twins.watches = false;
        player.camera.reset();
    }
};

const showsTries = ({ player }: Stay, { tries }: Case): void =>
    player.outgoingPackets.updateWidgetString(WINDOW, TRIES_LEFT, `Tries Left: ${tries}`);

const turnsOn: objectInteractionActionHandler = ({ player }) => {
    const found = caseOf(player);
    if (!found || found.twins.outcome || found.twins.busy) {
        return;
    }
    const { stay, twins } = found;
    const { interfaceState, camera } = player;
    interfaceState.openWidget(WINDOW, { slot: 'tabarea' });
    showsTries(stay, twins);
    twins.atPanel = true;
    twins.watches = true;
    seesTheClaw(stay, twins);
    camera.moveTo(CAMERA, AT_ONCE);
    interfaceState.closed
        .pipe(
            filter(({ widget }) => widget?.widgetId === WINDOW),
            take(1),
        )
        .subscribe(() => {
            twins.atPanel = false;
            if (!twins.busy) {
                looksAway(stay, twins);
            }
        });
    player.walkingQueue.movementEvent$.pipe(take(1)).subscribe(() => {
        looksAway(stay, twins);
        if (interfaceState.widgetOpen('tabarea', WINDOW)) {
            interfaceState.closeAllSlots();
        }
    });
};

const movesClaw = ({ player: { instance } }: Stay, twins: Case, to: Position | undefined): void => {
    // Where it hung at first it is the map's own
    for (const part of claw(twins.claw)) {
        if (twins.claw.equals(CLAW_HOME)) {
            instance.hideGameObject(part);
        } else {
            instance.despawnGameObject(part);
        }
    }
    if (!to) {
        return;
    }
    twins.claw = to;
    for (const part of claw(to)) {
        if (to.equals(CLAW_HOME)) {
            instance.showGameObject(part);
        } else {
            instance.spawnGameObject(part);
        }
    }
};

const steers = (stay: Stay, twins: Case, [dx, dy]: [number, number]): void => {
    const { player } = stay;
    const to = new Position(twins.claw.x + dx, twins.claw.y + dy, 0);
    player.playAnimation(Seq.WORKS);
    if (clawReaches(to)) {
        movesClaw(stay, twins, to);
        player.playSound('rs:sound/twin_move_crane');
        seesTheClaw(stay, twins);
    } else {
        player.sendMessage("You can't move the target outside of the gallery.");
    }
};

const stepTowards = (from: Position, to: Position): Position =>
    new Position(from.x + Math.sign(to.x - from.x), from.y + Math.sign(to.y - from.y), 0);

/** The panel shuts in the moment anybody is caught. */
const grabbed = (stay: Stay, twins: Case, whom: Npc): void => {
    twins.busy = true;
    twins.tries--;
    stay.player.interfaceState.closeAllSlots();
    stay.player.playSound('rs:sound/twin_lower_crane');
    whom.walkingQueue.clear();
    whom.playAnimation(Seq.IS_GRABBED);
    whom.playGraphics({ id: Gfx.GRAB, height: 0, delay: 0 });
    movesClaw(stay, twins, undefined);
};

/** So many ticks with somebody in the claw, which has them at a place by a tick, and no sooner than it must set out for it. */
const carries = async (stay: Stay, twins: Case, whom: Npc, to: Position, ticks: { there: number; end: number }): Promise<void> => {
    const look = lineUp(twins.look).looks[twins.suspects.indexOf(whom)];
    for (let tick = 1; tick <= ticks.end; tick++) {
        await stay.until(visitorTicks(whom, 1));
        if (tick === Grab.LIFTED) {
            whom.stopAnimation();
            whom.transformInto(inClawKey(look));
            if (whom === twins.twin) {
                whom.say("You're putting me in prison?!");
            }
        }
        const togo = Math.max(Math.abs(whom.position.x - to.x), Math.abs(whom.position.y - to.y));
        if (togo > 0 && togo > ticks.there - tick) {
            whom.walkingQueue.stepOnto(stepTowards(whom.position, to));
        }
    }
};

/** The claw has somebody, looks after them, and drops them into the cage. */
const cages = async (stay: Stay, twins: Case, whom: Npc): Promise<void> => {
    const { player } = stay;
    grabbed(stay, twins, whom);
    player.sendMessage(whom === twins.twin ? 'You caught the Evil twin!' : 'You caught an innocent civilian!');
    if (twins.watches) {
        player.camera.lookAt(lookAt(CAGE), DRIFTS);
    }
    await carries(stay, twins, whom, CAGE, { there: Grab.OVER_CAGE, end: Grab.DROPPED });
    if (!whom.position.equals(CAGE)) {
        whom.teleport(CAGE.copy());
    }
    whom.transformInto(suspectKey(lineUp(twins.look).looks[twins.suspects.indexOf(whom)]));
    whom.playGraphics({ id: Gfx.DROP, height: 0, delay: 0 });
    whom.playAnimation(Seq.FALLS);
    player.playSound('rs:sound/twin_crane_drop');
    await stay.until(visitorTicks(whom, Grab.BACK - Grab.DROPPED));
    movesClaw(stay, twins, CLAW_HOME.copy());
};

/** An innocent stays in the cage until all is over, and the panel is there for another try, if there is one. */
const catchesInnocent = async (stay: Stay, twins: Case, whom: Npc): Promise<void> => {
    await cages(stay, twins, whom);
    const { key } = whom;
    whom.despawn();
    // One who does not walk about
    twins.suspects[twins.suspects.indexOf(whom)] = await stay.adds(key, CAGE, 'NORTH');
    await stay.ticks(Grab.PANEL_AGAIN - Grab.BACK);
    twins.busy = false;
    looksAway(stay, twins);
    if (twins.tries === 0) {
        twins.outcome = 'failed';
        void talks(stay, [molly => [Mood.sad, 'Well, you tried your best I suppose. Come next door and talk to me.']]);
    }
};

const catchesTwin = async (stay: Stay, twins: Case, twin: Npc): Promise<void> => {
    const { player } = stay;
    await cages(stay, twins, twin);
    if (twins.watches) {
        player.camera.lookAt(lookAt(CLAW_HOME), AT_ONCE);
        player.camera.moveTo({ x: 1870, y: 5129, height: 500 }, GLIDES);
        player.camera.lookAt({ x: 1868, y: 5126, height: 250 }, GLIDES);
    }
    await stay.until(visitorTicks(twin, Grab.SETTLED - Grab.BACK));
    twin.playAnimation(Seq.RAGES);
    for (const other of twins.suspects.filter(suspect => suspect !== twin && suspect.exists)) {
        other.instance.playGraphic(other.position.copy(), Gfx.GONE.id, Gfx.GONE.height);
        player.playSound(SMOKE_SOUND.comes);
        other.despawn();
    }
    await stay.until(visitorTicks(twin, Grab.TOLD - Grab.SETTLED));
    twins.busy = false;
    twins.outcome = 'caught';
    looksAway(stay, twins);
    player.sendMessage('Congratulations! You caught the evil twin.');
    void talks(stay, [
        molly => [Mood.happy, 'Well done! You managed to catch my sister!'],
        molly => [Mood.happy, 'Come next door and talk to me.'],
    ]);
};

const usesPanel = ({ player, buttonId }: ButtonAction): void => {
    const found = caseOf(player);
    if (!found || !found.twins.atPanel || found.twins.busy || found.twins.outcome) {
        return;
    }
    const { stay, twins } = found;
    if (buttonId !== GRAB) {
        steers(stay, twins, LEVERS[buttonId]);
        return;
    }
    player.playAnimation(Seq.WORKS);
    const whom = twins.suspects.find(({ exists, position }) => exists && position.equals(twins.claw));
    if (!whom) {
        player.sendMessage('You have no target!');
        return;
    }
    // It ends with the stay
    (whom === twins.twin ? catchesTwin : catchesInnocent)(stay, twins, whom).catch(() => undefined);
};

export default {
    pluginId: 'rs:random_event_evil_twin',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: LOOKS.map(mollyKey),
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talksToMolly,
        },
        {
            type: 'npc_interaction',
            npcs: LOOKS.map(suspectKey),
            options: 'grab',
            walkTo: false,
            handler: ({ player }) => {
                const found = caseOf(player);
                return found && talks(found.stay, [molly => [Mood.angry, 'You need to use the control panel to use the claw!']]);
            },
        },
        { type: 'object_interaction', objectIds: DOOR.object, options: 'open', at: DOOR.at, walkTo: true, handler: throughDoor },
        { type: 'object_interaction', objectIds: PANEL, options: 'use claw', walkTo: true, handler: turnsOn },
        { type: 'button', widgetId: WINDOW, buttonIds: [GRAB, ...Object.keys(LEVERS).map(Number)], handler: usesPanel },
    ],
} satisfies ContentPlugin;
