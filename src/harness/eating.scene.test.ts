import { findItem, itemMap } from '@engine/config/config-handler';
import type { SkillName } from '@engine/world/actor/skills';
import { Kitchen } from './cooking-kitchen';

const OWN = 60;
/** A hitpoint comes back by itself this often, in ticks. */
const REGENERATES_EVERY = 100;
const HEALS = 'It heals some health.';
const NOTHING = 'Nothing interesting happens.';
/** Not eaten yet, each for its reason in item-ids.test.ts, and the rotten apple, whose line this is. */
const SAYS_NOTHING = [2379, 7509, 7510, 1851, 3177, 6768, 7479, 7943, 4293, 6969, 7228, 7928, 7929, 7930, 7931, 7932, 7933, 1984];
/** The staff's rotten potato opens a menu. */
const STAFF = [5733];

/**
 * Foods that answered "Item is not registered as consumable!", eaten in the client: the OSRS wiki's amounts and lines, Lost
 * City 377's for gnome food, and OSRS recordings where they have one (the potato, the topped potatoes, the snail, the worst
 * kebab).
 */
describe('foods once uneatable', () => {
    let kitchen: Kitchen;
    const level = (skill: SkillName) => kitchen.cook.skills[skill].level;
    const set = (skill: SkillName, to: number, own = OWN) => {
        const { skills } = kitchen.cook;
        skills.setExp(skill, skills.getExpForLevel(own));
        skills.setLevel(skill, to);
    };
    /** Eats one from a full plate at this many hitpoints, and gives what was said and how many came back. */
    const eat = async (key: string, hitpoints = 20): Promise<{ said: string[]; healed: number }> => {
        await kitchen.carry(key);
        // Not over the tick a point comes back by itself, once every hundred from the login
        while ((kitchen.cook.tickQueue.currentTick + 4) % REGENERATES_EVERY < 8) {
            await kitchen.wait(1);
        }
        set('hitpoints', hitpoints);
        const said = await kitchen.choose(key, 'Eat');
        return { said, healed: level('hitpoints') - hitpoints };
    };

    beforeAll(async () => {
        kitchen = await Kitchen.open(105);
        (['attack', 'strength', 'defence', 'prayer'] as const).forEach(skill => set(skill, OWN));
    }, 240_000);
    afterAll(() => kitchen.close());

    it.each<[string, number | [number, number], string[]]>([
        ['rs:potato', 1, ['You eat the potato. Yuck!', 'It heals some health anyway.']],
        ['rs:onion', 1, ['You eat the onion.', 'It makes your eyes water, but it does heal some health.']],
        ['rs:baked_potato', 4, ['You eat the baked potato.', HEALS]],
        ['rs:baked_potato_with_butter_and_cheese', 16, ['You eat a baked potato with butter and cheese.', HEALS]],
        ['rs:baked_potato_with_mushroom_and_onion', 20, ['You eat a baked potato with mushroom and onion.', HEALS]],
        ['rs:cooked_sweetcorn', 7, ['You eat the cooked sweetcorn.', HEALS]],
        ['rs:strawberry', 4, ['You eat the strawberry.', HEALS]],
        ['rs:cooked_rabbit', 5, ['You eat the cooked rabbit.', HEALS]],
        ['rs:fat_snail_meat', [7, 9], ['You eat the cooked snail - ummm, slimy!', HEALS]],
        ['rs:giant_frog_legs', 6, ["You eat the giant frog legs. They're a bit chewy."]],
        ['rs:peach', 8, ['You eat the peach.', HEALS]],
        ['rs:toad_batta', 11, ['You eat the toad batta.', "It's a bit chewy, but it heals some health."]],
        ['rs:chocolate_bomb', 15, ['You eat the chocolate bomb.', 'It tastes great and makes you feel much better.']],
        ['rs:unfinished_batta', 0, ['You eat the batta.', "It doesn't taste right..."]],
    ])('%s heals %j', async (key, heals, lines) => {
        const { said, healed } = await eat(key);
        expect(said).toEqual(lines);
        const [least, most] = Array.isArray(heals) ? heals : [heals, heals];
        expect(healed).toBeGreaterThanOrEqual(least);
        expect(healed).toBeLessThanOrEqual(most);
        expect(kitchen.held).toEqual([]);
    });

    it('has an onion make a healthy player cry', async () => {
        const { said } = await eat('rs:onion', OWN);
        expect(said[0]).toBe('You eat the onion.');
        expect(said[1]).toMatch(/^It's always sad to see a grown (man|woman) cry\.$/);
    });

    it('leaves the skewer stick, the pearl its seed, and crab meat four more bites', async () => {
        await eat('rs:spider_on_stick:6297');
        expect(kitchen.held).toEqual(['rs:skewer_stick']);
        await eat('rs:white_pearl');
        expect(kitchen.held).toEqual(['rs:white_pearl_seed']);
        await kitchen.carry('rs:cooked_crab_meat');
        set('hitpoints', 20);
        for (let bite = 1; bite <= 5; bite++) {
            await kitchen.choose(kitchen.held[0], 'Eat');
            expect(level('hitpoints')).toBe(20 + 2 * bite);
            await kitchen.wait(2);
        }
        expect(kitchen.held).toEqual([]);
    });

    it('refuses what is not to be eaten, and keeps it', async () => {
        for (const [key, line] of [
            ['rs:pineapple', 'You cant eat it whole; maybe you should cut it up.'],
            ['rs:seaweed_sandwich', 'You really, really do not want to eat that.'],
            ['rs:rotten_apple', NOTHING],
        ]) {
            expect((await eat(key)).said).toEqual([line]);
            expect(kitchen.held).toEqual([key]);
        }
    });

    it('raises and lowers skills by a jangerberry, and by a batta gone wrong', async () => {
        set('prayer', 10);
        expect((await eat('rs:jangerberries')).healed).toBe(2);
        expect([level('attack'), level('strength'), level('defence'), level('prayer')]).toEqual([OWN + 2, OWN + 1, OWN - 1, 11]);
        (['attack', 'strength', 'defence', 'prayer'] as const).forEach(skill => set(skill, OWN));
        await eat('rs:odd_batta');
        expect([level('attack'), level('strength'), level('defence')]).toEqual([OWN - 3, OWN - 3, OWN - 1]);
        (['attack', 'strength', 'defence'] as const).forEach(skill => set(skill, OWN));
    });

    it('lets gnome food be eaten straight after other food', async () => {
        await kitchen.carry('rs:bread', 'rs:toad_batta', 'rs:bread');
        set('hitpoints', 20);
        await kitchen.wait(3);
        await kitchen.player.click('item:0', 'Eat');
        await kitchen.time.advance(1);
        await kitchen.player.click('item:1', 'Eat');
        await kitchen.time.advance(1);
        expect(level('hitpoints')).toBe(20 + 5 + 11);
        // The bread's own clock still runs
        await kitchen.player.click('item:2', 'Eat');
        await kitchen.time.advance(1);
        expect(level('hitpoints')).toBe(36);
        await kitchen.wait(3);
    });

    it('hurts with a poorly cooked karambwan and nightshade, and never kills', async () => {
        const karambwan = await eat('rs:cooked_karambwan:3146', 20);
        expect(karambwan.said).toEqual(['You eat the Karambwan.', 'It tastes ... painful.']);
        expect(level('hitpoints')).toBe(15);
        await eat('rs:cooked_karambwan:3146', 5);
        expect(level('hitpoints')).toBe(5);
        await eat('rs:nightshade', 40);
        expect(level('hitpoints')).toBe(25);
        await eat('rs:nightshade', 9);
        expect(level('hitpoints')).toBe(1);
        await kitchen.carry();
    });

    it('takes its chances with kebabs', async () => {
        const seen = new Set<string>();
        for (let kebab = 0; kebab < 160; kebab++) {
            (['attack', 'strength', 'defence'] as const).forEach(skill => set(skill, OWN));
            const { said, healed } = await eat('rs:kebab', 10);
            expect(said[0]).toBe('You eat the kebab.');
            seen.add(said[1]);
            const melee = [level('attack'), level('strength'), level('defence')];
            switch (said[1]) {
                case 'Wow, that was an amazing kebab! You feel really invigorated.':
                    expect(healed).toBe(7 + 14);
                    expect(melee).toEqual([OWN + 2, OWN + 2, OWN + 2]);
                    break;
                case 'That was a good kebab. You feel a lot better.':
                    expect(healed).toBe(6 + 8);
                    break;
                case HEALS:
                    expect(healed).toBe(3 + 4);
                    break;
                case 'That tasted very dodgy. You feel very ill.':
                    expect(said[2]).toBe('Eating the kebab has done damage to some of your stats.');
                    melee.forEach(now => expect(now).toBeLessThanOrEqual(OWN - 3));
                    break;
                case 'That tasted a bit dodgy. You feel a bit ill.':
                    expect(healed).toBe(said[2] === 'Eating the kebab has damaged your Hitpoints stat.' ? -3 : 0);
                    break;
                default:
                    expect(said[1]).toBe("That kebab didn't seem to do a lot.");
                    expect(healed).toBe(0);
            }
        }
        expect(seen.has(HEALS) && seen.has('That was a good kebab. You feel a lot better.')).toBe(true);
        expect(seen.size).toBeGreaterThanOrEqual(4);
        (['attack', 'strength', 'defence'] as const).forEach(skill => set(skill, OWN));
    }, 240_000);

    it('is seldom healed by a smelling ugthanki kebab, and then by 9', async () => {
        let healing = 0;
        const KEBABS = 120;
        for (let kebab = 0; kebab < KEBABS; kebab++) {
            const { said, healed } = await eat('rs:ugthanki_kebab:1883', 10);
            expect(said).toEqual(healed > 0 ? ['You eat the ugthanki kebab.', HEALS] : ['You eat the ugthanki kebab.']);
            expect([0, 9]).toContain(healed);
            healing += healed > 0 ? 1 : 0;
        }
        expect(healing).toBeGreaterThan(0);
        expect(healing).toBeLessThan(KEBABS / 4);
    }, 240_000);

    it('answers every Eat in the game with something of its own', async () => {
        const edible = Object.values(itemMap)
            .filter(item => item.gameId !== undefined && item.gameId < 10_000 && item.inventoryOptions?.some(option => option === 'Eat'))
            .filter(item => ![...SAYS_NOTHING, ...STAFF].includes(item.gameId));
        expect(edible.length).toBeGreaterThan(200);
        const silent: string[] = [];
        for (const { key, gameId } of edible) {
            if (findItem(gameId)!.key !== key) {
                continue;
            }
            const { said } = await eat(key);
            // Evil Bob's fish are refused in a box (random-events-every-click.scene reads it)
            const inABox = !!kitchen.cook.interfaceState.getWidget('chatbox');
            if ((said.length === 0 && !inABox) || said.some(line => line === NOTHING || /consum|clock|special/.test(line))) {
                silent.push(`${key}: ${said.join(' / ')}`);
            }
            await kitchen.wait(1);
        }
        expect(silent).toEqual([]);
    }, 240_000);
});
