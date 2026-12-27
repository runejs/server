import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { isSpecialArmed } from '@plugins/combat/core/specials';
import { activePrayers } from '@plugins/combat/prayer/prayers';
import { HOSPITAL, OBSTACLE_RINGS, PLAIN_RINGS } from '@plugins/minigames/duel-arena/arenas';
import {
    AT,
    AXE,
    BESIDE,
    BIND,
    BRONZE_ARROW,
    CLICK_TICKS,
    COINS,
    CONFIRM_SCREEN,
    COUNTDOWN_TICKS,
    DAGGER_TAB,
    DRAGON_DAGGER,
    EARTH_RUNE,
    FIGHTER,
    LOBSTER,
    NATURE_RUNE,
    ONLY_FUN,
    PRAYER_POTION,
    PRAYER_TAB,
    RUBBER_CHICKEN,
    RULES_SCREEN,
    RULES_VARP,
    RUNE_HELM,
    RUNE_KITESHIELD,
    RUNE_SCIMITAR,
    SCOREBOARD_SCREEN,
    SHORTBOW,
    SPECIAL_BUTTON,
    SPELLBOOK,
    THICK_SKIN,
    VICTORY_SCREEN,
    WATER_RUNE,
    duellists,
    widget,
} from './util/duellists';
import { listen } from './util/listen';

/**
 * Duels at the Duel Arena between two clients, on the 435's own screens: the challenge from the menu and from the chatbox, the
 * rules and stakes (107), "Are you sure" (106), the countdown, the fight by its rules, and each way it can end. What is staked is
 * counted at every turn. That a server may stop between any two writes is stakes.test.ts's.
 */
describe('duels at the Duel Arena', () => {
    const d = duellists();
    const {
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
        challenge,
        agree,
        bringTogether,
        fightOut,
        enterWith,
    } = d;

    afterEach(async () => {
        await d.scene.destroy();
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
        const options = await optionsOn(d.first, d.scene.secondUsername);
        expect(options.filter(option => ['Challenge', 'Follow', 'Trade with', 'Attack'].includes(option!))).toEqual([
            'Challenge',
            'Follow',
            'Trade with',
        ]);
        expect(winner.interfaceState.screenOverlayWidget).toBe(AXE);

        await challenge();
        expect(await chat(d.first)).toContain('Sending duel offer...');
        const rules = await texts(d.first, RULES_SCREEN);
        expect(rules).toEqual(expect.arrayContaining([loser.displayName]));
        await d.first.screenshot('.harness/duel-rules.png');

        await pick(d.first, 0, 'Stake 10');
        await pick(d.second, 0, 'Stake 5');
        await pick(d.second, 1, 'Stake 1');
        // Any change takes back an accept given before it
        await click(d.second, RULES_SCREEN, 103);
        expect(await textOf(d.first, RULES_SCREEN, 113)).toBe('Other player has accepted.');
        await click(d.first, RULES_SCREEN, 200);
        expect(await textOf(d.first, RULES_SCREEN, 113)).toBeNull();
        await click(d.first, RULES_SCREEN, 131);
        expect((await d.second.varp(RULES_VARP)).value).toBe((1 << 14) | (1 << 9));

        await click(d.first, RULES_SCREEN, 103);
        await click(d.second, RULES_SCREEN, 103);
        expect(await screenOf(d.first)).toBe(CONFIRM_SCREEN);
        const sure = await texts(d.second, CONFIRM_SCREEN);
        expect(sure).toEqual(
            expect.arrayContaining(['Some worn items will be taken off.', 'Existing prayers will be stopped.', 'You can not use prayer.']),
        );
        await d.second.screenshot('.harness/duel-sure.png');
        expect(held(winner)[COINS]).toBe(1000);

        const heard = listen(d.time);
        const jingles = (): number[] =>
            heard
                .splice(0)
                .filter(({ jingle }) => jingle)
                .map(({ id }) => id);
        await d.first.click(widget(CONFIRM_SCREEN, 143));
        await d.second.click(widget(CONFIRM_SCREEN, 143));
        await d.time.advance(2);
        // duel_start
        expect(jingles()).toEqual([97]);
        // In one of the three without obstacles, their stakes laid down and their helmets off
        const ring = PLAIN_RINGS.find(area => areaContains(area, winner.position));
        expect(ring && areaContains(ring, loser.position)).toBe(true);
        expect(held(winner)).toEqual({ [COINS]: 990, [LOBSTER]: 1, [RUNE_HELM]: 1 });
        expect(held(loser)).toEqual({ [COINS]: 495, [LOBSTER]: 1, [RUNE_HELM]: 1 });
        expect(winner.interfaceState.screenOverlayWidget).toBeNull();

        await d.time.advance(COUNTDOWN_TICKS);
        await bringTogether();
        expect(await chat(d.first)).toContain('FIGHT!');
        // The left click on one's opponent
        expect((await optionsOn(d.first, d.scene.secondUsername))[0]).toBe('Fight');
        // To look at: the arrow over the opponent, and FIGHT! over both
        for (const moment of [1, 2, 3, 4]) {
            await d.first.screenshot(`.harness/duel-ring-${moment}.png`);
            await d.time.advance(1);
        }
        setHitpoints(loser, 1);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref);
        await fightOut(loser);

        expect(await chat(d.first)).toContain(`Well done! You have defeated ${loser.displayName}!`);
        expect(await screenOf(d.first)).toBe(VICTORY_SCREEN);
        // duel_win2, and nothing between the two
        expect(jingles()).toEqual([98]);
        await d.first.screenshot('.harness/duel-won.png');
        for (const player of [winner, loser]) {
            expect(areaContains(HOSPITAL, player.position)).toBe(true);
            expect(hitpointsOf(player)).toBe(maxHitpointsOf(player));
        }
        // The winner's own is back at once; the loser's is theirs to claim
        expect(held(winner)).toEqual({ [COINS]: 1000, [LOBSTER]: 1, [RUNE_HELM]: 1 });
        expect(held(loser)).toEqual({ [COINS]: 495, [LOBSTER]: 1, [RUNE_HELM]: 1 });
        await click(d.first, VICTORY_SCREEN, 92);
        expect(held(winner)).toEqual({ [COINS]: 1005, [LOBSTER]: 2, [RUNE_HELM]: 1 });
        // Each has come to a place of their own in the hospital, maybe out of the other's sight
        winner.teleport(new Position(AT.x, AT.y, 0));
        loser.teleport(new Position(BESIDE.x, BESIDE.y, 0));
        await d.time.advance(3);
        const afterwards = await optionsOn(d.first, d.scene.secondUsername);
        expect(afterwards).toContain('Challenge');
        expect(afterwards).not.toContain('Fight');
        expect(winner.interfaceState.screenOverlayWidget).toBe(AXE);
    }, 400_000);

    it('is declined with nothing moved, and given up by the trapdoor', async () => {
        await begin(502, { inventory: [{ itemId: COINS, amount: 100 }] }, { inventory: [LOBSTER] });
        const [winner, loser] = [one(), two()];
        await challenge();
        await pick(d.first, 0, 'Stake All');
        await click(d.second, RULES_SCREEN, 105);
        expect(await screenOf(d.first)).not.toBe(RULES_SCREEN);
        expect(await chat(d.first)).toContain('Other player declined stake and duel options.');
        expect(held(winner)).toEqual({ [COINS]: 100 });

        await challenge();
        await pick(d.first, 0, 'Stake All');
        await pick(d.second, 0, 'Stake 1');
        await click(d.first, RULES_SCREEN, 155);
        await agree();
        const ring = OBSTACLE_RINGS.find(area => areaContains(area, loser.position))!;
        expect(ring).toBeDefined();
        await d.time.advance(COUNTDOWN_TICKS);

        const trapdoor = { x: ring.x, y: ring.y + 7 };
        await d.second.walkTo(trapdoor.x + 1, trapdoor.y);
        await d.time.advance(30);
        await d.second.click(`object:3203@${trapdoor.x},${trapdoor.y}`, 'Forfeit');
        await d.time.advance(CLICK_TICKS);
        const yes = (await open(d.second)).find(({ text }) => text === 'Yes')!;
        await d.second.click(`widget:${yes.id}`);
        await d.time.advance(CLICK_TICKS);

        expect(await chat(d.first)).toContain(`Well done! ${loser.displayName} resigned!`);
        expect(await textOf(d.first, VICTORY_SCREEN, 91)).toBe('You are victorious! Your opponent resigned!');
        expect(areaContains(HOSPITAL, loser.position)).toBe(true);
        expect(held(winner)).toEqual({ [COINS]: 100 });
        // Walking off closes the screen, and that gives the spoils as well
        const { x, y, level } = winner.position;
        // They are put down anywhere in the hospital: to whichever side no bed stands
        const beside = [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
        ].map(([dx, dy]) => new Position(x + dx, y + dy, level));
        const free = beside.find(tile => winner.pathfinding.canStep(winner.position, tile))!;
        await d.first.walkTo(free.x, free.y);
        await d.time.advance(4);
        expect(winner.position.equals(free)).toBe(true);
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
            await click(d.first, RULES_SCREEN, rule);
        }
        // And melee, which would leave nothing to fight with
        await click(d.first, RULES_SCREEN, 149);
        expect((await d.first.varp(RULES_VARP)).value & (1 << 5)).toBe(0);
        await click(d.first, RULES_SCREEN, 103);
        await click(d.second, RULES_SCREEN, 103);
        await d.first.click(widget(CONFIRM_SCREEN, 143));
        await d.second.click(widget(CONFIRM_SCREEN, 143));
        await d.time.advance(2);

        // Side by side
        expect(Math.abs(player.position.x - other.position.x) + Math.abs(player.position.y - other.position.y)).toBe(1);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await d.time.advance(2);
        expect(await chat(d.first)).toContain('The duel has not started yet!');
        await d.time.advance(COUNTDOWN_TICKS);

        setHitpoints(player, 50);
        await d.first.click('item:0', 'Eat');
        await d.first.click('item:1', 'Drink');
        await d.time.advance(2);
        expect(hitpointsOf(player)).toBe(50);
        await d.first.click('item:0', 'Drop');
        await d.time.advance(2);
        expect(held(player)).toEqual({ [LOBSTER]: 1, [PRAYER_POTION]: 1, [SHORTBOW]: 1, [BRONZE_ARROW]: 50 });

        const stood = player.position.copy();
        await d.first.walkTo(stood.x + 3, stood.y);
        await d.time.advance(4);
        expect(player.position.equals(stood)).toBe(true);

        await d.first.click('item:2', 'Wield');
        await d.first.click('item:3', 'Wield');
        await d.time.advance(2);
        const whole = hitpointsOf(other);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await d.time.advance(6);
        expect(hitpointsOf(other)).toBe(whole);
        const said = await chat(d.first);
        for (const line of [
            'Use of food has been turned off for this duel.',
            'Use of potions has been turned off for this duel.',
            'Ranging has been turned off for this duel.',
            'You cannot drop items here.',
        ]) {
            expect(said).toContain(line);
        }
        expect(player.lock.logoutRefusal()).toBe("You can't log out during a duel.");
    }, 400_000);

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
        expect((await d.first.varp(RULES_VARP)).value).toBe((1 << 1) | (1 << 9) | (1 << 13) | (1 << 19));

        const before = held(player);
        await d.first.click('item:0', 'Wear');
        await d.time.advance(2);
        await d.first.openTab(5);
        await d.time.advance(1);
        await d.first.click(widget(PRAYER_TAB, THICK_SKIN));
        await d.time.advance(2);
        await d.first.openTab(0);
        await d.time.advance(1);
        await d.first.click(widget(DAGGER_TAB, SPECIAL_BUTTON));
        await d.time.advance(2);
        await d.first.openTab(6);
        await d.time.advance(1);
        await d.first.click(widget(SPELLBOOK, BIND));
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Cast');
        await d.time.advance(4);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Trade with');
        await d.time.advance(2);

        const said = await chat(d.first);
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
        await d.second.click((await seen(d.second, d.scene.username)).ref, 'Fight');
        await d.time.advance(3);
        expect(await chat(d.second)).toContain(ONLY_FUN);
        expect(combatStateOf(other).target).toBeNull();

        await d.first.click('item:0', 'Wield');
        await d.time.advance(2);
        expect(await chat(d.first)).toContain(ONLY_FUN);
        expect(player.getEquippedItem('main_hand')?.itemId).toBe(RUBBER_CHICKEN);
        await d.first.openTab(6);
        await d.time.advance(1);
        await d.first.click(widget(SPELLBOOK, BIND));
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Cast');
        await d.time.advance(3);
        expect(await chat(d.first)).toContain('Magic has been turned off for this duel.');
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await d.time.advance(3);
        expect(combatStateOf(player).target).toBe(other);
    }, 400_000);

    it('leaves no arrow on the ground, and gives the archer back those that did not break', async () => {
        await begin(510, { equipment: { main_hand: SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: 50 } } }, {});
        const [archer, target] = [one(), two()];
        await enterWith([]);
        await bringTogether();
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await d.time.advance(40);
        expect((await d.first.look(20)).groundItems).toEqual([]);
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
        await pick(d.first, 0, 'Stake All');
        await pick(d.second, 0, 'Stake All');
        await agree();
        await d.time.advance(COUNTDOWN_TICKS);
        expect([held(stays), held(goes)]).toEqual([{}, {}]);

        d.scene.loseSecondClient(d.time, 'killed');
        for (let wait = 0; wait < 500 && !goes.linkDead; wait++) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        await d.time.advance(50);
        expect(two()).toBe(goes);
        await d.time.advance(60);
        expect(await chat(d.first)).toContain('Your opponent timed out, there was no winner!');
        expect(held(stays)).toEqual({ [COINS]: 100 });
        expect(areaContains(HOSPITAL, stays.position)).toBe(true);

        d.second = await d.scene.openSecondClient(d.time);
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
        await pick(d.first, 0, 'Stake 10');
        await pick(d.second, 0, 'Stake 5');
        await agree();
        await d.time.advance(COUNTDOWN_TICKS);
        dealDamage(mine, { damage: 99, source: theirs });
        dealDamage(theirs, { damage: 99, source: mine });
        await d.time.advance(2);
        expect([isDying(mine), isDying(theirs)]).toEqual([true, true]);
        await d.time.advance(10);

        const screens = [await screenOf(d.first), await screenOf(d.second)];
        expect(screens.filter(screen => screen === VICTORY_SCREEN)).toHaveLength(1);
        const firstWon = screens[0] === VICTORY_SCREEN;
        await click(firstWon ? d.first : d.second, VICTORY_SCREEN, 92);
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
        await pick(d.first, 0, 'Stake All');
        await pick(d.second, 0, 'Stake 1');
        await click(d.first, RULES_SCREEN, 103);
        await click(d.second, RULES_SCREEN, 103);
        await click(d.second, CONFIRM_SCREEN, 143);
        goes.logout();
        await d.time.advance(3);
        expect(await screenOf(d.first)).not.toBe(CONFIRM_SCREEN);
        expect(await chat(d.first)).toContain('Other player declined stake and duel options.');
        expect(held(stays)).toEqual({ [COINS]: 100 });
        expect(held(goes)).toEqual({ [LOBSTER]: 1 });
        expect(goes.savedMetadata.heldItems ?? {}).toEqual({});
    }, 400_000);

    it('shows the duels on the scoreboard, and takes no challenge outside', async () => {
        await begin(505, { equipment: { main_hand: RUNE_SCIMITAR } }, {});
        const [winner, loser] = [one(), two()];
        await challenge();
        await agree();
        await d.time.advance(COUNTDOWN_TICKS);
        await bringTogether();
        setHitpoints(loser, 1);
        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref);
        await fightOut(loser);
        await click(d.first, VICTORY_SCREEN, 92);

        const { showBoard } = await import('@plugins/minigames/duel-arena/scoreboard');
        showBoard(winner);
        await d.time.advance(2);
        expect(await screenOf(d.first)).toBe(SCOREBOARD_SCREEN);
        const level = winner.skills.getCombatLevel();
        expect((await texts(d.first, SCOREBOARD_SCREEN)).filter(line => line.includes(' beat '))).toEqual([
            `${winner.displayName} (${level}) beat ${loser.displayName} (${level})`,
        ]);
        await d.first.screenshot('.harness/duel-board.png');
    }, 400_000);
});
