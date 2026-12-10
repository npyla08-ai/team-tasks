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

from app.core.config import Settings  # noqa: E402
from app.core.database import Base, get_db  # noqa: E402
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


@pytest.mark.asyncio
async def test_teacher_creates_views_resets_student_passwords_and_rbac(client: httpx.AsyncClient):
    t_auth = await _register_teacher(client, "t1@class.local", "Prof. One", "tpass1")
    t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

    # Teacher creates student using only name + password
    stu_create = await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Riya Sharma", "password": "init123", "roll_number": "CS-10"},
    )
    assert stu_create.status_code == 201, stu_create.text
    stu = stu_create.json()
    assert stu["password"] == "init123"

    # Teacher can list students and see saved passwords
    roster = await client.get("/api/teacher/students", headers=t_headers)
    assert roster.status_code == 200
    assert roster.json()[0]["password"] == "init123"

    # Student logs in by name + password (no JWT, DB session token)
    login_res = await client.post(
        "/api/auth/login",
        json={"identifier": "Riya Sharma", "password": "init123", "role": "student"},
    )
    assert login_res.status_code == 200
    stu_headers = {"Authorization": f"Bearer {login_res.json()['access_token']}"}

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

    # Teacher resets student password
    reset_res = await client.patch(
        f"/api/teacher/students/{stu['id']}/password",
        headers=t_headers,
        json={"new_password": "newpass456"},
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["password"] == "newpass456"

    # Old password rejected; new password works with updated email
    old_login = await client.post(
        "/api/auth/login",
        json={"identifier": "riya.verma@school.edu", "password": "init123", "role": "student"},
    )
    assert old_login.status_code == 401
    new_login = await client.post(
        "/api/auth/login",
        json={"identifier": "riya.verma@school.edu", "password": "newpass456", "role": "student"},
    )
    assert new_login.status_code == 200


@pytest.mark.asyncio
async def test_edit_topic_quiz_and_reset_student_attempt(client: httpx.AsyncClient):
    t_auth = await _register_teacher(client, "t2@class.local", "Prof. Two", "tpass2")
    t_headers = {"Authorization": f"Bearer {t_auth['access_token']}"}

    await client.post(
        "/api/teacher/students",
        headers=t_headers,
        json={"full_name": "Kabir Mehta", "password": "k123", "roll_number": "CS-11"},
    )
    s_login = await client.post(
        "/api/auth/login",
        json={"identifier": "Kabir Mehta", "password": "k123", "role": "student"},
    )
    s_headers = {"Authorization": f"Bearer {s_login.json()['access_token']}"}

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

    s1_login = await client.post(
        "/api/auth/login",
        json={"identifier": "Ananya Rao", "password": "a123", "role": "student"},
    )
    s2_login = await client.post(
        "/api/auth/login",
        json={"identifier": "Vikram Das", "password": "v123", "role": "student"},
    )
    s1_headers = {"Authorization": f"Bearer {s1_login.json()['access_token']}"}
    s2_headers = {"Authorization": f"Bearer {s2_login.json()['access_token']}"}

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

    s1_login = await client.post(
        "/api/auth/login",
        json={"identifier": "Neha Singh", "password": "n123", "role": "student"},
    )
    s2_login = await client.post(
        "/api/auth/login",
        json={"identifier": "Rohan Kumar", "password": "r123", "role": "student"},
    )
    s1_headers = {"Authorization": f"Bearer {s1_login.json()['access_token']}"}
    s2_headers = {"Authorization": f"Bearer {s2_login.json()['access_token']}"}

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
