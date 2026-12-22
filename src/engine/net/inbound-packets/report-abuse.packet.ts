import type { PacketData } from '@engine/net/inbound-packet-handler';
import { longToString } from '@engine/util/strings';
import { activeWorld } from '@engine/world';
import { type Player, Rights } from '@engine/world/actor/player/player';
import { logger } from '@runejs/common';

/** The rules of the 435's own form (interface 314), in the order the client numbers them from 0. */
const RULES = [
    'Offensive language',
    'Item scamming',
    'Password scamming',
    'Bug abuse',
    'Jagex staff impersonation',
    'Account sharing/trading',
    'Macroing',
    'Multiple logging in',
    'Encouraging others to break rules',
    'Misuse of customer support',
    'Advertising / website',
    'Real world item trading',
    'Asking for personal details',
];

/** The tick of each player's last report: Lost City takes one a tick. */
const lastReport = new WeakMap<Player, number>();

/** A filled-in Report Abuse form: who, which rule, and whether a moderator asked for a mute. It goes to the server's log. */
const reportAbusePacket = (player: Player, { buffer }: PacketData): void => {
    const offender = longToString(BigInt(buffer.get('LONG')));
    const rule = buffer.get('BYTE');
    const mute = buffer.get('BYTE') === 1 && player.rights >= Rights.MOD;
    if (!offender || !RULES[rule] || lastReport.get(player) === activeWorld.currentTick) {
        return;
    }
    lastReport.set(player, activeWorld.currentTick);
    logger.warn(
        `Abuse report: ${player.username} reports ${offender} for ${rule + 1}: ${RULES[rule]}` +
            `${mute ? ', asking for a 48 hour mute' : ''} @ ${player.position.key}`,
    );
    player.sendMessage('Thank-you, your abuse report has been received');
};

export default {
    opcode: 202,
    size: 10,
    handler: reportAbusePacket,
};
