import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/** Brother Jered: the blessing that finishes a holy symbol, and the Skillcape of Prayer. */
describe('Brother Jered', () => {
    const HELP = 'What can you do to help a bold adventurer like myself?';

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let jered: Npc;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.amount(gameId(key));

    const talkTo = async (choices: string[]): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const seen = (await player.look(10)).entities.find(entity => entity.type === 'npc' && entity.index === jered.worldIndex)!;
        await clickInView(player, time, seen.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices);
        await time.advance(2);
        return said;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 120 });
        // Where he stands in the world, upstairs in the monastery
        jered = await scene.spawnNpc('rs:brother_jered', { x: 3046, y: 3488, level: 1 }, 'SOUTH');
        scene.placePlayer({ at: { x: 3046, y: 3486, level: 1 }, skills: { prayer: 31 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('tells of holy symbols and of the cape, and answers a praise', async () => {
        expect(await talkTo([HELP, 'Tell me about holy symbols.'])).toContain('then I can bless it.');
        const said = await talkTo([
            HELP,
            'Tell me about the Skillcape of Prayer.',
            'Yes, what else can you do for a bold adventurer like myself?',
            'Tell me about holy symbols.',
        ]);
        expect(said).toContain('the ability to briefly fly!');
        expect(said).toContain('If you have a silver star');
        expect(await talkTo(['Praise be to Saradomin!'])).toContain('Praise he who brings life to this world.');
    });

    it('blesses a star once it has a string, one at a time', async () => {
        self().giveItem(gameId('rs:unstrung_symbol'));
        expect(await talkTo([HELP])).toContain('if you put a string on that holy symbol');
        self().inventory.clear();
        self().giveItem(gameId('rs:unblessed_symbol'));
        self().giveItem(gameId('rs:unblessed_symbol'));
        await talkTo([HELP, 'None of those, thanks.']);
        expect(held('rs:holy_symbol')).toBe(0);
        const said = await talkTo([HELP, 'Bless star, please.']);
        expect(said).toContain('He softly chants. Jered passes you the holy symbol.');
        expect([held('rs:unblessed_symbol'), held('rs:holy_symbol')]).toEqual([1, 1]);
    });

    it('sells the Skillcape of Prayer to a master, who may still have a star blessed', async () => {
        self().skills.setExp('prayer', self().skills.getExpForLevel(99));
        self().skills.setLevel('prayer', 99);
        await talkTo([HELP, 'Bless star, please.']);
        expect([held('rs:unblessed_symbol'), held('rs:holy_symbol')]).toEqual([0, 2]);
        const donate = [
            HELP,
            'Yes, please. So few people have Skillcapes of Prayer!',
            "I am always happy to contribute towards the monastery's upkeep.",
        ];
        expect(await talkTo(donate)).toContain('Well, come back and see me when you do.');
        self().giveItem({ itemId: gameId('rs:coins'), amount: 99_001 });
        expect(await talkTo(donate)).toContain('Wear that cape with pride my friend.');
        expect([held('rs:prayer_cape'), held('rs:prayer_hood'), held('rs:coins')]).toEqual([1, 1, 1]);
    });
});
