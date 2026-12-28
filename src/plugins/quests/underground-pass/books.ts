import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { openBook } from '@plugins/items/books/book-reader';
import { waitsThere } from '@plugins/quests/waits-there';
import * as books from '../../../../data/config/books.json';
import { chapters } from '../../../../data/config/history-of-iban.json';
import { Item, notes } from './stages';

/** Randas' journal and the witch's history of Iban: old_journal.rs2, history_of_iban.rs2. Whoever has read them has it in their own journal. */

export const readsJournal: itemInteractionActionHandler = async ({ player }) => {
    player.sendMessage('The journal is old and worn.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('It reads...');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    notes(player, { readJournal: true });
    const { title, pages } = books[Item.journal];
    openBook(player, title, pages);
};

type Chapter = keyof typeof chapters;
export const readsHistory: itemInteractionActionHandler = async ({ player }) => {
    player.sendMessage('The journal is old and covered in dust...');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.sendMessage('inside are several chapters...');
    notes(player, { readHistory: true });
    let chosen: Chapter | undefined;
    const opens = (chapter: Chapter): DialogueTree => [
        execute(() => {
            chosen = chapter;
        }),
    ];
    await dialogue(
        [player],
        [
            options =>
                titled('Pick a chapter...', [
                    'Introduction.',
                    opens('introduction'),
                    'Iban.',
                    opens('iban'),
                    'The Resurrection.',
                    opens('resurrection'),
                    'The Four Elements.',
                    [
                        options =>
                            titled('The 4 Elements:', [
                                'Flesh.',
                                opens('flesh'),
                                'Blood.',
                                opens('blood'),
                                'Shadow.',
                                opens('shadow'),
                                'Conscience.',
                                opens('conscience'),
                            ]),
                    ],
                ]),
        ],
    );
    if (chosen) {
        const { title, text } = chapters[chosen];
        openBook(player, title, [text]);
    }
};
