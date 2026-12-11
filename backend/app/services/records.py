from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.time_utils import ensure_utc, utcnow
from app.models.db_models import Batch, Profile, StudentTopicProgress, Topic
from app.schemas.schemas import (
    ClassProgressBoardOut,
    ClassProgressTopicOut,
    PeerProgressRowOut,
    PeerTopicCellOut,
    ProfileOut,
    StudentDashboardOut,
    StudentTopicHistoryItem,
)
from app.services.grading import compute_mastery_tier


def is_topic_overdue_24h(topic: Topic, status: str, now=None) -> bool:
    """Return True if a published topic has been pending for >24 hours since publication."""
    if not topic.is_published or status in ("completed", "completed_late"):
        return False
    current_time = ensure_utc(now or utcnow())
    pub_time = ensure_utc(topic.published_at or topic.created_at)
    return current_time >= (pub_time + timedelta(hours=24))


def _compute_streak(topic_status_pairs: list[tuple[Topic, str]], now: datetime) -> int:
    """Count consecutive completed topics from newest published topic backwards."""
    streak = 0
    for topic, status in topic_status_pairs:
        if status in ("completed", "completed_late"):
            streak += 1
        elif status in ("not_started", "in_progress") and (
            topic.eod_deadline is None or now <= ensure_utc(topic.eod_deadline)
        ):
            continue
        else:
            break
    return streak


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
    streak_pairs: list[tuple[Topic, str]] = []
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
        streak_pairs.append((topic, status))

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

    streak = _compute_streak(streak_pairs, now)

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

    batch_name: str | None = None
    if student.batch_id:
        b_res = await db.execute(select(Batch.name).where(Batch.id == student.batch_id))
        batch_name = b_res.scalar_one_or_none()
    student_out = ProfileOut.model_validate(student).model_copy(update={"batch_name": batch_name})

    return StudentDashboardOut(
        student=student_out,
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


async def build_class_progress(db: AsyncSession, viewer: Profile) -> ClassProgressBoardOut:
    """Build a motivating class-wide peer progress board without exposing private emails/passwords/doubts."""
    topics_res = await db.execute(
        select(Topic)
        .where(Topic.is_published.is_(True))
        .options(selectinload(Topic.questions))
        .order_by(Topic.topic_date.desc(), Topic.created_at.desc())
    )
    topics = list(topics_res.scalars().all())

    students_res = await db.execute(
        select(Profile)
        .where(Profile.role == "student")
        .order_by(Profile.full_name.asc())
    )
    students = list(students_res.scalars().all())

    prog_res = await db.execute(select(StudentTopicProgress))
    progress_map = {(p.student_id, p.topic_id): p for p in prog_res.scalars().all()}

    batches_res = await db.execute(select(Batch.id, Batch.name))
    batch_name_map = {bid: bname for bid, bname in batches_res.all()}

    now = utcnow()
    total_topics = len(topics)
    total_students = len(students)

    topic_max_map = {t.id: sum(q.points for q in t.questions) for t in topics}
    topic_completed_counts = {t.id: 0 for t in topics}

    raw_rows: list[PeerProgressRowOut] = []
    for stu in students:
        completed_count = 0
        quiz_pcts: list[float] = []
        streak_pairs: list[tuple[Topic, str]] = []
        topic_statuses: dict[str, PeerTopicCellOut] = {}

        for topic in topics:
            prog = progress_map.get((stu.id, topic.id))
            status = prog.status if prog else "not_started"
            score = prog.quiz_score if prog else 0
            max_score = prog.quiz_max_score if (prog and prog.quiz_max_score > 0) else topic_max_map[topic.id]
            tier = compute_mastery_tier(score, max_score, status)

            if status in ("completed", "completed_late"):
                completed_count += 1
                topic_completed_counts[topic.id] += 1
                if max_score > 0:
                    quiz_pcts.append((score / max_score) * 100.0)
            elif status == "missed" and max_score > 0:
                quiz_pcts.append(0.0)

            streak_pairs.append((topic, status))
            topic_statuses[topic.id] = PeerTopicCellOut(
                status=status,  # type: ignore[arg-type]
                mastery_tier=tier,
                quiz_score=score,
                quiz_max_score=max_score,
            )

        comp_rate = round((completed_count / total_topics) * 100.0, 1) if total_topics > 0 else 0.0
        avg_quiz = round(sum(quiz_pcts) / len(quiz_pcts), 1) if quiz_pcts else 0.0
        streak = _compute_streak(streak_pairs, now)

        raw_rows.append(
            PeerProgressRowOut(
                rank=0,
                student_id=stu.id,
                full_name=stu.full_name,
                roll_number=stu.roll_number,
                batch_id=stu.batch_id,
                batch_name=batch_name_map.get(stu.batch_id) if stu.batch_id else None,
                is_me=stu.id == viewer.id,
                completed_count=completed_count,
                total_topics=total_topics,
                completion_rate=comp_rate,
                average_quiz_pct=avg_quiz,
                current_streak=streak,
                topic_statuses=topic_statuses,
            )
        )

    raw_rows.sort(
        key=lambda r: (-r.completion_rate, -r.current_streak, -r.average_quiz_pct, r.full_name.lower())
    )

    my_rank: int | None = None
    ranked_rows: list[PeerProgressRowOut] = []
    for idx, row in enumerate(raw_rows, start=1):
        updated = row.model_copy(update={"rank": idx})
        if updated.is_me:
            my_rank = idx
        ranked_rows.append(updated)

    topic_summaries = [
        ClassProgressTopicOut(
            topic_id=t.id,
            title=t.title,
            topic_date=t.topic_date,
            completed_count=topic_completed_counts[t.id],
            total_students=total_students,
        )
        for t in topics
    ]

    class_avg_completion = (
        round(sum(r.completion_rate for r in ranked_rows) / total_students, 1)
        if total_students > 0
        else 0.0
    )
    class_avg_quiz_pct = (
        round(sum(r.average_quiz_pct for r in ranked_rows) / total_students, 1)
        if total_students > 0
        else 0.0
    )
    top_streak = max((r.current_streak for r in ranked_rows), default=0)

    return ClassProgressBoardOut(
        topics=topic_summaries,
        students=ranked_rows,
        class_avg_completion=class_avg_completion,
        class_avg_quiz_pct=class_avg_quiz_pct,
        top_streak=top_streak,
        my_rank=my_rank,
    )
