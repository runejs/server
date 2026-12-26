import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { PLAIN_RINGS } from '@plugins/minigames/duel-arena/arenas';
import type { PlayerChannel, WidgetView } from '../player';
import type { PlayerPlacement } from '../save';
import { Scene } from '../scene';
import type { Lockstep } from '../time';

/** What the scenes of duels share: two clients at the Duel Arena's hospital, and the ways from a challenge to the ring. */
export const RULES_SCREEN = 107;
export const SIDE_PANEL = 109;
export const CONFIRM_SCREEN = 106;
export const VICTORY_SCREEN = 110;
export const SCOREBOARD_SCREEN = 108;
export const AXE = 389;
export const RULES_VARP = 286;
export const INVENTORY_TAB = 3;
export const CLICK_TICKS = 3;
export const COUNTDOWN_TICKS = 6;
export const INVENTORY = 0;
/** Two tiles of the hospital's floor. */
export const AT = { x: 3365, y: 3275 };
export const BESIDE = { x: 3366, y: 3275 };

export const COINS = 995;
export const LOBSTER = 379;
export const PRAYER_POTION = 2434;
export const RUNE_SCIMITAR = 1333;
export const RUNE_HELM = 1163;
export const SHORTBOW = 841;
export const BRONZE_ARROW = 882;
export const DRAGON_DAGGER = 1215;
export const RUNE_KITESHIELD = 1201;
export const RUBBER_CHICKEN = 4566;
export const WATER_RUNE = 555;
export const EARTH_RUNE = 557;
export const NATURE_RUNE = 561;
export const SPELLBOOK = 192;
export const BIND = 420;
export const PRAYER_TAB = 271;
export const THICK_SKIN = 0;
export const DAGGER_TAB = 89;
export const SPECIAL_BUTTON = 10;
export const ONLY_FUN = "This is a 'fun weapon' duel. You can only use flowers or a rubber chicken.";

export const widget = (screen: number, child: number): string => `widget:${(screen << 16) | child}`;
export const FIGHTER: PlayerPlacement['skills'] = { attack: 99, strength: 99, defence: 1, hitpoints: 99, prayer: 43, ranged: 60 };

/** The two clients of the scene that is begun, and what may be done with them. */
export const duellists = () => {
    const d = {} as { scene: Scene; time: Lockstep; first: PlayerChannel; second: PlayerChannel };

    const one = (): Player => d.scene.world.findPlayer(d.scene.username)!;
    const two = (): Player => d.scene.world.findPlayer(d.scene.secondUsername)!;

    const begin = async (seed: number, mine: Partial<PlayerPlacement>, theirs: Partial<PlayerPlacement>): Promise<void> => {
        d.scene = await Scene.create({ seed });
        const settings = { autoRetaliateEnabled: false };
        d.scene.placePlayer({ at: AT, skills: FIGHTER, settings, ...mine });
        d.scene.placeSecondPlayer({ at: BESIDE, skills: FIGHTER, settings, ...theirs });
        const begun = await d.scene.begin();
        d.first = begun.player;
        d.time = begun.time;
        d.second = begun.second!;
        for (const channel of [d.first, d.second]) {
            await channel.openTab(INVENTORY_TAB);
        }
        await d.time.advance(2);
    };

    const held = (player: Player): Record<number, number> => {
        const counted: Record<number, number> = {};
        for (const item of player.inventory.items) {
            if (item) {
                counted[item.itemId] = (counted[item.itemId] ?? 0) + item.amount;
            }
        }
        return counted;
    };
    const chat = async (channel: PlayerChannel): Promise<string[]> => (await channel.look(1)).chat.map(({ text }) => text);
    const screenOf = async (channel: PlayerChannel): Promise<number | null> => (await channel.look(0)).interfaces.screen;
    const click = async (channel: PlayerChannel, screen: number, child: number): Promise<void> => {
        await channel.click(widget(screen, child));
        await d.time.advance(CLICK_TICKS);
    };
    const open = async (channel: PlayerChannel): Promise<WidgetView[]> =>
        Object.values((await channel.interfaces()).widgets)
            .flat()
            .filter((view): view is WidgetView => Boolean(view));
    const textOf = async (channel: PlayerChannel, screen: number, child: number): Promise<string | null> =>
        (await open(channel)).find(({ id }) => id === ((screen << 16) | child))?.text ?? null;
    const texts = async (channel: PlayerChannel, screen: number): Promise<string[]> =>
        (await open(channel)).filter(({ id, text }) => id >> 16 === screen && text).map(({ text }) => text!);

    /** Chooses an option on a slot of the panel beside the rules screen. */
    const pick = async (channel: PlayerChannel, slot: number, option: string): Promise<void> => {
        const panel = (await open(channel)).find(({ id }) => id === ((SIDE_PANEL << 16) | INVENTORY))!;
        await channel.menuPick(panel.x + (slot % 4) * 42 + 16, panel.y + Math.floor(slot / 4) * 36 + 16, option);
        await d.time.advance(CLICK_TICKS);
    };

    const seen = async (channel: PlayerChannel, username: string) =>
        (await channel.look(25)).entities.find(({ type, name }) => type === 'player' && name?.toLowerCase() === username)!;
    const optionsOn = async (channel: PlayerChannel, username: string): Promise<(string | null)[]> =>
        (await channel.menuFor((await seen(channel, username)).ref)).menu.map(({ option }) => option);

    /** The second takes up the first's challenge from the line in the chatbox. */
    const takeUpChallenge = async (): Promise<void> => {
        for (let y = 330; y < 480; y += 6) {
            const { menu } = await d.second.menuAt(100, y);
            if (menu[0]?.option === 'Accept challenge') {
                await d.second.press(100, y);
                await d.time.advance(CLICK_TICKS);
                return;
            }
        }
        throw new Error('No challenge in the chatbox');
    };
    const challenge = async (): Promise<void> => {
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Challenge');
        await d.time.advance(CLICK_TICKS);
        await takeUpChallenge();
        expect([await screenOf(d.first), await screenOf(d.second)]).toEqual([RULES_SCREEN, RULES_SCREEN]);
    };

    /** Both accept both screens, and are in a ring. */
    const agree = async (): Promise<void> => {
        for (const [screen, accept] of [
            [RULES_SCREEN, 103],
            [CONFIRM_SCREEN, 143],
        ]) {
            await click(d.first, screen, accept);
            await click(d.second, screen, accept);
        }
    };

    /** A ring is wider than the view, and its walls hide who stands under them: both go to the middle of theirs, side by side. */
    const bringTogether = async (): Promise<void> => {
        const { x, y, w, h } = PLAIN_RINGS.find(area => areaContains(area, one().position))!;
        const middle = new Position(x + Math.floor(w / 2), y + Math.floor(h / 2), 0);
        one().teleport(middle);
        two().teleport(new Position(middle.x + 1, middle.y, 0));
        await d.time.advance(3);
    };

    /** Fights until one of them is dying and back, or gives up waiting. */
    const fightOut = async (loser: Player): Promise<void> => {
        for (let tick = 0; tick < 60 && !isDying(loser); tick++) {
            await d.time.advance(1);
        }
        expect(isDying(loser)).toBe(true);
        await d.time.advance(8);
    };

    /** Two duellists whose rules are clicked and agreed on, in the ring with the countdown over. */
    const enterWith = async (rules: number[]): Promise<void> => {
        await challenge();
        for (const rule of rules) {
            await click(d.first, RULES_SCREEN, rule);
        }
        await agree();
        await d.time.advance(COUNTDOWN_TICKS);
    };

    return Object.assign(d, {
        one,
        two,
        begin,
        held,
        chat,
        screenOf,
        click,
        open,
        textOf,
        texts,
        pick,
        seen,
        optionsOn,
        takeUpChallenge,
        challenge,
        agree,
        bringTogether,
        fightOut,
        enterWith,
    });
};
