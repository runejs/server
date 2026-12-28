import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { Mood } from '@plugins/quests/mesanim';
import { nearestTo } from '@plugins/quests/the-grand-tree/people';
import { LAWGOF, Stage, TOOLKIT, goesFrom, setWorks, stageOf, worksOf } from './stages';

/** The outpost's cannon, whole from stage 8 on for whoever has mended it. */
export const CANNON = 15597;

/** "Choose a tool to use on each of the moving parts.": the three tools, the works, and the three parts of it. */
export const WINDOW = { widgetId: 409, works: 5, tools: [1, 2, 3], parts: { safety: 7, spring: 8, gear: 9 } } as const;
/** "Use the pliers on the switch, the hook on the spring and the wench on the gear" (tip.it 23, 27 July 2006); so the cache draws the three. */
const [WRENCH, PLIERS, HOOK] = [0, 1, 2];
const TOOL_FOR: Record<number, number> = { [WINDOW.parts.safety]: PLIERS, [WINDOW.parts.spring]: HOOK, [WINDOW.parts.gear]: WRENCH };

/**
 * The works' movements, by Jagex's names for them (mcannon_interface_...): each can only follow one that ends as it begins, which leaves one place
 * for every one of the twelve (measured part by part in the cache; the map is at the end of dwarf-cannon-should-be-so.md). The works tremble while
 * the safety is on, and stand still with it off; the gear without the spring goes round until something else is done. The guides' order is the one way through without a jump: the switch off, the
 * spring on, the gear; and either part may be turned back.
 */
const Works = {
    idle: { bare: 3196, sprung: 3197 },
    safetyOff: { bare: 3200, sprung: 3198 },
    safetyOn: { bare: 3201, sprung: 3199 },
    springOn: { safe: 3202, unsafe: 4155 },
    springOff: { safe: 3203, unsafe: 4156 },
    gear: { bare: 3204, sprung: 3205 },
} as const;
/** A part takes 34 cycles to turn, on or off. */
const PART_TURNS_FOR = 2;
/** The gear with the spring goes round in 126 cycles; 2009scape shuts the window after five ticks. */
const GEAR_TURNS_FOR = 5;

const moves = (player: Player, movement: number): void =>
    player.outgoingPackets.playWidgetAnimation(WINDOW.widgetId, WINDOW.works, movement);
const isOpen = (player: Player): boolean => !!player.interfaceState.findWidget(WINDOW.widgetId);

/**
 * With the safety on the works tremble again once the part has turned.
 *
 * UNVERIFIED (CQ-122): that they do so then: the movement for it with the spring set (3197) has no other place. A film of the window would settle it.
 */
const tremblesAgain = async (player: Player): Promise<void> => {
    const turned = worksOf(player);
    await schedule(PART_TURNS_FOR);
    const { safetyIsOn, springIsSet } = worksOf(player);
    if (player.inWorld && isOpen(player) && safetyIsOn && turned.safetyIsOn && turned.springIsSet === springIsSet) {
        moves(player, springIsSet ? Works.idle.sprung : Works.idle.bare);
    }
};

const opensWindow = (player: Player): void => {
    setWorks(player, null);
    player.interfaceState.openWidget(WINDOW.widgetId, { slot: 'screen', multi: false });
    moves(player, Works.idle.bare);
};

const says = (player: Player, line: string): Promise<boolean> => dialogue([player], [player => [Mood.neutral, line]]);

/** The toolkit used on it opens the window; without it, or before the Captain has asked, there is only something to be said. */
export const usesToolkit = async ({ player }: ItemOnObjectAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage === Stage.hasToolkit) {
        opensWindow(player);
    } else {
        await (stage >= Stage.mendedCannon ? worksNicely(player) : readsOfCannon(player));
    }
};

const worksNicely = (player: Player): Promise<boolean> => says(player, `This should work nicely now that I've fixed it.`);
const readsOfCannon = (player: Player): Promise<boolean> =>
    dialogue([player], [text => `The Black Guard sent Lawgof this cannon to help defend the mines against the goblins.`]);

export const inspectsCannon = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await (stageOf(player) === Stage.hasToolkit
        ? says(player, `I guess I'd better fix it with the toolkit I was given.`)
        : readsOfCannon(player));
};
export const firesCannon = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await worksNicely(player);
};
const HEARD_WITHIN = 20;
export const picksUpCannon = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue(
        [player, { npc: nearestTo(player.position, player, LAWGOF, HEARD_WITHIN) ?? LAWGOF, key: 'lawgof', minds: 'any' }],
        [
            lawgof => [
                Mood.angry,
                `What do you think you're doing, trooper! Did I give you orders to move that cannon? No! Well then don't!`,
            ],
        ],
    );
};

const turnsGear = async (player: Player): Promise<void> => {
    const { safetyIsOn, springIsSet } = worksOf(player);
    if (safetyIsOn) {
        // UNVERIFIED (CQ-122): that nothing is said. There is no movement of the gear with the safety on
        return;
    }
    moves(player, springIsSet ? Works.gear.sprung : Works.gear.bare);
    if (!springIsSet) {
        return;
    }
    goesFrom(player, Stage.hasToolkit, Stage.mendedCannon);
    player.sendMessage("Well done! You've fixed the cannon! Better go and tell Captain Lawgof.");
    await schedule(GEAR_TURNS_FOR);
    if (player.inWorld && isOpen(player)) {
        player.interfaceState.closeAllSlots();
    }
};

export const pressesPart = async ({ player, buttonId }: ButtonAction): Promise<void> => {
    // It is mended, and only shown working until the window shuts
    if (!isOpen(player) || stageOf(player) !== Stage.hasToolkit) {
        return;
    }
    const tool = (WINDOW.tools as readonly number[]).indexOf(buttonId);
    if (tool !== -1) {
        setWorks(player, { tool });
        return;
    }
    const works = worksOf(player);
    if (works.tool === null) {
        player.sendMessage('You need to select a tool first.');
        return;
    }
    if (works.tool !== TOOL_FOR[buttonId]) {
        player.sendMessage('This is the wrong tool to fix this part.');
        return;
    }
    const { safetyIsOn, springIsSet } = works;
    switch (buttonId) {
        case WINDOW.parts.safety: {
            setWorks(player, { safetyIsOn: !safetyIsOn });
            const turned = safetyIsOn ? Works.safetyOff : Works.safetyOn;
            moves(player, springIsSet ? turned.sprung : turned.bare);
            await tremblesAgain(player);
            return;
        }
        case WINDOW.parts.spring: {
            setWorks(player, { springIsSet: !springIsSet });
            const turned = springIsSet ? Works.springOff : Works.springOn;
            moves(player, safetyIsOn ? turned.safe : turned.unsafe);
            await tremblesAgain(player);
            return;
        }
        default:
            await turnsGear(player);
    }
};
