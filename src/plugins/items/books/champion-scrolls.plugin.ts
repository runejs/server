import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { wrapText } from '@engine/util/strings';

/**
 * The champions' challenges, read (the OSRS wiki's transcript of each scroll, by item id). The fights beneath the Champions'
 * Guild are not built, and the human champion's scroll (6808), which nothing drops, has no words known.
 *
 * UNVERIFIED (MF-48): that they are read on the plain parchment, interface 220. A 2006 image of one open would settle it.
 */
const CHALLENGES: Record<string, { words: string; from: string }> = {
    'rs:champion_scroll': {
        words: "I challenge you to a duel, come to the arena beneath the Champions' Guild and fight me if you dare.",
        from: 'Champion of Earth Warriors',
    },
    'rs:champion_scroll:6799': {
        words: "Come and duel me at the Champions' Guild, I'll make sure nothing goes to waste.",
        from: 'Champion of Ghouls',
    },
    'rs:champion_scroll:6800': {
        words: "Get yourself to the Champions' Guild, if you dare to face me puny human.",
        from: 'Champion of Giants',
    },
    'rs:champion_scroll:6801': {
        words: "Fight me if you think you can human, I'll wait for you in the Champions's Guild.",
        from: 'Champion of Goblins',
    },
    'rs:champion_scroll:6802': {
        words: "You won't defeat me, though you're welcome to try at the Champions' Guild.",
        from: 'Champion of Hobgoblins',
    },
    'rs:champion_scroll:6803': {
        words: "How about picking on someone your own size? I'll see you at the Champions' Guild.",
        from: 'Champion of Imps',
    },
    'rs:champion_scroll:6804': {
        words: "You think you can defeat me? Come to the Champions' Guild and prove it!",
        from: 'Champion of Jogres',
    },
    'rs:champion_scroll:6805': {
        words: "Come to the Champions' Guild so I can banish you mortal!",
        from: 'Champion of Lesser Demons',
    },
    'rs:champion_scroll:6806': {
        words: "I'll be waiting at the Champions' Guild to collect your bones.",
        from: 'Champion of Skeletons',
    },
    'rs:champion_scroll:6807': {
        words: "You come to Champions' Guild, you fight me, I squish you, I get brains!",
        from: 'Champion of Zombies',
    },
};

const PARCHMENT = 220;
/** The parchment's lines, top to bottom, and the width a line may have. */
const LINES = Array.from({ length: 12 }, (_, line) => line + 1);
const LINE_WIDTH = 280;
/** Where the words begin, to stand about the middle. */
const FIRST_LINE = 3;

const read: itemInteractionActionHandler = ({ player, itemDetails }) => {
    const { words, from } = CHALLENGES[itemDetails.key];
    const text = [...Array(FIRST_LINE).fill(''), ...wrapText(words, LINE_WIDTH), '', from];
    LINES.forEach((childId, line) => player.modifyWidget(PARCHMENT, { childId, text: text[line] ?? '' }));
    player.interfaceState.openWidget(PARCHMENT, { slot: 'screen', multi: false });
};

const plugin: ContentPlugin = {
    pluginId: 'rs:champion_scrolls',
    hooks: [{ type: 'item_interaction', widgets: widgets.inventory, itemIds: Object.keys(CHALLENGES), options: 'read', handler: read }],
};

export default plugin;
