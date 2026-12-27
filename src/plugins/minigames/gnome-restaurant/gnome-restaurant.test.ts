import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import type { Player } from '@engine/world/actor/player/player';
import * as itemRegistry from '../../../../data/config/item-registry.json';
import * as npcRegistry from '../../../../data/config/npc-registry.json';
import spawns from '../../../../data/config/npc-spawns/gnome-restaurant/deliveries.json';
import knownUnreached from '../../../tools/ways/known-unreached.json';
import { CUSTOMERS, ordering } from './customers';
import { MENU, menuFor } from './menu';
import {
    MOST_CREDITS,
    accept,
    creditsLine,
    creditsOf,
    deliveriesOf,
    endOrder,
    inMinutes,
    minutesLeft,
    minutesUp,
    offer,
    orderOf,
    piecesOf,
    refuse,
    refusedFor,
    spendCredits,
    timeLine,
} from './orders';
import { type Tip, tipFor, tipsOf } from './tips';

const keysOf = (registry: unknown) => new Set(JSON.stringify(registry).match(/rs:[a-z0-9_:]+/g));
const items = keysOf(itemRegistry);
const npcs = keysOf(npcRegistry);
const MINUTE = 60_000;
const playerNew = (...done: string[]) =>
    ({
        savedMetadata: {},
        quests: done.map(questId => ({ questId, progress: 'complete', complete: true, metadata: {} })),
    }) as unknown as Player;
/** Who has done whatever a customer asks. */
const wellTravelled = () => playerNew(...CUSTOMERS.hard.flatMap(({ quest }) => quest ?? []));

describe("the gnomes' deliveries", () => {
    it('are of all twenty dishes and drinks, the easy ones no harder than the training, and never the premade', () => {
        expect(MENU).toHaveLength(20);
        expect(new Set(MENU.map(({ premade }) => premade)).size).toBe(20);
        expect(MENU.flatMap(({ dish, premade }) => [dish, premade]).filter(key => !items.has(key))).toEqual([]);
        expect(Math.max(...menuFor('easy').map(({ level }) => level))).toBe(29);
        expect(menuFor('hard')).toHaveLength(20);
    });

    it('go to twenty in the Stronghold and twenty across the lands, each with a place and thanks', () => {
        expect([CUSTOMERS.easy.length, CUSTOMERS.hard.length]).toEqual([20, 20]);
        const all = [...CUSTOMERS.easy, ...CUSTOMERS.hard];
        expect(new Set(all.map(({ npc }) => npc)).size).toBe(40);
        expect(all.filter(({ npc, hint, thanks }) => !npcs.has(npc) || !hint || !thanks)).toEqual([]);
        expect(spawns.map(({ npc }) => npc).filter(npc => !npcs.has(npc))).toEqual([]);
        expect(ordering(wellTravelled(), 'hard').some(({ noWayYet }) => noWayYet)).toBe(false);
    });

    // `npm run ways:check` holds that whoever is not on that list can be walked to
    it('are drawn only for those a player can get to', () => {
        const unreached = new Set(
            Object.values(knownUnreached as Record<string, Record<string, string[]>>).flatMap(squares =>
                Object.entries(squares).flatMap(([heading, keys]) => keys.map(key => `${heading.split(' ')[0]} ${key}`)),
            ),
        );
        const folder = join('data', 'config', 'npc-spawns');
        const within = new Set(
            readdirSync(folder, { recursive: true, encoding: 'utf-8' })
                .filter(file => file.endsWith('.json'))
                .flatMap(
                    file => JSON.parse(readFileSync(join(folder, file), 'utf-8')) as { npc: string; spawn_x: number; spawn_y: number }[],
                )
                .filter(({ npc, spawn_x: x, spawn_y: y }) => !unreached.has(`${x >> 6}_${y >> 6} ${npc}`))
                .map(({ npc }) => npc),
        );
        expect(
            [...ordering(wellTravelled(), 'easy'), ...ordering(wellTravelled(), 'hard')]
                // Who asks a quest is got to by it, which the ways' list does not see
                .filter(({ npc, quest }) => !quest && !within.has(npc))
                .map(({ npc }) => npc),
        ).toEqual([]);
        expect(CUSTOMERS.hard.filter(({ npc, noWayYet }) => noWayYet && within.has(npc)).map(({ npc }) => npc)).toEqual([]);
    });

    it('go under White Wolf Mountain with nobody but who may use its tunnel', () => {
        const goesToNinto = (player: Player) => ordering(player, 'hard').some(({ npc }) => npc === 'rs:captain_ninto');
        expect([goesToNinto(playerNew()), goesToNinto(playerNew('rs:fishing_contest'))]).toEqual([false, true]);
    });

    // The gate of the shipyard asks for the password that the quest tells (the-grand-tree/shipyard.ts)
    it('go to the shipyard with nobody but who has been let in there', () => {
        const goesToCaranock = (player: Player) => ordering(player, 'hard').some(({ npc }) => npc === 'rs:g_l_o_caranock');
        expect([goesToCaranock(playerNew()), goesToCaranock(playerNew('rs:the_grand_tree'))]).toEqual([false, true]);
    });

    it('are offered again until they are answered, and not for a while once refused', () => {
        const player = playerNew();
        const first = offer(player, 'hard');
        for (let talks = 0; talks < 20; talks++) {
            expect(offer(player, 'hard')).toEqual(first);
        }
        refuse(player, first, 0);
        expect([refusedFor(player, 'hard', MINUTE), refusedFor(player, 'easy', MINUTE)]).toEqual([4 * MINUTE, 0]);
        refuse(player, offer(player, 'easy'), 0);
        expect(refusedFor(player, 'easy', 2 * MINUTE)).toBe(0);
        expect([4.5, 1.2, 0.3].map(minutes => inMinutes(minutes * MINUTE))).toEqual(['4 minutes', 'a minute', 'less than a minute']);
    });

    it('have eleven minutes, told as on film', () => {
        const player = playerNew();
        accept(player, { ...offer(player, 'hard') }, 0);
        expect(orderOf(player)!.until).toBe(11 * MINUTE);
        expect(minutesUp(11 * MINUTE, MINUTE)).toBe(10);
        expect(timeLine(9)).toBe('You have less than 9 minutes to deliver your current Aluft Aloft Delivery.');
        expect(timeLine(1)).toBe('You have less than a minute to deliver your current Aluft Aloft Delivery.');
        // Just under six are left: "about 5"
        expect([minutesUp(5.9 * MINUTE, 0), minutesLeft(5.9 * MINUTE, 0)]).toEqual([6, 5]);
    });

    it('bring credits, three a hard one, to ten pieces of food at most', () => {
        const player = playerNew();
        const deliver = (kind: 'easy' | 'hard') => {
            accept(player, offer(player, kind));
            endOrder(player, true);
        };
        for (let done = 0; done < 5; done++) {
            deliver('hard');
        }
        deliver('easy');
        expect([creditsOf(player), piecesOf(player)]).toEqual([16, 1]);
        spendCredits(player, 1);
        expect(creditsOf(player)).toBe(4);
        accept(player, offer(player, 'hard'));
        endOrder(player, false);
        expect([creditsOf(player), orderOf(player)]).toEqual([4, undefined]);
        deliveriesOf(player).credits = MOST_CREDITS - 1;
        deliver('hard');
        expect([creditsOf(player), piecesOf(player)]).toEqual([MOST_CREDITS, 10]);
    });

    // All four are on film: fi-4akB9dW8 (14 July 2007), YOT-7UWy57M (11 August 2008)
    it.each([
        [11, 'You have 11 credits towards your free delivery token. You are not eligible to get gnome food delivered to you yet.'],
        [14, 'You have 2 credits towards your free delivery token. You may get 1 pieces of gnome food delivered to you.'],
        [12, 'You have no credits towards your free delivery token. You may get 1 pieces of gnome food delivered to you.'],
        [18, 'You have 6 credits towards your free delivery token. You may get 1 pieces of gnome food delivered to you.'],
    ])('tell of %d credits', (credits, line) => {
        expect(creditsLine(credits)).toBe(line);
    });

    it('tip as the logs of 3,258 of them fall, of items there are', () => {
        const chance = (npc: string, tips: 'explorer' | 'inventor' | 'pilot' | 'wizard' | undefined, item: string) =>
            tipsOf({ npc, tips }).reduce((sum, [weight, tip]) => sum + (tip.item === `rs:${item}` ? weight : 0), 0) / 128;
        const all: Tip[] = CUSTOMERS.hard.flatMap(customer => tipsOf(customer).map(([, tip]) => tip));
        expect(all.filter(({ item }) => !items.has(item)).map(({ item }) => item)).toEqual([]);
        for (const customer of CUSTOMERS.hard) {
            expect(tipsOf(customer).reduce((sum, [weight]) => sum + weight, 0)).toBeCloseTo(128);
        }
        expect(chance('rs:captain_ninto', 'pilot', 'gnome_scarf')).toBeCloseTo(23 / 384);
        expect(chance('rs:wingstone', 'explorer', 'mint_cake')).toBeCloseTo(23 / 512);
        expect(chance('rs:professor_manglethorp', 'inventor', 'coal:noted')).toBeCloseTo(23 / 512);
        expect(chance('rs:hazelmere', undefined, 'half_of_a_key')).toBeCloseTo(23 / 640);
        expect(chance('rs:hazelmere', undefined, 'gnomeball')).toBeCloseTo(10 / 128);
        expect(tipFor({ npc: 'rs:wingstone', tips: 'explorer' }, 0).item).toBe('rs:mint_cake');
        expect(tipFor({ npc: 'rs:hazelmere' }, 0.999).item).toBe('rs:uncut_red_topaz');
    });
});
