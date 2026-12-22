import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { boxes, chat, scrolls, signposts } from '../../../../data/config/signs.json';

/**
 * The signs, notice boards, mine carts and footprints that only say something, each in its own way: in the chat, in a box,
 * on a scroll, or on the four arms of a signpost. The texts and where each is from are in data/config/signs.json.
 */
type Signpost = (typeof signposts.at)[number];

/** The signpost's screen, and the slot of each arm's text, under its heading ("To the NORTH"): not OSRS's slots, which has no headings. */
const SIGNPOST_SCREEN = 135;
const ARMS = { north: 3, east: 8, south: 9, west: 12 } as const;

/**
 * The camera turns north over the player's head as a signpost opens: over a tile south of them, looking at one north.
 *
 * UNVERIFIED (OO-14): whether 2006 turned the camera. OSRS recordings 2346, 2347 and 3172 do, every time. A video of a
 * signpost read in 2006 would settle it.
 */
const CAMERA_FROM = { south: 6, height: 1500 };
const CAMERA_AT = { north: 3, height: 450 };
const CAMERA_SPEED = { base: 2, scale: 10 };

/** The 435's scroll, and its twelve lines. */
const SCROLL = 220;
const SCROLL_LINES = Array.from({ length: 12 }, (_, line) => line + 1);

const readSignpost = async (player: Player, sign: Signpost): Promise<void> => {
    for (const [arm, childId] of Object.entries(ARMS)) {
        player.modifyWidget(SIGNPOST_SCREEN, { childId, text: sign[arm as keyof typeof ARMS] });
    }
    const { x, y } = player.position;
    player.camera.moveTo({ x, y: y - CAMERA_FROM.south, height: CAMERA_FROM.height }, CAMERA_SPEED);
    player.camera.lookAt({ x, y: y + CAMERA_AT.north, height: CAMERA_AT.height }, CAMERA_SPEED);
    player.interfaceState.openWidget(SIGNPOST_SCREEN, { slot: 'screen', multi: false });
    await player.interfaceState.widgetClosed('screen');
    player.camera.reset();
};

const say =
    (lines: string[]): objectInteractionActionHandler =>
    ({ player }) => {
        for (const line of lines) {
            player.sendMessage(line);
        }
    };

const showBox =
    (lines: string[]): objectInteractionActionHandler =>
    ({ player }) =>
        void dialogue([player], [text => lines.join('\n')]);

const showScroll =
    (lines: string[]): objectInteractionActionHandler =>
    ({ player }) => {
        SCROLL_LINES.forEach((childId, line) => player.modifyWidget(SCROLL, { childId, text: lines[line] ?? '' }));
        player.interfaceState.openWidget(SCROLL, { slot: 'screen', multi: false });
    };

const hooksFor = (
    signs: { objects: number[]; option: string; lines: string[] }[],
    show: (lines: string[]) => objectInteractionActionHandler,
): ObjectInteractionActionHook[] =>
    signs.map(({ objects, option, lines }) => ({
        type: 'object_interaction',
        objectIds: objects.map(id => `rs:object/${id}`),
        options: option,
        walkTo: true,
        handler: show(lines),
    }));

const plugin: ContentPlugin = {
    pluginId: 'rs:signs',
    hooks: [
        ...signposts.at.map(
            (sign): ObjectInteractionActionHook => ({
                type: 'object_interaction',
                objectIds: `rs:object/${signposts.object}`,
                at: { x: sign.x, y: sign.y, level: 0 },
                options: 'read',
                walkTo: true,
                handler: ({ player }) => void readSignpost(player, sign),
            }),
        ),
        ...hooksFor(chat, say),
        ...hooksFor(boxes, showBox),
        ...hooksFor(scrolls, showScroll),
    ] as ContentPlugin['hooks'],
};

export default plugin;
