#!/usr/bin/env python3
"""Idempotent demo seed script for unieee (--demo mode).

Uses Python 3 standard library only and provisions data through official
core-java REST endpoints + loopback Keycloak Admin API.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

ALL_WEEKS = "1" * 20
ACTIVE_DEMO_TERM_CODE = "2026-FALL"
HIST_DEMO_TERM_CODE = "2026-SPRING"
SURVEY_DEMO_TERM_CODE = "2027-SPRING"


def utc_iso(delta_hours: int = 0) -> str:
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=delta_hours)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )


def make_ssl_context() -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return ctx


class ApiClient:
    def __init__(self, base_url: str, timeout: float = 20.0) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.ssl_ctx = make_ssl_context()

    def request(
        self,
        method: str,
        path: str,
        token: str | None = None,
        json_body: Any = None,
        form_body: dict[str, str] | None = None,
    ) -> tuple[int, Any, str]:
        url = f"{self.base_url}{path}"
        headers: dict[str, str] = {}
        data: bytes | None = None
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if json_body is not None:
            data = json.dumps(json_body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        elif form_body is not None:
            data = urllib.parse.urlencode(form_body).encode("utf-8")
            headers["Content-Type"] = "application/x-www-form-urlencoded"

        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout, context=self.ssl_ctx) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
                return resp.status, self._parse_json(raw), raw
        except urllib.error.HTTPError as err:
            raw = err.read().decode("utf-8", errors="replace")
            return err.code, self._parse_json(raw), raw

    def expect_ok(
        self,
        method: str,
        path: str,
        token: str | None = None,
        json_body: Any = None,
        expected: tuple[int, ...] = (200, 201, 202, 204),
    ) -> Any:
        status, body, raw = self.request(method, path, token=token, json_body=json_body)
        if status not in expected:
            raise RuntimeError(f"{method} {path} failed with HTTP {status}: {raw}")
        return body

    @staticmethod
    def _parse_json(raw: str) -> Any:
        if not raw or not raw.strip():
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return raw


def acquire_password_token(client: ApiClient, username: str, password: str) -> str:
    status, body, raw = client.request(
        "POST",
        "/auth/realms/unieee/protocol/openid-connect/token",
        form_body={
            "grant_type": "password",
            "client_id": "unieee-web",
            "username": username,
            "password": password,
        },
    )
    if status != 200 or not isinstance(body, dict) or not body.get("access_token"):
        raise RuntimeError(f"Failed to authenticate '{username}': HTTP {status} {raw}")
    return str(body["access_token"])


def acquire_admin_cli_token(kc_client: ApiClient, client_secret: str) -> str:
    status, body, raw = kc_client.request(
        "POST",
        "/auth/realms/unieee/protocol/openid-connect/token",
        form_body={
            "grant_type": "client_credentials",
            "client_id": "unieee-admin-cli",
            "client_secret": client_secret,
        },
    )
    if status != 200 or not isinstance(body, dict) or not body.get("access_token"):
        raise RuntimeError(f"Failed to acquire Keycloak admin-cli token: HTTP {status} {raw}")
    return str(body["access_token"])


def finalize_keycloak_password(
    kc_client: ApiClient, kc_token: str, keycloak_sub: str, password: str
) -> None:
    kc_client.expect_ok(
        "PUT",
        f"/auth/admin/realms/unieee/users/{keycloak_sub}/reset-password",
        token=kc_token,
        json_body={"type": "password", "value": password, "temporary": False},
        expected=(200, 204),
    )
    user_repr = kc_client.expect_ok(
        "GET",
        f"/auth/admin/realms/unieee/users/{keycloak_sub}",
        token=kc_token,
        expected=(200,),
    )
    if isinstance(user_repr, dict) and user_repr.get("requiredActions"):
        user_repr["requiredActions"] = []
        kc_client.expect_ok(
            "PUT",
            f"/auth/admin/realms/unieee/users/{keycloak_sub}",
            token=kc_token,
            json_body=user_repr,
            expected=(200, 204),
        )


def ensure_faculty(client: ApiClient, token: str, code: str, name: str) -> dict[str, Any]:
    faculties = client.expect_ok("GET", "/api/v1/academic/faculties", token=token)
    for item in faculties:
        if item["code"] == code:
            return item
    return client.expect_ok(
        "POST",
        "/api/v1/academic/faculties",
        token=token,
        json_body={"code": code, "name": name},
    )


def ensure_major(
    client: ApiClient,
    token: str,
    faculty_id: str,
    code: str,
    name: str,
    total_credits: int,
) -> dict[str, Any]:
    majors = client.expect_ok("GET", "/api/v1/academic/majors", token=token)
    for item in majors:
        if item["code"] == code:
            return item
    return client.expect_ok(
        "POST",
        "/api/v1/academic/majors",
        token=token,
        json_body={
            "facultyId": faculty_id,
            "code": code,
            "name": name,
            "totalRequiredCredits": total_credits,
        },
    )


def ensure_curriculum(
    client: ApiClient, token: str, major_id: str, cohort_code: str, name: str
) -> dict[str, Any]:
    status, body, _ = client.request(
        "GET",
        f"/api/v1/academic/curricula?majorId={major_id}&cohortCode={urllib.parse.quote(cohort_code)}",
        token=token,
    )
    if status == 200 and isinstance(body, dict):
        return body
    return client.expect_ok(
        "POST",
        "/api/v1/academic/curricula",
        token=token,
        json_body={"majorId": major_id, "cohortCode": cohort_code, "name": name},
    )


def ensure_term(
    client: ApiClient,
    token: str,
    code: str,
    name: str,
    start_date: str,
    end_date: str,
) -> dict[str, Any]:
    terms = client.expect_ok("GET", "/api/v1/academic/terms", token=token)
    for item in terms:
        if item["code"] == code:
            return item
    return client.expect_ok(
        "POST",
        "/api/v1/academic/terms",
        token=token,
        json_body={"code": code, "name": name, "startDate": start_date, "endDate": end_date},
    )


def ensure_course(
    client: ApiClient,
    token: str,
    code: str,
    name: str,
    credits: int,
    department_code: str,
) -> dict[str, Any]:
    courses = client.expect_ok("GET", "/api/v1/courses", token=token)
    for item in courses:
        if item["code"] == code:
            return item
    return client.expect_ok(
        "POST",
        "/api/v1/courses",
        token=token,
        json_body={
            "code": code,
            "name": name,
            "credits": credits,
            "departmentCode": department_code,
        },
    )


def ensure_prerequisite(
    client: ApiClient,
    token: str,
    course_id: str,
    required_course_id: str,
    relation_type: str = "PREREQUISITE",
    min_grade: str = "D",
) -> None:
    existing = client.expect_ok("GET", f"/api/v1/courses/{course_id}/prerequisites", token=token)
    if any(p["requiredCourseId"] == required_course_id for p in existing):
        return
    client.expect_ok(
        "POST",
        f"/api/v1/courses/{course_id}/prerequisites",
        token=token,
        json_body={
            "requiredCourseId": required_course_id,
            "relationType": relation_type,
            "minGrade": min_grade,
        },
    )


def ensure_curriculum_courses(
    client: ApiClient,
    token: str,
    curriculum: dict[str, Any],
    bindings: list[tuple[str, int, bool]],
) -> None:
    existing_ids = {c["courseId"] for c in curriculum.get("courses", [])}
    for course_id, sem, mandatory in bindings:
        if course_id in existing_ids:
            continue
        client.expect_ok(
            "POST",
            f"/api/v1/academic/curricula/{curriculum['id']}/courses",
            token=token,
            json_body={
                "courseId": course_id,
                "recommendedSemester": sem,
                "mandatory": mandatory,
            },
        )


def ensure_lecturer(
    client: ApiClient,
    kc_client: ApiClient,
    token: str,
    kc_token: str,
    code: str,
    full_name: str,
    email: str,
    department_code: str,
    academic_title: str,
    password: str,
) -> dict[str, Any]:
    lecturers = client.expect_ok("GET", "/api/v1/admin/lecturers", token=token)
    for item in lecturers:
        if item["lecturerCode"] == code:
            finalize_keycloak_password(kc_client, kc_token, item["keycloakSub"], password)
            return item
    created = client.expect_ok(
        "POST",
        "/api/v1/admin/lecturers",
        token=token,
        json_body={
            "lecturerCode": code,
            "fullName": full_name,
            "email": email,
            "departmentCode": department_code,
            "academicTitle": academic_title,
            "initialPassword": password,
        },
    )
    finalize_keycloak_password(kc_client, kc_token, created["keycloakSub"], password)
    return created


def ensure_student(
    client: ApiClient,
    kc_client: ApiClient,
    token: str,
    kc_token: str,
    code: str,
    full_name: str,
    email: str,
    cohort_code: str,
    faculty_code: str,
    major_code: str,
    debt: str,
    password: str,
) -> dict[str, Any]:
    students = client.expect_ok("GET", "/api/v1/admin/students", token=token)
    for item in students:
        if item["studentCode"] == code:
            finalize_keycloak_password(kc_client, kc_token, item["keycloakSub"], password)
            return item
    created = client.expect_ok(
        "POST",
        "/api/v1/admin/students",
        token=token,
        json_body={
            "studentCode": code,
            "fullName": full_name,
            "email": email,
            "cohortCode": cohort_code,
            "facultyCode": faculty_code,
            "majorCode": major_code,
            "initialTuitionDebt": debt,
            "tuitionExempt": False,
            "initialPassword": password,
        },
    )
    finalize_keycloak_password(kc_client, kc_token, created["keycloakSub"], password)
    return created


def ensure_student_result(
    client: ApiClient,
    token: str,
    student_id: str,
    course_id: str,
    term_id: str,
    numeric_score: str,
    letter_grade: str,
) -> None:
    existing = client.expect_ok("GET", f"/api/v1/admin/students/{student_id}/results", token=token)
    if any(r["courseId"] == course_id and r["termId"] == term_id for r in existing):
        return
    client.expect_ok(
        "POST",
        f"/api/v1/admin/students/{student_id}/results",
        token=token,
        json_body={
            "courseId": course_id,
            "termId": term_id,
            "numericScore": numeric_score,
            "letterGrade": letter_grade,
        },
    )


def ensure_section(
    client: ApiClient,
    token: str,
    term_id: str,
    course_id: str,
    section_code: str,
    max_capacity: int,
    lecturer_id: str | None,
    slots: list[tuple[int, int, int, str]],
    publish: bool = True,
) -> dict[str, Any]:
    sections = client.expect_ok("GET", f"/api/v1/sections?termId={term_id}", token=token)
    for sec in sections:
        if sec["sectionCode"] == section_code:
            if publish and sec["status"] == "DRAFT":
                return client.expect_ok(
                    "POST", f"/api/v1/sections/{sec['id']}/publish", token=token
                )
            return sec

    created = client.expect_ok(
        "POST",
        "/api/v1/sections",
        token=token,
        json_body={
            "termId": term_id,
            "courseId": course_id,
            "lecturerId": lecturer_id,
            "sectionCode": section_code,
            "minCapacity": 1,
            "maxCapacity": max_capacity,
            "scheduleSlots": [
                {
                    "dayOfWeek": d,
                    "startPeriod": sp,
                    "periodCount": cnt,
                    "weeksMask": ALL_WEEKS,
                    "roomCode": room,
                }
                for d, sp, cnt, room in slots
            ],
        },
    )
    if publish:
        return client.expect_ok("POST", f"/api/v1/sections/{created['id']}/publish", token=token)
    return created


def ensure_active_policy(client: ApiClient, token: str, term_id: str) -> dict[str, Any]:
    policies = client.expect_ok("GET", f"/api/v1/admin/policies?termId={term_id}", token=token)
    policy_code = "DEMO-POL-2026-FALL"
    target = next((p for p in policies if p["policyCode"] == policy_code), None)
    if target is None:
        target = client.expect_ok(
            "POST",
            "/api/v1/admin/policies",
            token=token,
            json_body={
                "termId": term_id,
                "policyCode": policy_code,
                "name": "Demo University Standard Enrollment Policy",
                "minCredits": 0,
                "maxCredits": 20,
                "gpaBonusThreshold": "3.20",
                "maxCreditsWithBonus": 24,
                "enforceCreditLimit": True,
                "blockOnTuitionDebt": True,
                "maxAllowedDebt": "0.00",
                "enforcePrerequisite": True,
                "minPassingGrade": "D",
                "allowConcurrentForRetake": False,
                "allowImprovePassedCourse": True,
                "maxGradeToImprove": "C",
                "maxImproveAttempts": 2,
                "countRetakeInCreditLimit": True,
                "strictNoOverlap": True,
                "allowBufferGapPeriods": 0,
                "extendedRules": {},
            },
        )
    if not target.get("active"):
        target = client.expect_ok(
            "POST", f"/api/v1/admin/policies/{target['id']}/activate", token=token
        )
    return target


def ensure_demo_window(client: ApiClient, token: str, term_id: str) -> dict[str, Any]:
    windows = client.expect_ok("GET", f"/api/v1/admin/windows?termId={term_id}", token=token)
    now = dt.datetime.now(dt.timezone.utc)
    for win in windows:
        if win.get("status") != "CLOSED":
            end_at_raw = str(win.get("endAt", ""))
            try:
                end_dt = dt.datetime.fromisoformat(end_at_raw.replace("Z", "+00:00"))
                if end_dt > now + dt.timedelta(hours=1):
                    return win
            except ValueError:
                pass

    return client.expect_ok(
        "POST",
        "/api/v1/admin/windows",
        token=token,
        json_body={
            "termId": term_id,
            "name": "Demo Wave 1 - All K2023",
            "allowedCohorts": ["K2023"],
            "allowedFaculties": [],
            "allowedActions": ["REGISTER", "DROP", "RETAKE", "IMPROVE"],
            "startAt": utc_iso(-1),
            "endAt": utc_iso(168),
        },
    )


def ensure_open_survey(client: ApiClient, token: str, term_id: str) -> dict[str, Any]:
    campaigns = client.expect_ok("GET", f"/api/v1/admin/surveys?termId={term_id}", token=token)
    title = "Demo Wish Survey 2027-SPRING"
    target = next((c for c in campaigns if c["title"] == title), None)
    if target is None:
        target = client.expect_ok(
            "POST",
            "/api/v1/admin/surveys",
            token=token,
            json_body={
                "termId": term_id,
                "title": title,
                "description": "Pre-registration demand survey (does not reserve seats).",
                "allowedCohorts": ["K2023"],
                "openAt": utc_iso(-1),
                "closeAt": utc_iso(168),
            },
        )
    if target.get("status") == "DRAFT":
        target = client.expect_ok(
            "POST", f"/api/v1/admin/surveys/{target['id']}/open", token=token
        )
    return target


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed idempotent demo data for unieee")
    parser.add_argument("--base-url", required=True)
    parser.add_argument("--keycloak-admin-url", required=True)
    parser.add_argument("--window-id-file", required=True)
    args = parser.parse_args()

    admin_user = os.environ.get("UNIEEE_OPS_ADMIN_USER", "admin01")
    admin_pass = os.environ.get("UNIEEE_OPS_ADMIN_PASSWORD", "Admin@123")
    admin_cli_secret = os.environ.get(
        "KEYCLOAK_ADMIN_CLIENT_SECRET", "unieee-admin-cli-dev-secret"
    )

    client = ApiClient(args.base_url)
    kc_client = ApiClient(args.keycloak_admin_url)

    admin_token = acquire_password_token(client, admin_user, admin_pass)
    kc_token = acquire_admin_cli_token(kc_client, admin_cli_secret)

    # 1. Terms
    hist_term = ensure_term(
        client,
        admin_token,
        HIST_DEMO_TERM_CODE,
        "Spring 2026 (Historical Transcript)",
        "2026-01-12",
        "2026-05-30",
    )
    active_term = ensure_term(
        client,
        admin_token,
        ACTIVE_DEMO_TERM_CODE,
        "Fall 2026 (Live Hot-Path Registration)",
        "2026-09-01",
        "2026-12-30",
    )
    survey_term = ensure_term(
        client,
        admin_token,
        SURVEY_DEMO_TERM_CODE,
        "Spring 2027 (Wish Survey & Admin CRUD)",
        "2027-01-11",
        "2027-05-29",
    )
    if survey_term["status"] == "PLANNING":
        survey_term = client.expect_ok(
            "PATCH",
            f"/api/v1/academic/terms/{survey_term['id']}/status",
            token=admin_token,
            json_body={"targetStatus": "SURVEY_OPEN"},
        )

    # 2. Faculties, Majors & Curricula
    fit = ensure_faculty(client, admin_token, "FIT", "Faculty of Information Technology")
    ensure_faculty(client, admin_token, "FMAT", "Faculty of Mathematics and Statistics")
    cs_major = ensure_major(
        client, admin_token, fit["id"], "CS", "Computer Science", total_credits=130
    )
    se_major = ensure_major(
        client, admin_token, fit["id"], "SE", "Software Engineering", total_credits=130
    )
    cs_curriculum = ensure_curriculum(
        client, admin_token, cs_major["id"], "K2023", "Computer Science K2023"
    )
    ensure_curriculum(client, admin_token, se_major["id"], "K2023", "Software Engineering K2023")

    # 3. Courses & Prerequisites
    c_cs101 = ensure_course(client, admin_token, "CS101", "Introduction to Programming", 3, "FIT")
    c_math101 = ensure_course(
        client, admin_token, "MATH101", "Calculus & Linear Algebra", 3, "FMAT"
    )
    c_cs201 = ensure_course(
        client, admin_token, "CS201", "Data Structures & Algorithms", 4, "FIT"
    )
    c_cs202 = ensure_course(client, admin_token, "CS202", "Database Systems", 3, "FIT")
    c_cs203 = ensure_course(client, admin_token, "CS203", "Operating Systems", 3, "FIT")
    c_cs204 = ensure_course(client, admin_token, "CS204", "Computer Networks", 3, "FIT")
    c_se201 = ensure_course(client, admin_token, "SE201", "Software Engineering", 3, "FIT")
    c_cs301 = ensure_course(client, admin_token, "CS301", "Artificial Intelligence", 3, "FIT")
    c_math201 = ensure_course(
        client, admin_token, "MATH201", "Probability & Statistics", 3, "FMAT"
    )
    c_eng201 = ensure_course(client, admin_token, "ENG201", "Technical English", 2, "FIT")

    ensure_prerequisite(client, admin_token, c_cs201["id"], c_cs101["id"], "PREREQUISITE", "D")
    ensure_prerequisite(client, admin_token, c_cs202["id"], c_cs101["id"], "PREREQUISITE", "D")
    ensure_prerequisite(client, admin_token, c_cs203["id"], c_cs201["id"], "PREREQUISITE", "D")
    ensure_prerequisite(client, admin_token, c_cs204["id"], c_cs101["id"], "PREREQUISITE", "D")
    ensure_prerequisite(client, admin_token, c_se201["id"], c_cs101["id"], "PREREQUISITE", "D")
    ensure_prerequisite(client, admin_token, c_cs301["id"], c_cs201["id"], "PREREQUISITE", "C")
    ensure_prerequisite(client, admin_token, c_math201["id"], c_math101["id"], "PREREQUISITE", "D")

    ensure_curriculum_courses(
        client,
        admin_token,
        cs_curriculum,
        [
            (c_cs101["id"], 1, True),
            (c_math101["id"], 1, True),
            (c_cs201["id"], 2, True),
            (c_cs202["id"], 2, True),
            (c_cs203["id"], 3, True),
            (c_cs204["id"], 3, True),
            (c_se201["id"], 3, False),
            (c_cs301["id"], 4, False),
            (c_math201["id"], 2, True),
            (c_eng201["id"], 2, False),
        ],
    )

    # 4. Demo Accounts (Keycloak + PostgreSQL synced)
    lec1 = ensure_lecturer(
        client,
        kc_client,
        admin_token,
        kc_token,
        code="gv.demo01",
        full_name="Dr. Nguyen Minh Tuan",
        email="gv.demo01@unieee.edu.vn",
        department_code="FIT",
        academic_title="PhD",
        password="Lecturer@123",
    )
    lec2 = ensure_lecturer(
        client,
        kc_client,
        admin_token,
        kc_token,
        code="gv.demo02",
        full_name="Assoc. Prof. Tran Thu Ha",
        email="gv.demo02@unieee.edu.vn",
        department_code="FIT",
        academic_title="Assoc. Prof.",
        password="Lecturer@123",
    )

    sv1 = ensure_student(
        client,
        kc_client,
        admin_token,
        kc_token,
        code="sv.demo01",
        full_name="Nguyen Van An",
        email="sv.demo01@unieee.edu.vn",
        cohort_code="K2023",
        faculty_code="FIT",
        major_code="CS",
        debt="0.00",
        password="Student@123",
    )
    sv2 = ensure_student(
        client,
        kc_client,
        admin_token,
        kc_token,
        code="sv.demo02",
        full_name="Tran Thi Binh",
        email="sv.demo02@unieee.edu.vn",
        cohort_code="K2023",
        faculty_code="FIT",
        major_code="CS",
        debt="0.00",
        password="Student@123",
    )
    ensure_student(
        client,
        kc_client,
        admin_token,
        kc_token,
        code="sv.demo03",
        full_name="Le Quoc Cuong",
        email="sv.demo03@unieee.edu.vn",
        cohort_code="K2023",
        faculty_code="FIT",
        major_code="CS",
        debt="4500000.00",
        password="Student@123",
    )

    # Historical transcript for sv.demo01 & sv.demo02
    ensure_student_result(client, admin_token, sv1["id"], c_cs101["id"], hist_term["id"], "8.50", "A")
    ensure_student_result(
        client, admin_token, sv1["id"], c_math101["id"], hist_term["id"], "7.80", "B"
    )
    ensure_student_result(client, admin_token, sv1["id"], c_cs201["id"], hist_term["id"], "6.50", "C")

    ensure_student_result(client, admin_token, sv2["id"], c_cs101["id"], hist_term["id"], "8.00", "B")
    ensure_student_result(
        client, admin_token, sv2["id"], c_math101["id"], hist_term["id"], "7.50", "B"
    )
    ensure_student_result(client, admin_token, sv2["id"], c_cs201["id"], hist_term["id"], "3.50", "F")

    # 5. Diverse Sections in 2026-FALL (plenty seats, 1-2 seats left, overlapping schedules)
    tid = active_term["id"]
    ensure_section(
        client, admin_token, tid, c_cs201["id"], "CS201-01", 50, lec1["id"], [(1, 1, 3, "B101")]
    )
    ensure_section(
        client, admin_token, tid, c_cs202["id"], "CS202-01", 45, lec1["id"], [(2, 1, 3, "B102")]
    )
    # Almost full (2 seats)
    ensure_section(
        client, admin_token, tid, c_cs202["id"], "CS202-02", 2, lec1["id"], [(3, 1, 3, "B105")]
    )
    # Overlaps CS202-01 (Tue P1-3) for Bitmask & AI Advisor conflict demo
    ensure_section(
        client, admin_token, tid, c_cs203["id"], "CS203-01", 35, None, [(2, 2, 3, "B104")]
    )
    # Conflict-free alternative for CS203
    ensure_section(
        client, admin_token, tid, c_cs203["id"], "CS203-02", 35, lec1["id"], [(4, 1, 3, "B106")]
    )
    ensure_section(
        client, admin_token, tid, c_cs204["id"], "CS204-01", 40, lec2["id"], [(3, 6, 3, "B201")]
    )
    ensure_section(
        client, admin_token, tid, c_se201["id"], "SE201-01", 40, lec2["id"], [(4, 6, 3, "B202")]
    )
    # Overlaps CS201-01 (Mon P1-3)
    ensure_section(
        client, admin_token, tid, c_se201["id"], "SE201-02", 30, lec2["id"], [(1, 1, 3, "B205")]
    )
    # Almost full (1 seat)
    ensure_section(
        client, admin_token, tid, c_cs301["id"], "CS301-01", 1, lec2["id"], [(5, 1, 3, "A301")]
    )
    ensure_section(
        client, admin_token, tid, c_math201["id"], "MATH201-01", 50, lec2["id"], [(5, 6, 3, "C101")]
    )
    ensure_section(
        client, admin_token, tid, c_eng201["id"], "ENG201-01", 60, lec1["id"], [(4, 10, 2, "C201")]
    )

    # 6. Policy & Active Registration Window for 2026-FALL
    ensure_active_policy(client, admin_token, tid)
    demo_window = ensure_demo_window(client, admin_token, tid)

    # 7. Wish Survey + Planned Sections on 2027-SPRING (for Survey & Admin Override CRUD)
    stid = survey_term["id"]
    ensure_open_survey(client, admin_token, stid)
    ensure_section(
        client,
        admin_token,
        stid,
        c_cs301["id"],
        "CS301-SP01",
        40,
        lec2["id"],
        [(2, 1, 3, "A302")],
        publish=True,
    )
    ensure_section(
        client,
        admin_token,
        stid,
        c_cs204["id"],
        "CS204-SP01",
        40,
        lec1["id"],
        [(4, 6, 3, "B203")],
        publish=True,
    )

    with open(args.window_id_file, "w", encoding="utf-8") as fh:
        fh.write(demo_window["id"])

    print(
        f"[OK]   Demo academic seed ready (activeTerm={ACTIVE_DEMO_TERM_CODE}, "
        f"surveyTerm={SURVEY_DEMO_TERM_CODE}, windowId={demo_window['id']})"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
