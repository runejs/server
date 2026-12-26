import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { setHitpoints } from '@plugins/combat/core/combat-state';
import { type CombatSpell, spellByKey } from '@plugins/combat/core/spells';
import { magic } from '@plugins/combat/core/strategies/magic';
import { ArenaStage, CASTS_TO_LEARN, GOD_SPELLS } from '@plugins/world/mage-arena/state';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What the curses, the binding spells, Crumble Undead and the god spells sound like, and when, as recorded: one sound as it
 * is cast, another as it lands. A god spell is silent until it lands.
 */
const AT = { x: 3222, y: 3218 };
const DISTANCE = 4;
const LANDS = 46 + 10 * DISTANCE;
const SPLASH = { id: 85, height: 124 };
const FAIL = 227;
const RUNES = ['air', 'water', 'earth', 'fire', 'body', 'chaos', 'blood', 'nature', 'soul'].map(rune => ({
    itemId: gameId(`rs:${rune}_rune`),
    amount: 5000,
}));

describe('a spell on a skeleton four tiles off', () => {
    let scene: Scene;
    let time: Lockstep;
    let skeleton: Npc;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 761 });
        scene.placePlayer({ at: AT, skills: { magic: 99, hitpoints: 99 }, inventory: RUNES, settings: { autoRetaliateEnabled: false } });
        scene.removeNpcsInView(AT);
        skeleton = (await scene.spawnNpc('rs:skeleton', { x: AT.x + DISTANCE, y: AT.y }, 'WEST', { respawn: false })) as Npc;
        ({ time } = await scene.begin());
        await time.advance(2);
        scene.world.findPlayer(scene.username)!.savedMetadata.mageArena = {
            stage: ArenaStage.StaffGiven,
            casts: Object.fromEntries(GOD_SPELLS.map(spell => [spell, CASTS_TO_LEARN])),
        };
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const sounds = (seen: Observation[]) =>
        seen.filter(o => o.type.startsWith('message.PlaySound')).map(o => [Number(o.soundId), Number(o.delay)] as [number, number]);

    /** Casts until the spell has both landed and splashed; what each looked and sounded like. */
    const watch = async (key: string) => {
        const me = scene.world.findPlayer(scene.username)!;
        const spell = spellByKey(key) as CombatSpell;
        const staff = spell.staff?.items[0];
        me.equipment.set(equipmentIndex('main_hand'), staff ? { itemId: gameId(staff), amount: 1 } : null);
        let landed: { height: number; delay?: number; sounds: [number, number][] } | undefined;
        let splashed: typeof landed;
        for (let cast = 0; cast < 150 && !(landed && splashed); cast++) {
            for (const skill of ['hitpoints', 'attack', 'strength', 'defence', 'magic'] as const) skeleton.skills.setLevel(skill, 60);
            me.skills.setLevel('magic', cast % 2 ? 99 : 60);
            // It strikes back between casts, and a dead player has no runes
            setHitpoints(me, 99);
            // Back on its tile, and long enough after the last binding for another to take
            skeleton.interaction.cancel();
            skeleton.teleport(new Position(AT.x + DISTANCE, AT.y));
            skeleton.freeze(-100);
            await magic(spell).perform(me, skeleton);
            const struck = skeleton.updateFlags.graphics;
            const heard = sounds((await time.advance(3)).observations);
            if (struck?.id === spell.graphics.impact) landed = { height: struck.height, delay: struck.delay, sounds: heard };
            if (struck?.id === SPLASH.id) splashed = { height: struck.height, delay: struck.delay, sounds: heard };
        }
        return { landed: landed!, splashed: splashed! };
    };

    it.each([
        ['rs:confuse', 119, 121],
        ['rs:weaken', 3011, 3010],
        ['rs:curse', 127, 126],
        ['rs:vulnerability', 3009, 3008],
        ['rs:enfeeble', 148, 150],
        ['rs:stun', 3004, 3005],
        ['rs:bind', 101, 99],
        ['rs:snare', 3003, 3002],
        ['rs:entangle', 151, 153],
    ])(
        '%s is heard as it is cast, and again as it lands',
        async (key, cast, hit) => {
            const { landed, splashed } = await watch(key);
            expect(landed.sounds).toContainEqual([cast, 0]);
            expect(landed.sounds).toContainEqual([hit, landed.delay]);
            expect(splashed.sounds).toContainEqual([cast, 0]);
            expect(splashed.sounds).toContainEqual([FAIL, splashed.delay]);
            expect(splashed.height).toBe(SPLASH.height);
        },
        240_000,
    );

    it.each([
        ['rs:saradomin_strike', 1659, 128, 64],
        ['rs:claws_of_guthix', 1653, 96, LANDS],
        ['rs:flames_of_zamorak', 1655, 0, 64],
    ])(
        '%s is heard only as it strikes',
        async (key, hit, height, heardAt) => {
            const { landed, splashed } = await watch(key);
            expect(landed).toMatchObject({ height, delay: 64 });
            expect(landed.sounds).toContainEqual([hit, heardAt]);
            expect(landed.sounds.map(([sound]) => sound)).not.toContain(FAIL);
            expect(splashed).toMatchObject({ height: SPLASH.height, delay: 64 });
            expect(splashed.sounds).toContainEqual([FAIL, 64]);
        },
        240_000,
    );
});
