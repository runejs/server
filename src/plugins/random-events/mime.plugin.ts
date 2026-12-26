import type { ButtonAction } from '@engine/action/pipe/button.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { unlockEmote } from '@plugins/buttons/player-emotes.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { walkOver } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { addRandomEvent } from './core/events';
import { FOR_ONE_WHO_HAS_ALL, oneOf, owns, single } from './core/rewards';
import { type Gift, type Stay, roomEvent, stayIn, things } from './core/rooms';

/**
 * The mime, to whose stage the Mysterious Old Man takes a player: the light goes to the mime, who does something; then to the player,
 * who does the same, by the window's eight names. Four right ones, and they are back.
 *
 * Which light is on whom, the emotes and every tick are recorded in OSRS (75, 127, 1098, 1104, 1150 and 1885: a round is always 29
 * ticks), and the window is the cache's. "You guess what he is doing. After he is done the spotlight will turn to you ... if you
 * clicked right you will put your hand in the air, if wrong the spotlight turns back to the mime" (RuneHQ, 28 May 2006).
 *
 * The rewards are RuneHQ's: "it takes 7 mimes to gain the full set of clothes and emotes": the four emotes, the mask, the top with the
 * boots, the gloves with the legs, in no order; then 500 coins. OSRS gives one piece of clothing at a time.
 *
 * That four right ones are enough, that a wrong one costs only its round, that a round lasts as long, and the line in the chatbox are on
 * a film of 25 July 2006 (sfgh3eU579A), from the first light to the reward.
 */
const KEY = 'mime';
const MIME = 'rs:mime';
const OLD_MAN = 'rs:mysterious_old_man';
const WINDOW = 188;
const RIGHT_ONES = 4;

const BOW = 858;
const CHEER = 862;
const CRY = 860;
/** The window's parts, and the emote each names. */
const EMOTES = new Map([
    [2, 860],
    [3, 857],
    [4, 861],
    [5, 866],
    [6, 1130],
    [7, 1129],
    [8, 1128],
    [9, 1131],
]);

/** One round, by the ticks from the light on the mime. */
const Round = { MIME_ACTS: 2, MIME_BOWS: 8, ASKS: 10, LENGTH: 29 };
const ACT_TICKS = 7;
const LEAVES_TICKS = 2;

const LIGHT = { ON: 1136, OFF: 1135 };
/** The two spotlights hang over the stage, a floor up on the map and on the player's in the client. */
const spotlight = (x: number, orientation: number): LandscapeObject => ({ objectId: 3644, x, y: 4761, level: 0, type: 10, orientation });
const OVER_PLAYER = spotlight(2007, 0);
const OVER_MIME = spotlight(2010, 2);

const lightOn = ({ player: { instance } }: Stay, whom: 'mime' | 'player'): void => {
    instance.animateGameObject(OVER_PLAYER, whom === 'player' ? LIGHT.ON : LIGHT.OFF);
    instance.animateGameObject(OVER_MIME, whom === 'mime' ? LIGHT.ON : LIGHT.OFF);
};

const answers = new WeakMap<Stay, (emote: number) => void>();

/** The window, until one of its names is clicked. One who closes it has it again. */
const asks = async (stay: Stay): Promise<number> => {
    const { player } = stay;
    let answer: number | undefined;
    answers.set(stay, emote => {
        answer = emote;
    });
    while (answer === undefined) {
        if (!player.interfaceState.widgetOpen('chatbox', WINDOW)) {
            player.interfaceState.openWidget(WINDOW, { slot: 'chatbox' });
        }
        await stay.ticks(1);
    }
    answers.delete(stay);
    player.interfaceState.closeAllSlots();
    return answer;
};

const round = async (stay: Stay): Promise<{ right: boolean; took: number }> => {
    const { player, host: mime } = stay;
    const emote = oneOf([...EMOTES.values()]);
    lightOn(stay, 'mime');
    await stay.ticks(Round.MIME_ACTS);
    mime.playAnimation(emote);
    await stay.ticks(Round.MIME_BOWS - Round.MIME_ACTS);
    mime.playAnimation(BOW);
    lightOn(stay, 'player');
    await stay.ticks(Round.ASKS - Round.MIME_BOWS);
    const asked = player.tickQueue.currentTick;
    const copied = await asks(stay);
    player.playAnimation(copied);
    await stay.ticks(ACT_TICKS);
    const right = copied === emote;
    player.playAnimation(right ? CHEER : CRY);
    return { right, took: Round.ASKS + player.tickQueue.currentTick - asked };
};

interface Reward {
    has: (player: Player) => boolean;
    gives: Gift;
}

const emoteReward = (name: string, shown: string): Reward => ({
    has: player => (player.savedMetadata.unlockedEmotes ?? []).includes(name),
    gives: player => {
        unlockEmote(player, name);
        return () => void dialogue([player], [text => `You can now use the ${shown} emote!`]);
    },
});
const clothes = (...pieces: string[]): Reward => ({
    has: player => pieces.every(piece => owns(player, piece)),
    gives: player => things(...pieces.filter(piece => !owns(player, piece)).map(single))(player),
});

const REWARDS: Reward[] = [
    emoteReward('GLASS WALL', 'Glass Wall'),
    emoteReward('GLASS BOX', 'Glass Box'),
    emoteReward('CLIMB ROPE', 'Climb Rope'),
    emoteReward('LEAN', 'Lean'),
    clothes('rs:mime_mask'),
    clothes('rs:mime_top', 'rs:mime_boots'),
    clothes('rs:mime_gloves', 'rs:mime_legs'),
];

const ON_STAGE = new Position(2008, 4762, 0);

addRandomEvent(
    roomEvent({
        key: KEY,
        taker: { npc: OLD_MAN, says: player => `Aha, you're required ${player.displayName}!` },
        lands: new Position(2008, 4764, 0),
        bounds: { x: 2008, y: 4762, w: 1, h: 3, level: 0 },
        cast: [
            { npc: MIME, at: new Position(2011, 4762, 0), face: 'SOUTH' },
            { npc: 'rs:strange_watcher:1059', at: new Position(2006, 4755, 0), face: 'NORTH' },
            { npc: 'rs:strange_watcher:1058', at: new Position(2012, 4754, 0), face: 'NORTH' },
            { npc: 'rs:strange_watcher', at: new Position(2015, 4756, 0), face: 'NORTH' },
        ],
        // Both in the tick of the landing, his box in other words than the line: OSRS, all six recordings
        beginsAfter: 0,
        givesAtOnce: true,
        plays: async stay => {
            const { player } = stay;
            const wanted = "You need to copy the mime's performance, then you'll";
            player.sendMessage(`${wanted} return to where you were.`);
            await stay.until(
                dialogue([player, { npc: OLD_MAN, key: 'man' }], [man => [Mood.neutral, `${wanted} be returned to where you were.`]]),
            );
            // Both tiles in the one tick, whatever their pace: four recordings of four. The stage is a bridge nobody walks on by themselves
            const { x, y } = player.position;
            void walkOver(player, ON_STAGE.x - x, ON_STAGE.y - y, 'run');
            for (let right = 0; ; ) {
                const { right: wasRight, took } = await round(stay);
                right += wasRight ? 1 : 0;
                if (right === RIGHT_ONES) {
                    break;
                }
                // The next round is due a whole number of rounds after this one, however long they thought
                await stay.ticks(Round.LENGTH - (took % Round.LENGTH));
            }
            await stay.ticks(LEAVES_TICKS);
            const missing = REWARDS.filter(reward => !reward.has(player));
            return missing.length > 0 ? oneOf(missing).gives : things(FOR_ONE_WHO_HAS_ALL);
        },
    }),
);

const answered = ({ player, buttonId }: ButtonAction): void => {
    const stay = stayIn(player, KEY);
    const emote = EMOTES.get(buttonId);
    if (stay && emote !== undefined) {
        answers.get(stay)?.(emote);
    }
};

export default {
    pluginId: 'rs:random_event_mime',
    hooks: [{ type: 'button', widgetId: WINDOW, buttonIds: [...EMOTES.keys()], handler: answered }],
} satisfies ContentPlugin;
