#!/usr/bin/env python3
"""Expose seven archived Vortex dungeons via Forge JSON. Dry run unless --write."""

import argparse
import copy
import json
import os
from pathlib import Path
import shutil
import sys
import tempfile


DEPLOY = Path(__file__).resolve().parents[1] / "work/server-src/bf-private-server/server/deploy"
AREA, DUNGEON, MISSION = "VjCY7rX4", "MHx05sXt", "j28VNcUW"
LAND, PARENT, NEED, BANNER = "9C64Qwe0", "sHMai2ZG", "HSRhkf70", "21VKZo0E"
SEASONS_PAST = 100004
DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
# The first mission is the entry point. Other tiers retain their original clear requirements.
ROTATION = (
    (800021, 800021, "Moonlight Parade", (8312999, 8313999, 8314999)),
    (25530002, 25530004, "Treasure Keeper", (25530007,)),
    (800120, 800120, "Omni Arcanum", (8301151, 8301152, 8301153)),
    (801030, 801030, "Prosperity Brawl", (8310301, 8310302, 8310303, 8310304)),
    (800170, 800170, "Mythological Entities [Daily]", (8301700,)),
    (800128, 800128, "Summer Paradise", (8301281,)),
    (800180, 800180, "Treasure Paradise", (83018000,)),
)


def require(ok, message):
    if not ok:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def index(rows, key):
    result = {int(row[key]): row for row in rows}
    require(len(result) == len(rows), f"Duplicate IDs in {key}")
    return result


def table(deploy, server, name, key):
    """Read the effective table, including existing keyed replacements and deletions."""
    file = name + "_mst.json"
    base = read(deploy / "mst" / file)
    (wrapper,) = base
    rows = index(base[wrapper], key)
    path = server / "mst" / file
    overlay = read(path) if path.exists() else {
        "format": 1, "table": file, "key": [key], "wrapper": wrapper, "rows": [],
    }
    require(overlay.get("format") == 1 and overlay.get("table") == file
            and overlay.get("key", [key]) == [key] and overlay.get("wrapper", wrapper) == wrapper
            and set(overlay) <= {"format", "table", "wrapper", "key", "rows", "delete"},
            f"Cannot merge {path}: expected a keyed row overlay for {file}")
    replacements = index(overlay.get("rows", []), key)
    for item in overlay.get("delete", []):
        row_id = int(item[0] if isinstance(item, list) and len(item) == 1 else item)
        require(row_id not in replacements, f"{path}: ID {row_id} is both deleted and replaced")
        rows.pop(row_id)
    rows.update(replacements)
    return rows, overlay


def check_banners(areas, dungeons):
    """ServerCache drops a leaf when an earlier Vortex leaf has the same banner set."""
    reachable = {aid for aid, a in areas.items() if a[LAND] == "99" and 0 < aid < 200000}
    selected = {aid for aid, _, _, _ in ROTATION}
    reachable.update(selected)
    # ServerCache follows at most eight parent links.
    for _ in range(8):
        reachable |= {aid for aid, a in areas.items() if a[LAND] == "99" and int(a[PARENT] or 0) in reachable}
    parents = {int(a[PARENT]) for a in areas.values() if a[PARENT]}
    banners = {}
    for row in dungeons.values():
        aid = int(row[AREA])
        if row[LAND] == "99" and aid in reachable and aid not in parents:
            banners.setdefault(aid, []).append(row[BANNER])
    for aid in selected:
        require(len(banners.get(aid, [])) == 1 and banners[aid][0]
                and not any(other != aid and b == banners[aid] for other, b in banners.items()),
                f"Area {aid} needs its own Vortex banner")


def plan(deploy, balance):
    server = balance / "server"
    areas, overlay = table(deploy, server, "area", AREA)
    dungeons, _ = table(deploy, server, "dungeon", DUNGEON)
    missions, _ = table(deploy, server, "mission", MISSION)
    keys, _ = table(deploy, server, "dungeon_key", "16KMNJLb")
    battles = index(read(deploy / "archive/mission.json"), "id")
    units = index(read(deploy / "archive/unit.json"), "id")
    area_path, rules_path = server / "mst/area_mst.json", server / "rules.json"
    rules = read(rules_path) if rules_path.exists() else {"format": 1}
    require(rules.get("format") == 1, f"{rules_path}: expected format 1")
    before = {area_path: copy.deepcopy(overlay), rules_path: copy.deepcopy(rules)}
    by_rule = {}
    for group in ("squads", "unlocks", "schedules"):
        for rule in rules.get(group, []):
            require(rule["id"] not in by_rule, f"Duplicate rule {rule['id']}")
            by_rule[rule["id"]] = (group, rule)
    parent = areas[SEASONS_PAST]
    require(parent[LAND] == "99" and parent["V84mzqoX"] == "Seasons Past"
            and parent[PARENT] in (None, "", "0"), "Expected the Seasons Past Vortex root")
    check_banners(areas, dungeons)
    rows = overlay.setdefault("rows", [])
    positions = {int(row[AREA]): i for i, row in enumerate(rows)}
    for i, (aid, did, name, mids) in enumerate(ROTATION):
        a, d = areas[aid], dungeons[did]
        require(a[LAND] == d[LAND] == "99" and a["V84mzqoX"] == d["bWsLFP96"] == name
                and a[NEED] == d[NEED] == "0",
                f"Unexpected Vortex area/dungeon or unlock requirement for {name}")
        require(a[PARENT] in (None, "", "0", str(SEASONS_PAST))
                and not any(r[PARENT] == str(aid) for r in areas.values()), f"Area {aid} is not an eligible leaf")
        require([k for k, r in dungeons.items() if int(r[AREA]) == aid] == [did]
                and not any(r[DUNGEON] == str(did) for r in keys.values()), f"Unexpected dungeon(s) or key in {aid}")
        require({k for k, r in missions.items() if int(r[DUNGEON]) == did} == set(mids),
                f"Mission list changed in {did}")
        for j, mid in enumerate(mids):
            m, b = missions[mid], battles[mid]
            require(m[LAND] == "99" and int(m[AREA]) == aid and int(m[NEED]) == (mids[j-1] if j else 0),
                    f"Mission {mid} has unexpected geography or prerequisites")
            require(b["stages"] and all(s["battle_monsters"] and all(
                enemy["hp"] > 0 and enemy["unit_id"] in units for enemy in s["battle_monsters"]
            ) for s in b["stages"]), f"Mission {mid} has incomplete archived battles")
        day = DAYS[i]
        # Forge spans are UTC. Midnight in the server image's Asia/Tokyo is 15:00 UTC the previous day.
        rule = {"id": f"daily-vortex-{did}", "areas": [aid], "weekly": [{
            "from": DAYS[i-1][:3].lower() + " 15:00", "to": day[:3].lower() + " 15:00",
        }], "message": f"{name} opens on {day} (Japan time)."}
        require(by_rule.get(rule["id"], ("schedules", rule)) == ("schedules", rule),
                f"Conflicting definition for {rule['id']}")
        for group, other in by_rule.values():
            if group == "schedules" and other["id"] != rule["id"]:
                require(aid not in other.get("areas", []) and did not in other.get("dungeons", [])
                        and set(mids).isdisjoint(other.get("missions", [])),
                        f"Schedule {other['id']} already controls {name}")
        if rule["id"] not in by_rule:
            rules.setdefault("schedules", []).append(rule)
        replacement = {**a, PARENT: str(SEASONS_PAST)}
        if aid in positions:
            rows[positions[aid]] = replacement
        elif a != replacement:
            rows.append(replacement)
        print(f"{day:9} {name} — area {aid}, dungeon {did}, missions {', '.join(map(str, mids))}")
    return {p: obj for p, obj in ((rules_path, rules), (area_path, overlay)) if obj != before[p]}


def apply(balance, changes):
    # Save the whole previous files together before publishing either change.
    balance.mkdir(parents=True, exist_ok=True)
    backup = Path(tempfile.mkdtemp(prefix="daily-dungeons-backup-", dir=balance))
    print(f"Backup: {backup}")
    staged, published = {}, []
    try:
        for path, obj in changes.items():
            saved = backup / path.relative_to(balance)
            saved.parent.mkdir(parents=True, exist_ok=True)
            if path.exists():
                shutil.copy2(path, saved)
            else:
                saved.with_suffix(".json.absent").touch()
            path.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf-8") as f:
                staged[path] = Path(f.name)
                json.dump(obj, f, ensure_ascii=False, indent=2)
                f.write("\n")
            os.chmod(staged[path], path.stat().st_mode & 0o777 if path.exists() else 0o644)
        for path, tmp in staged.items():
            os.replace(tmp, path)
            published.append(path)
            print(f"Applied {path}")
    except OSError:
        for path in reversed(published):
            saved = backup / path.relative_to(balance)
            if saved.exists():
                shutil.copy2(saved, path)
            else:
                path.unlink()
        raise
    finally:
        for tmp in staged.values():
            tmp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--deploy", type=Path, default=DEPLOY, help="source deploy directory with mst/ and archive/")
    parser.add_argument("--balance", type=Path, help="active Forge balance root (default: DEPLOY/balance)")
    parser.add_argument("--write", action="store_true", help="back up and apply the validated plan")
    args = parser.parse_args()
    balance = args.balance or args.deploy / "balance"
    changes = plan(args.deploy, balance)
    if not changes:
        print("Already applied.")
    elif args.write:
        apply(balance, changes)
    else:
        for path in changes:
            print(f"Dry run: would {'update' if path.exists() else 'create'} {path}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError) as e:
        sys.exit(f"Daily dungeons: {e}")
