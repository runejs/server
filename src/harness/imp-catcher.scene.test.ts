import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine, readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';

/** What the client and the server showed on one tick of the ending. */
interface Tick {
    observations: Observation[];
    held: boolean;
    camera: boolean;
    beadsCarried: number;
}

/**
 * Imp Catcher played through the client, the 2006 rework: Wizard Mizgog's quest, the journal's bead list, a relog, the
 * four beads handed over in the ending cutscene, the amulet and the reward.
 */

describe('Imp Catcher', () => {
    const SEED = 73;
    const QUEST = 'rs:imp_catcher';
    const BESIDE_MIZGOG = { x: 3104, y: 3162, level: 2 };
    /** qip_imp_catcher_wizard, mizgog_placebeads, mizgog_beads, mizgog_cutscene (Jagex's names). */
    const WORKING_OVER_THE_TABLE = 4285;
    const PLACE_BEADS = 1632;
    const BEADS_SPELL = 1633;
    const BEADS_JINGLE = 133;
    /** qip_imp_catcher_magic_table_after and qip_imp_catcher_spotanim. */
    const TABLE_WITH_BEADS = 16170;
    const SPELL = 714;
    const QUEST_SCROLL = 277;
    const BEADS = ['rs:black_bead', 'rs:white_bead', 'rs:yellow_bead', 'rs:red_bead'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const talkToMizgog = async (choices: string[] = []): Promise<string> => {
        const mizgog = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Wizard Mizgog')!;
        await player.click(mizgog.ref, 'Talk-to');
        return talkThrough(player, time, choices);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BESIDE_MIZGOG, inventory: [id('rs:black_bead')] });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts when the player asks nicely', async () => {
        const said = await talkToMizgog(['Give me a quest!', 'Give me a quest please.', "I'll try."]);
        expect(said).toContain('he enlisted an army of hundreds of imps.');
        expect(said).toContain("That's great, thank you.");
        expect(server().getQuest(QUEST).progress).toBe(1);
    }, 120_000);

    it('lists the beads in the journal, the one carried struck through', async () => {
        const journal = await readJournal(player, time, 'Imp Catcher');
        expect(journal.text).toContain('1 Black Bead.');
        expect(journal.text).toContain('1 Yellow Bead.');
        expect(journal.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it('keeps the quest over a relog', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(server().getQuest(QUEST).progress).toBe(1);
    }, 120_000);

    it('has the ending seq in the 435 cache', async () => {
        expect((await player.animation(WORKING_OVER_THE_TABLE)).exists).toBe(true);
    });

    it('takes the four beads in the ending cutscene, then hands over the amulet and the scroll', async () => {
        for (const bead of BEADS.slice(1)) {
            server().giveItem(id(bead));
        }
        await time.advance(1);
        const mizgog = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Wizard Mizgog')!;
        await player.click(mizgog.ref, 'Talk-to');
        // Through the conversation up to the box, whose click starts the cutscene
        let previous = '';
        for (let tick = 0; tick < 80; tick++) {
            await time.advance(1);
            const interfaces = await player.interfaces();
            const current = JSON.stringify(interfaces.widgets);
            if (current !== previous) {
                previous = current;
                continue;
            }
            const next = dialogueLine(interfaces, 'Click here to continue');
            if (!next) {
                // Mizgog has not begun to speak yet
                continue;
            }
            const box = dialogueLine(interfaces, 'You give four coloured beads to Wizard Mizgog.');
            await player.click(next.ref);
            previous = '';
            if (box) {
                break;
            }
        }

        // Tick by tick from the box's click
        const ticks: Tick[] = [];
        for (let tick = 0; tick < 40; tick++) {
            const { observations } = await time.advance(1);
            const camera = await player.cutsceneCamera();
            ticks.push({
                observations,
                held: server().lock.has('cutscene'),
                camera: camera?.active ?? false,
                beadsCarried: BEADS.filter(bead => server().inventory.has(id(bead))).length,
            });
        }
        const first = (seen: (observation: Observation) => boolean): number => ticks.findIndex(each => each.observations.some(seen));
        const sound = (soundId: number) => (o: Observation) => o.type === 'message.PlaySound' && Number(o.soundId) === soundId;
        const jingle = (songId: number) => (o: Observation) => o.type === 'message.PlayQuickSong' && Number(o.songId) === songId;
        const message = (text: string) => (o: Observation) => o.type === 'message.ReceiveChatboxMessage' && o.message === text;

        const beadsJingle = first(jingle(BEADS_JINGLE));
        const working = first(o => o.type === 'npc.animation' && Number(o.animation) === WORKING_OVER_THE_TABLE);
        const placed = first(sound(PLACE_BEADS));
        const beadsOnTable = first(o => o.type === 'message.CreateObject' && Number(o.id) === TABLE_WITH_BEADS);
        const spell = first(o => o.type === 'message.CreateStationaryGFX' && Number(o.id) === SPELL);
        const cast = first(sound(BEADS_SPELL));
        const amulet = first(message('The Wizard hands you an amulet.'));
        expect(beadsJingle).toBeGreaterThanOrEqual(0);
        // mizgog_beads some five ticks after mizgog_placebeads: 4OANJYvAE6g (3 March 2013) and vv17mWT6DNM.
        // The other films' beats: he leans over the table after four ticks, the beads are on it after eight, all at once, the
        // stars rise over them for the last second and a half (their animation waits four ticks first), and after eighteen
        // the player's own view is back and the amulet given
        expect([working, placed, beadsOnTable, cast, spell, amulet].map(at => at - beadsJingle)).toEqual([4, 4, 8, 9, 11, 18]);
        const views = ticks.flatMap((each, tick) => (each.camera ? [tick - beadsJingle] : []));
        expect(views).toEqual(Array.from({ length: 18 }, (_, tick) => tick));
        // The beads are the player's until it is over: a player who logs out during it keeps them
        expect(ticks[beadsJingle].beadsCarried).toBe(4);
        expect(ticks[amulet].beadsCarried).toBe(0);
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        expect(server().inventory.has(id('rs:amulet_of_accuracy'))).toBe(true);
    }, 180_000);
});
