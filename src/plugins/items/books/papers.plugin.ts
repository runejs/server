import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Letters and stones that can be found without their quests, read as Lost City 377 has them (quest_golem and quest_itexam). What reading one
 * does for its quest comes with the quest.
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

/** Elissa's letter: The Golem's, which reads it so. */
export const readLetter: itemInteractionActionHandler = ({ player }) => showScroll(player, LETTER);

const readTablet: itemInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [player => [Mood.shock, 'It says: Tremble mortal, before the altar of our dread lord Zaros.']]);
};

const PAPERS: [string, itemInteractionActionHandler][] = [['rs:stone_tablet', readTablet]];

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
