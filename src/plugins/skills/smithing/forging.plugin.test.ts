import { gameId } from '@engine/config/item-keys';
import { createPlayerHarness } from '@engine/world/actor/player/utils/_testing';
import { type Metal, screenContainers, screenLayers, smithable, smithables } from './forging-constants';
import type { Smithable } from './forging-types';
import {
    ANVIL_SOUND,
    FORGE_CYCLE_TICKS,
    FORGE_FIRST_TICKS,
    HAMMER_ANIMATION,
    canForge,
    forge,
    openForgingInterface,
} from './forging.plugin';

const NAMES: { [key: string]: string } = {
    'rs:bronze_bar': 'Bronze bar',
    'rs:iron_bar': 'Iron bar',
    'rs:steel_bar': 'Steel bar',
    'rs:mithril_bar': 'Mithril bar',
    'rs:adamantite_bar': 'Adamantite bar',
    'rs:runite_bar': 'Runite bar',
};

jest.mock('@engine/config/config-handler', () => ({
    ...jest.requireActual('@engine/config/config-handler'),
    findItem: (itemId: number) => {
        const { gameId: id } = jest.requireActual('@engine/config/item-keys');
        const key = Object.keys(NAMES).find(each => id(each) === itemId);
        return key ? { name: NAMES[key] } : undefined;
    },
}));

/** A link is handled between ticks and played in the coming one: the harness's first advance. */
const PLAYED = 1;

const product = (name: string, metal: Metal): Smithable => smithable(name, metal)!;

/**
 * A player at an anvil holding `items`, at Smithing `level`, with `quests` complete.
 */
const createSmith = (items: string[], level = 99, quests: string[] = []) => {
    const harness = createPlayerHarness({ inventory: items.map(gameId) });
    Object.assign(harness.player, {
        inventory: {
            findAll: (itemId: number) => harness.carried().flatMap((id, index) => (id === itemId ? [index] : [])),
        },
        quests: quests.map(questId => ({ questId, complete: true })),
        outgoingPackets: {
            playSound: jest.fn(),
            updateClientConfig: jest.fn(),
            sendUpdateAllWidgetItems: jest.fn(),
            toggleWidgetVisibility: jest.fn(),
            updateWidgetString: jest.fn(),
        },
        interfaceState: { openWidget: jest.fn(), findWidget: jest.fn(), closeAllSlots: jest.fn() },
        hasItemInInventory: (itemId: number) => harness.carried().includes(itemId),
        tellsLevelsAfter: (work: () => Promise<void>) => work(),
    });
    Object.assign(harness.player.skills, { getLevel: () => level, hasLevel: (_skill: unknown, required: number) => level >= required });
    const made = (key: string) =>
        (harness.player.giveItem as jest.Mock).mock.calls
            .filter(([item]) => item.itemId === gameId(key))
            .reduce((sum, [item]) => sum + item.amount, 0);
    const messages = () => (harness.player.sendMessage as jest.Mock).mock.calls.map(call => call[0]);
    return { ...harness, made, messages };
};

const bars = (count: number, key: string) => new Array(count).fill(key) as string[];

describe('the products', () => {
    it('makes axes of iron and steel, not battleaxes', () => {
        expect(product('axe', 'iron').item.itemId).toBe(gameId('rs:iron_axe'));
        expect(product('axe', 'steel').item.itemId).toBe(gameId('rs:steel_axe'));
        expect(product('axe', 'iron').level).toBe(16);
    });

    it('makes ten unfinished bolts, not fifteen finished ones', () => {
        expect(product('bolts', 'bronze')).toMatchObject({ item: { itemId: gameId('rs:bronze_bolts_unf'), amount: 10 }, level: 3 });
        expect(product('bolts', 'rune')).toMatchObject({ item: { itemId: gameId('rs:runite_bolts_unf'), amount: 10 }, level: 88 });
    });

    it('makes fifteen nails, ten dart tips, fifteen arrowtips and five knives a bar', () => {
        expect(product('nails', 'steel').item).toEqual({ itemId: gameId('rs:steel_nails'), amount: 15 });
        expect(product('dartTips', 'mithril').item.amount).toBe(10);
        expect(product('arrowtips', 'adamant').item.amount).toBe(15);
        expect(product('knives', 'bronze')).toMatchObject({ item: { itemId: gameId('rs:bronze_knife'), amount: 5 }, level: 7 });
        expect(product('knives', 'iron').level).toBe(22);
    });

    it('has the levels of the checklist', () => {
        const metals: Metal[] = ['bronze', 'iron', 'steel', 'mithril', 'adamant', 'rune'];
        expect(metals.map(metal => product('battleaxe', metal).level)).toEqual([10, 25, 40, 60, 80, 95]);
        expect(metals.map(metal => product('platebody', metal).level)).toEqual([18, 33, 48, 68, 88, 99]);
        expect(metals.map(metal => product('limbs', metal).level)).toEqual([6, 23, 36, 56, 76, 91]);
        expect(metals.map(metal => product('claws', metal).level)).toEqual([13, 28, 43, 63, 83, 98]);
    });

    it('has wire, studs, the oil lantern frame and the grapple tip for their one bar each', () => {
        expect(product('wire', 'bronze')).toMatchObject({ item: { itemId: gameId('rs:bronze_wire') }, level: 4 });
        expect(product('studs', 'steel')).toMatchObject({ item: { itemId: gameId('rs:steel_studs') }, level: 36, experience: 37.5 });
        expect(product('oilLanternFrame', 'iron')).toMatchObject({ level: 26, experience: 25 });
        expect(product('oilLanternFrame', 'steel')).toMatchObject({ item: { itemId: gameId('rs:bullseye_lanterns') }, level: 49 });
        expect(product('grappleTip', 'mithril')).toMatchObject({ item: { itemId: gameId('rs:mith_grapple_tip') }, level: 59 });
        expect(smithable('wire', 'iron')).toBeNull();
        expect(smithable('studs', 'bronze')).toBeNull();
    });

    it('all have a name when made and when refused, so no screen closes in silence', () => {
        expect([...smithables.values()].filter(each => !each.made || !each.levelFailure)).toEqual([]);
    });

    it('gives the bars times the bar experience', () => {
        expect(product('platebody', 'bronze').experience).toBe(62.5);
        expect(product('twoHandedSword', 'rune').experience).toBe(225);
    });

    it('never puts a placeholder item on the screen', () => {
        for (const smithing of smithables.values()) {
            expect(smithing.item.itemId).toBeGreaterThan(0);
            expect(smithing.item.amount).toBeGreaterThan(0);
        }
    });
});

describe("screen 312's containers", () => {
    it("are the cache's item children, the claws in a box of their own", () => {
        expect(screenContainers.map(each => each.containerId)).toEqual([146, 147, 148, 149, 150, 151, 166, 170, 180]);
        expect(screenContainers.find(each => each.containerId === 147)!.slots).not.toContain('claws');
        expect(screenContainers.find(each => each.containerId === 166)!.slots).toEqual(['claws']);
    });

    it('fill a bronze screen: wire shown, studs, the frame, the grapple tip and (before Death Plateau) claws hidden', () => {
        const smith = createSmith(['rs:hammer', ...bars(3, 'rs:bronze_bar')], 10);
        openForgingInterface({ player: smith.player, item: { itemId: gameId('rs:bronze_bar') }, object: { x: 0, y: 0 } } as never);

        const sent = new Map(
            (smith.player.outgoingPackets.sendUpdateAllWidgetItems as jest.Mock).mock.calls.map(([widget, container]) => [
                widget.containerId,
                container.items.map((item: { itemId: number; amount: number } | null) => (item ? [item.itemId, item.amount] : null)),
            ]),
        );
        expect(sent.get(146)![0]).toEqual([gameId('rs:bronze_dagger'), 1]);
        expect(sent.get(147)).toEqual([[gameId('rs:bronze_axe'), 1], expect.anything(), expect.anything(), expect.anything(), null]);
        expect(sent.get(149)![4]).toEqual([gameId('rs:bronze_nails'), 15]);
        expect(sent.get(150)).toEqual([
            [gameId('rs:bronze_dart_tip'), 10],
            [gameId('rs:bronze_arrowtips'), 15],
            [gameId('rs:bronze_knife'), 5],
            [gameId('rs:bronze_wire'), 1],
            null,
        ]);
        expect(sent.get(151)).toEqual([
            [gameId('rs:bronze_bolts_unf'), 10],
            [gameId('rs:bronze_limbs'), 1],
        ]);
        expect(sent.get(166)).toEqual([null]);
        expect(sent.get(170)).toEqual([null]);
        expect(sent.get(180)).toEqual([null]);

        const hidden = new Map(
            (smith.player.outgoingPackets.toggleWidgetVisibility as jest.Mock).mock.calls.map(([, child, hide]) => [child, hide]),
        );
        expect(Object.fromEntries(screenLayers.map(({ layerId }) => [layerId, hidden.get(layerId)]))).toEqual({
            124: false,
            161: true,
            167: true,
            168: true,
            179: true,
        });
        // Bars held, and the level shifted for bronze
        expect(smith.player.outgoingPackets.updateClientConfig).toHaveBeenCalledWith(210, 3);
        expect(smith.player.outgoingPackets.updateClientConfig).toHaveBeenCalledWith(211, 11);
        expect(smith.player.interfaceState.openWidget).toHaveBeenCalledWith(312, { slot: 'screen' });
    });

    it('shift the level by the bar, so the labels read their bronze offsets', () => {
        const smith = createSmith(['rs:hammer', 'rs:iron_bar'], 33);
        openForgingInterface({ player: smith.player, item: { itemId: gameId('rs:iron_bar') }, object: { x: 0, y: 0 } } as never);
        expect(smith.player.outgoingPackets.updateClientConfig).toHaveBeenCalledWith(211, 19);
        const hidden = new Map(
            (smith.player.outgoingPackets.toggleWidgetVisibility as jest.Mock).mock.calls.map(([, child, hide]) => [child, hide]),
        );
        expect(hidden.get(168)).toBe(false);
        expect(hidden.get(124)).toBe(true);
    });

    it('show claws once Death Plateau is done', () => {
        const smith = createSmith(['rs:hammer', 'rs:steel_bar'], 50, ['rs:death_plateau']);
        openForgingInterface({ player: smith.player, item: { itemId: gameId('rs:steel_bar') }, object: { x: 0, y: 0 } } as never);
        const sent = new Map(
            (smith.player.outgoingPackets.sendUpdateAllWidgetItems as jest.Mock).mock.calls.map(([widget, container]) => [
                widget.containerId,
                container,
            ]),
        );
        expect(sent.get(166).items[0].itemId).toBe(gameId('rs:steel_claws'));
        expect(sent.get(150).items[4].itemId).toBe(gameId('rs:steel_studs'));
    });
});

describe('a bar on an anvil', () => {
    const use = (smith: ReturnType<typeof createSmith>, key: string) =>
        openForgingInterface({ player: smith.player, item: { itemId: gameId(key) }, object: { x: 0, y: 0 } } as never);

    it('refuses a bar above the level first', () => {
        const smith = createSmith(['rs:iron_bar'], 14);
        use(smith, 'rs:iron_bar');
        expect(smith.player.sendMessage).toHaveBeenCalledWith('You need a Smithing level of at least 15 to work iron bars.', true);
        expect(smith.player.interfaceState.openWidget).not.toHaveBeenCalled();
    });

    it('then wants a hammer', () => {
        const smith = createSmith(['rs:iron_bar'], 15);
        use(smith, 'rs:iron_bar');
        expect(smith.player.sendMessage).toHaveBeenCalledWith('You need a hammer to work the metal with.', true);
    });
});

describe('a make link', () => {
    it('refuses dart tips before The Tourist Trap', () => {
        const smith = createSmith(bars(1, 'rs:bronze_bar'));
        expect(canForge(smith.player, product('dartTips', 'bronze'))).toBe(false);
        expect(smith.player.sendMessage).toHaveBeenCalledWith("You're not sure how to make darts yet.", true);
        expect(canForge(createSmith(bars(1, 'rs:bronze_bar'), 99, ['rs:the_tourist_trap']).player, product('dartTips', 'bronze'))).toBe(
            true,
        );
    });

    it('names the bars and the product when there are too few bars', () => {
        const smith = createSmith(bars(4, 'rs:iron_bar'));
        expect(canForge(smith.player, product('platebody', 'iron'))).toBe(false);
        expect(smith.player.sendMessage).toHaveBeenCalledWith("You don't have enough iron bars to make a plate body.", true);
    });

    it('names the product when the level is too low', () => {
        const smith = createSmith(bars(5, 'rs:iron_bar'), 32);
        expect(canForge(smith.player, product('platebody', 'iron'))).toBe(false);
        expect(smith.player.sendMessage).toHaveBeenCalledWith('You need a Smithing level of 33 to make an Iron Platebody.', true);
    });
});

describe('forging iron arrowtips', () => {
    const ARROWTIPS = () => product('arrowtips', 'iron');
    let smith: ReturnType<typeof createSmith>;

    beforeEach(() => {
        smith = createSmith(bars(3, 'rs:iron_bar'));
        void forge(smith.player, ARROWTIPS(), 5);
    });

    it('swings the hammer with the anvil sound on the click tick, nothing made yet', () => {
        expect(smith.player.playAnimation).toHaveBeenCalledWith({ id: HAMMER_ANIMATION, delay: 0 });
        expect(smith.player.outgoingPackets.playSound).toHaveBeenCalledWith(ANVIL_SOUND, 1, 0);
        expect(smith.made('rs:iron_arrowtips')).toBe(0);
    });

    it('makes the first fifteen three ticks later, with its message and 25 experience', async () => {
        await smith.advance(PLAYED + FORGE_FIRST_TICKS - 1);
        expect(smith.made('rs:iron_arrowtips')).toBe(0);
        await smith.advance(1);
        expect(smith.made('rs:iron_arrowtips')).toBe(15);
        expect(smith.messages()).toEqual(['You hammer the iron and make fifteen arrow heads.']);
        expect(smith.player.skills.addExp).toHaveBeenCalledWith(expect.anything(), 25);
        // The swing starts again for the next
        expect(smith.player.playAnimation).toHaveBeenLastCalledWith({ id: HAMMER_ANIMATION, delay: 15 });
        expect(smith.player.outgoingPackets.playSound).toHaveBeenCalledTimes(2);
    });

    it('makes one every five ticks after, and says when the bars run out', async () => {
        await smith.advance(PLAYED + FORGE_FIRST_TICKS + FORGE_CYCLE_TICKS - 1);
        expect(smith.made('rs:iron_arrowtips')).toBe(15);
        await smith.advance(1);
        expect(smith.made('rs:iron_arrowtips')).toBe(30);
        await smith.advance(FORGE_CYCLE_TICKS * 3);
        expect(smith.made('rs:iron_arrowtips')).toBe(45);
        expect(smith.player.sendMessage).toHaveBeenLastCalledWith("You don't have enough iron bars to make any more.", true);
        expect(smith.player.playAnimation).toHaveBeenCalledTimes(3);
    });

    it('stops when the player walks away', async () => {
        smith.walkAway();
        await smith.advance(FORGE_CYCLE_TICKS * 4);
        expect(smith.made('rs:iron_arrowtips')).toBe(0);
    });
});

describe('the last item', () => {
    it('does not start the hammer again', async () => {
        const smith = createSmith(bars(2, 'rs:bronze_bar'));
        void forge(smith.player, product('dagger', 'bronze'), 1);
        await smith.advance(PLAYED + FORGE_FIRST_TICKS + FORGE_CYCLE_TICKS);
        expect(smith.made('rs:bronze_dagger')).toBe(1);
        expect(smith.player.playAnimation).toHaveBeenCalledTimes(1);
        expect(smith.messages()).toEqual(['You hammer the bronze and make a dagger.']);
    });
});
