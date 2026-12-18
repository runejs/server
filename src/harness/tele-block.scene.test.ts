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
    let second: PlayerChannel;
    let time: Lockstep;
    const seen: Observation[] = [];

    const blockedMessage = () => `A Tele Block has been cast on you by ${scene.username}. It will expire in 5 minutes.`;
    const secondChat = async () => (await second.look(1)).chat.map(line => line.text);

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
        second = begun.second!;
        time = begun.time;

        // A spell can splash; cast until one lands, a cast each five ticks as the spell timer allows. Tele Block sits
        // below the fold of the scrolling spellbook and the harness client cannot scroll it, so the cast is handed to
        // the server as the client's magic-on-player packet hands it: everything after is the game's own
        const caster = scene.world.findPlayer(scene.username)!;
        const target = scene.world.findPlayer(scene.secondUsername)!;
        for (let casts = 0; casts < 10 && !(await secondChat()).includes(blockedMessage()); casts++) {
            caster.actionPipeline.call('magic_on_player', caster, target, SPELLBOOK, TELE_BLOCK);
            seen.push(...(await time.advance(5)).observations);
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
        const sounds = seen.filter(observation => observation.type === 'message.PlaySound').map(observation => Number(observation.soundId));
        expect(sounds).toEqual(expect.arrayContaining([CAST_SOUND, IMPACT_SOUND]));
    });

    it("stops the target's teleport where they stand, and keeps their runes", async () => {
        await second.openTab(6);
        await time.advanceAll(1);
        await second.click(`widget:${(SPELLBOOK << 16) | VARROCK_TELEPORT}`);
        await time.advanceAll(5);
        expect(scene.truthOf(scene.secondUsername).player.position).toEqual({ ...SECOND, level: 0 });
        expect(await secondChat()).toContain('A magical force stops you from teleporting.');
        const law = scene.world.findPlayer(scene.secondUsername)!.inventory.items.find(item => item?.itemId === LAW_RUNE);
        expect(law?.amount).toBe(RUNES);
    });
});
