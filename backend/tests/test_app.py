from datetime import date, timedelta
import os
import tempfile

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# Force isolated test DB before importing app modules
_TEST_DB_FILE = os.path.join(tempfile.gettempdir(), "class_tracker_test_v2.db")
if os.path.exists(_TEST_DB_FILE):
    os.remove(_TEST_DB_FILE)

os.environ["DEV_MODE"] = "true"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_TEST_DB_FILE}"

from urllib.parse import parse_qs, urlsplit

from app.core.config import Settings  # noqa: E402
from app.core.database import Base, get_db  # noqa: E402
from app.core.github_oauth import GitHubUserInfo  # noqa: E402
from app.core.time_utils import utcnow  # noqa: E402
from app.main import app  # noqa: E402
from app.models.db_models import Topic  # noqa: E402
from app.services.eod_tracker import run_eod_sweep  # noqa: E402


@pytest_asyncio.fixture()
async def test_session_factory():
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{_TEST_DB_FILE}",
        connect_args={"check_same_thread": False},
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)

    factory = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    async def override_get_db():
        async with factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    yield factory
    app.dependency_overrides.clear()
    await engine.dispose()


@pytest_asyncio.fixture()
async def client(test_session_factory):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac


async def _register_teacher(client: httpx.AsyncClient, email: str, name: str, password: str) -> dict:
    resp = await client.post(
        "/api/auth/teacher-register",
        json={"full_name": name, "email": email, "password": password, "invite_code": "TEACH-2026"},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()


async def _login_student_demo(client: httpx.AsyncClient, identifier: str) -> dict:
    resp = await client.post(
        "/api/auth/dev-demo-login",
        json={"identifier": identifier, "password": "demo", "role": "student"},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


@pytest.mark.asyncio
async def test_student_github_signup_request_teacher_approval_and_username_setup(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    from app.core.config import get_settings
    import app.routers.auth as auth_router

    monkeypatch.setenv("GITHUB_CLIENT_ID", "gh-client-123")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "gh-secret-456")
    get_settings.cache_clear()

    try:
        t_auth = await _register_teacher(client, "t_gh@class.local", "Prof. GitHub", "tpass1")
        t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

        # Direct student password login is disabled (GitHub-only for students)
        pw_login = await client.post(
            "/api/auth/login",
            json={"identifier": "anyone", "password": "secret", "role": "student"},
        )
        assert pw_login.status_code == 400

        # Mock GitHub OAuth exchange
        fake_gh = GitHubUserInfo(
            github_id="98765432",
            github_username="riya-dev",
            github_email="riya.gh@example.com",
            github_name="Riya GH",
            avatar_url="https://avatars.githubusercontent.com/u/98765432",
        )

        async def _mock_exchange(client_id: str, client_secret: str, code: str, redirect_uri: str):
            assert client_id == "gh-client-123"
            assert client_secret == "gh-secret-456"
            assert code == "test-code"
            return fake_gh

        monkeypatch.setattr(auth_router, "exchange_github_code", _mock_exchange)

        # 1. Student requests GitHub OAuth URL and completes first-time callback
        redirect_uri = "http://localhost:3005/auth/github/callback"
        url_res = await client.get(f"/api/auth/github/url?redirect_uri={redirect_uri}")
        assert url_res.status_code == 200, url_res.text
        state = parse_qs(urlsplit(url_res.json()["url"]).query)["state"][0]

        cb1 = await client.post(
            "/api/auth/github/callback",
            json={"code": "test-code", "state": state, "redirect_uri": redirect_uri},
        )
        assert cb1.status_code == 200, cb1.text
        cb1_data = cb1.json()
        assert cb1_data["status"] == "pending_approval"
        assert cb1_data["access_token"] is None
        assert cb1_data["request"]["github_id"] == "98765432"
        assert cb1_data["request"]["github_email"] == "riya.gh@example.com"

        # Teacher receives notification and sees pending request in portal & matrix
        t_notifs = (await client.get("/api/notifications", headers=t_headers)).json()
        assert any(n["type"] == "signup_request" and "riya-dev" in n["title"] for n in t_notifs["items"])

        matrix = (await client.get("/api/teacher/matrix", headers=t_headers)).json()
        assert matrix["pending_signup_requests_count"] == 1

        reqs = (await client.get("/api/teacher/signup-requests", headers=t_headers)).json()
        assert len(reqs) == 1
        req_id = reqs[0]["id"]
        assert reqs[0]["status"] == "pending"

        # 2. Teacher accepts request -> creates student account with GitHub ID & email
        approve_res = await client.post(
            f"/api/teacher/signup-requests/{req_id}/approve",
            headers=t_headers,
            json={"roll_number": "CS-77"},
        )
        assert approve_res.status_code == 200, approve_res.text
        approved = approve_res.json()
        assert approved["request"]["status"] == "approved"
        assert approved["student"]["github_id"] == "98765432"
        assert approved["student"]["github_email"] == "riya.gh@example.com"
        assert approved["student"]["roll_number"] == "CS-77"
        assert approved["student"]["needs_name_setup"] is True

        # 3. Student logs in again with GitHub -> gets session token & needs_name_setup == True
        url_res2 = await client.get(f"/api/auth/github/url?redirect_uri={redirect_uri}")
        state2 = parse_qs(urlsplit(url_res2.json()["url"]).query)["state"][0]
        cb2 = await client.post(
            "/api/auth/github/callback",
            json={"code": "test-code", "state": state2, "redirect_uri": redirect_uri},
        )
        assert cb2.status_code == 200, cb2.text
        cb2_data = cb2.json()
        assert cb2_data["status"] == "authenticated"
        assert cb2_data["access_token"]
        assert cb2_data["profile"]["needs_name_setup"] is True

        stu_headers = {"Authorization": f"Bearer {cb2_data['access_token']}"}
        # Student cannot access teacher endpoints
        assert (await client.get("/api/teacher/students", headers=stu_headers)).status_code == 403
        assert (await client.get("/api/teacher/matrix", headers=stu_headers)).status_code == 403

        # 4. Student chooses their display name/username after login
        setup_res = await client.patch(
            "/api/me/profile",
            headers=stu_headers,
            json={"full_name": "Riya Sharma", "roll_number": "CS-77"},
        )
        assert setup_res.status_code == 200, setup_res.text
        assert setup_res.json()["full_name"] == "Riya Sharma"
        assert setup_res.json()["needs_name_setup"] is False

        # Teacher roster shows chosen name + saved GitHub email & GitHub ID
        roster = (await client.get("/api/teacher/students", headers=t_headers)).json()
        assert roster[0]["full_name"] == "Riya Sharma"
        assert roster[0]["github_email"] == "riya.gh@example.com"
        assert roster[0]["github_id"] == "98765432"

        # 5. Rejection flow for a second GitHub user
        fake_gh_2 = GitHubUserInfo(
            github_id="11223344",
            github_username="blocked-user",
            github_email="blocked@example.com",
            github_name="Blocked User",
            avatar_url="",
        )
        monkeypatch.setattr(
            auth_router,
            "exchange_github_code",
            lambda **kwargs: _async_return(fake_gh_2),
        )
        url_res3 = await client.get(f"/api/auth/github/url?redirect_uri={redirect_uri}")
        state3 = parse_qs(urlsplit(url_res3.json()["url"]).query)["state"][0]
        cb3 = await client.post(
            "/api/auth/github/callback",
            json={"code": "test-code", "state": state3, "redirect_uri": redirect_uri},
        )
        assert cb3.json()["status"] == "pending_approval"
        reqs_after = (await client.get("/api/teacher/signup-requests", headers=t_headers)).json()
        pending_2 = next(r for r in reqs_after if r["github_id"] == "11223344")
        rej = await client.post(
            f"/api/teacher/signup-requests/{pending_2['id']}/reject",
            headers=t_headers,
        )
        assert rej.status_code == 200
        assert rej.json()["status"] == "rejected"

        url_res4 = await client.get(f"/api/auth/github/url?redirect_uri={redirect_uri}")
        state4 = parse_qs(urlsplit(url_res4.json()["url"]).query)["state"][0]
        cb4 = await client.post(
            "/api/auth/github/callback",
            json={"code": "test-code", "state": state4, "redirect_uri": redirect_uri},
        )
        assert cb4.json()["status"] == "rejected"
    finally:
        monkeypatch.delenv("GITHUB_CLIENT_ID", raising=False)
        monkeypatch.delenv("GITHUB_CLIENT_SECRET", raising=False)
        get_settings.cache_clear()


async def _async_return(val):
    return val


@pytest.mark.asyncio
async def test_dev_mode_github_simulator_fallback_when_keys_missing(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    from app.core.config import get_settings

    monkeypatch.setenv("GITHUB_CLIENT_ID", "")
    monkeypatch.setenv("GITHUB_CLIENT_SECRET", "")
    get_settings.cache_clear()

    try:
        t_auth = await _register_teacher(client, "t_sim@class.local", "Prof. Sim", "tpass1")
        t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

        redirect_uri = "http://localhost:3005/auth/github/callback"
        url_res = await client.get(f"/api/auth/github/url?redirect_uri={redirect_uri}")
        assert url_res.status_code == 200, url_res.text
        auth_url = url_res.json()["url"]
        assert "/auth/github/dev" in auth_url
        state = parse_qs(urlsplit(auth_url).query)["state"][0]

        sim_res = await client.post(
            "/api/auth/github/dev-simulate",
            json={
                "github_id": "555111222",
                "github_username": "sim-student",
                "github_email": "sim@example.com",
                "github_name": "Sim Student",
                "state": state,
                "redirect_uri": redirect_uri,
            },
        )
        assert sim_res.status_code == 200
        assert sim_res.json()["status"] == "pending_approval"

        reqs = (await client.get("/api/teacher/signup-requests", headers=t_headers)).json()
        req_id = next(r["id"] for r in reqs if r["github_id"] == "555111222")
        await client.post(f"/api/teacher/signup-requests/{req_id}/approve", headers=t_headers)

        url_res2 = await client.get(f"/api/auth/github/url?redirect_uri={redirect_uri}")
        state2 = parse_qs(urlsplit(url_res2.json()["url"]).query)["state"][0]
        sim_res2 = await client.post(
            "/api/auth/github/dev-simulate",
            json={
                "github_id": "555111222",
                "github_username": "sim-student",
                "github_email": "sim@example.com",
                "github_name": "Sim Student",
                "state": state2,
                "redirect_uri": redirect_uri,
            },
        )
        assert sim_res2.status_code == 200
        assert sim_res2.json()["status"] == "authenticated"
        assert sim_res2.json()["profile"]["needs_name_setup"] is True
    finally:
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_teacher_edits_student_details_and_rbac(client: httpx.AsyncClient):
    t_auth = await _register_teacher(client, "t1@class.local", "Prof. One", "tpass1")
    t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

    stu_create = await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Riya Sharma", "password": "", "roll_number": "CS-10"},
    )
    assert stu_create.status_code == 201, stu_create.text
    stu = stu_create.json()

    s_login = await _login_student_demo(client, "Riya Sharma")
    stu_headers = {"Authorization": f"Bearer {s_login['access_token']}"}

    # Student cannot access teacher endpoints
    assert (await client.get("/api/teacher/students", headers=stu_headers)).status_code == 403
    assert (await client.get("/api/teacher/matrix", headers=stu_headers)).status_code == 403

    # Teacher edits student name, email, and roll number
    edit_res = await client.patch(
        f"/api/teacher/students/{stu['id']}",
        headers=t_headers,
        json={"full_name": "Riya Verma", "email": "riya.verma@school.edu", "roll_number": "CS-99"},
    )
    assert edit_res.status_code == 200, edit_res.text
    assert edit_res.json()["full_name"] == "Riya Verma"
    assert edit_res.json()["email"] == "riya.verma@school.edu"
    assert edit_res.json()["roll_number"] == "CS-99"

    # Duplicate email rejected
    dup_edit = await client.patch(
        f"/api/teacher/students/{stu['id']}",
        headers=t_headers,
        json={"email": "t1@class.local"},
    )
    assert dup_edit.status_code == 400

    # Teacher can remove unlinked legacy student accounts without affecting teacher account
    cleanup_res = await client.delete("/api/teacher/students/unlinked", headers=t_headers)
    assert cleanup_res.status_code == 200
    assert cleanup_res.json()["deleted"] == 1
    assert (await client.get("/api/teacher/students", headers=t_headers)).json() == []
    assert (await client.get("/api/me", headers=t_headers)).status_code == 200


@pytest.mark.asyncio
async def test_edit_topic_quiz_and_reset_student_attempt(client: httpx.AsyncClient):
    t_auth = await _register_teacher(client, "t2@class.local", "Prof. Two", "tpass2")
    t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

    await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Kabir Mehta", "password": "k123", "roll_number": "CS-11"},
    )
    s_login = await _login_student_demo(client, "Kabir Mehta")
    s_headers = {"Authorization": f"Bearer {s_login['access_token']}"}

    # Teacher creates draft topic without EOD cutoff
    created = await client.post(
        "/api/topics",
        headers=t_headers,
        json={
            "title": "Draft Topic",
            "description": "Initial desc",
            "topic_date": str(date.today()),
            "eod_deadline": None,
            "work_items": [{"id": "w1", "label": "Task 1"}],
            "is_published": False,
            "questions": [
                {
                    "prompt": "Old Q?",
                    "question_type": "mcq",
                    "options": ["A", "B"],
                    "correct_answer": "A",
                    "explanation": "A is right.",
                    "points": 1,
                    "order_index": 0,
                }
            ],
        },
    )
    assert created.status_code == 201
    topic_id = created.json()["id"]

    # Teacher edits topic tasks, quiz questions, and publishes
    edited = await client.patch(
        f"/api/topics/{topic_id}",
        headers=t_headers,
        json={
            "title": "Updated Topic: Trees",
            "work_items": [{"id": "w1", "label": "Read tree traversal notes"}],
            "is_published": True,
            "questions": [
                {
                    "prompt": "Which traversal uses a stack / recursion?",
                    "question_type": "mcq",
                    "options": ["BFS", "DFS"],
                    "correct_answer": "DFS",
                    "explanation": "DFS uses call stack or explicit stack.",
                    "points": 2,
                    "order_index": 0,
                }
            ],
        },
    )
    assert edited.status_code == 200
    assert edited.json()["title"] == "Updated Topic: Trees"
    q_id = edited.json()["questions"][0]["id"]

    # Student checks work item & submits WRONG answer
    await client.put(
        f"/api/topics/{topic_id}/work-items",
        headers=s_headers,
        json={"completed_work_item_ids": ["w1"]},
    )
    sub1 = await client.post(
        f"/api/topics/{topic_id}/submit-quiz",
        headers=s_headers,
        json={"answers": {q_id: "BFS"}, "confidence": "need_review", "doubt_note": "Mixed up BFS/DFS"},
    )
    assert sub1.status_code == 200
    assert sub1.json()["progress"]["quiz_score"] == 0

    # Teacher inspects topic submissions and resets student's quiz
    subs = await client.get(f"/api/teacher/topics/{topic_id}/submissions", headers=t_headers)
    assert subs.status_code == 200
    assert len(subs.json()) == 1
    assert subs.json()[0]["quiz_score"] == 0
    stu_id = subs.json()[0]["student_id"]

    reset = await client.post(
        f"/api/teacher/topics/{topic_id}/students/{stu_id}/reset-quiz",
        headers=t_headers,
        json={"remark": "Review DFS vs BFS and retry!"},
    )
    assert reset.status_code == 200
    assert reset.json()["status"] == "in_progress"
    assert reset.json()["submitted_at"] is None

    # Student receives notification and can submit a fresh attempt
    notifs = (await client.get("/api/notifications", headers=s_headers)).json()
    assert any("Quiz Reset" in n["title"] for n in notifs["items"])

    topic_after_reset = (await client.get(f"/api/topics/{topic_id}", headers=s_headers)).json()
    assert topic_after_reset["my_graded_details"] is None

    sub2 = await client.post(
        f"/api/topics/{topic_id}/submit-quiz",
        headers=s_headers,
        json={"answers": {q_id: "DFS"}, "confidence": "got_it"},
    )
    assert sub2.status_code == 200
    assert sub2.json()["progress"]["quiz_score"] == 2
    assert sub2.json()["progress"]["status"] == "completed"


@pytest.mark.asyncio
async def test_optional_eod_shows_pending_after_24h_without_marking_missed(
    client: httpx.AsyncClient, test_session_factory
):
    t_auth = await _register_teacher(client, "t3@class.local", "Prof. Three", "tpass3")
    t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

    await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Pending Student", "password": "p123"},
    )

    # Create published topic with NO EOD cutoff
    created = await client.post(
        "/api/topics",
        headers=t_headers,
        json={
            "title": "Flexible Topic",
            "topic_date": str(date.today() - timedelta(days=2)),
            "eod_deadline": None,
            "work_items": [],
            "is_published": True,
            "questions": [],
        },
    )
    topic_id = created.json()["id"]

    # Backdate published_at to 26 hours ago
    now = utcnow()
    async with test_session_factory() as db:
        await db.execute(
            update(Topic).where(Topic.id == topic_id).values(published_at=now - timedelta(hours=26))
        )
        await db.commit()
        sweep = await run_eod_sweep(db, now=now)

    # Should NOT mark missed (no strict EOD deadline), should send gentle >24h reminder
    assert sweep.marked_missed == 0
    assert sweep.reminders_sent == 1

    # Teacher matrix shows student as pending & overdue_24h == True
    matrix = (await client.get("/api/teacher/matrix", headers=t_headers)).json()
    assert matrix["topics"][0]["overdue_24h_count"] == 1
    cell = matrix["students"][0]["cells"][topic_id]
    assert cell["status"] == "not_started"
    assert cell["is_overdue_24h"] is True


@pytest.mark.asyncio
async def test_vercel_cron_endpoint_and_postgres_url_normalization(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    from app.core.config import get_settings

    monkeypatch.setenv("CRON_SECRET", "super-secret-cron")
    get_settings.cache_clear()
    try:
        unauth = await client.get("/api/cron/eod-sweep")
        assert unauth.status_code == 401

        auth = await client.get(
            "/api/cron/eod-sweep",
            headers={"Authorization": "Bearer super-secret-cron"},
        )
        assert auth.status_code == 200
        assert "topics_checked" in auth.json()

        pg_settings = Settings(
            database_url="postgres://postgres.abc:my@pass#082926@aws-0-us.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require",
            dev_mode=False,
        )
        assert pg_settings.normalized_database_url == (
            "postgresql+psycopg://postgres.abc:my%40pass%23082926@aws-0-us.pooler.supabase.com:6543/postgres"
        )
    finally:
        monkeypatch.delenv("CRON_SECRET", raising=False)
        get_settings.cache_clear()


@pytest.mark.asyncio
async def test_class_doubts_board_visibility_and_teacher_explanation(client: httpx.AsyncClient):
    t_auth = await _register_teacher(client, "t4@class.local", "Prof. Four", "tpass4")
    t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

    await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Ananya Rao", "password": "a123", "roll_number": "CS-21"},
    )
    await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Vikram Das", "password": "v123", "roll_number": "CS-22"},
    )

    s1_login = await _login_student_demo(client, "Ananya Rao")
    s2_login = await _login_student_demo(client, "Vikram Das")
    s1_headers = {"Authorization": f"Bearer {s1_login['access_token']}"}
    s2_headers = {"Authorization": f"Bearer {s2_login['access_token']}"}

    # Student 1 posts a doubt while professor is away
    post_res = await client.post(
        "/api/doubts",
        headers=s1_headers,
        json={
            "title": "Why is merge sort O(N log N)?",
            "question": "How do the log N levels combine with O(N) merging per level?",
        },
    )
    assert post_res.status_code == 201, post_res.text
    doubt = post_res.json()
    assert doubt["student_name"] == "Ananya Rao"
    assert doubt["student_roll_number"] == "CS-21"
    assert doubt["is_resolved"] is False

    # Student 2 (classmate) can view Ananya's doubt & name
    s2_list = await client.get("/api/doubts", headers=s2_headers)
    assert s2_list.status_code == 200
    assert len(s2_list.json()) == 1
    assert s2_list.json()[0]["student_name"] == "Ananya Rao"

    # Student 2 cannot explain or delete Ananya's doubt
    assert (
        await client.patch(
            f"/api/doubts/{doubt['id']}/explain",
            headers=s2_headers,
            json={"teacher_explanation": "Hack"},
        )
    ).status_code == 403
    assert (await client.delete(f"/api/doubts/{doubt['id']}", headers=s2_headers)).status_code == 403

    # Teacher sees notification & explains the doubt on arrival
    t_notifs = (await client.get("/api/notifications", headers=t_headers)).json()
    assert any(n["type"] == "new_doubt" and "Ananya Rao" in n["title"] for n in t_notifs["items"])

    explain_res = await client.patch(
        f"/api/doubts/{doubt['id']}/explain",
        headers=t_headers,
        json={
            "teacher_explanation": "Each of the log2(N) recursion levels merges N total elements, so N * log N.",
            "is_resolved": True,
        },
    )
    assert explain_res.status_code == 200, explain_res.text
    explained = explain_res.json()
    assert explained["is_resolved"] is True
    assert explained["answered_by_name"] == "Prof. Four"

    # Student 1 gets notification and Student 2 also sees the explanation
    s1_notifs = (await client.get("/api/notifications", headers=s1_headers)).json()
    assert any(n["type"] == "doubt_answered" for n in s1_notifs["items"])
    s2_after = (await client.get("/api/doubts", headers=s2_headers)).json()
    assert s2_after[0]["is_resolved"] is True
    assert "log2(N)" in s2_after[0]["teacher_explanation"]


@pytest.mark.asyncio
async def test_class_progress_peer_leaderboard_and_privacy(client: httpx.AsyncClient):
    t_auth = await _register_teacher(client, "t5@class.local", "Prof. Five", "tpass5")
    t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

    await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Neha Singh", "password": "n123", "roll_number": "CS-31"},
    )
    await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Rohan Kumar", "password": "r123", "roll_number": "CS-32"},
    )

    s1_login = await _login_student_demo(client, "Neha Singh")
    s2_login = await _login_student_demo(client, "Rohan Kumar")
    s1_headers = {"Authorization": f"Bearer {s1_login['access_token']}"}
    s2_headers = {"Authorization": f"Bearer {s2_login['access_token']}"}

    topic = (
        await client.post(
            "/api/topics",
            headers=t_headers,
            json={
                "title": "Sorting Basics",
                "topic_date": str(date.today()),
                "eod_deadline": None,
                "work_items": [],
                "is_published": True,
                "questions": [
                    {
                        "prompt": "Which sort is O(N log N) worst-case?",
                        "question_type": "mcq",
                        "options": ["Merge Sort", "Quick Sort"],
                        "correct_answer": "Merge Sort",
                        "points": 1,
                        "order_index": 0,
                    }
                ],
            },
        )
    ).json()
    q_id = topic["questions"][0]["id"]

    # Neha completes the topic with a private doubt note
    await client.post(
        f"/api/topics/{topic['id']}/submit-quiz",
        headers=s1_headers,
        json={"answers": {q_id: "Merge Sort"}, "confidence": "got_it", "doubt_note": "Private note"},
    )

    # Rohan checks the peer class progress board
    board_res = await client.get("/api/class-progress", headers=s2_headers)
    assert board_res.status_code == 200, board_res.text
    board = board_res.json()

    assert board["my_rank"] == 2
    assert board["top_streak"] == 1
    assert board["students"][0]["full_name"] == "Neha Singh"
    assert board["students"][0]["rank"] == 1
    assert board["students"][0]["completion_rate"] == 100.0
    assert board["students"][0]["is_me"] is False
    assert board["students"][1]["full_name"] == "Rohan Kumar"
    assert board["students"][1]["is_me"] is True

    # Ensure private fields are not exposed to peers
    peer_row = board["students"][0]
    assert "password" not in peer_row
    assert "email" not in peer_row
    assert "doubt_note" not in peer_row["topic_statuses"][topic["id"]]


@pytest.mark.asyncio
async def test_teacher_batches_create_assign_and_move_students(client: httpx.AsyncClient):
    t_auth = await _register_teacher(client, "t_batch@class.local", "Prof. Batch", "tpassb")
    t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

    # 1. Teacher creates Batch A and Batch B
    b1 = (
        await client.post(
            "/api/teacher/batches",
            headers=t_headers,
            json={"name": "Batch Alpha", "description": "Morning group"},
        )
    )
    assert b1.status_code == 201, b1.text
    b1_id = b1.json()["id"]

    b2 = (
        await client.post(
            "/api/teacher/batches",
            headers=t_headers,
            json={"name": "Batch Beta", "description": "Evening group"},
        )
    )
    assert b2.status_code == 201, b2.text
    b2_id = b2.json()["id"]

    # Duplicate batch name rejected
    dup_b = await client.post(
        "/api/teacher/batches",
        headers=t_headers,
        json={"name": "batch alpha"},
    )
    assert dup_b.status_code == 400

    # 2. Teacher creates one student inside Batch Alpha and one student outside any batch
    s_in = (
        await client.post(
            "/api/teacher/students",
            headers=t_headers,
            json={"full_name": "In Batch Student", "batch_id": b1_id, "roll_number": "A-01"},
        )
    )
    assert s_in.status_code == 201, s_in.text
    assert s_in.json()["batch_id"] == b1_id
    assert s_in.json()["batch_name"] == "Batch Alpha"

    s_out = (
        await client.post(
            "/api/teacher/students",
            headers=t_headers,
            json={"full_name": "Outside Student", "roll_number": "U-01"},
        )
    )
    assert s_out.status_code == 201, s_out.text
    assert s_out.json()["batch_id"] is None

    # Filter students by batch and unassigned
    alpha_list = (await client.get(f"/api/teacher/students?batch_id={b1_id}", headers=t_headers)).json()
    assert [s["full_name"] for s in alpha_list] == ["In Batch Student"]
    unassigned_list = (await client.get("/api/teacher/students?batch_id=unassigned", headers=t_headers)).json()
    assert [s["full_name"] for s in unassigned_list] == ["Outside Student"]

    # 3. Move outside student into Batch Alpha
    move1 = await client.patch(
        f"/api/teacher/students/{s_out.json()['id']}/batch",
        headers=t_headers,
        json={"batch_id": b1_id},
    )
    assert move1.status_code == 200
    assert move1.json()["batch_id"] == b1_id
    assert move1.json()["batch_name"] == "Batch Alpha"

    # 4. Bulk move both students from Batch Alpha to Batch Beta
    bulk = await client.post(
        "/api/teacher/batches/assign-students",
        headers=t_headers,
        json={"student_ids": [s_in.json()["id"], s_out.json()["id"]], "batch_id": b2_id},
    )
    assert bulk.status_code == 200
    assert bulk.json()["updated"] == 2

    batches_after = (await client.get("/api/teacher/batches", headers=t_headers)).json()
    counts = {b["name"]: b["student_count"] for b in batches_after}
    assert counts["Batch Alpha"] == 0
    assert counts["Batch Beta"] == 2

    # 5. Matrix returns batches & batch_name on each student
    matrix = (await client.get("/api/teacher/matrix", headers=t_headers)).json()
    assert len(matrix["batches"]) == 2
    assert all(row["student"]["batch_name"] == "Batch Beta" for row in matrix["students"])

    # 6. Deleting Batch Beta keeps students intact as Outside Batch (batch_id=None)
    del_b2 = await client.delete(f"/api/teacher/batches/{b2_id}", headers=t_headers)
    assert del_b2.status_code == 204
    remaining_students = (await client.get("/api/teacher/students", headers=t_headers)).json()
    assert len(remaining_students) == 2
    assert all(s["batch_id"] is None for s in remaining_students)
