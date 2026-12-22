import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine } from './talk';
import type { Lockstep } from './time';

/**
 * Teleport jewellery rubbed from the inventory (plans/server/review/combat-hits.md TJ-1..TJ-5, TW-2; LC 377's
 * enchanted_jewellry): the rub line, the menu under "Where would you like to teleport to ?", the standard teleport
 * (200, 714, 111) landing three ticks after the choice, the charges said and spent; "Nowhere." and the Wilderness past
 * 30 keep the jewel as it was.
 */
const MENU_TITLE = 'Where would you like to teleport to?';
const GLORY_TITLE = 'Where would you like to teleport to ?';
const LUMBRIDGE = { x: 3222, y: 3218 };

interface Rubbed {
    seen: Observation[];
    menu: string[];
    /** Ticks from the one the rub is played in to the menu. */
    menuAt: number;
    said: string[];
    at: { x: number; y: number };
    holding: number | undefined;
}

/** Rubs the jewel in slot 0, reads the menu once the client draws it, picks `option`, and watches for eight ticks. */
const rubAndChoose = async (scene: Scene, player: PlayerChannel, time: Lockstep, option: string | null): Promise<Rubbed> => {
    await player.openTab(3);
    await time.advance(1);
    await player.click('item:0', 'Rub');
    const seen: Observation[] = [];
    let menu: string[] = [];
    let menuAt = -1;
    let rubbedAt = -1;
    for (let tick = 0; tick < 8 && option !== null; tick++) {
        const { observations } = await time.advance(1);
        seen.push(...observations);
        if (rubbedAt < 0 && observations.some(o => o.type === 'message.ReceiveChatboxMessage' && String(o.message).startsWith('You rub'))) {
            rubbedAt = tick;
        }
        const interfaces = await player.interfaces();
        const choice = dialogueLine(interfaces, option);
        if ([MENU_TITLE, GLORY_TITLE].some(title => dialogueLine(interfaces, title)) && choice) {
            menuAt = tick - rubbedAt;
            menu = (interfaces.widgets.chatbox ?? []).filter(widget => widget.visible && widget.text).map(widget => widget.text!);
            await player.click(choice.ref);
            break;
        }
    }
    seen.push(...(await time.advance(8)).observations);
    const me = scene.world.findPlayer(scene.username)!;
    return {
        seen,
        menu,
        menuAt,
        said: seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message)),
        at: scene.truth().player.position,
        holding: me.inventory.items[0]?.itemId,
    };
};

const begin = async (seed: number, at: { x: number; y: number }, jewel: string) => {
    const scene = await Scene.create({ seed });
    scene.placePlayer({ at, inventory: [{ itemId: findItem(jewel)!.gameId, amount: 1 }] });
    const { player, time } = await scene.begin();
    return { scene, player, time };
};

describe('an amulet of glory with four charges, rubbed for Draynor Village', () => {
    let scene: Scene;
    let rubbed: Rubbed;

    beforeAll(async () => {
        const started = await begin(463, LUMBRIDGE, 'rs:amulet_of_glory:charged_4');
        scene = started.scene;
        rubbed = await rubAndChoose(scene, started.player, started.time, 'Draynor Village.');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('offers the four places and Nowhere under its heading', () => {
        expect(rubbed.menu).toEqual([GLORY_TITLE, 'Edgeville.', 'Karamja.', 'Draynor Village.', 'Al Kharid.', 'Nowhere.']);
    });

    it('says the charges left before it goes, and lands three ticks on with one charge less', () => {
        // Arriving in Draynor also unlocks its music track
        expect(rubbed.said.filter(line => !line.startsWith('You have unlocked a new music track'))).toEqual([
            'You rub the amulet...',
            'Your amulet has three charges left.',
        ]);
        const cast = rubbed.seen.find(o => o.type === 'message.PlaySound' && o.soundId === 200)!.tick;
        expect(rubbed.seen.some(o => o.type === 'self.animation' && o.id === 714 && o.tick === cast)).toBe(true);
        expect(rubbed.seen.some(o => o.type === 'self.graphic' && o.id === 111 && o.tick === cast)).toBe(true);
        const moved = rubbed.seen.find(o => o.type === 'self.moved' && Math.abs((o.to as { y: number }).y - LUMBRIDGE.y) > 10)!;
        expect(moved.tick).toBe(cast + 3);
        expect(rubbed.at).toEqual(expect.objectContaining({ x: 3105, y: 3251 }));
        expect(rubbed.holding).toBe(findItem('rs:amulet_of_glory:charged_3')!.gameId);
    });
});

describe("a ring of dueling's last charge, rubbed for the Duel Arena", () => {
    let scene: Scene;
    let rubbed: Rubbed;

    beforeAll(async () => {
        const started = await begin(467, LUMBRIDGE, 'rs:ring_of_dueling_1');
        scene = started.scene;
        rubbed = await rubAndChoose(scene, started.player, started.time, 'Al Kharid Duel Arena.');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lands near the arena and crumbles as the player lands', () => {
        expect(rubbed.menu).toEqual([MENU_TITLE, 'Al Kharid Duel Arena.', 'Castle Wars Arena.', 'Nowhere.']);
        expect(rubbed.menuAt).toBe(2);
        expect(Math.abs(rubbed.at.x - 3315)).toBeLessThanOrEqual(2);
        expect(Math.abs(rubbed.at.y - 3235)).toBeLessThanOrEqual(2);
        const moved = rubbed.seen.find(o => o.type === 'self.moved' && Math.abs((o.to as { y: number }).y - LUMBRIDGE.y) > 10)!;
        const crumbled = rubbed.seen.find(
            o => o.type === 'message.ReceiveChatboxMessage' && o.message === 'Your Ring of Dueling crumbles to dust.',
        )!;
        expect(crumbled.tick).toBe(moved.tick);
        expect(rubbed.holding).toBeUndefined();
    });
});

/** Each says what it has left as the player lands: the ring in small letters and the necklace in capitals, both on film (TJ-4). */
describe.each([
    ['a ring of dueling', 'rs:ring_of_dueling_7', 'Castle Wars Arena.', 'rs:ring_of_dueling_6', 'Your ring of dueling has 6 uses left.'],
    ['a games necklace', 'rs:games_necklace_8', 'Burthorpe Games Rooms.', 'rs:games_necklace_7', 'Your Games Necklace has 7 uses left.'],
])('%s with charges to spare', (_, jewel, place, left, line) => {
    let scene: Scene;
    let rubbed: Rubbed;

    beforeAll(async () => {
        const started = await begin(473, LUMBRIDGE, jewel);
        scene = started.scene;
        rubbed = await rubAndChoose(scene, started.player, started.time, place);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('loses one, and says how many are left', () => {
        expect(rubbed.said).toContain(line);
        expect(rubbed.holding).toBe(findItem(left)!.gameId);
    });
});

describe('a games necklace rubbed, then Nowhere', () => {
    let scene: Scene;
    let rubbed: Rubbed;

    beforeAll(async () => {
        const started = await begin(479, LUMBRIDGE, 'rs:games_necklace_8');
        scene = started.scene;
        rubbed = await rubAndChoose(scene, started.player, started.time, 'Nowhere.');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('keeps the player and the necklace as they were', () => {
        expect(rubbed.menu).toEqual([MENU_TITLE, 'Burthorpe Games Rooms.', 'Nowhere.']);
        expect(rubbed.said).toEqual(['You rub the necklace...', 'You remain where you were.']);
        expect(rubbed.at).toEqual(expect.objectContaining(LUMBRIDGE));
        expect(rubbed.holding).toBe(findItem('rs:games_necklace_8')!.gameId);
    });
});

describe('an amulet of glory rubbed at level 31 Wilderness', () => {
    let scene: Scene;
    let rubbed: Rubbed;
    const DEEP = { x: 3100, y: 3765 };

    beforeAll(async () => {
        const started = await begin(487, DEEP, 'rs:amulet_of_glory:charged_4');
        scene = started.scene;
        rubbed = await rubAndChoose(scene, started.player, started.time, 'Edgeville.');
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("is refused in the glory's words, its charge kept", () => {
        expect(rubbed.said).toEqual([
            'You rub the amulet...',
            'A mysterious force blocks your teleport.',
            "You can't use this teleport after level 30 wilderness.",
        ]);
        expect(rubbed.at).toEqual(expect.objectContaining(DEEP));
        expect(rubbed.holding).toBe(findItem('rs:amulet_of_glory:charged_4')!.gameId);
    });
});

describe('an amulet of glory with no charge left, rubbed', () => {
    let scene: Scene;
    let rubbed: Rubbed;

    beforeAll(async () => {
        const started = await begin(491, LUMBRIDGE, 'rs:amulet_of_glory');
        scene = started.scene;
        rubbed = await rubAndChoose(scene, started.player, started.time, null);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('says so, and offers nothing', () => {
        expect(rubbed.said).toEqual(['The amulet has lost its charge.']);
    });
});
