import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Letters, scrolls and stones that can be found without their quests, read as Lost City 377 has them (quest_golem, quest_zombiequeen
 * and quest_itexam). What reading one does for its quest comes with the quest.
 */
const SCROLL = 220;
/** The 435's scroll has twelve lines, yellow where no colour is given. */
const SCROLL_LINES = 12;

export const showScroll = (player: Player, text: string[], colour?: string): void => {
    for (let line = 0; line < SCROLL_LINES; line++) {
        const words = text[line] ?? '';
        player.modifyWidget(SCROLL, { childId: line + 1, text: words && colour ? `<col=${colour}>${words}</col>` : words });
    }
    player.interfaceState.openWidget(SCROLL, { slot: 'screen', multi: false });
};

const BLACK = '000000';

const LETTER = [
    '',
    'Dearest Varmen,',
    'I hope this finds you well. Here are the books you asked for.',
    'There has been an exciting development closer to home --',
    'another city from the same period has been discovered east',
    'of Varrock, and we are starting a huge excavation project',
    "here. I don't know if the museum will be able to finance your",
    'expedition as well as this one, so I fear your current trip will be',
    'the last.',
    'May Saradomin grant you a safe journey home.',
    'Your loving Elissa.',
];

const TATTERED = [
    '',
    'Bervirius, son of King Danthalas, was killed in battle. His',
    'devout Mother Rashiliyia was so heartbroken that she swore',
    'fealty to Zamorak if he would return her son to her. Bervirius',
    'returned as an undead creature and terrorized the King and',
    'Queen. Many guards died fighting the Undead Bervirius.',
    'Eventually the undead Bervirius was set on fire and soon only',
    'the bones remained.His remains were taken far to the South,',
    'and then towards the setting sun to a tomb that is surrounded',
    'by and level with the sea. The only remedy for containing the',
    'spirits of witches and undead.',
];

const CRUMPLED = [
    '',
    '',
    "Rashiliyia's rage went unchecked. She killed",
    "without mercy for revenge of her son's life. Like",
    'a spectre through the night she entered houses',
    'and one by one quietly strangled life from the',
    'occupants. It is said that only a handful survived,',
    'protected by necklace wards to keep the Witch',
    'Queen at bay.',
];

const YELLOW_PAPYRUS = [
    '',
    '',
    '',
    '...and rest like your mother who is silent in the',
    'peace of her tomb far to the North of Ah Za',
    'Rhoon. Near the sea, and under the hills deep in',
    'the underground to watch all of nature from the',
    'darkness of her final resting place.',
];
const WHITE_PAPYRUS = [
    '',
    '',
    '',
    '',
    '...Rashiliyia did so love objects of beauty. Her',
    'tomb was adorned with crystals that glowed',
    'brightly when near to each other.',
];
const ORANGE_PAPYRUS = [
    '',
    '',
    '',
    '',
    '...the sphere is activated when power of a spiritual',
    'nature is expended upon it, this can be very',
    'draining on the body...',
];

/** Elissa's letter: The Golem's, which reads it so. */
export const readLetter: itemInteractionActionHandler = ({ player }) => showScroll(player, LETTER);

const readTattered: itemInteractionActionHandler = async ({ player }) => {
    let reads = false;
    await dialogue(
        [player],
        [
            text => 'This looks like part of a scroll about someone called Bervirius. Would you like to read it?',
            options => [
                'Yes please.',
                [execute(() => (reads = true))],
                'No thanks.',
                [text => 'You decide not to open the scroll. But instead place it carefully back in your inventory.'],
            ],
        ],
    );
    if (reads) {
        showScroll(player, TATTERED);
    }
};

const readCrumpled: itemInteractionActionHandler = async ({ player }) => {
    let answer: boolean | null = null;
    await dialogue(
        [player],
        [
            text => 'This looks like a scroll about Rashiliyia. Would you like to read it?',
            options => ['Yes please.', [execute(() => (answer = true))], 'No thanks.', [execute(() => (answer = false))]],
        ],
    );
    if (answer) {
        showScroll(player, CRUMPLED, BLACK);
    } else if (answer === false) {
        player.sendMessage('You decide to leave the scroll well alone.');
    }
};

const readNotes: itemInteractionActionHandler = async ({ player, itemId }) => {
    let papyrus: string[] | null = null;
    await dialogue(
        [player],
        [
            item => [
                itemId,
                'This scroll is a collection of writings. Some of them are just scraps of papyrus with what looks like random scribblings. Which would you like to read?',
            ],
            options => [
                'Tattered Yellow papyrus.',
                [execute(() => (papyrus = YELLOW_PAPYRUS))],
                'Decayed White papyrus.',
                [execute(() => (papyrus = WHITE_PAPYRUS))],
                'Crusty Orange papyrus.',
                [execute(() => (papyrus = ORANGE_PAPYRUS))],
            ],
        ],
    );
    if (papyrus) {
        showScroll(player, papyrus, BLACK);
    }
};

/** As a player has it before Trufitus reads it to them. */
const readPlaque: itemInteractionActionHandler = async ({ player }) => {
    await dialogue(
        [player],
        [
            text =>
                "The markings are very intricate. It's a very strange language. The meaning of it evades you though. Perhaps Trufitus can decipher the markings?",
        ],
    );
};

const readTablet: itemInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [player => [Mood.shock, 'It says: Tremble mortal, before the altar of our dread lord Zaros.']]);
};

const PAPERS: [string, itemInteractionActionHandler][] = [
    ['rs:tattered_scroll', readTattered],
    ['rs:crumpled_scroll', readCrumpled],
    ['rs:bervirius_notes', readNotes],
    ['rs:stone_plaque', readPlaque],
    ['rs:stone_tablet', readTablet],
];

const plugin: ContentPlugin = {
    pluginId: 'rs:papers',
    hooks: PAPERS.map(([itemIds, handler]) => ({
        type: 'item_interaction',
        widgets: widgets.inventory,
        itemIds,
        options: 'read',
        handler,
    })),
};

export default plugin;
