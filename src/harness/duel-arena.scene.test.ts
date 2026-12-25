import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { isSpecialArmed } from '@plugins/combat/core/specials';
import { activePrayers } from '@plugins/combat/prayer/prayers';
import { HOSPITAL, OBSTACLE_RINGS, PLAIN_RINGS } from '@plugins/minigames/duel-arena/arenas';
import type { PlayerChannel, WidgetView } from './player';
import type { PlayerPlacement } from './save';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Duels at the Duel Arena between two clients, on the 435's own screens: the challenge from the menu and from the chatbox, the
 * rules and stakes (107), "Are you sure" (106), the countdown, the fight by its rules, and each way it can end. What is staked is
 * counted at every turn. That a server may stop between any two writes is stakes.test.ts's.
 */
const RULES_SCREEN = 107;
const SIDE_PANEL = 109;
const CONFIRM_SCREEN = 106;
const VICTORY_SCREEN = 110;
const SCOREBOARD_SCREEN = 108;
const AXE = 105;
const RULES_VARP = 286;
const INVENTORY_TAB = 3;
const CLICK_TICKS = 3;
const COUNTDOWN_TICKS = 6;
const INVENTORY = 0;
/** Two tiles of the hospital's floor. */
const AT = { x: 3365, y: 3275 };
const BESIDE = { x: 3366, y: 3275 };

const COINS = 995;
const LOBSTER = 379;
const PRAYER_POTION = 2434;
const RUNE_SCIMITAR = 1333;
const RUNE_HELM = 1163;
const SHORTBOW = 841;
const BRONZE_ARROW = 882;
const DRAGON_DAGGER = 1215;
const RUNE_KITESHIELD = 1201;
const RUBBER_CHICKEN = 4566;
const WATER_RUNE = 555;
const EARTH_RUNE = 557;
const NATURE_RUNE = 561;
const SPELLBOOK = 192;
const BIND = 420;
const PRAYER_TAB = 271;
const THICK_SKIN = 0;
const DAGGER_TAB = 89;
const SPECIAL_BUTTON = 10;
const ONLY_FUN = "This is a 'fun weapon' duel. You can only use flowers or a rubber chicken.";

const widget = (screen: number, child: number): string => `widget:${(screen << 16) | child}`;
const FIGHTER: PlayerPlacement['skills'] = { attack: 99, strength: 99, defence: 1, hitpoints: 99, prayer: 43, ranged: 60 };

describe('duels at the Duel Arena', () => {
    let scene: Scene;
    let time: Lockstep;
    let first: PlayerChannel;
    let second: PlayerChannel;

    const one = (): Player => scene.world.findPlayer(scene.username)!;
    const two = (): Player => scene.world.findPlayer(scene.secondUsername)!;

    const begin = async (seed: number, mine: Partial<PlayerPlacement>, theirs: Partial<PlayerPlacement>): Promise<void> => {
        scene = await Scene.create({ seed });
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: AT, skills: FIGHTER, settings, ...mine });
        scene.placeSecondPlayer({ at: BESIDE, skills: FIGHTER, settings, ...theirs });
        const begun = await scene.begin();
        ({ player: first, time } = begun);
        second = begun.second!;
        for (const channel of [first, second]) {
            await channel.openTab(INVENTORY_TAB);
        }
        await time.advance(2);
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
        await time.advance(CLICK_TICKS);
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
        await time.advance(CLICK_TICKS);
    };

    const seen = async (channel: PlayerChannel, username: string) =>
        (await channel.look(25)).entities.find(({ type, name }) => type === 'player' && name?.toLowerCase() === username)!;
    const optionsOn = async (channel: PlayerChannel, username: string): Promise<(string | null)[]> =>
        (await channel.menuFor((await seen(channel, username)).ref)).menu.map(({ option }) => option);

    const challenge = async (): Promise<void> => {
        await first.click((await seen(first, scene.secondUsername)).ref, 'Challenge');
        await time.advance(CLICK_TICKS);
        for (let y = 330; y < 480; y += 6) {
            const { menu } = await second.menuAt(100, y);
            if (menu[0]?.option === 'Accept challenge') {
                await second.press(100, y);
                await time.advance(CLICK_TICKS);
                expect([await screenOf(first), await screenOf(second)]).toEqual([RULES_SCREEN, RULES_SCREEN]);
                return;
            }
        }
        throw new Error('No challenge in the chatbox');
    };

    /** Both accept both screens, and are in a ring. */
    const agree = async (): Promise<void> => {
        for (const [screen, accept] of [
            [RULES_SCREEN, 103],
            [CONFIRM_SCREEN, 143],
        ]) {
            await click(first, screen, accept);
            await click(second, screen, accept);
        }
    };

    /** A ring is wider than the view, and its walls hide who stands under them: both go to the middle of theirs, side by side. */
    const bringTogether = async (): Promise<void> => {
        const { x, y, w, h } = PLAIN_RINGS.find(area => areaContains(area, one().position))!;
        const middle = new Position(x + Math.floor(w / 2), y + Math.floor(h / 2), 0);
        one().teleport(middle);
        two().teleport(new Position(middle.x + 1, middle.y, 0));
        await time.advance(3);
    };

    /** Fights until one of them is dying and back, or gives up waiting. */
    const fightOut = async (loser: Player): Promise<void> => {
        for (let tick = 0; tick < 60 && !isDying(loser); tick++) {
            await time.advance(1);
        }
        expect(isDying(loser)).toBe(true);
        await time.advance(8);
    };

    afterEach(async () => {
        await scene.destroy();
    });

    it('goes from the challenge to the spoils, and costs the loser the stake alone', async () => {
        await begin(
            501,
            { inventory: [{ itemId: COINS, amount: 1000 }, LOBSTER], equipment: { main_hand: RUNE_SCIMITAR, head: RUNE_HELM } },
            { inventory: [{ itemId: COINS, amount: 500 }, LOBSTER, LOBSTER], equipment: { head: RUNE_HELM } },
        );
        const [winner, loser] = [one(), two()];
        setHitpoints(winner, 60);

        // Jagex's own picture of the menu has them in this order, and the axe shows in the corner
        const options = await optionsOn(first, scene.secondUsername);
        expect(options.filter(option => ['Challenge', 'Follow', 'Trade with', 'Attack'].includes(option!))).toEqual([
            'Challenge',
            'Follow',
            'Trade with',
        ]);
        expect(winner.interfaceState.screenOverlayWidget).toBe(AXE);

        await challenge();
        expect(await chat(first)).toContain('Sending duel offer...');
        const rules = await texts(first, RULES_SCREEN);
        expect(rules).toEqual(expect.arrayContaining([loser.displayName]));
        await first.screenshot('.harness/duel-rules.png');

        await pick(first, 0, 'Stake 10');
        await pick(second, 0, 'Stake 5');
        await pick(second, 1, 'Stake 1');
        // Any change takes back an accept given before it
        await click(second, RULES_SCREEN, 103);
        expect(await textOf(first, RULES_SCREEN, 113)).toBe('Other player has accepted.');
        await click(first, RULES_SCREEN, 200);
        expect(await textOf(first, RULES_SCREEN, 113)).toBeNull();
        await click(first, RULES_SCREEN, 131);
        expect((await second.varp(RULES_VARP)).value).toBe((1 << 14) | (1 << 9));

        await click(first, RULES_SCREEN, 103);
        await click(second, RULES_SCREEN, 103);
        expect(await screenOf(first)).toBe(CONFIRM_SCREEN);
        const sure = await texts(second, CONFIRM_SCREEN);
        expect(sure).toEqual(
            expect.arrayContaining(['Some worn items will be taken off.', 'Existing prayers will be stopped.', 'You can not use prayer.']),
        );
        await second.screenshot('.harness/duel-sure.png');
        expect(held(winner)[COINS]).toBe(1000);

        await first.click(widget(CONFIRM_SCREEN, 143));
        await second.click(widget(CONFIRM_SCREEN, 143));
        await time.advance(2);
        // In one of the three without obstacles, their stakes laid down and their helmets off
        const ring = PLAIN_RINGS.find(area => areaContains(area, winner.position));
        expect(ring && areaContains(ring, loser.position)).toBe(true);
        expect(held(winner)).toEqual({ [COINS]: 990, [LOBSTER]: 1, [RUNE_HELM]: 1 });
        expect(held(loser)).toEqual({ [COINS]: 495, [LOBSTER]: 1, [RUNE_HELM]: 1 });
        expect(winner.interfaceState.screenOverlayWidget).toBeNull();

        await time.advance(COUNTDOWN_TICKS);
        await bringTogether();
        expect(await chat(first)).toContain('FIGHT!');
        // The left click on one's opponent
        expect((await optionsOn(first, scene.secondUsername))[0]).toBe('Fight');
        // To look at: the arrow over the opponent, and FIGHT! over both
        for (const moment of [1, 2, 3, 4]) {
            await first.screenshot(`.harness/duel-ring-${moment}.png`);
            await time.advance(1);
        }
        setHitpoints(loser, 1);
        await first.click((await seen(first, scene.secondUsername)).ref);
        await fightOut(loser);

        expect(await chat(first)).toContain(`Well done! You have defeated ${loser.displayName}!`);
        expect(await screenOf(first)).toBe(VICTORY_SCREEN);
        await first.screenshot('.harness/duel-won.png');
        for (const player of [winner, loser]) {
            expect(areaContains(HOSPITAL, player.position)).toBe(true);
            expect(hitpointsOf(player)).toBe(maxHitpointsOf(player));
        }
        // The winner's own is back at once; the loser's is theirs to claim
        expect(held(winner)).toEqual({ [COINS]: 1000, [LOBSTER]: 1, [RUNE_HELM]: 1 });
        expect(held(loser)).toEqual({ [COINS]: 495, [LOBSTER]: 1, [RUNE_HELM]: 1 });
        await click(first, VICTORY_SCREEN, 92);
        expect(held(winner)).toEqual({ [COINS]: 1005, [LOBSTER]: 2, [RUNE_HELM]: 1 });
        // Each has come to a place of their own in the hospital, maybe out of the other's sight
        winner.teleport(new Position(AT.x, AT.y, 0));
        loser.teleport(new Position(BESIDE.x, BESIDE.y, 0));
        await time.advance(3);
        const afterwards = await optionsOn(first, scene.secondUsername);
        expect(afterwards).toContain('Challenge');
        expect(afterwards).not.toContain('Fight');
        expect(winner.interfaceState.screenOverlayWidget).toBe(AXE);
    }, 400_000);

    it('is declined with nothing moved, and given up by the trapdoor', async () => {
        await begin(502, { inventory: [{ itemId: COINS, amount: 100 }] }, { inventory: [LOBSTER] });
        const [winner, loser] = [one(), two()];
        await challenge();
        await pick(first, 0, 'Stake All');
        await click(second, RULES_SCREEN, 105);
        expect(await screenOf(first)).not.toBe(RULES_SCREEN);
        expect(await chat(first)).toContain('Other player declined stake and duel options.');
        expect(held(winner)).toEqual({ [COINS]: 100 });

        await challenge();
        await pick(first, 0, 'Stake All');
        await pick(second, 0, 'Stake 1');
        await click(first, RULES_SCREEN, 155);
        await agree();
        const ring = OBSTACLE_RINGS.find(area => areaContains(area, loser.position))!;
        expect(ring).toBeDefined();
        await time.advance(COUNTDOWN_TICKS);

        const trapdoor = { x: ring.x, y: ring.y + 7 };
        await second.walkTo(trapdoor.x + 1, trapdoor.y);
        await time.advance(30);
        await second.click(`object:3203@${trapdoor.x},${trapdoor.y}`, 'Forfeit');
        await time.advance(CLICK_TICKS);
        const yes = (await open(second)).find(({ text }) => text === 'Yes')!;
        await second.click(`widget:${yes.id}`);
        await time.advance(CLICK_TICKS);

        expect(await chat(first)).toContain(`Well done! ${loser.displayName} resigned!`);
        expect(await textOf(first, VICTORY_SCREEN, 91)).toBe('You are victorious! Your opponent resigned!');
        expect(areaContains(HOSPITAL, loser.position)).toBe(true);
        expect(held(winner)).toEqual({ [COINS]: 100 });
        // Walking off closes the screen, and that gives the spoils as well
        await first.walkTo(winner.position.x + 1, winner.position.y);
        await time.advance(4);
        expect(held(winner)).toEqual({ [COINS]: 100, [LOBSTER]: 1 });
        expect(held(loser)).toEqual({});
    }, 400_000);

    it('holds both to its rules', async () => {
        const inventory = [LOBSTER, PRAYER_POTION, SHORTBOW, { itemId: BRONZE_ARROW, amount: 50 }];
        await begin(503, { inventory, equipment: { main_hand: DRAGON_DAGGER } }, { inventory });
        const [player, other] = [one(), two()];
        await challenge();
        // No movement, no ranged, no magic, no drinks, no food, no special attacks
        for (const rule of [145, 148, 150, 151, 152, 158]) {
            await click(first, RULES_SCREEN, rule);
        }
        // And melee, which would leave nothing to fight with
        await click(first, RULES_SCREEN, 149);
        expect((await first.varp(RULES_VARP)).value & (1 << 5)).toBe(0);
        await click(first, RULES_SCREEN, 103);
        await click(second, RULES_SCREEN, 103);
        await first.click(widget(CONFIRM_SCREEN, 143));
        await second.click(widget(CONFIRM_SCREEN, 143));
        await time.advance(2);

        // Side by side
        expect(Math.abs(player.position.x - other.position.x) + Math.abs(player.position.y - other.position.y)).toBe(1);
        await first.click((await seen(first, scene.secondUsername)).ref, 'Fight');
        await time.advance(2);
        expect(await chat(first)).toContain('The duel has not started yet!');
        await time.advance(COUNTDOWN_TICKS);

        setHitpoints(player, 50);
        await first.click('item:0', 'Eat');
        await first.click('item:1', 'Drink');
        await time.advance(2);
        expect(hitpointsOf(player)).toBe(50);
        await first.click('item:0', 'Drop');
        await time.advance(2);
        expect(held(player)).toEqual({ [LOBSTER]: 1, [PRAYER_POTION]: 1, [SHORTBOW]: 1, [BRONZE_ARROW]: 50 });

        const stood = player.position.copy();
        await first.walkTo(stood.x + 3, stood.y);
        await time.advance(4);
        expect(player.position.equals(stood)).toBe(true);

        await first.click('item:2', 'Wield');
        await first.click('item:3', 'Wield');
        await time.advance(2);
        const whole = hitpointsOf(other);
        await first.click((await seen(first, scene.secondUsername)).ref, 'Fight');
        await time.advance(6);
        expect(hitpointsOf(other)).toBe(whole);
        const said = await chat(first);
        for (const line of [
            'Use of food has been turned off for this duel.',
            'Use of drinks has been turned off for this duel.',
            'Ranging has been turned off for this duel.',
            'You cannot drop items here.',
        ]) {
            expect(said).toContain(line);
        }
        expect(player.lock.logoutRefusal()).toBe("You can't log out during a duel.");
    }, 400_000);

    /** Two duellists whose rules are clicked and agreed on, in the ring with the countdown over. */
    const enterWith = async (rules: number[]): Promise<void> => {
        await challenge();
        for (const rule of rules) {
            await click(first, RULES_SCREEN, rule);
        }
        await agree();
        await time.advance(COUNTDOWN_TICKS);
    };

    it('holds both to the rest of its rules: no prayer, no special attack, no hold spell, nothing in the left hand; and there is no trade', async () => {
        const runes = [WATER_RUNE, EARTH_RUNE, NATURE_RUNE].map(itemId => ({ itemId, amount: 40 }));
        await begin(
            508,
            { skills: { ...FIGHTER, magic: 25 }, inventory: [RUNE_KITESHIELD, ...runes], equipment: { main_hand: DRAGON_DAGGER } },
            {},
        );
        const [player, other] = [one(), two()];
        // No movement, no prayer, no special attacks, and the place of the shield
        await enterWith([145, 153, 158, 206]);
        expect((await first.varp(RULES_VARP)).value).toBe((1 << 1) | (1 << 9) | (1 << 13) | (1 << 19));

        const before = held(player);
        await first.click('item:0', 'Wield');
        await time.advance(2);
        await first.openTab(5);
        await time.advance(1);
        await first.click(widget(PRAYER_TAB, THICK_SKIN));
        await time.advance(2);
        await first.openTab(0);
        await time.advance(1);
        await first.click(widget(DAGGER_TAB, SPECIAL_BUTTON));
        await time.advance(2);
        await first.openTab(6);
        await time.advance(1);
        await first.click(widget(SPELLBOOK, BIND));
        await first.click((await seen(first, scene.secondUsername)).ref, 'Cast');
        await time.advance(4);
        await first.click((await seen(first, scene.secondUsername)).ref, 'Trade with');
        await time.advance(2);

        const said = await chat(first);
        for (const line of [
            "You can't equip that during this duel.",
            'Use of prayer has been turned off for this duel.',
            'Use of special attacks has been turned off for this duel.',
            'You can not use a hold spell in a no movement duel.',
            "You can't trade in a duel arena.",
        ]) {
            expect(said).toContain(line);
        }
        expect(held(player)).toEqual(before);
        expect(activePrayers(player)).toEqual([]);
        expect(isSpecialArmed(player)).toBe(false);
        expect(player.getEquippedItem('off_hand')).toBeNull();
        expect(hitpointsOf(other)).toBe(maxHitpointsOf(other));
    }, 400_000);

    it('lets one fight with a rubber chicken where only fun weapons are allowed, and with nothing else', async () => {
        const runes = [WATER_RUNE, EARTH_RUNE, NATURE_RUNE].map(itemId => ({ itemId, amount: 40 }));
        await begin(
            509,
            { skills: { ...FIGHTER, magic: 25 }, inventory: [RUNE_SCIMITAR, ...runes], equipment: { main_hand: RUBBER_CHICKEN } },
            { equipment: { main_hand: RUNE_SCIMITAR } },
        );
        const [player, other] = [one(), two()];
        // Fun weapons, and no magic
        await enterWith([157, 150]);
        await bringTogether();
        await second.click((await seen(second, scene.username)).ref, 'Fight');
        await time.advance(3);
        expect(await chat(second)).toContain(ONLY_FUN);
        expect(combatStateOf(other).target).toBeNull();

        await first.click('item:0', 'Wield');
        await time.advance(2);
        expect(await chat(first)).toContain(ONLY_FUN);
        expect(player.getEquippedItem('main_hand')?.itemId).toBe(RUBBER_CHICKEN);
        await first.openTab(6);
        await time.advance(1);
        await first.click(widget(SPELLBOOK, BIND));
        await first.click((await seen(first, scene.secondUsername)).ref, 'Cast');
        await time.advance(3);
        expect(await chat(first)).toContain('Magic has been turned off for this duel.');
        await first.click((await seen(first, scene.secondUsername)).ref, 'Fight');
        await time.advance(3);
        expect(combatStateOf(player).target).toBe(other);
    }, 400_000);

    it('leaves no arrow on the ground, and gives the archer back those that did not break', async () => {
        await begin(510, { equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 50 } } }, {});
        const [archer, target] = [one(), two()];
        await enterWith([]);
        await bringTogether();
        await first.click((await seen(first, scene.secondUsername)).ref, 'Fight');
        await time.advance(40);
        expect((await first.look(20)).groundItems).toEqual([]);
        expect(held(archer)).toEqual({});
        setHitpoints(target, 1);
        await fightOut(target);
        const shot = 50 - archer.getEquippedItem('quiver')!.amount;
        const back = held(archer)[BRONZE_ARROW];
        expect(shot).toBeGreaterThan(5);
        expect(back).toBeGreaterThan(shot / 2);
        expect(back).toBeLessThan(shot);
    }, 400_000);

    it('has no winner when one is gone for good, and each has their own back', async () => {
        await begin(504, { inventory: [{ itemId: COINS, amount: 100 }] }, { inventory: [LOBSTER, LOBSTER] });
        const [stays, goes] = [one(), two()];
        await challenge();
        await pick(first, 0, 'Stake All');
        await pick(second, 0, 'Stake All');
        await agree();
        await time.advance(COUNTDOWN_TICKS);
        expect([held(stays), held(goes)]).toEqual([{}, {}]);

        scene.loseSecondClient(time, 'killed');
        for (let wait = 0; wait < 500 && !goes.linkDead; wait++) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        await time.advance(50);
        expect(two()).toBe(goes);
        await time.advance(60);
        expect(await chat(first)).toContain('Your opponent timed out, there was no winner!');
        expect(held(stays)).toEqual({ [COINS]: 100 });
        expect(areaContains(HOSPITAL, stays.position)).toBe(true);

        second = await scene.openSecondClient(time);
        expect(held(two())).toEqual({ [LOBSTER]: 2 });
        expect(areaContains(HOSPITAL, two().position)).toBe(true);
    }, 400_000);

    it('is lost by one alone when both fall in the same tick, and nobody loses more than the stake', async () => {
        await begin(
            506,
            { inventory: [{ itemId: COINS, amount: 100 }, LOBSTER] },
            { inventory: [{ itemId: COINS, amount: 100 }, LOBSTER] },
        );
        const [mine, theirs] = [one(), two()];
        await challenge();
        await pick(first, 0, 'Stake 10');
        await pick(second, 0, 'Stake 5');
        await agree();
        await time.advance(COUNTDOWN_TICKS);
        dealDamage(mine, { damage: 99, source: theirs });
        dealDamage(theirs, { damage: 99, source: mine });
        await time.advance(2);
        expect([isDying(mine), isDying(theirs)]).toEqual([true, true]);
        await time.advance(10);

        const screens = [await screenOf(first), await screenOf(second)];
        expect(screens.filter(screen => screen === VICTORY_SCREEN)).toHaveLength(1);
        const firstWon = screens[0] === VICTORY_SCREEN;
        await click(firstWon ? first : second, VICTORY_SCREEN, 92);
        expect(held(mine)).toEqual({ [COINS]: firstWon ? 105 : 90, [LOBSTER]: 1 });
        expect(held(theirs)).toEqual({ [COINS]: firstWon ? 95 : 110, [LOBSTER]: 1 });
        for (const player of [mine, theirs]) {
            expect(areaContains(HOSPITAL, player.position)).toBe(true);
            expect(hitpointsOf(player)).toBe(maxHitpointsOf(player));
        }
    }, 400_000);

    it('ends with nothing moved when one logs out before it has begun', async () => {
        await begin(507, { inventory: [{ itemId: COINS, amount: 100 }] }, { inventory: [LOBSTER] });
        const [stays, goes] = [one(), two()];
        await challenge();
        await pick(first, 0, 'Stake All');
        await pick(second, 0, 'Stake 1');
        await click(first, RULES_SCREEN, 103);
        await click(second, RULES_SCREEN, 103);
        await click(second, CONFIRM_SCREEN, 143);
        goes.logout();
        await time.advance(3);
        expect(await screenOf(first)).not.toBe(CONFIRM_SCREEN);
        expect(await chat(first)).toContain('Other player declined stake and duel options.');
        expect(held(stays)).toEqual({ [COINS]: 100 });
        expect(held(goes)).toEqual({ [LOBSTER]: 1 });
        expect(goes.savedMetadata.heldItems ?? {}).toEqual({});
    }, 400_000);

    it('shows the duels on the scoreboard, and takes no challenge outside', async () => {
        await begin(505, { equipment: { main_hand: RUNE_SCIMITAR } }, {});
        const [winner, loser] = [one(), two()];
        await challenge();
        await agree();
        await time.advance(COUNTDOWN_TICKS);
        await bringTogether();
        setHitpoints(loser, 1);
        await first.click((await seen(first, scene.secondUsername)).ref);
        await fightOut(loser);
        await click(first, VICTORY_SCREEN, 92);

        const { showBoard } = await import('@plugins/minigames/duel-arena/scoreboard');
        showBoard(winner);
        await time.advance(2);
        expect(await screenOf(first)).toBe(SCOREBOARD_SCREEN);
        const level = winner.skills.getCombatLevel();
        expect((await texts(first, SCOREBOARD_SCREEN)).filter(line => line.includes(' beat '))).toEqual([
            `${winner.displayName} (${level}) beat ${loser.displayName} (${level})`,
        ]);
        await first.screenshot('.harness/duel-board.png');
    }, 400_000);
});
