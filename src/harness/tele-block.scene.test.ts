import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * Tele Block cast on another player in the Wilderness (March 2005, so OSRS is the source, not 2004scape): the caster
 * casts with 1819 and the cast's sound, the target is told who blocked them and for how long, the landing sounds as it
 * lands, and the target's own teleport is then stopped where they stand.
 */
const SPELLBOOK = 192;
const TELE_BLOCK = 531;
const VARROCK_TELEPORT = 12;
const LAW_RUNE = 563;
const CHAOS_RUNE = 562;
const DEATH_RUNE = 560;
const AIR_RUNE = 556;
const FIRE_RUNE = 554;
const RUNES = 20;
const CAST_ANIMATION = 1819;
const CAST_SOUND = 202;
const IMPACT_SOUND = 203;

describe('Tele Block on another player in the Wilderness', () => {
    const FIRST = { x: 3090, y: 3530 };
    // Three tiles off: the client cannot point at an actor four tiles away at the default camera pitch
    const SECOND = { x: 3093, y: 3530 };
    // The same skills, so the same combat level: the Wilderness here allows two levels between them
    const SKILLS = { magic: 85, defence: 1 };

    let scene: Scene;
    let player: PlayerChannel;
    let second: PlayerChannel;
    let time: Lockstep;
    const seen: Observation[] = [];

    const blockedMessage = () => 'A teleport block has been cast on you!';
    const secondChat = async () => (await second.look(1)).chat.map(line => line.text);

    const cast = async (): Promise<Observation[]> => {
        const other = (await player.look(6)).entities.find(
            entity => entity.type === 'player' && entity.name?.toLowerCase() === scene.secondUsername,
        )!;
        await player.openTab(6);
        await time.advance(1);
        await player.scroll(`widget:${(SPELLBOOK << 16) | TELE_BLOCK}`);
        await player.click(`widget:${(SPELLBOOK << 16) | TELE_BLOCK}`);
        await player.click(other.ref, 'Cast');
        return (await time.advance(5)).observations;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 53 });
        scene.placePlayer({
            at: FIRST,
            skills: SKILLS,
            inventory: [
                { itemId: LAW_RUNE, amount: RUNES },
                { itemId: CHAOS_RUNE, amount: RUNES },
                { itemId: DEATH_RUNE, amount: RUNES },
            ],
        });
        scene.placeSecondPlayer({
            at: SECOND,
            skills: SKILLS,
            inventory: [
                { itemId: LAW_RUNE, amount: RUNES },
                { itemId: AIR_RUNE, amount: RUNES },
                { itemId: FIRE_RUNE, amount: RUNES },
            ],
            settings: { autoRetaliateEnabled: false },
        });
        const begun = await scene.begin();
        player = begun.player;
        second = begun.second!;
        time = begun.time;

        // A spell can splash; cast until one lands, a cast each five ticks as the spell timer allows. Tele Block sits
        // below the fold of the spellbook, so the client scrolls it into view first, as a player does
        for (let casts = 0; casts < 10 && !(await secondChat()).includes(blockedMessage()); casts++) {
            seen.push(...(await cast()));
        }
    }, 300_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('tells the target who blocked them, and for how long', async () => {
        expect(await secondChat()).toContain(blockedMessage());
    });

    it('casts with its own animation and sounds as it is cast and as it lands', () => {
        expect(seen.some(observation => observation.type === 'self.animation' && Number(observation.id) === CAST_ANIMATION)).toBe(true);
        const sounds = seen
            .filter(observation => observation.type.startsWith('message.PlaySound'))
            .map(observation => Number(observation.soundId));
        expect(sounds).toEqual(expect.arrayContaining([CAST_SOUND, IMPACT_SOUND]));
    });

    it('tells the caster when the target is blocked already, and casts nothing', async () => {
        const runes = () => scene.world.findPlayer(scene.username)!.inventory.amount(LAW_RUNE);
        const before = runes();
        const again = await cast();
        const said = again.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => message);
        expect(said).toContain('That player is already being affected by this spell.');
        expect(again.some(({ type, id }) => type === 'self.animation' && Number(id) === CAST_ANIMATION)).toBe(false);
        expect(runes()).toBe(before);
    });

    it("stops the target's teleport where they stand, and keeps their runes", async () => {
        await second.openTab(6);
        await time.advanceAll(1);
        await second.click(`widget:${(SPELLBOOK << 16) | VARROCK_TELEPORT}`);
        await time.advanceAll(5);
        expect(scene.truthOf(scene.secondUsername).player.position).toEqual({ ...SECOND, level: 0 });
        expect(await secondChat()).toContain('A teleport block has been cast on you.');
        const law = scene.world.findPlayer(scene.secondUsername)!.inventory.items.find(item => item?.itemId === LAW_RUNE);
        expect(law?.amount).toBe(RUNES);
    });
});

/** The client offers the spell on a monster as well; the server refuses it with a line. */
describe('Tele Block on a goblin', () => {
    const AT = { x: 3222, y: 3218 };

    it('is refused with a line, and casts nothing', async () => {
        const scene = await Scene.create({ seed: 54 });
        try {
            scene.placePlayer({
                at: AT,
                skills: { magic: 85 },
                inventory: [LAW_RUNE, CHAOS_RUNE, DEATH_RUNE].map(itemId => ({ itemId, amount: RUNES })),
                settings: { autoRetaliateEnabled: false },
            });
            scene.removeNpcsInView(AT);
            await scene.spawnNpc('rs:goblin', { x: AT.x, y: AT.y + 3 }, 'SOUTH', { respawn: false });
            const { player, time } = await scene.begin();
            const goblin = (await player.look(6)).entities.find(({ type, name }) => type === 'npc' && name === 'Goblin')!;
            await player.openTab(6);
            await time.advance(1);
            await player.scroll(`widget:${(SPELLBOOK << 16) | TELE_BLOCK}`);
            await player.click(`widget:${(SPELLBOOK << 16) | TELE_BLOCK}`);
            await player.click(goblin.ref, 'Cast');
            const { observations } = await time.advance(5);
            const said = observations.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => message);
            expect(said).toContain("You can't use that against an NPC.");
            expect(observations.some(({ type, id }) => type === 'self.animation' && Number(id) === CAST_ANIMATION)).toBe(false);
            expect(scene.world.findPlayer(scene.username)!.inventory.amount(LAW_RUNE)).toBe(RUNES);
        } finally {
            await scene.destroy();
        }
    }, 240_000);
});
