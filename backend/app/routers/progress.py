from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import get_current_user, require_student
from app.core.database import get_db
from app.core.time_utils import ensure_utc, utcnow
from app.models.db_models import (
    Notification,
    Profile,
    QuizSubmission,
    StudentTopicProgress,
    Topic,
)
from app.schemas.schemas import (
    ClassProgressBoardOut,
    ProgressOut,
    QuizSubmitRequest,
    QuizSubmitResponse,
    StudentDashboardOut,
    WorkItemsUpdateRequest,
)
from app.services.grading import compute_mastery_tier, grade_quiz
from app.services.records import build_class_progress, build_student_dashboard

router = APIRouter(prefix="/api", tags=["student-progress"])


@router.put("/topics/{topic_id}/work-items", response_model=ProgressOut)
async def update_work_items(
    topic_id: str,
    payload: WorkItemsUpdateRequest,
    student: Profile = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> StudentTopicProgress:
    topic_res = await db.execute(
        select(Topic).where(Topic.id == topic_id, Topic.is_published.is_(True)).options(selectinload(Topic.questions))
    )
    topic = topic_res.scalar_one_or_none()
    if topic is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Published topic not found")

    valid_ids = {item["id"] for item in topic.work_items}
    cleaned_ids = [wid for wid in payload.completed_work_item_ids if wid in valid_ids]

    prog_res = await db.execute(
        select(StudentTopicProgress).where(
            StudentTopicProgress.student_id == student.id,
            StudentTopicProgress.topic_id == topic.id,
        )
    )
    prog = prog_res.scalar_one_or_none()
    max_score = sum(q.points for q in topic.questions)

    if prog is None:
        prog = StudentTopicProgress(
            student_id=student.id,
            topic_id=topic.id,
            completed_work_item_ids=cleaned_ids,
            status="in_progress" if cleaned_ids else "not_started",
            quiz_max_score=max_score,
        )
        db.add(prog)
    else:
        prog.completed_work_item_ids = cleaned_ids
        if prog.status in ("not_started", "in_progress"):
            prog.status = "in_progress" if cleaned_ids else "not_started"

    await db.commit()
    await db.refresh(prog)
    return prog


@router.post("/topics/{topic_id}/submit-quiz", response_model=QuizSubmitResponse)
async def submit_quiz(
    topic_id: str,
    payload: QuizSubmitRequest,
    student: Profile = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> QuizSubmitResponse:
    topic_res = await db.execute(
        select(Topic).where(Topic.id == topic_id, Topic.is_published.is_(True)).options(selectinload(Topic.questions))
    )
    topic = topic_res.scalar_one_or_none()
    if topic is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Published topic not found")

    prog_res = await db.execute(
        select(StudentTopicProgress).where(
            StudentTopicProgress.student_id == student.id,
            StudentTopicProgress.topic_id == topic.id,
        )
    )
    prog = prog_res.scalar_one_or_none()

    required_work_ids = {item["id"] for item in topic.work_items}
    if payload.completed_work_item_ids is not None:
        done_ids = [wid for wid in payload.completed_work_item_ids if wid in required_work_ids]
    elif prog is not None:
        done_ids = [wid for wid in prog.completed_work_item_ids if wid in required_work_ids]
    else:
        done_ids = []

    if required_work_ids and not required_work_ids.issubset(set(done_ids)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete all daily work checklist items before submitting your exit quiz.",
        )

    now = utcnow()
    score, max_score, details = grade_quiz(topic.questions, payload.answers)
    if topic.eod_deadline is None or now <= ensure_utc(topic.eod_deadline):
        new_status = "completed"
    else:
        new_status = "completed_late"

    if prog is None:
        prog = StudentTopicProgress(
            student_id=student.id,
            topic_id=topic.id,
        )
        db.add(prog)

    prog.completed_work_item_ids = done_ids
    prog.status = new_status
    prog.confidence = payload.confidence
    prog.doubt_note = payload.doubt_note.strip()
    prog.quiz_score = score
    prog.quiz_max_score = max_score
    prog.submitted_at = now
    prog.teacher_reviewed = False

    sub_res = await db.execute(
        select(QuizSubmission).where(
            QuizSubmission.student_id == student.id,
            QuizSubmission.topic_id == topic.id,
        )
    )
    sub = sub_res.scalar_one_or_none()
    serialized_details = [d.model_dump() for d in details]
    if sub is None:
        sub = QuizSubmission(
            student_id=student.id,
            topic_id=topic.id,
            answers=payload.answers,
            graded_details=serialized_details,
            submitted_at=now,
        )
        db.add(sub)
    else:
        sub.answers = payload.answers
        sub.graded_details = serialized_details
        sub.submitted_at = now

    if payload.confidence == "stuck":
        teachers_res = await db.execute(select(Profile).where(Profile.role == "teacher"))
        for teacher in teachers_res.scalars().all():
            doubt_preview = prog.doubt_note or "No specific doubt note provided."
            db.add(
                Notification(
                    recipient_id=teacher.id,
                    type="student_stuck",
                    title=f"{student.full_name} marked 'Stuck' on {topic.title}",
                    body=f"Score: {score}/{max_score}. Doubt: {doubt_preview}",
                    link_path=f"/teacher/students/{student.id}",
                    related_topic_id=topic.id,
                )
            )

    await db.commit()
    await db.refresh(prog)

    tier = compute_mastery_tier(score, max_score, new_status)
    return QuizSubmitResponse(
        progress=ProgressOut.model_validate(prog),
        graded_details=details,
        mastery_tier=tier if tier != "pending" else "red",
    )


@router.get("/student/dashboard", response_model=StudentDashboardOut)
async def get_student_dashboard(
    student: Profile = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> StudentDashboardOut:
    return await build_student_dashboard(db, student)


@router.get("/class-progress", response_model=ClassProgressBoardOut)
async def get_class_progress(
    current_user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ClassProgressBoardOut:
    """Return class-wide student progress leaderboard visible to all students and teachers."""
    return await build_class_progress(db, current_user)
