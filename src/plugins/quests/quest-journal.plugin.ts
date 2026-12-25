import { questProgressOf } from '@engine/action/hook/hook-filters';
import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import { widgets } from '@engine/config/config-handler';
import { questMap } from '@engine/plugins/loader';
import { textWidth, wrapText } from '@engine/util/strings';
import { type Quest, journalEntryFor } from '@engine/world/actor/player/quest';

/** The width of the journal's text lines (widget 275's line children): what a paragraph without breaks of its own is wrapped to. */
const JOURNAL_TEXT_WIDTH = 331;
/**
 * Jagex broke the lines by hand, and some stick out of their widget, up to 336 wide. The client still draws them whole: a
 * line is centred on 173.5 in a scrolling layer 342 wide, so it is cut only beyond this.
 */
export const WIDEST_JOURNAL_LINE = 337;

/** The page's lines: broken where the text is (a style carried over the break), and a line too wide wrapped. */
export const journalLines = (text: string): string[] =>
    wrapText(text, Number.POSITIVE_INFINITY).flatMap(line =>
        textWidth(line) <= WIDEST_JOURNAL_LINE ? [line] : wrapText(line, JOURNAL_TEXT_WIDTH),
    );

/** The rows the journal has: child 3, and 5 to 103. */
const JOURNAL_ROWS = 100;

export const handler: buttonActionHandler = async ({ player, buttonId }) => {
    const quest = Object.values<Quest>(questMap).find(quest => quest.questTabId === buttonId);
    if (!quest) {
        return;
    }

    const journalHandler = journalEntryFor(quest.journalHandler, questProgressOf(player, quest.id));

    const color = 128;
    let text: string = '';

    if (typeof journalHandler === 'function') {
        text = await Promise.resolve(journalHandler(player));
    } else if (typeof journalHandler === 'string') {
        text = journalHandler;
    }

    let lines: string[];
    if (text) {
        lines = journalLines(text);
    } else {
        lines = ['Invalid Quest Stage'];
    }

    player.modifyWidget(widgets.questJournal, { childId: 2, text: '@dre@' + (quest.journalTitle ?? quest.name) });

    for (let i = 0; i < JOURNAL_ROWS; i++) {
        if (i === 0) {
            player.modifyWidget(widgets.questJournal, { childId: 3, text: `<col=${color}>${lines[0]}</col>` });
            continue;
        }

        if (lines.length > i) {
            player.modifyWidget(widgets.questJournal, { childId: i + 4, text: `<col=${color}>${lines[i]}</col>` });
        } else {
            player.modifyWidget(widgets.questJournal, { childId: i + 4, text: '' });
        }
    }

    player.interfaceState.openWidget(widgets.questJournal, {
        slot: 'screen',
        multi: false,
    });
};

export default {
    pluginId: 'rs:quest_journal',
    hooks: [{ type: 'button', widgetId: widgets.questTab, handler }],
};
