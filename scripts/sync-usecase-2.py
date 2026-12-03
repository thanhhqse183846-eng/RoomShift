"""Sync the reviewed usecase_2 manifest to its verified GitHub Project.

Default mode reads and reports a plan. --apply creates only missing marked issues,
adds them to Project #6 and fills only blank metadata on marked items.
Existing issue bodies, assignees, lifecycle states and project values are preserved.
All CLI subprocesses go through rtk. Authentication stays in gh/keyring.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "docs/product/github/usecase-2-backlog.json"
RECEIPT = ROOT / "docs/product/github/usecase-2-sync.json"
REPO = "thanhhqse183846-eng/RoomShift"
OWNER = "thanhhqse183846-eng"
PROJECT = "PVT_kwHOEIlAx84BuE2l"


def gh(*args: str, payload: dict | None = None):
    with tempfile.TemporaryDirectory(prefix="roomshift-sync-") as temp:
        argv = ["rtk", "proxy", "gh", *args]
        if payload is not None:
            request = Path(temp) / "request.json"
            request.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            argv.extend(["--input", str(request)])
        result = subprocess.run(argv, cwd=ROOT, capture_output=True, encoding="utf-8")
        if result.returncode:
            # gh API errors do not include credentials; never print auth configuration.
            raise RuntimeError(f"gh {' '.join(args[:3])} failed: {result.stderr.strip()} {result.stdout[:1000]}")
        return json.loads(result.stdout) if result.stdout.strip() else None


def graphql(query: str):
    # Retry only reads and idempotent field assignments, never issue creation.
    for attempt in range(3):
        try:
            response = gh("api", "graphql", payload={"query": query})
            break
        except RuntimeError as error:
            safe = query.lstrip().startswith("query") or "updateProjectV2ItemFieldValue" in query
            transient = any(code in str(error) for code in ("HTTP 502", "HTTP 503", "HTTP 504"))
            if not safe or not transient or attempt == 2:
                raise
            time.sleep(2 ** attempt)
    if response.get("errors"):
        raise RuntimeError(json.dumps(response["errors"], ensure_ascii=False))
    return response["data"]


def issue_list():
    pages = gh("api", f"repos/{REPO}/issues?state=all&per_page=100", "--paginate", "--slurp")
    return [issue for page in pages for issue in page if "pull_request" not in issue]


def read_items(ids):
    query = """query {
      nodes(ids: __IDS__) {
        ... on ProjectV2Item {
          id
          content { ... on Issue { url } }
          fieldValues(first: 30) {
            nodes {
              ... on ProjectV2ItemFieldNumberValue {
                number
                field { ... on ProjectV2Field { name } }
              }
              ... on ProjectV2ItemFieldSingleSelectValue {
                name
                field { ... on ProjectV2SingleSelectField { name } }
              }
            }
          }
        }
      }
    }""".replace("__IDS__", json.dumps(ids))
    return graphql(query)["nodes"]


def issue_membership(issue_node_id):
    query = "query{node(id:" + json.dumps(issue_node_id) + "){... on Issue{projectItems(first:100){nodes{id project{id}}}}}}"
    nodes = graphql(query)["node"]["projectItems"]["nodes"]
    return next((item for item in nodes if item["project"]["id"] == PROJECT), None)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--verify", action="store_true", help="Read back receipt/issues/project only")
    args = parser.parse_args()
    if args.apply and args.verify:
        parser.error("--apply and --verify are mutually exclusive")
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    assert manifest["repository"] == REPO and manifest["project_id"] == PROJECT
    assert manifest["story_count"] == len(manifest["stories"]) == 29
    raw = (ROOT / manifest["source"]["path"]).read_bytes()
    assert hashlib.sha256(raw).hexdigest() == manifest["source"]["sha256"]
    actor = gh("api", "user")["login"]
    linked = gh("repo", "view", REPO, "--json", "projectsV2")
    assert any(p["id"] == PROJECT and p["number"] == 6 for p in linked["projectsV2"]["Nodes"])
    existing = issue_list()
    fields = gh("project", "field-list", "6", "--owner", OWNER, "--format", "json")["fields"]
    items = gh("project", "item-list", "6", "--owner", OWNER, "--limit", "200", "--format", "json")
    assert items["totalCount"] <= 200, "Project requires pagination before writing"
    if items["items"]:
        assert read_items([items["items"][0]["id"]])[0]["id"] == items["items"][0]["id"]

    specs = [{**manifest["srs_issue"], "id": "SRS"}]
    specs.extend({**story["github"], "id": story["id"], "sync_key": story["sync_key"], "story": story} for story in manifest["stories"])
    for spec in specs:
        matches = [i for i in existing if f"<!-- {spec['sync_key']} -->" in (i["body"] or "")]
        assert len(matches) <= 1, f"Duplicate marker {spec['sync_key']}"
        spec["existing"] = matches[0] if matches else None
        assert not any(i["title"] == spec["title"] for i in existing if i not in matches), "Unmarked title match requires review"

    if not args.apply and not args.verify:
        print(json.dumps({"authenticated_as": actor, "project": 6, "existing_project_items": items["totalCount"], "new_issues": sum(s["existing"] is None for s in specs), "existing_marked_issues": sum(s["existing"] is not None for s in specs), "story_points": 156}, ensure_ascii=False))
        return

    if args.verify:
        receipt = json.loads(RECEIPT.read_text(encoding="utf-8"))
    else:
        labels = gh("label", "list", "--repo", REPO, "--limit", "100", "--json", "name")
        known_labels = {label["name"] for label in labels}
        required = {
            "chore": ("cfd3d7", "Maintenance and development support work"),
            "usecase-2": ("315cf5", "Requirements from the usecase_2 source backlog"),
            "blocked-policy": ("e4e669", "Requires resolution of a policy conflict before implementation"),
        }
        for name, (color, description) in required.items():
            if name not in known_labels:
                gh("api", f"repos/{REPO}/labels", "--method", "POST", payload={"name": name, "color": color, "description": description})
        by_name = {field["name"]: field for field in fields}
        for name, data_type in [("Story points", "NUMBER"), ("Sprint nguồn", "NUMBER"), ("MoSCoW", "SINGLE_SELECT")]:
            if name not in by_name:
                argv = ["project", "field-create", "6", "--owner", OWNER, "--name", name, "--data-type", data_type, "--format", "json"]
                if name == "MoSCoW":
                    argv.extend(["--single-select-options", "Must,Should,Could"])
                gh(*argv)
        fields = gh("project", "field-list", "6", "--owner", OWNER, "--format", "json")["fields"]
        by_name = {field["name"]: field for field in fields}
        for name, options in [("Status", ["Todo"]), ("Priority", ["P0", "P1", "P2"]), ("MoSCoW", ["Must", "Should", "Could"])]:
            assert set(options) <= {option["name"] for option in by_name[name]["options"]}
        item_by_url = {item["content"].get("url"): item for item in items["items"]}
        receipt = {
            "schema_version": 1, "status": "sync-in-progress", "date": "2026-12-02",
            "repository": REPO, "project_id": PROJECT, "project_number": 6,
            "project_url": f"https://github.com/users/{OWNER}/projects/6",
            "source_sha256": manifest["source"]["sha256"],
            "story_count": 29, "story_points_total": 156,
            "fields": {name: by_name[name]["id"] for name in ["Status", "Priority", "Story points", "Sprint nguồn", "MoSCoW"]},
            "issues": [],
        }
        # A Project automation may add an issue between POST and item-add.
        # Resolve membership again on that specific conflict, without recreating it.
        specs_by_id = {spec["id"]: spec for spec in specs}
        for spec in specs:
            issue = spec["existing"]
            created = issue is None
            if created:
                labels = [*spec["labels_proposed"], "usecase-2"]
                if spec.get("story", {}).get("planning_status") == "blocked-policy":
                    labels.append("blocked-policy")
                issue = gh("api", f"repos/{REPO}/issues", "--method", "POST", payload={"title": spec["title"], "body": spec["body"], "labels": labels})
            item = item_by_url.get(issue["html_url"])
            added = item is None
            if added:
                item = issue_membership(issue["node_id"])
                if item is None:
                    try:
                        item = gh("project", "item-add", "6", "--owner", OWNER, "--url", issue["html_url"], "--format", "json")
                    except RuntimeError as error:
                        if "Content already exists in this project" not in str(error):
                            raise
                        for delay in (1, 2, 4):
                            time.sleep(delay)
                            item = issue_membership(issue["node_id"])
                            if item is not None:
                                break
                        if item is None:
                            raise RuntimeError("Project membership still unavailable after bounded read-back retries") from error
            entry = {"id": spec["id"], "sync_key": spec["sync_key"], "number": issue["number"], "url": issue["html_url"], "node_id": issue["node_id"], "project_item_id": item["id"], "created": created, "added_to_project": added}
            receipt["issues"].append(entry)
            # Persist after every issue to make a partial run inspectable/recoverable.
            RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"{spec['id']}: #{issue['number']} ({'created' if created else 'preserved'}), Project #6", flush=True)
        # Resume incomplete runs by filling only blank metadata, preserving all
        # existing values even when populated by a person or Project automation.
        current_nodes = {node["id"]: node for node in read_items([e["project_item_id"] for e in receipt["issues"]])}
        updates = []
        for entry in receipt["issues"]:
            spec = specs_by_id[entry["id"]]
            present = {v["field"]["name"] for v in current_nodes[entry["project_item_id"]]["fieldValues"]["nodes"] if v}
            values = [("Status", {"singleSelectOptionId": next(o["id"] for o in by_name["Status"]["options"] if o["name"] == "Todo")})]
            if spec["id"] != "SRS":
                story = spec["story"]
                priority = "P0" if story["p0_slice_proposed"] else ("P2" if story["moscow"] == "Could" else "P1")
                values.extend([
                    ("Priority", {"singleSelectOptionId": next(o["id"] for o in by_name["Priority"]["options"] if o["name"] == priority)}),
                    ("Story points", {"number": story["story_points"]}),
                    ("Sprint nguồn", {"number": story["sprint"]}),
                    ("MoSCoW", {"singleSelectOptionId": next(o["id"] for o in by_name["MoSCoW"]["options"] if o["name"] == story["moscow"])}),
                ])
            for name, value in values:
                if name not in present:
                    value_text = "{" + ",".join(key + ":" + json.dumps(v) for key, v in value.items()) + "}"
                    updates.append(f'updateProjectV2ItemFieldValue(input:{{projectId:{json.dumps(PROJECT)},itemId:{json.dumps(entry["project_item_id"])},fieldId:{json.dumps(by_name[name]["id"])},value:{value_text}}}){{projectV2Item{{id}}}}')
        for start in range(0, len(updates), 10):
            chunk = updates[start:start + 10]
            query = "mutation{" + " ".join(f"v{i}:{mutation}" for i, mutation in enumerate(chunk)) + "}"
            graphql(query)
        current_srs = gh("api", f"repos/{REPO}/issues/{receipt['issues'][0]['number']}")
        if current_srs["body"] == manifest["srs_issue"]["body"]:
            srs = receipt["issues"][0]
            story_by_id = {story["id"]: story for story in manifest["stories"]}
            body = manifest["srs_issue"]["body"] + "\n## Backlog theo sprint nguồn\n"
            for sprint in range(1, 6):
                body += f"\n### Sprint {sprint}\n\n"
                for entry in receipt["issues"][1:]:
                    story = story_by_id[entry["id"]]
                    if story["sprint"] == sprint:
                        body += f"- [ ] #{entry['number']} — {story['id']}: {story['title']} ({story['moscow']}, {story['story_points']} SP)\n"
            body += "\nĐối chiếu tiến độ theo bằng chứng thực thi; giữ nguyên các issue MVP cũ. Các quyết định hạn tạo mới và rút yêu cầu được ghi tại mục 5 SRS.\n"
            gh("api", f"repos/{REPO}/issues/{srs['number']}", "--method", "PATCH", payload={"body": body})

    # Read back issue AC/markers and project membership/field values from GitHub.
    readback = {issue["number"]: issue for issue in issue_list()}
    story_by_id = {story["id"]: story for story in manifest["stories"]}
    ids = [entry["project_item_id"] for entry in receipt["issues"]]
    nodes = read_items(ids)
    project_nodes = {node["id"]: node for node in nodes if node}
    for entry in receipt["issues"]:
        issue = readback[entry["number"]]
        assert f"<!-- {entry['sync_key']} -->" in issue["body"]
        assert issue["html_url"] == entry["url"]
        node = project_nodes[entry["project_item_id"]]
        assert node["content"]["url"] == entry["url"]
        if entry["id"] != "SRS":
            story = story_by_id[entry["id"]]
            for ac in story["source_acceptance_criteria"]:
                assert ac in issue["body"], f"Missing source AC for {entry['id']}"
            values = {v["field"]["name"]: v for v in node["fieldValues"]["nodes"] if v}
            assert values["Story points"]["number"] == story["story_points"]
            assert values["Sprint nguồn"]["number"] == story["sprint"]
            assert values["MoSCoW"]["name"] == story["moscow"]
            assert "usecase-2" in {label["name"] for label in issue["labels"]}
    assert len(receipt["issues"]) == 30 and len(project_nodes) == 30
    for entry in receipt["issues"]:
        if entry["id"] in story_by_id and story_by_id[entry["id"]]["planning_status"] == "blocked-policy":
            assert "blocked-policy" in {label["name"] for label in readback[entry["number"]]["labels"]}
    receipt["status"] = "issues-and-project-verified"
    receipt["verification"] = {"unique_issues": 30, "stories": 29, "project_items": 30, "source_acceptance_criteria": "preserved", "story_metadata": "verified", "application_tests": "Not run; requirements sync only"}
    RECEIPT.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"status": receipt["status"], "stories": 29, "srs_issue": receipt["issues"][0]["url"], "project": receipt["project_url"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
