import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { combatStateOf, hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { HOSPITAL } from '@plugins/minigames/duel-arena/arenas';
import {
    COINS,
    CONFIRM_SCREEN,
    COUNTDOWN_TICKS,
    FIGHTER,
    LOBSTER,
    RULES_SCREEN,
    RUNE_HELM,
    RUNE_SCIMITAR,
    SPELLBOOK,
    VICTORY_SCREEN,
    duellists,
    widget,
} from './util/duellists';

/**
 * Duels that nearly go wrong: an inventory too full for what the duel would bring into it, a spell to get away by, no way left to
 * strike; and a connection lost in the seven ticks between the last blow and the loser's return, the loser's or the winner's.
 * The duel itself is duel-arena.scene.test's.
 */
const VARROCK_TELEPORT = 12;
const LAW_RUNE = 563;
const AIR_RUNE = 556;
const FIRE_RUNE = 554;
const NO_MELEE = 149;
const HEAD = 200;

describe('duels that nearly go wrong', () => {
    const d = duellists();
    const { one, two, begin, held, chat, screenOf, click, pick, challenge, agree, enterWith, bringTogether, seen } = d;

    const lobsters = (count: number): number[] => Array<number>(count).fill(LOBSTER);

    /** Strikes the other down, and returns in the tick in which they begin to die. */
    const strikeDown = async (winner: Player, loser: Player): Promise<void> => {
        await bringTogether();
        const [striker, name] = winner === one() ? [d.first, d.scene.secondUsername] : [d.second, d.scene.username];
        setHitpoints(loser, 1);
        await striker.click((await seen(striker, name)).ref, 'Fight');
        for (let tick = 0; tick < 60 && !isDying(loser); tick++) {
            await d.time.advance(1);
        }
        expect(isDying(loser)).toBe(true);
    };

    /** The second player's client is gone, and the server has heard of it. */
    const loseSecond = async (player: Player): Promise<void> => {
        d.scene.loseSecondClient(d.time, 'killed');
        for (let wait = 0; wait < 500 && !player.linkDead; wait++) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        expect(player.linkDead).toBe(true);
    };

    afterEach(async () => {
        await d.scene.destroy();
    });

    it('is not agreed on without room for what is taken off, nor for the stake; and then it is', async () => {
        await begin(
            521,
            { inventory: lobsters(28), equipment: { head: RUNE_HELM } },
            { inventory: [LOBSTER, { itemId: COINS, amount: 50 }] },
        );
        const [full, other] = [one(), two()];
        await challenge();
        const bothAccept = async (): Promise<void> => {
            await click(d.first, RULES_SCREEN, 103);
            await click(d.second, RULES_SCREEN, 103);
        };

        await click(d.first, RULES_SCREEN, HEAD);
        await bothAccept();
        expect(await chat(d.first)).toContain('You do not have enough space for the items removed.');
        expect(await chat(d.second)).toContain('Other player does not have enough space for the items removed.');
        expect([await screenOf(d.first), await screenOf(d.second)]).toEqual([RULES_SCREEN, RULES_SCREEN]);

        await click(d.first, RULES_SCREEN, HEAD);
        await pick(d.second, 0, 'Stake 1');
        await bothAccept();
        expect(await chat(d.first)).toContain('You do not have enough space for the stake.');
        expect(await chat(d.second)).toContain('Other player does not have enough space for the stake.');
        expect(await screenOf(d.first)).toBe(RULES_SCREEN);
        expect(held(full)).toEqual({ [LOBSTER]: 28 });
        expect(held(other)).toEqual({ [LOBSTER]: 1, [COINS]: 50 });
        expect(full.getEquippedItem('head')?.itemId).toBe(RUNE_HELM);

        // One's own stake makes no room: it may come back
        await pick(d.first, 0, 'Stake 5');
        await bothAccept();
        expect(await screenOf(d.first)).toBe(RULES_SCREEN);
        full.inventory.remove(27);
        await click(d.first, RULES_SCREEN, HEAD);
        await click(d.first, RULES_SCREEN, HEAD);
        await bothAccept();
        expect(await screenOf(d.first)).toBe(CONFIRM_SCREEN);
    }, 400_000);

    it('is not got away from by a spell, and not fought by melee where that is off', async () => {
        const runes = [LAW_RUNE, AIR_RUNE, FIRE_RUNE].map(itemId => ({ itemId, amount: 10 }));
        await begin(522, { skills: { ...FIGHTER, magic: 40 }, inventory: runes, equipment: { main_hand: RUNE_SCIMITAR } }, {});
        const [player, other] = [one(), two()];
        await enterWith([NO_MELEE]);
        await bringTogether();
        const stood = player.position.copy();
        await d.first.openTab(6);
        await d.time.advance(1);
        await d.first.click(widget(SPELLBOOK, VARROCK_TELEPORT));
        await d.time.advance(6);
        expect(await chat(d.first)).toContain("Coward! You can't teleport from a duel.");
        expect(player.position.equals(stood)).toBe(true);
        expect(held(player)).toEqual({ [LAW_RUNE]: 10, [AIR_RUNE]: 10, [FIRE_RUNE]: 10 });

        await d.first.click((await seen(d.first, d.scene.secondUsername)).ref, 'Fight');
        await d.time.advance(4);
        expect(await chat(d.first)).toContain('Melee has been turned off for this duel.');
        expect(combatStateOf(player).target).toBeNull();
        expect(hitpointsOf(other)).toBe(maxHitpointsOf(other));
    }, 400_000);

    it('is lost all the same by one whose connection goes as they die', async () => {
        await begin(
            523,
            { inventory: [{ itemId: COINS, amount: 100 }], equipment: { main_hand: RUNE_SCIMITAR } },
            { inventory: [LOBSTER, LOBSTER] },
        );
        const [winner, loser] = [one(), two()];
        await challenge();
        await pick(d.first, 0, 'Stake 10');
        await pick(d.second, 0, 'Stake 1');
        await agree();
        await d.time.advance(COUNTDOWN_TICKS);
        await strikeDown(winner, loser);
        await loseSecond(loser);
        await d.time.advance(10);

        expect(await chat(d.first)).toContain(`Well done! You have defeated ${loser.displayName}!`);
        expect(await screenOf(d.first)).toBe(VICTORY_SCREEN);
        await click(d.first, VICTORY_SCREEN, 92);
        expect(held(winner)).toEqual({ [COINS]: 100, [LOBSTER]: 1 });

        d.second = await d.scene.openSecondClient(d.time);
        expect(held(two())).toEqual({ [LOBSTER]: 1 });
        expect(areaContains(HOSPITAL, two().position)).toBe(true);
        expect(hitpointsOf(two())).toBe(maxHitpointsOf(two()));
    }, 400_000);

    it('is won all the same by one whose connection goes as the other dies: the spoils are there at the next login', async () => {
        await begin(
            524,
            { inventory: [LOBSTER, LOBSTER] },
            { inventory: [{ itemId: COINS, amount: 100 }], equipment: { main_hand: RUNE_SCIMITAR } },
        );
        const [loser, winner] = [one(), two()];
        await challenge();
        await pick(d.first, 0, 'Stake 1');
        await pick(d.second, 0, 'Stake 10');
        await agree();
        await d.time.advance(COUNTDOWN_TICKS);
        await strikeDown(winner, loser);
        await loseSecond(winner);
        await d.time.advance(12);
        expect(held(loser)).toEqual({ [LOBSTER]: 1 });
        expect(areaContains(HOSPITAL, loser.position)).toBe(true);

        d.second = await d.scene.openSecondClient(d.time);
        expect(held(two())).toEqual({ [COINS]: 100, [LOBSTER]: 1 });
        expect(areaContains(HOSPITAL, two().position)).toBe(true);
    }, 400_000);
});
