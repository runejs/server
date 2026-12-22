import { activeWorld } from '@engine/world';
import { type Player, Rights } from '@engine/world/actor/player/player';

export enum PrivateChatMode {
    PUBLIC = 0,
    FRIENDS = 1,
    OFF = 2,
}

/** What a friends list shows of a friend: 0 is Offline, else the world they are on. We have one. */
const OFFLINE = 0;
const OUR_WORLD = 1;

const nameOf = (player: Player): string => player.username.toLowerCase();

/**
 * Whether a player online shows as online to another (Lost City 377's FriendServerRepository.isVisibleTo): not to whom
 * they ignore, not with private chat off, and with it on friends only to whom they have on their own list. An
 * administrator sees everyone.
 */
const visibleTo = (viewer: Player, other: Player): boolean => {
    if (viewer.rights === Rights.ADMIN) {
        return true;
    }
    if (other.ignoreList.includes(nameOf(viewer))) {
        return false;
    }
    switch (other.settings.privateChatMode) {
        case PrivateChatMode.OFF:
            return false;
        case PrivateChatMode.FRIENDS:
            return other.friendsList.includes(nameOf(viewer));
        default:
            return true;
    }
};

/**
 * Who is online, as each friends list shows it. Whatever changes how a player shows (logging in or out, their private
 * chat, who is on their two lists) is told to everyone who has them as a friend, as Lost City's friend server does.
 */
export class PrivateMessaging {
    /** Tells a player how one of their friends shows. */
    private static tell(viewer: Player, friendName: string): void {
        const friend = activeWorld.findPlayer(friendName);
        viewer.outgoingPackets.updateFriendStatus(friendName, friend && visibleTo(viewer, friend) ? OUR_WORLD : OFFLINE);
    }

    /** Tells everyone who has the player as a friend how they show now. */
    private static tellFollowers(player: Player): void {
        const name = nameOf(player);
        for (const follower of activeWorld.playerList) {
            if (follower?.friendsList.includes(name)) {
                PrivateMessaging.tell(follower, name);
            }
        }
    }

    public static friendAdded(player: Player, friendName: string): void {
        PrivateMessaging.tell(player, friendName.toLowerCase());
        // With private chat on friends, the new friend may see the player from now on
        PrivateMessaging.tellFollowers(player);
    }

    /** A friend taken off the list, or a name put on or taken off the ignore list: who sees the player may have changed. */
    public static listsChanged(player: Player): void {
        PrivateMessaging.tellFollowers(player);
    }

    public static privateChatModeChanged(player: Player): void {
        PrivateMessaging.tellFollowers(player);
    }

    public static playerLoggedIn(player: Player): void {
        player.friendsList.forEach(friend => PrivateMessaging.tell(player, friend));
        PrivateMessaging.tellFollowers(player);
    }

    /** However the player left: by the button, a lost connection or the server. They are out of the world by now. */
    public static playerLoggedOut(player: Player): void {
        PrivateMessaging.tellFollowers(player);
    }
}
