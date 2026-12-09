from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.time_utils import ensure_utc, utcnow
from app.models.db_models import Profile, StudentTopicProgress, Topic
from app.schemas.schemas import StudentDashboardOut, StudentTopicHistoryItem
from app.services.grading import compute_mastery_tier


def is_topic_overdue_24h(topic: Topic, status: str, now=None) -> bool:
    """Return True if a published topic has been pending for >24 hours since publication."""
    if not topic.is_published or status in ("completed", "completed_late"):
        return False
    current_time = ensure_utc(now or utcnow())
    pub_time = ensure_utc(topic.published_at or topic.created_at)
    return current_time >= (pub_time + timedelta(hours=24))


async def build_student_dashboard(db: AsyncSession, student: Profile) -> StudentDashboardOut:
    """Aggregate an individual student's complete topic history, scores, streak, and weak areas."""
    topics_result = await db.execute(
        select(Topic)
        .where(Topic.is_published.is_(True))
        .options(selectinload(Topic.questions))
        .order_by(Topic.topic_date.desc(), Topic.created_at.desc())
    )
    topics = list(topics_result.scalars().all())

    progress_result = await db.execute(
        select(StudentTopicProgress).where(StudentTopicProgress.student_id == student.id)
    )
    progress_by_topic = {p.topic_id: p for p in progress_result.scalars().all()}

    now = utcnow()
    history: list[StudentTopicHistoryItem] = []
    completed_count = 0
    missed_count = 0
    pending_count = 0
    quiz_pcts: list[float] = []

    for topic in topics:
        prog = progress_by_topic.get(topic.id)
        topic_max = sum(q.points for q in topic.questions)
        status = prog.status if prog else "not_started"
        score = prog.quiz_score if prog else 0
        max_score = prog.quiz_max_score if (prog and prog.quiz_max_score > 0) else topic_max

        if status in ("completed", "completed_late"):
            completed_count += 1
            if max_score > 0:
                quiz_pcts.append((score / max_score) * 100.0)
        elif status == "missed":
            missed_count += 1
            if max_score > 0:
                quiz_pcts.append(0.0)
        else:
            pending_count += 1

        tier = compute_mastery_tier(score, max_score, status)
        overdue_24h = is_topic_overdue_24h(topic, status, now=now)

        history.append(
            StudentTopicHistoryItem(
                topic_id=topic.id,
                title=topic.title,
                topic_date=topic.topic_date,
                eod_deadline=topic.eod_deadline,
                published_at=topic.published_at,
                status=status,  # type: ignore[arg-type]
                is_overdue_24h=overdue_24h,
                confidence=prog.confidence if prog else None,  # type: ignore[arg-type]
                quiz_score=score,
                quiz_max_score=max_score,
                mastery_tier=tier,
                doubt_note=prog.doubt_note if prog else "",
                teacher_remark=prog.teacher_remark if prog else "",
                teacher_reviewed=prog.teacher_reviewed if prog else False,
                submitted_at=prog.submitted_at if prog else None,
            )
        )

    streak = 0
    for item in history:
        if item.status in ("completed", "completed_late"):
            streak += 1
        elif item.status in ("not_started", "in_progress") and (
            item.eod_deadline is None or now <= ensure_utc(item.eod_deadline)
        ):
            continue
        else:
            break

    weak_topics = [
        item
        for item in history
        if item.status == "missed"
        or item.confidence in ("stuck", "need_review")
        or (item.status in ("completed", "completed_late") and item.mastery_tier in ("yellow", "red"))
    ]

    total_topics = len(topics)
    completion_rate = round((completed_count / total_topics) * 100.0, 1) if total_topics > 0 else 0.0
    average_quiz_pct = round(sum(quiz_pcts) / len(quiz_pcts), 1) if quiz_pcts else 0.0

    return StudentDashboardOut(
        student=student,  # type: ignore[arg-type]
        total_topics=total_topics,
        completed_count=completed_count,
        missed_count=missed_count,
        pending_count=pending_count,
        completion_rate=completion_rate,
        average_quiz_pct=average_quiz_pct,
        current_streak=streak,
        weak_topics=weak_topics,
        history=history,
    )
