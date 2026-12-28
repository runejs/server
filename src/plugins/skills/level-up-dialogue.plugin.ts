import type { widgetInteractionActionHandler } from '@engine/action/pipe/widget-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { type Skill, skillDetails } from '@engine/world/actor/skills';
import { spellbookOf } from '@plugins/combat/core/spellbook';
import * as data from '../../../data/config/level-unlocks.json';
import * as masters from '../../../data/config/skill-masters.json';

/** What a level opens: its words, with a picture or two. */
export interface Unlock {
    item?: string;
    second?: string;
    text: string;
    /** Only for a player on this spellbook. */
    book?: string;
    /** How large the (first) picture is drawn, and how far down it is moved. */
    scale?: number;
    y?: number;
}

/** How large one picture is drawn, unless its entry says otherwise. Two are drawn as in any box of two. */
const ONE_PICTURE = 250;

/** The last level of a skill, which makes the player its master. */
const MASTERY = 99;

const unlocks = data as unknown as Record<string, Record<string, Unlock> | undefined>;

/** The skill whose level-up box this is. */
const skillByWidget = new Map<number, Skill>(
    skillDetails.flatMap((detail, skill) => (detail?.advancementWidgetId ? [[detail.advancementWidgetId, skill] as [number, Skill]] : [])),
);

export const unlockAt = (skill: Skill, level: number): Unlock | undefined => unlocks[skillDetails[skill].name.toLowerCase()]?.[level];

/** Where a new master of the skill may buy its cape. */
export const masteryOf = (skill: Skill): Unlock | undefined =>
    (masters.skills as Record<string, Unlock>)[skillDetails[skill].name.toLowerCase()];

const boxOf = ({ item: first, second, text: words, scale, y }: Unlock): DialogueTree => {
    if (!first) {
        return [text => words];
    }
    return second ? [items => [first, second, words, { scale, y }]] : [item => [first, words, { scale: scale ?? ONE_PICTURE, y }]];
};

/**
 * Closes a level-up box the player has read, and shows what the level opens in the next one (Lost City 377's levelup:
 * the box, its continue line, then levelup_unlocks for the level the skill has by then). A master of the skill is told so
 * after that, as on film: Smithing's sword and armour come first (_z-_WIzU0Ww, 11 January 2007, at 1:20). The fireworks are
 * the ordinary ones, with the level-up box, and there are no more of them with this one.
 */
export const handler: widgetInteractionActionHandler = async ({ player, widgetId, childId }) => {
    if (!player.interfaceState.tellsOfALevel) {
        // The box with other words in it, as the Wise Old Man's blessing has it: read like any other
        player.interfaceState.closeWidget('chatbox', widgetId, childId);
        return;
    }
    await player.interfaceState.readOnAfterALevel(async () => {
        const skill = skillByWidget.get(widgetId);
        if (skill === undefined) {
            return true;
        }
        const level = player.skills.getLevel(skill, true);
        const unlock = unlockAt(skill, level);
        if (unlock && (!unlock.book || unlock.book === spellbookOf(player)) && !(await dialogue([player], boxOf(unlock)))) {
            return false;
        }
        const mastery = level === MASTERY ? masteryOf(skill) : undefined;
        return !mastery || dialogue([player], boxOf(mastery));
    });
};

export default {
    pluginId: 'rs:close_level_up_message',
    hooks: [{ type: 'widget_interaction', widgetIds: [...skillByWidget.keys()], handler, cancelActions: false }],
};
