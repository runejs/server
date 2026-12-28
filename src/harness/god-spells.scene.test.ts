import type { Npc } from '@engine/world/actor/npc';
import { ArenaStage, CASTS_TO_LEARN, GOD_SPELLS } from '@plugins/world/mage-arena/state';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The spells that need a staff of their own, and Crumble Undead: the god spells with their god's staff, Iban
 * Blast with Iban's staff, Magic Dart with the Slayer staff, each refused without it in the game's words. Each is
 * cast through the client as a player casts it: the spellbook opened, the spell scrolled into view where it sits
 * below the fold, clicked, and cast on the knight.
 */
const PLAYER = { x: 3222, y: 3218 };
const KNIGHT_TILE = { x: PLAYER.x + 3, y: PLAYER.y };
const SPELLBOOK = 192;
const RUNES = [
    { itemId: 554, amount: 100 }, // fire
    { itemId: 556, amount: 100 }, // air
    { itemId: 565, amount: 100 }, // blood
    { itemId: 560, amount: 100 }, // death
    { itemId: 558, amount: 100 }, // mind
    { itemId: 562, amount: 100 }, // chaos
    { itemId: 557, amount: 100 }, // earth
];

const LEARNED = Object.fromEntries(GOD_SPELLS.map(spell => [spell, CASTS_TO_LEARN]));

const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

/**
 * Casts the spell on the knight through the client: the spellbook, the spell scrolled into view, then the knight.
 */
const castOnKnight = async (player: PlayerChannel, time: Lockstep, button: number): Promise<void> => {
    const knight = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Black Knight')!;
    await player.openTab(6);
    await time.advance(1);
    await player.scroll(`widget:${(SPELLBOOK << 16) | button}`);
    await player.click(`widget:${(SPELLBOOK << 16) | button}`);
    await player.click(knight.ref, 'Cast');
};

/**
 * Casts the spell on the NPC until one lands or four have been cast, returning everything seen.
 */
const castUntilHit = async (player: PlayerChannel, time: Lockstep, npc: Npc, button: number): Promise<Observation[]> => {
    const seen: Observation[] = [];
    for (let cast = 0; cast < 4; cast++) {
        await castOnKnight(player, time, button);
        seen.push(...(await time.advance(8)).observations);
        if (
            seen.some(
                observation => observation.type === 'npc.hit' && observation.index === npc.worldIndex && Number(observation.damage) > 0,
            )
        ) {
            break;
        }
    }
    return seen;
};

describe.each([
    [
        'Saradomin Strike',
        {
            button: 38,
            staff: 2415,
            animation: 811,
            maxHit: 20,
            drains: undefined as string | undefined,
            wrongStaff: 2416,
            refusal: 'You must be wielding the Staff of Saradomin to cast this spell.',
        },
    ],
    [
        'Claws of Guthix',
        {
            button: 39,
            staff: 2416,
            animation: 811,
            maxHit: 20,
            drains: 'defence' as string | undefined,
            wrongStaff: 2417,
            refusal: 'You must be wielding the Staff of Guthix to cast this spell.',
        },
    ],
    [
        'Flames of Zamorak',
        {
            button: 40,
            staff: 2417,
            animation: 811,
            maxHit: 20,
            drains: 'magic' as string | undefined,
            wrongStaff: 2415,
            refusal: 'You must be wielding the Staff of Zamorak to cast this spell.',
        },
    ],
    [
        'Iban Blast',
        {
            button: 387,
            staff: 1409,
            animation: 708,
            maxHit: 25,
            drains: undefined as string | undefined,
            wrongStaff: 1381,
            refusal: "You must wield Iban's staff to cast this spell.",
        },
    ],
    [
        'Magic Dart',
        {
            button: 500,
            staff: 4170,
            animation: 1576,
            maxHit: 10 + Math.floor(99 / 10),
            drains: undefined as string | undefined,
            wrongStaff: 1381,
            refusal: "You need a Slayer's staff to cast this spell.",
        },
    ],
])('%s', (_name, spell) => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let knight: Npc;
    let cast: Observation[];
    let refused: Observation[];
    let afterCast: Record<string, number>;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 151 });
        scene.placePlayer({
            at: PLAYER,
            // Magic Dart takes 55 Slayer too
            skills: { magic: 99, attack: 60, hitpoints: 99, defence: 99, slayer: 55 },
            equipment: { main_hand: spell.staff },
            inventory: [...RUNES, spell.wrongStaff],
            settings: { autoRetaliateEnabled: false },
        });
        knight = await scene.spawnNpc('rs:black_knight', KNIGHT_TILE, 'WEST', { respawn: false });
        ({ player, time } = await scene.begin());
        // A player who has learned the god spells in the Mage Arena, so may cast them here
        const { savedMetadata } = scene.world.findPlayer(scene.username)!;
        savedMetadata.mageArena = { stage: ArenaStage.StaffGiven, casts: LEARNED };
        // Iban's staff as he left it
        savedMetadata.ibansStaffCharges = 120;
        cast = await castUntilHit(player, time, knight, spell.button);
        afterCast = scene.truth().npcs.find(npc => npc.index === knight.worldIndex)!.skills;
        // The same spell with the wrong staff in hand
        await player.click(`item:${RUNES.length}`, 'Wield');
        await time.advance(2);
        await castOnKnight(player, time, spell.button);
        refused = (await time.advance(3)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is cast with its own animation, which the client knows, and strikes for no more than its maximum', async () => {
        expect((await player.animation(spell.animation)).exists).toBe(true);
        expect(cast.some(observation => observation.type === 'self.animation' && observation.id === spell.animation)).toBe(true);
        const hits = cast.filter(observation => observation.type === 'npc.hit' && observation.index === knight.worldIndex);
        expect(hits.some(hit => Number(hit.damage) > 0)).toBe(true);
        for (const hit of hits) {
            expect(Number(hit.damage)).toBeLessThanOrEqual(spell.maxHit);
        }
    });

    if (spell.drains) {
        it(`lowers the knight's ${spell.drains} with the hit`, () => {
            expect(afterCast[spell.drains!]).toBeLessThan(25);
        });
    }

    it('is refused without its staff, in the game words', () => {
        expect(messages(refused)).toContain(spell.refusal);
        expect(refused.some(observation => observation.type === 'self.animation' && observation.id === spell.animation)).toBe(false);
    });
});

describe('Crumble Undead on a knight', () => {
    let scene: Scene;
    let refused: Observation[];

    beforeAll(async () => {
        scene = await Scene.create({ seed: 152 });
        scene.placePlayer({ at: PLAYER, skills: { magic: 99 }, inventory: RUNES });
        await scene.spawnNpc('rs:black_knight', KNIGHT_TILE, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        await castOnKnight(player, time, 19);
        refused = (await time.advance(3)).observations;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused: the knight is not undead', () => {
        expect(messages(refused)).toContain('This spell only affects skeletons, zombies, ghosts and shades.');
    });
});

/**
 * A god spell not yet learned in the Mage Arena is refused outside it, in 2004scape's words, before any runes go.
 */
describe('a god spell not yet learned, outside the Mage Arena', () => {
    let scene: Scene;
    let said: string[];
    let runesLeft: number;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 153 });
        scene.placePlayer({
            at: PLAYER,
            skills: { magic: 99, hitpoints: 99 },
            equipment: { main_hand: 2415 },
            inventory: RUNES,
            settings: { autoRetaliateEnabled: false },
        });
        await scene.spawnNpc('rs:black_knight', KNIGHT_TILE, 'WEST', { respawn: false });
        const { player, time } = await scene.begin();
        const self = scene.world.findPlayer(scene.username)!;
        self.savedMetadata.mageArena = { stage: ArenaStage.StaffGiven, casts: { 'rs:saradomin_strike': CASTS_TO_LEARN - 1 } };
        await castOnKnight(player, time, 38);
        said = messages((await time.advance(4)).observations);
        runesLeft = self.inventory.amount(565);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is refused, and costs nothing', () => {
        expect(said).toEqual(expect.arrayContaining(['You are not yet experienced enough to use this spell outside the', 'Mage Arena.']));
        expect(runesLeft).toBe(100);
    });
});
