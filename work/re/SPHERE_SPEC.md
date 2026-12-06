# Equip Sphere (#33, first slice)

Screen: `webapp/src/screens/spheres/` (`scene.ts`, `viewModel.ts`, `assets.ts`). Entry: Units menu -> Equip Sphere (`sphere_eqp`).

- **List** (`layout_item_sphere_eqp_list.csv`): one 640x150 `list_frame0` row per sphere copy: thumb, name, description. A free copy shows `x<count>` and an Equip button (`item_sphere_eqp/eqp_btn_label` on `sub_square2_btn`); a worn copy shows its wearer's icon, tapping it asks to take it off.
- **Unit picker** (`layout_item_sphere_eqp_select.csv`): unit grid with sort/filter; picking a unit sends the change. A marker shows how many spheres a unit already wears.
- **Request**: `ItemSphereEqp` `nodes[0].packed` = `frame1:frame2:unit:item1:item2` segments, one per changed unit, carrying the unit's whole resulting state. Frame `0` = server picks a free copy (the older species-only form), `-1` = no second slot. Server rules mirrored in `viewModel.ts`: second slot only when the unit earned it (frame2 != -1), the same sphere or two spheres of one `sphere_type` cannot share a unit. The reply is an empty ack, so the service re-reads GetUserInfo.
- **Battle**: an equipped sphere is a condition-free extra-skill style process list (`ItemMst.skill_type` "id,target@..." + `passive_skill_info` "params@..."); `setup.ts` `sphereSkill` feeds it to `resolveExtraPassives`, so it uses the same passive decoders as leader and extra skills (coverage = EXTRA_SKILLS.md).
- Not done: item edit (loadout) screen, item inventory/sell, crafting (ItemMix), town facilities; no wire test yet (needs spheres in a test account's warehouse).
