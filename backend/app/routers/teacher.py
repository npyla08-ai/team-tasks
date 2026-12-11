import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import require_teacher
from app.core.database import get_db
from app.core.time_utils import utcnow
from app.models.db_models import (
    Notification,
    Profile,
    QuizSubmission,
    StudentSignupRequest,
    StudentTopicProgress,
    Topic,
)
from app.schemas.schemas import (
    EodSweepResultOut,
    GradedDetail,
    MatrixCellOut,
    ProfileOut,
    ProgressOut,
    QuizResetRequest,
    SignupRequestApproveRequest,
    SignupRequestApproveResponse,
    StudentAccountCreateRequest,
    StudentAccountOut,
    StudentAccountUpdateRequest,
    StudentDashboardOut,
    StudentPasswordResetRequest,
    StudentRowStatsOut,
    StudentSignupRequestOut,
    StuckAlertOut,
    TeacherMatrixOut,
    TeacherRemarkRequest,
    TopicClassStatsOut,
    TopicStudentSubmissionOut,
)
from app.services.eod_tracker import run_eod_sweep
from app.services.grading import compute_mastery_tier
from app.services.records import build_student_dashboard, is_topic_overdue_24h

router = APIRouter(prefix="/api/teacher", tags=["teacher"])


def _slugify_email(full_name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", ".", full_name.lower()).strip(".") or "student"
    suffix = uuid.uuid4().hex[:4]
    return f"{slug}.{suffix}@class.local"


# --- Student Account Management (Create, View Passwords, Reset Password, Delete) ---
@router.get("/students", response_model=list[StudentAccountOut])
async def list_student_accounts(
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> list[StudentAccountOut]:
    res = await db.execute(
        select(Profile)
        .where(Profile.role == "student")
        .order_by(Profile.roll_number.asc(), Profile.full_name.asc())
    )
    return [StudentAccountOut.model_validate(s) for s in res.scalars().all()]


@router.post("/students", response_model=StudentAccountOut, status_code=status.HTTP_201_CREATED)
async def create_student_account(
    payload: StudentAccountCreateRequest,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> StudentAccountOut:
    email = payload.email.strip().lower() if (payload.email and payload.email.strip()) else _slugify_email(payload.full_name)
    existing = await db.execute(select(Profile).where(func.lower(Profile.email) == email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this email already exists",
        )

    student = Profile(
        full_name=payload.full_name.strip(),
        email=email,
        password=payload.password,
        role="student",
        roll_number=payload.roll_number.strip() if payload.roll_number else None,
    )
    db.add(student)
    await db.commit()
    await db.refresh(student)
    return StudentAccountOut.model_validate(student)


@router.patch("/students/{student_id}", response_model=StudentAccountOut)
async def update_student_account(
    student_id: str,
    payload: StudentAccountUpdateRequest,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> StudentAccountOut:
    res = await db.execute(
        select(Profile).where(Profile.id == student_id, Profile.role == "student")
    )
    student = res.scalar_one_or_none()
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    if payload.full_name is not None:
        student.full_name = payload.full_name.strip()

    if payload.email is not None:
        new_email = payload.email.strip().lower()
        dup = await db.execute(
            select(Profile.id).where(func.lower(Profile.email) == new_email, Profile.id != student_id)
        )
        if dup.scalar_one_or_none() is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Another account already uses this email",
            )
        student.email = new_email

    if payload.roll_number is not None:
        student.roll_number = payload.roll_number.strip() or None

    await db.commit()
    await db.refresh(student)
    return StudentAccountOut.model_validate(student)


@router.patch("/students/{student_id}/password", response_model=StudentAccountOut)
async def reset_student_password(
    student_id: str,
    payload: StudentPasswordResetRequest,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> StudentAccountOut:
    res = await db.execute(
        select(Profile).where(Profile.id == student_id, Profile.role == "student")
    )
    student = res.scalar_one_or_none()
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")

    student.password = payload.new_password
    await db.commit()
    await db.refresh(student)
    return StudentAccountOut.model_validate(student)


@router.delete("/students/unlinked")
async def delete_unlinked_students(
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    """Remove all legacy student accounts that are not linked to a GitHub ID."""
    res = await db.execute(
        delete(Profile).where(Profile.role == "student", Profile.github_id.is_(None))
    )
    await db.commit()
    return {"deleted": int(res.rowcount or 0)}


@router.delete("/students/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_student_account(
    student_id: str,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(
        select(Profile).where(Profile.id == student_id, Profile.role == "student")
    )
    student = res.scalar_one_or_none()
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")
    await db.delete(student)
    await db.commit()


# --- GitHub Student Signup Requests (Pending Approval -> Create Student Profile) ---
@router.get("/signup-requests", response_model=list[StudentSignupRequestOut])
async def list_signup_requests(
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> list[StudentSignupRequestOut]:
    res = await db.execute(
        select(StudentSignupRequest).order_by(StudentSignupRequest.created_at.desc())
    )
    requests = list(res.scalars().all())
    order_rank = {"pending": 0, "rejected": 1, "approved": 2}
    requests.sort(key=lambda r: order_rank.get(r.status, 3))
    return [StudentSignupRequestOut.model_validate(r) for r in requests]


@router.post("/signup-requests/{request_id}/approve", response_model=SignupRequestApproveResponse)
async def approve_signup_request(
    request_id: str,
    payload: SignupRequestApproveRequest | None = None,
    teacher: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> SignupRequestApproveResponse:
    res = await db.execute(
        select(StudentSignupRequest).where(StudentSignupRequest.id == request_id)
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Signup request not found")

    existing_res = await db.execute(
        select(Profile).where(Profile.github_id == req.github_id)
    )
    student = existing_res.scalar_one_or_none()

    if student is None:
        # Check email collision
        candidate_email = req.github_email.strip().lower()
        email_check = await db.execute(
            select(Profile).where(func.lower(Profile.email) == candidate_email)
        )
        existing_by_email = email_check.scalar_one_or_none()
        if existing_by_email is not None:
            if existing_by_email.role == "teacher":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="This GitHub email belongs to an existing teacher account.",
                )
            if existing_by_email.github_id is None:
                existing_by_email.github_id = req.github_id
                existing_by_email.github_username = req.github_username
                existing_by_email.github_email = req.github_email
                student = existing_by_email
            else:
                candidate_email = f"{req.github_username.lower()}.{req.github_id}@users.noreply.github.com"

        if student is None:
            chosen_name = (
                payload.full_name.strip()
                if (payload and payload.full_name and payload.full_name.strip())
                else (req.github_name.strip() or req.github_username)
            )
            chosen_roll = (
                payload.roll_number.strip() or None
                if (payload and payload.roll_number is not None)
                else None
            )
            student = Profile(
                full_name=chosen_name,
                email=candidate_email,
                password="",
                role="student",
                roll_number=chosen_roll,
                github_id=req.github_id,
                github_username=req.github_username,
                github_email=req.github_email,
                needs_name_setup=True,
            )
            db.add(student)

    req.status = "approved"
    req.reviewed_by = teacher.id
    req.reviewed_at = utcnow()
    await db.commit()
    await db.refresh(student)
    await db.refresh(req)
    return SignupRequestApproveResponse(
        request=StudentSignupRequestOut.model_validate(req),
        student=StudentAccountOut.model_validate(student),
    )


@router.post("/signup-requests/{request_id}/reject", response_model=StudentSignupRequestOut)
async def reject_signup_request(
    request_id: str,
    teacher: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> StudentSignupRequestOut:
    res = await db.execute(
        select(StudentSignupRequest).where(StudentSignupRequest.id == request_id)
    )
    req = res.scalar_one_or_none()
    if req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Signup request not found")

    req.status = "rejected"
    req.reviewed_by = teacher.id
    req.reviewed_at = utcnow()
    await db.commit()
    await db.refresh(req)
    return StudentSignupRequestOut.model_validate(req)


# --- Matrix & Topic Submissions ---
@router.get("/matrix", response_model=TeacherMatrixOut)
async def get_teacher_matrix(
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> TeacherMatrixOut:
    now = utcnow()
    topics_res = await db.execute(
        select(Topic)
        .options(selectinload(Topic.questions))
        .order_by(Topic.topic_date.desc(), Topic.created_at.desc())
    )
    topics = list(topics_res.scalars().all())

    students_res = await db.execute(
        select(Profile)
        .where(Profile.role == "student")
        .order_by(Profile.roll_number.asc(), Profile.full_name.asc())
    )
    students = list(students_res.scalars().all())

    progress_res = await db.execute(select(StudentTopicProgress))
    progress_map: dict[tuple[str, str], StudentTopicProgress] = {
        (p.student_id, p.topic_id): p for p in progress_res.scalars().all()
    }

    topic_stats: list[TopicClassStatsOut] = []
    topic_max_map: dict[str, int] = {}
    for topic in topics:
        max_score = sum(q.points for q in topic.questions)
        topic_max_map[topic.id] = max_score

        completed_count = 0
        missed_count = 0
        pending_count = 0
        overdue_24h_count = 0
        stuck_count = 0
        pcts: list[float] = []

        for stu in students:
            prog = progress_map.get((stu.id, topic.id))
            st = prog.status if prog else "not_started"
            if st in ("completed", "completed_late"):
                completed_count += 1
                eff_max = prog.quiz_max_score if (prog and prog.quiz_max_score > 0) else max_score
                if eff_max > 0:
                    pcts.append(((prog.quiz_score if prog else 0) / eff_max) * 100.0)
            elif st == "missed":
                missed_count += 1
            else:
                pending_count += 1

            if is_topic_overdue_24h(topic, st, now=now):
                overdue_24h_count += 1

            if prog and prog.confidence == "stuck":
                stuck_count += 1

        topic_stats.append(
            TopicClassStatsOut(
                topic_id=topic.id,
                title=topic.title,
                topic_date=topic.topic_date,
                eod_deadline=topic.eod_deadline,
                published_at=topic.published_at,
                is_published=topic.is_published,
                completed_count=completed_count,
                missed_count=missed_count,
                pending_count=pending_count,
                overdue_24h_count=overdue_24h_count,
                stuck_count=stuck_count,
                avg_quiz_pct=round(sum(pcts) / len(pcts), 1) if pcts else 0.0,
            )
        )

    published_topics = [t for t in topics if t.is_published]
    student_rows: list[StudentRowStatsOut] = []
    stuck_alerts: list[StuckAlertOut] = []
    topic_by_id = {t.id: t for t in topics}

    for stu in students:
        cells: dict[str, MatrixCellOut] = {}
        completed_pub = 0
        missed_pub = 0
        pcts: list[float] = []

        for topic in topics:
            prog = progress_map.get((stu.id, topic.id))
            st = prog.status if prog else "not_started"
            score = prog.quiz_score if prog else 0
            max_score = prog.quiz_max_score if (prog and prog.quiz_max_score > 0) else topic_max_map[topic.id]
            tier = compute_mastery_tier(score, max_score, st)
            overdue_24h = is_topic_overdue_24h(topic, st, now=now)

            cells[topic.id] = MatrixCellOut(
                progress_id=prog.id if prog else None,
                student_id=stu.id,
                topic_id=topic.id,
                status=st,  # type: ignore[arg-type]
                is_overdue_24h=overdue_24h,
                confidence=prog.confidence if prog else None,  # type: ignore[arg-type]
                quiz_score=score,
                quiz_max_score=max_score,
                mastery_tier=tier,
                doubt_note=prog.doubt_note if prog else "",
                teacher_reviewed=prog.teacher_reviewed if prog else False,
                teacher_remark=prog.teacher_remark if prog else "",
            )

            if topic.is_published:
                if st in ("completed", "completed_late"):
                    completed_pub += 1
                    if max_score > 0:
                        pcts.append((score / max_score) * 100.0)
                elif st == "missed":
                    missed_pub += 1

            if prog and prog.confidence in ("stuck", "need_review"):
                stuck_alerts.append(
                    StuckAlertOut(
                        progress_id=prog.id,
                        student_id=stu.id,
                        student_name=stu.full_name,
                        roll_number=stu.roll_number,
                        topic_id=topic.id,
                        topic_title=topic_by_id[topic.id].title,
                        confidence=prog.confidence,  # type: ignore[arg-type]
                        doubt_note=prog.doubt_note,
                        quiz_score=score,
                        quiz_max_score=max_score,
                        teacher_reviewed=prog.teacher_reviewed,
                        teacher_remark=prog.teacher_remark,
                    )
                )

        pub_count = len(published_topics)
        comp_rate = round((completed_pub / pub_count) * 100.0, 1) if pub_count > 0 else 0.0
        avg_pct = round(sum(pcts) / len(pcts), 1) if pcts else 0.0

        student_rows.append(
            StudentRowStatsOut(
                student=ProfileOut.model_validate(stu),
                completion_rate=comp_rate,
                average_quiz_pct=avg_pct,
                missed_count=missed_pub,
                cells=cells,
            )
        )

    stuck_alerts.sort(
        key=lambda a: (a.teacher_reviewed, 0 if a.confidence == "stuck" else 1, a.student_name)
    )

    pending_req_count_res = await db.execute(
        select(func.count(StudentSignupRequest.id)).where(StudentSignupRequest.status == "pending")
    )
    pending_signup_requests_count = int(pending_req_count_res.scalar_one() or 0)

    return TeacherMatrixOut(
        topics=topic_stats,
        students=student_rows,
        stuck_alerts=stuck_alerts,
        pending_signup_requests_count=pending_signup_requests_count,
    )


@router.get("/topics/{topic_id}/submissions", response_model=list[TopicStudentSubmissionOut])
async def get_topic_submissions(
    topic_id: str,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> list[TopicStudentSubmissionOut]:
    topic_res = await db.execute(
        select(Topic).where(Topic.id == topic_id).options(selectinload(Topic.questions))
    )
    topic = topic_res.scalar_one_or_none()
    if topic is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found")

    now = utcnow()
    max_score = sum(q.points for q in topic.questions)

    students_res = await db.execute(
        select(Profile).where(Profile.role == "student").order_by(Profile.roll_number.asc(), Profile.full_name.asc())
    )
    students = list(students_res.scalars().all())

    prog_res = await db.execute(select(StudentTopicProgress).where(StudentTopicProgress.topic_id == topic_id))
    prog_by_stu = {p.student_id: p for p in prog_res.scalars().all()}

    sub_res = await db.execute(select(QuizSubmission).where(QuizSubmission.topic_id == topic_id))
    sub_by_stu = {s.student_id: s for s in sub_res.scalars().all()}

    output: list[TopicStudentSubmissionOut] = []
    for stu in students:
        prog = prog_by_stu.get(stu.id)
        sub = sub_by_stu.get(stu.id)
        st = prog.status if prog else "not_started"
        output.append(
            TopicStudentSubmissionOut(
                student_id=stu.id,
                student_name=stu.full_name,
                roll_number=stu.roll_number,
                progress_id=prog.id if prog else None,
                status=st,  # type: ignore[arg-type]
                is_overdue_24h=is_topic_overdue_24h(topic, st, now=now),
                confidence=prog.confidence if prog else None,  # type: ignore[arg-type]
                quiz_score=prog.quiz_score if prog else 0,
                quiz_max_score=prog.quiz_max_score if (prog and prog.quiz_max_score > 0) else max_score,
                doubt_note=prog.doubt_note if prog else "",
                teacher_remark=prog.teacher_remark if prog else "",
                submitted_at=prog.submitted_at if prog else None,
                graded_details=[GradedDetail(**d) for d in sub.graded_details] if (sub and sub.graded_details) else [],
            )
        )
    return output


@router.post("/topics/{topic_id}/students/{student_id}/reset-quiz", response_model=ProgressOut)
async def reset_student_quiz(
    topic_id: str,
    student_id: str,
    payload: QuizResetRequest,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> StudentTopicProgress:
    topic_res = await db.execute(
        select(Topic).where(Topic.id == topic_id).options(selectinload(Topic.questions))
    )
    topic = topic_res.scalar_one_or_none()
    if topic is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found")

    prog_res = await db.execute(
        select(StudentTopicProgress).where(
            StudentTopicProgress.topic_id == topic_id,
            StudentTopicProgress.student_id == student_id,
        )
    )
    prog = prog_res.scalar_one_or_none()
    if prog is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No submission found to reset")

    await db.execute(
        delete(QuizSubmission).where(
            QuizSubmission.topic_id == topic_id,
            QuizSubmission.student_id == student_id,
        )
    )

    remark_text = payload.remark.strip() or "Please review the topic and give the quiz another attempt."
    prog.quiz_score = 0
    prog.quiz_max_score = sum(q.points for q in topic.questions)
    prog.submitted_at = None
    prog.confidence = None
    prog.doubt_note = ""
    prog.teacher_reviewed = False
    prog.teacher_remark = remark_text
    prog.status = "in_progress" if prog.completed_work_item_ids else "not_started"

    db.add(
        Notification(
            recipient_id=student_id,
            type="teacher_feedback",
            title=f"Quiz Reset: Retry '{topic.title}'",
            body=remark_text,
            link_path=f"/topics/{topic.id}",
            related_topic_id=topic.id,
        )
    )

    await db.commit()
    await db.refresh(prog)
    return prog


@router.get("/students/{student_id}", response_model=StudentDashboardOut)
async def get_student_record(
    student_id: str,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> StudentDashboardOut:
    result = await db.execute(
        select(Profile).where(Profile.id == student_id, Profile.role == "student")
    )
    student = result.scalar_one_or_none()
    if student is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found")
    return await build_student_dashboard(db, student)


@router.patch("/progress/{progress_id}/remark", response_model=ProgressOut)
async def add_teacher_remark(
    progress_id: str,
    payload: TeacherRemarkRequest,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> StudentTopicProgress:
    res = await db.execute(select(StudentTopicProgress).where(StudentTopicProgress.id == progress_id))
    prog = res.scalar_one_or_none()
    if prog is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student progress record not found")

    prog.teacher_remark = payload.teacher_remark.strip()
    prog.teacher_reviewed = payload.teacher_reviewed

    topic_res = await db.execute(select(Topic).where(Topic.id == prog.topic_id))
    topic = topic_res.scalar_one_or_none()
    topic_title = topic.title if topic else "your topic"

    if prog.teacher_remark:
        db.add(
            Notification(
                recipient_id=prog.student_id,
                type="teacher_feedback",
                title=f"Teacher feedback on {topic_title}",
                body=prog.teacher_remark,
                link_path=f"/topics/{prog.topic_id}",
                related_topic_id=prog.topic_id,
            )
        )

    await db.commit()
    await db.refresh(prog)
    return prog


@router.post("/run-eod-sweep", response_model=EodSweepResultOut)
async def trigger_eod_sweep(
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> EodSweepResultOut:
    return await run_eod_sweep(db)
