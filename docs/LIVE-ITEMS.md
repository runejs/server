# Live items

Items can change on a running server, without a restart and without a client update: what the client draws is sent
to it as definitions, in a packet of their own.

- [Items added live](#items-added-live)
- [Items edited live](#items-edited-live)
- [What the client is sent](#what-the-client-is-sent)

## Items added live

`item_add` adds a static item while the server runs: an `rs:` item, or one in a mod's namespace given outright. Each
is a full item config, as an entry in `data/config/items` would be; a clone is copied whole when it is made, so a
later change to its source never changes it. It is judged as a static item is before anything is written (an
equipment slot's range is an error, a bonus above the best of its slot a warning).

Additions are kept beside the quest canon in `item-additions.json`, not in the item files: they survive restarts and
travel with the canon, and stay live-only until someone runs `items fold-additions` on a copy, which moves their
configs into `data/config/items/added/`. Their numbers come from the item registry, as every item's does: the lowest
no item holds (see [MODS.md](MODS.md#numbering)). A number once given is its key's for good, as saves and clients may
hold it, and a renamed item keeps its old key as an alias, so a save that names it still loads.

## Items edited live

`item_edit` changes an existing static item on the running server: its server facts apply at once, and what the
client draws goes out again as a definition. Edits are kept beside the canon in `item-edits.json` and applied on
every start.

## What the client is sent

A client that reports the definitions feature is sent the definition of each live item (and each dynamic quest's
items) before it needs one. A client without the feature cannot draw items no cache has: once the world has any (a
quest's, or one added live), it is told to update and turned away. An edited item it still draws, as its cache has
it.
