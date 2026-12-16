Two small mods the harness boots with (mods.scene.test.ts): `harness_pack`, with an item, an item spawn and a hook,
and `harness_addon`, which depends on it, names its item in a shop of its own, and adds a hook of its own. A scene
points the server's `modsDir` here; a server never loads them otherwise.
