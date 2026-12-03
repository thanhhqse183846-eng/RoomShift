"""Prepare source snapshot, traceable backlog and reviewable GitHub issue payloads.

No network calls or GitHub mutations. Run from any working directory.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "RoomShift-BE/usecase_2.md"
PRODUCT = ROOT / "docs/product"
REPO = "thanhhqse183846-eng/RoomShift"
SRS = "docs/product/roomshift-srs-3.0.md"
ANALYSIS = "docs/product/roomshift-usecase-2-analysis.md"

# Analyst mappings; original MoSCoW, SP, ownership and AC remain untouched.
ACTORS = {
    1: "LECTURER, COORDINATOR, STUDENT, ADMIN",
    2: "Nhóm phát triển/QA (không phải actor nghiệp vụ)",
    3: "LECTURER", 4: "STUDENT", 5: "LECTURER", 6: "LECTURER",
    7: "LECTURER", 8: "LECTURER", 9: "COORDINATOR", 10: "COORDINATOR",
    11: "COORDINATOR", 12: "COORDINATOR", 13: "COORDINATOR",
    14: "COORDINATOR", 15: "COORDINATOR", 16: "Hệ thống tự động",
    17: "COORDINATOR", 18: "STUDENT", 19: "LECTURER, COORDINATOR",
    20: "STUDENT", 21: "STUDENT", 22: "ADMIN", 23: "ADMIN",
    24: "ADMIN", 25: "ADMIN", 26: "ADMIN", 27: "ADMIN",
    28: "ADMIN, COORDINATOR", 29: "ADMIN",
}
FRS = {
    1: [1], 2: [1, 2], 3: [3], 4: [5], 5: [3], 6: [3], 7: [3],
    8: [3], 9: [4], 10: [4], 11: [4], 12: [4], 13: [4], 14: [4],
    15: [4], 16: [4], 17: [4], 18: [6], 19: [6], 20: [5], 21: [5],
    22: [2, 7], 23: [2, 7], 24: [2, 7], 25: [7], 26: [1, 7],
    27: [7], 28: [8], 29: [6, 7],
}
DEPENDENCIES = {
    1: [], 2: [], 3: [1, 2], 4: [1, 2], 5: [1, 2, 3],
    6: [5], 7: [5, 6], 8: [6, 14], 9: [1, 5], 10: [9],
    11: [2, 9], 12: [11], 13: [5, 9, 11, 12], 14: [9],
    15: [9], 16: [5], 17: [11, 12, 13, 18], 18: [13],
    19: [5], 20: [4, 13], 21: [20], 22: [1, 2], 23: [22],
    24: [1, 2, 22], 25: [22, 24], 26: [1], 27: [1],
    28: [13], 29: [13],
}
NOTES = {
    1: "Phân biệt chưa xác thực với sai vai trò; kiểm tra cả API trực tiếp. Tài khoản Admin có UI riêng nhưng không có quyền duyệt mặc nhiên.",
    2: "POLICY-04: AC nguồn seed 3 vai trò; đề xuất thêm Admin để kiểm thử Epic 7. Chuẩn bị dữ liệu bảo trì từ sớm cho US-11/13.",
    3: "Kiểm tra ownership ở backend; thử lọc tại biên ngày/tuần và hiển thị phòng hiện hành.",
    4: "Chỉ dữ liệu lớp đã đăng ký; mở thông báo cũ hoặc tải lại vẫn trả phòng hiện hành.",
    5: "POLICY-05: người dùng chốt 12 tiếng, đúng ngưỡng được nhận; server kiểm tra REQUEST_MINIMUM_LEAD_HOURS (mặc định 12). Khóa dòng buổi học bảo vệ một yêu cầu mở khi tạo đồng thời.",
    6: "Nhật ký cần actor, thời điểm, chuyển trạng thái và lý do; ID US-06 trong nguồn mới không đồng nhất US-06 của SRS MVP cũ.",
    7: "POLICY-01 cập nhật theo yêu cầu triển khai dòng 7–12: chủ yêu cầu được rút khi PENDING/NEEDS_REVISION, chuyển CANCELLED, giữ lịch và báo chủ claim nếu có. Chặn APPROVED; cập nhật này là quyết định triển khai, không phải sign-off mới của trường.",
    8: "POLICY-02: NEED_INFO trong nguồn được đối chiếu NEEDS_REVISION, chưa đổi enum/API. Phần thông báo điều phối là AC bắt buộc dù US-19 chỉ Should.",
    9: "Thứ tự khẩn dựa thời gian bắt đầu; cần phân xử ổn định khi cùng giờ. Phạm vi toàn trường theo baseline.",
    10: "POLICY-07: nhận/trả thủ công; khóa dòng yêu cầu bảo đảm một chủ claim. Chỉ chủ claim được duyệt, phản hồi hoặc release; người khác nhận 409. Claim không thay thế khóa phòng khi duyệt.",
    11: "SLA 'trả nhanh' chưa đo được: chờ chốt p95 và tập dữ liệu tải. Loại phòng cũ/khác cơ sở/không hoạt động/thiếu thiết bị/bảo trì/trùng lịch.",
    12: "POLICY-06: điều kiện bắt buộc trước; best-fit sức chứa rồi cùng tòa theo baseline. Cần thứ tự ổn định khi bằng điểm; lý do xếp hạng phải khớp dữ liệu.",
    13: "Kiểm tra đồng thời trên PostgreSQL thật; duyệt lặp không tạo lần đổi/thông báo trùng. Không đổi ngày, giờ, lớp, giảng viên. Phần báo GV cần phối hợp US-19. Đề xuất chia hạng mục kỹ thuật vì 13 SP; chưa đổi ước lượng nguồn.",
    14: "POLICY-02: NEED_INFO là thuật ngữ nguồn, chuẩn baseline NEEDS_REVISION. Bắt buộc lý do và thông báo GV; phối hợp phần liên quan của US-19.",
    15: "US-27 ở Sprint 4: cần công tắc backend trước Sprint 3. Cấu hình tắt trả 403; cấu hình bật vẫn kiểm tra trạng thái và lý do.",
    16: "POLICY-03/07: EXPIRED chưa thuộc 3 trạng thái baseline. Cần chốt đã qua theo startAt/endAt, lịch job và xử lý cạnh tranh approve/expire. Thông báo GV là AC bắt buộc.",
    17: "POLICY-10: AC mô tả đổi tiếp, chưa định nghĩa hoàn tác. Giữ lịch sử cũ và tạo lần đổi/thông báo mới; không sửa trực tiếp yêu cầu APPROVED.",
    18: "Đọc tất cả chỉ tác động người gọi; kiểm tra truy cập notificationId của SV khác. Outbox retry không sinh trùng; mở thông báo lấy phòng hiện hành.",
    19: "Không để mức Should làm thiếu thông báo bắt buộc của US-08/13/14/16. Cần tách phần bắt buộc hoặc điều chỉnh kế hoạch với PO.",
    20: "Nếu đổi nhiều lần, chi tiết vẫn cho thấy phòng hiện hành; cần phân biệt thời điểm phê duyệt với ngày/giờ áp dụng buổi học.",
    21: "Giữ fallback vị trí; không tạo sơ đồ giả. Could/Sprint 5 là ưu tiên nguồn, không tự bỏ yêu cầu sơ đồ trong baseline 3.0.",
    22: "Cần làm rõ trường hợp đổi phòng đã duyệt trong quá khứ; không vô hiệu hóa phòng gây hỏng lịch tương lai. Soft delete phải được bộ lọc phòng kiểm tra.",
    23: "POLICY-08: nguồn chưa chốt cho lưu sau cảnh báo hay bắt buộc giải quyết xung đột. Lịch bảo trì đã tồn tại phải bị loại ngay ở US-11/13.",
    24: "Sửa lịch phải kiểm tra trùng phòng/giảng viên trong giao dịch; cần quy trình xử lý phòng đã đổi, cập nhật lịch sử và thông báo nếu ảnh hưởng lớp.",
    25: "POLICY-09: cần chốt nhập dòng hợp lệ hay atomic cả tệp. Giữ preview và commit tách biệt, lỗi theo dòng, kiểm tra lại dữ liệu khi commit, chống trùng cả dữ liệu và file lặp.",
    26: "Khóa tài khoản cần chốt tác động đến phiên đang tồn tại. Chỉ cấp quyền COORDINATOR theo cơ chế phân quyền đã định; ADMIN đơn thuần gọi API duyệt phải bị chặn.",
    27: "POLICY-05/06: hạn tạo mới mặc định 12 tiếng đã được người dùng chốt; UI cấu hình và các công tắc khác thuộc US-27. Không tự chốt trọng số xếp hạng mới.",
    28: "Định nghĩa mẫu số/thời gian xử lý và phạm vi báo cáo theo quyền; CSV/Excel là yêu cầu nguồn, chưa xác nhận hỗ trợ cả hai định dạng trong code.",
    29: "Audit không ghi bí mật xác thực; chỉ Admin retry. Retry thông báo không tạo lần đổi phòng mới và không gửi trùng.",
}
P0_SLICES = {
    1: "P0-01", 2: "P0-01", 3: "P0-02", 5: "P0-02",
    6: "P0-03", 8: "P0-03", 14: "P0-03", 9: "P0-04",
    11: "P0-04", 12: "P0-04", 13: "P0-05", 18: "P0-06",
    4: "P0-07", 20: "P0-07",
}


def main() -> None:
    raw = SOURCE.read_bytes()
    source_text = raw.decode("utf-8-sig")
    sha256 = hashlib.sha256(raw).hexdigest()
    implementation_path = PRODUCT / "github/usecase-05-10-implementation.json"
    implemented = set()
    if implementation_path.exists():
        implementation = json.loads(implementation_path.read_text(encoding="utf-8"))
        if implementation.get("status") == "verified" and implementation.get("source_sha256") == sha256:
            implemented = set(implementation["stories"])
    lines = source_text.splitlines()
    stories: list[dict] = []
    epic = None
    default_sprint = None
    current = None
    header = re.compile(r"US-(\d{2})\.\s+(.+?)\s+—\s+(Must|Should|Could)\s+·\s+(\d+)\s+SP\s+·\s+(.+)")
    for number, line in enumerate(lines, start=1):
        if line.startswith("Tổng quan theo sprint"):
            break
        if line.startswith("Epic "):
            epic = line
            match = re.search(r"Sprint (\d+)", line)
            default_sprint = int(match[1]) if match else None
            current = None
            continue
        match = header.fullmatch(line)
        if match:
            sid = int(match[1])
            owner, *schedule = re.split(r"\s+·\s+Sprint\s+", match[5], maxsplit=1)
            sprint = int(re.match(r"\d+", schedule[0])[0]) if schedule else default_sprint
            if epic is None or sprint is None:
                raise ValueError(f"Missing epic/sprint at line {number}")
            current = {
                "id": f"US-{sid:02d}", "title": match[2], "epic": epic,
                "moscow": match[3], "story_points": int(match[4]),
                "sprint": sprint, "source_schedule": schedule[0] if schedule else str(sprint),
                "owners": owner, "actor": ACTORS[sid], "source_line": number,
                "source_acceptance_criteria": [], "source_story": [],
                "requirements": [f"FR-{value:02d}" for value in FRS[sid]],
                "dependencies_proposed": [f"US-{value:02d}" for value in DEPENDENCIES[sid]],
                "analysis_note": NOTES[sid], "p0_slice_proposed": P0_SLICES.get(sid),
                "planning_status": "implemented" if f"US-{sid:02d}" in implemented else "draft",
                "verification_status": "CI verified — see usecase-05-10-implementation.json" if f"US-{sid:02d}" in implemented else "Not run",
                "sync_key": f"roomshift:usecase-2:US-{sid:02d}",
            }
            stories.append(current)
        elif current and line.startswith("• "):
            current["source_acceptance_criteria"].append(line[2:])
        elif current and line.startswith("Là "):
            current["source_story"].append(line)

    if [s["id"] for s in stories] != [f"US-{n:02d}" for n in range(1, 30)]:
        raise ValueError("Expected exactly 29 ordered, unique source story IDs")
    if any(not s["source_acceptance_criteria"] for s in stories):
        raise ValueError("Every story must preserve at least one acceptance criterion")
    for story in stories:
        sid = story["id"]
        deps = ", ".join(story["dependencies_proposed"]) or "Không có phụ thuộc story"
        reqs = ", ".join(story["requirements"])
        marker = f"<!-- {story['sync_key']} -->"
        checked = "x" if sid in implemented else " "
        ac = "\n".join(f"- [{checked}] {item}" for item in story["source_acceptance_criteria"])
        source_link = f"https://github.com/{REPO}/blob/main/docs/product/sources/usecase_2.md#L{story['source_line']}"
        analysis_link = f"https://github.com/{REPO}/blob/main/{ANALYSIS}"
        story["github"] = {
            "title": f"[usecase_2][{sid}] {story['title']}",
            "labels_proposed": ["chore" if sid == "US-02" else "feature-request", "product"],
            "body": (
                f"{marker}\n\n**Status:** {story['planning_status']}; {story['verification_status']}.\n\n"
                f"**Actor:** {story['actor']}\n\n**Epic nguồn:** {story['epic']}\n\n"
                f"**MoSCoW:** {story['moscow']} · **Sprint nguồn:** {story['source_schedule']} · "
                f"**SP nguồn:** {story['story_points']}\n\n**Phụ trách đề xuất trong nguồn:** {story['owners']}\n\n"
                f"**SRS:** {reqs} · **Lát cắt P0 đề xuất:** {story['p0_slice_proposed'] or 'Giai đoạn sau / chờ chính sách'}\n\n"
                f"**Phụ thuộc story đề xuất:** {deps}\n\n"
                f"## Acceptance criteria nguyên văn\n\n{ac}\n\n"
                f"## Phân tích / điều kiện trước triển khai\n\n{story['analysis_note']}\n\n"
                f"**QA:** {story['verification_status']}; xem docs/qa/usecase-05-10-acceptance.md cho các story đã kiểm chứng.\n\n"
                "**Estimate:** giữ SP nguồn; chưa có size/P50/P80. Chờ planning và dữ liệu năng lực; không quy đổi SP sang ngày.\n\n"
                f"**Nguồn:** [usecase_2]({source_link}); SHA-256 `{sha256}`.\n\n"
                f"**Phân tích SRS:** [bản draft]({analysis_link}). Các link file cần commit tài liệu trước khi sử dụng trên GitHub.\n"
            ),
        }

    totals = Counter()
    priorities = Counter()
    for story in stories:
        totals[story["sprint"]] += story["story_points"]
        priorities[story["moscow"]] += 1
    if dict(totals) != {1: 28, 3: 31, 2: 34, 5: 26, 4: 37}:
        raise ValueError(f"Source SP changed; review analysis totals: {dict(totals)}")
    if dict(priorities) != {"Must": 19, "Should": 6, "Could": 4}:
        raise ValueError("Source priorities changed; review written analysis")

    manifest = {
        "schema_version": 1, "status": "prepared-locally-not-synced",
        "repository": REPO, "project_id": "PVT_kwHOEIlAx84BuE2l", "project_number": 6,
        "source": {"path": "docs/product/sources/usecase_2.md", "sha256": sha256},
        "srs_path": SRS, "analysis_path": ANALYSIS,
        "story_count": len(stories), "story_points_total": sum(totals.values()),
        "sprint_story_points": dict(sorted(totals.items())),
        "moscow_counts": dict(priorities),
        "sync_preconditions": [
            "GitHub authentication succeeds with repository and project access",
            "Resolve the existing linked Project; do not infer or create a board",
            "Read existing issues and threads; match exact sync marker or verified equivalent scope",
            "Commit source snapshot and SRS before publishing links to them",
            "Preserve human edits, assignees, completion state and existing equivalent labels",
            "Draft sync records implementation decisions without claiming institutional sign-off",
            "Read back created/updated issues and Project membership before marking synced",
        ],
        "srs_issue": {
            "sync_key": "roomshift:usecase-2:srs",
            "title": "[SRS][usecase_2] RoomShift 3.0 — 29 user stories và các khác biệt chính sách",
            "labels_proposed": ["documentation", "product"],
            "body": (
                "<!-- roomshift:usecase-2:srs -->\n\n"
                "SRS bổ sung ở trạng thái draft: 7 epic, 29 story, 19 Must / 6 Should / 4 Could, tổng 156 SP.\n\n"
                "Sprint 3 được tính lại là 31 SP thay vì 33 trong nguồn. Người dùng đã yêu cầu triển khai US-07 rút yêu cầu "
                "và chốt hạn tạo mới 12 tiếng. NEED_INFO được đối chiếu NEEDS_REVISION. EXPIRED còn là đề xuất.\n\n"
                f"- [SRS baseline](https://github.com/{REPO}/blob/main/{SRS})\n"
                f"- [Phân tích chi tiết](https://github.com/{REPO}/blob/main/{ANALYSIS})\n"
                f"- [29 story và AC nguồn](https://github.com/{REPO}/blob/main/docs/product/roomshift-usecase-2-backlog.md)\n\n"
                "Các link cần commit tài liệu trước. Theo dõi story qua marker usecase_2 để tránh nhầm với ID US của MVP cũ.\n\n"
                "## Kiểm tra trước khi nghiệm thu SRS\n\n"
                "- [ ] Đối chiếu đủ 29 story và nguyên văn AC với nguồn\n"
                "- [ ] PO xử lý các đề xuất chính sách mới; không tự thay thế sign-off cũ\n"
                "- [ ] Đối chiếu issue có sẵn trước khi tạo/cập nhật và xác minh board đích\n"
                "- [ ] Liên kết story vào Project, giữ trạng thái triển khai theo bằng chứng\n"
            ),
        },
        "stories": stories,
    }

    document = [
        "# RoomShift — Backlog truy vết usecase_2", "",
        "**Trạng thái:** AC dưới đây là nguyên văn nguồn; kết quả nghiệm thu từng story lấy từ hồ sơ thực thi đã kiểm chứng khi có.", "",
        f"**Nguồn:** [usecase_2](sources/usecase_2.md); SHA-256 `{sha256}`.", "",
        "**Phân tích:** [SRS bổ sung](roomshift-usecase-2-analysis.md). ID US trong tài liệu này thuộc namespace usecase_2.", "",
        "**Phân biệt:** MoSCoW/sprint/SP/phụ trách là dữ liệu nguồn; actor/FR/phụ thuộc/lát cắt P0/ghi chú là phân tích đề xuất.", "",
        "## Ma trận truy vết", "",
        "| Story | Actor | FR | MoSCoW | Sprint | SP | Trạng thái lập kế hoạch |",
        "|---|---|---|---|---|---|---|",
    ]
    for story in stories:
        document.append(
            f"| {story['id']} | {story['actor']} | {', '.join(story['requirements'])} | "
            f"{story['moscow']} | {story['sprint']} | {story['story_points']} | {story['planning_status']} |"
        )
    for story in stories:
        document.extend([
            "", f"## {story['id']} — {story['title']}", "",
            f"**Actor:** {story['actor']}. **FR:** {', '.join(story['requirements'])}.", "",
            f"**Nguồn:** {story['epic']}; Sprint {story['source_schedule']}; {story['moscow']}; {story['story_points']} SP; {story['owners']}.", "",
            f"**Phụ thuộc đề xuất:** {', '.join(story['dependencies_proposed']) or 'Không có phụ thuộc story'}.", "",
            f"**Lát cắt P0 đề xuất:** {story['p0_slice_proposed'] or 'Giai đoạn sau / chờ chính sách'}.", "",
        ])
        if story["source_story"]:
            document.extend(["**Mô tả nguyên văn:** " + " ".join(story["source_story"]), ""])
        document.extend(["**Acceptance criteria nguyên văn:**", ""])
        checked = "x" if story["id"] in implemented else " "
        document.extend(f"- [{checked}] {ac}" for ac in story["source_acceptance_criteria"])
        document.extend(["", f"**Phân tích:** {story['analysis_note']}", "", f"**Kết quả nghiệm thu:** {story['verification_status']}."])
    (PRODUCT / "sources").mkdir(parents=True, exist_ok=True)
    (PRODUCT / "github").mkdir(parents=True, exist_ok=True)
    (PRODUCT / "sources/usecase_2.md").write_bytes(raw)
    (PRODUCT / "roomshift-usecase-2-backlog.md").write_text("\n".join(document) + "\n", encoding="utf-8")
    (PRODUCT / "github/usecase-2-backlog.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps({"story_count": len(stories), "total_sp": sum(totals.values()), "sprint_sp": dict(sorted(totals.items())), "moscow": dict(priorities), "source_sha256": sha256, "github_mutations": 0}, ensure_ascii=False))


if __name__ == "__main__":
    main()
