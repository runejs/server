import { gameId } from '@engine/config/item-keys';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { trainedTo } from './util/trained-to';

const LOOM = { id: 8717, x: 3039, y: 3287 };
const CHOOSER = 304;
const WEAVING = 2270; // farming_useloom
const LOOM_WEAVE = 2587;

/**
 * Weaving at the loom in the farmhouse south of Falador, as a player does it: strips of cloth, a sack and a basket, at
 * the rhythm an OSRS loom is recorded at (dialogue/cap3467 t6724-6742).
 */
describe('the loom', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const count = (key: string) => self().inventory.items.filter(item => item?.itemId === gameId(key)).length;
    const xp = () => self().skills.crafting.exp;
    const give = (key: string, amount: number) => {
        self().inventory.clear();
        for (let each = 0; each < amount; each++) {
            self().giveItem(gameId(key));
        }
    };

    /** Weave, then a link of the box: a product's row (0 to 2), its last child Make 1, the one before Make 5. */
    const weave = async (row: number, make: 1 | 5) => {
        await player.click(`object:${LOOM.id}@${LOOM.x},${LOOM.y}`, 'Weave');
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.chatbox !== CHOOSER; tick++) {
            await time.advance(1);
        }
        await player.click(`widget:${(CHOOSER << 16) | (8 + row * 4 - (make === 5 ? 1 : 0))}`);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 109 });
        scene.placePlayer({ at: { x: 3039, y: 3289 }, skills: { crafting: 36 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('weaves strips of cloth: the animation and sound at the choice and with each piece, one every three ticks', async () => {
        // Wool for three, with Make 5
        give('rs:ball_of_wool', 14);
        const before = xp();
        const at = () => scene.world.currentTick;
        const animations: number[] = [];
        const sounds: number[] = [];
        const pieces: number[] = [];
        let chosen = -1;
        const animation = jest.spyOn(self(), 'playAnimation').mockImplementation(id => {
            if (id === WEAVING) {
                animations.push(at());
            }
        });
        const sound = jest.spyOn(self().outgoingPackets, 'playSound').mockImplementation((id, _plays, delay) => {
            if (id === LOOM_WEAVE && delay === 2) {
                sounds.push(at());
            }
        });
        const addExp = self().skills.addExp.bind(self().skills);
        const gained = jest.spyOn(self().skills, 'addExp').mockImplementation((skill, exp) => {
            pieces.push(at());
            addExp(skill, exp);
        });
        try {
            await player.click(`object:${LOOM.id}@${LOOM.x},${LOOM.y}`, 'Weave');
            for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.chatbox !== CHOOSER; tick++) {
                await time.advance(1);
            }
            void self()
                .interfaceState.widgetClosed('chatbox')
                .then(() => {
                    chosen = at();
                });
            await player.click(`widget:${(CHOOSER << 16) | 7}`);
            await time.advance(14);
        } finally {
            animation.mockRestore();
            sound.mockRestore();
            gained.mockRestore();
        }
        expect(count('rs:strip_of_cloth')).toBe(3);
        expect(count('rs:ball_of_wool')).toBe(2);
        expect(xp() - before).toBeCloseTo(36);
        expect(animations.map(tick => tick - chosen)).toEqual([0, 3, 6]);
        expect(sounds).toEqual(animations);
        expect(pieces.map(tick => tick - chosen)).toEqual([3, 6, 9]);
    });

    it('weaves an empty sack from four jute fibres and a basket from six willow branches', async () => {
        give('rs:jute_fibre', 4);
        let before = xp();
        await weave(1, 1);
        await time.advance(6);
        expect([count('rs:empty_sack'), count('rs:jute_fibre')]).toEqual([1, 0]);
        expect(xp() - before).toBeCloseTo(38);

        give('rs:willow_branch', 6);
        before = xp();
        await weave(2, 1);
        await time.advance(6);
        expect([count('rs:basket'), count('rs:willow_branch')]).toEqual([1, 0]);
        expect(xp() - before).toBeCloseTo(56);
    });

    it('weaves nothing below the level', async () => {
        trainedTo(self(), 'crafting', 35);
        give('rs:willow_branch', 6);
        await weave(2, 1);
        await time.advance(6);
        expect([count('rs:basket'), count('rs:willow_branch')]).toEqual([0, 6]);
    });
});
