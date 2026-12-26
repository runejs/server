import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { placeBystander } from './util/bystander';
import { clickInView } from './util/click-in-view';

/**
 * Who hears a monster die and a spell land, a player's and a monster's, with three players about: one with a client who only stands by, one with a client who fights, and a third
 * who fights too and has none, whose packets are written down instead (plans/server/review/sounds-outside-quests.md, "Who hears a fight"; MT-69 and MT-70).
 */
describe('who hears a fight', () => {
    const AT = { x: 3222, y: 3218 };
    const GOBLIN_DEATH = 471;
    const CRACKS = 429;
    const OUT_OF_COMBAT_TICKS = 12;
    const WIND_STRIKE = { button: 0, cast: 220, hit: 221, fail: 227 };
    const SPELLBOOK = 192;
    const SPELLS_TAB = 6;
    const INVENTORY_TAB = 3;

    let scene: Scene;
    let time: Lockstep;
    let friend: PlayerChannel;
    let third: Player;
    const thirdHears: string[] = [];
    const out: Npc[] = [];

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const fighter = (): Player => scene.world.findPlayer(scene.secondUsername)!;
    /** A sound as a client was told of it: one placed on a tile has an @, and its delay stands after a colon. */
    const soundsOf = (seen: Observation[]): string[] =>
        seen
            .filter(({ type }) => type === 'message.PlaySound' || type === 'message.PlaySoundAtPosition')
            .map(({ type, soundId, delay }) => `${type === 'message.PlaySound' ? '' : '@'}${soundId}${Number(delay) ? `:${delay}` : ''}`);
    /** What each of the three hears of these sounds while so many ticks go by. */
    const hear = async (ticks: number, ...ids: number[]): Promise<{ standsBy: string[]; fights: string[]; third: string[] }> => {
        thirdHears.length = 0;
        const [standsBy, fights] = (await time.advanceAll(ticks)).map(soundsOf);
        const only = (heard: string[]): string[] => heard.filter(one => ids.includes(Number(one.replace('@', '').split(':')[0])));
        return { standsBy: only(standsBy), fights: only(fights), third: only(thirdHears) };
    };
    const seenBy = ({ entities }: Awaited<ReturnType<PlayerChannel['look']>>, npc: Npc): string =>
        entities.find(({ index, type }) => type === 'npc' && index === npc.worldIndex)!.ref;
    const monster = async (key: string, x: number): Promise<Npc> => {
        const npc = (await scene.world.spawnNpc(key, new Position(x, AT.y), 'SOUTH', 0, null, { respawn: false })) as Npc;
        out.push(npc);
        await time.advance(1);
        return npc;
    };
    const standBy = async (x: number): Promise<void> => {
        self().teleport(new Position(x, AT.y));
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 6970 });
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: { x: AT.x - 4, y: AT.y }, skills: { hitpoints: 99, defence: 99 }, settings });
        scene.placeSecondPlayer({
            at: AT,
            skills: { magic: 99, hitpoints: 99, defence: 99, slayer: 99 },
            settings,
            inventory: ['rs:rock_hammer', 'rs:air_rune', 'rs:mind_rune'].map(key => ({
                itemId: gameId(key),
                amount: key === 'rs:rock_hammer' ? 1 : 1000,
            })),
        });
        scene.removeNpcsInView(AT);
        const begun = await scene.begin();
        time = begun.time;
        friend = begun.second!;
        ({ player: third } = await placeBystander(scene.world, 'third', new Position(AT.x, AT.y + 1), (packet, id, ...rest) => {
            if (packet === 'playSound') {
                thirdHears.push(`${id}`);
            } else if (packet === 'playSoundAtPosition') {
                thirdHears.push(`@${id}${rest[4] ? `:${rest[4]}` : ''}`);
            }
        }));
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    // Whoever is left alive would keep the fighter in its own fight, and nobody else could come at them
    afterEach(async () => {
        for (const npc of out.splice(0)) {
            if (npc.exists) {
                npc.kill(false);
            }
        }
        await time.advance(OUT_OF_COMBAT_TICKS);
        setHitpoints(fighter(), 99);
    });

    // The blows are dealt by hand: whose is the last, and whose the most, is what is asked
    it('lets the one who struck the last blow hear a monster die, not who did the most, nor who stands by', async () => {
        const goblin = await monster('rs:goblin', AT.x + 1);
        goblin.skills.setLevel('hitpoints', 10);
        dealDamage(goblin, { damage: 9, source: fighter() });
        await time.advance(2);
        dealDamage(goblin, { damage: 1, source: third });
        expect(await hear(5, GOBLIN_DEATH)).toEqual({ standsBy: [], fights: [], third: [`${GOBLIN_DEATH}`] });
    });

    it('lets everybody within ten tiles hear a monster that another monster killed', async () => {
        for (const [tiles, heard] of [
            [10, [`@${GOBLIN_DEATH}`]],
            [11, []],
        ] as const) {
            const [goblin, killer] = [await monster('rs:goblin', AT.x + 1), await monster('rs:goblin', AT.x + 2)];
            await standBy(goblin.position.x - tiles);
            goblin.skills.setLevel('hitpoints', 1);
            dealDamage(goblin, { damage: 1, source: killer });
            const { standsBy, fights } = await hear(5, GOBLIN_DEATH);
            expect([tiles, standsBy, fights]).toEqual([tiles, heard, [`@${GOBLIN_DEATH}`]]);
        }
    });

    it('lets everybody within four tiles hear a gargoyle crack apart, whoever did it', async () => {
        for (const [tiles, heard] of [
            [4, [`@${CRACKS}`]],
            [5, []],
        ] as const) {
            const gargoyle = await monster('rs:gargoyle', AT.x + 1);
            await standBy(gargoyle.position.x - tiles);
            setHitpoints(gargoyle, 5);
            await friend.openTab(INVENTORY_TAB);
            await time.advance(1);
            await friend.click('item:0', 'Use');
            await clickInView(friend, time, seenBy(await friend.look(6), gargoyle), 'Use');
            const { standsBy, fights } = await hear(6, CRACKS);
            expect([tiles, standsBy, fights]).toEqual([tiles, heard, [`@${CRACKS}`]]);
        }
    });

    it("lets everybody within ten tiles hear a player's spell land or splash, and its caster alone the cast", async () => {
        const goblin = await monster('rs:goblin', AT.x + 3);
        const seen = new Set<string>();
        for (const tiles of [10, 11]) {
            await standBy(goblin.position.x - tiles);
            const wanted = [`${WIND_STRIKE.hit}`, `${WIND_STRIKE.fail}`];
            for (let casts = 0; casts < 60 && !wanted.every(each => seen.has(`${tiles} ${each}`)); casts++) {
                goblin.skills.setLevel('hitpoints', 5);
                fighter().skills.setLevel('magic', casts % 2 ? 99 : 1);
                setHitpoints(fighter(), 99);
                await friend.openTab(SPELLS_TAB);
                await time.advance(1);
                await friend.click(`widget:${(SPELLBOOK << 16) | WIND_STRIKE.button}`);
                await clickInView(friend, time, seenBy(await friend.look(6), goblin), 'Cast');
                const { standsBy, fights } = await hear(6, WIND_STRIKE.cast, WIND_STRIKE.hit, WIND_STRIKE.fail);
                const [cast, lands] = fights;
                expect([fights.length, cast]).toEqual([2, `${WIND_STRIKE.cast}`]);
                // With its flight's delay, and the same for both
                expect(lands).toMatch(/^@(221|227):\d+$/);
                expect(standsBy).toEqual(tiles === 10 ? [lands] : []);
                seen.add(`${tiles} ${lands.slice(1).split(':')[0]}`);
            }
        }
        expect(seen.size).toBe(4);
    }, 600_000);

    it.each([
        ['an infernal mage: whom it strikes alone', 'rs:infernal_mage', [155, 156, 227], false],
        ['Ahrim: everybody near', 'rs:ahrim_the_blighted', [162, 163, 119, 121, 127, 126, 3011, 3010, 227], true],
        ['Dagannoth Prime: everybody near', 'rs:dagannoth_prime', [213, 1072, 227], true],
        ['a wallasalki: everybody near', 'rs:wallasalki', [213, 214, 227], true],
    ] as const)(
        "lets a monster's spell be heard by its kind, cast and landing: %s",
        async (_, key, ids, near) => {
            fighter().skills.setLevel('hitpoints', 255);
            const caster = await monster(key, AT.x + 4);
            await standBy(AT.x - 2);
            turnOn(caster, fighter());
            const { standsBy, fights } = await hear(20, ...ids);
            // A cast and a landing at the least
            expect(new Set(fights.map(one => one.split(':')[0])).size).toBeGreaterThan(1);
            expect(fights.every(one => one.startsWith('@') === near)).toBe(true);
            expect(standsBy).toEqual(near ? fights : []);
        },
        240_000,
    );
});
