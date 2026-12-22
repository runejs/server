import { setSpellbook } from '@plugins/combat/core/spellbook';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A binding cast on another player in the Wilderness: the target is held where they stand, their walk click is
 * refused with the game's message, and the caster wears the skull for the unprovoked attack.
 */
const SPELLBOOK = 192;
const BIND = 420;
const WATER_RUNE = 555;
const EARTH_RUNE = 557;
const NATURE_RUNE = 561;
const RUNES = 40;

const named = (name: string) => (entity: { type: string; name: string | null }) =>
    entity.type === 'player' && entity.name?.toLowerCase() === name;

describe('binding another player in the Wilderness', () => {
    const SEED = 48;
    const FIRST = { x: 3090, y: 3530 };
    // Three tiles off: the client cannot point at an actor four tiles away at the default camera pitch
    const SECOND = { x: 3093, y: 3530 };

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: FIRST,
            skills: { magic: 25 },
            inventory: [
                { itemId: WATER_RUNE, amount: RUNES },
                { itemId: EARTH_RUNE, amount: RUNES },
                { itemId: NATURE_RUNE, amount: RUNES },
            ],
        });
        scene.placeSecondPlayer({ at: SECOND, skills: { magic: 25 }, settings: { autoRetaliateEnabled: false } });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const castBind = async (): Promise<void> => {
        const other = (await player.look(6)).entities.find(named(scene.secondUsername))!;
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | BIND}`);
        await player.click(other.ref, 'Cast');
    };

    it('holds the other player, refuses a second binding meanwhile, and skulls the caster', async () => {
        // A spell can splash; cast until one holds. The hold takes at the cast, before the spell lands
        for (let casts = 0; casts < 6 && !scene.truthOf(scene.secondUsername).player.combat.frozen; casts++) {
            await castBind();
            await time.advance(2);
        }
        expect(scene.truthOf(scene.secondUsername).player.combat.frozen).toBe(true);
        expect(scene.truth().player.combat.skulled).toBe(true);

        await second.walkTo(SECOND.x, SECOND.y - 3);
        await time.advanceAll(2);
        expect(scene.truthOf(scene.secondUsername).player.position).toEqual({ ...SECOND, level: 0 });
        expect((await second.look(1)).chat.some(line => line.text === 'A magical force stops you from moving.')).toBe(true);

        // The next cast waits for the caster's five-tick spell timer, then is refused while the hold lasts
        await castBind();
        await time.advance(2);
        expect((await player.look(1)).chat.some(line => line.text === 'Your target is already held by a magical force.')).toBe(true);
    });
});

/** Video BOtsghQGQEk, 21 December 2006, 5:42: an ice spell hits for 22 and says so, not as the King Black Dragon's breath does. */
describe('an ice spell cast on another player in the Wilderness', () => {
    const FIRST = { x: 3090, y: 3530 };
    const SECOND = { x: 3093, y: 3530 };
    const ANCIENT_BOOK = 193;
    const ICE_RUSH = 5;
    const [DEATH_RUNE, CHAOS_RUNE] = [560, 562];

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 49 });
        scene.placePlayer({
            at: FIRST,
            // As strong as the other: this far south only a level or two may lie between them
            skills: { magic: 99, hitpoints: 99 },
            inventory: [WATER_RUNE, DEATH_RUNE, CHAOS_RUNE].map(itemId => ({ itemId, amount: RUNES })),
        });
        scene.placeSecondPlayer({ at: SECOND, skills: { magic: 99, hitpoints: 99 }, settings: { autoRetaliateEnabled: false } });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('tells them they have been frozen, and why they cannot move', async () => {
        setSpellbook(scene.world.findPlayer(scene.username)!, 'ancient');
        await time.advance(1);
        const held = () => scene.truthOf(scene.secondUsername).player.combat.frozen;
        for (let casts = 0; casts < 8 && !held(); casts++) {
            const other = (await player.look(6)).entities.find(named(scene.secondUsername))!;
            await player.openTab(6);
            await time.advance(1);
            await player.click(`widget:${(ANCIENT_BOOK << 16) | ICE_RUSH}`);
            await player.click(other.ref, 'Cast');
            await time.advance(5);
        }
        expect(held()).toBe(true);
        const told = async () => (await second.look(1)).chat.map(line => line.text);
        expect(await told()).toContain('You have been frozen!');

        await second.walkTo(SECOND.x, SECOND.y - 3);
        await time.advanceAll(2);
        expect(await told()).toContain('A magical force stops you from moving.');
        expect(await told()).not.toContain("You've been frozen!");
    }, 120_000);
});
