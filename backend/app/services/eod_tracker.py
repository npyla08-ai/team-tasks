from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.core.time_utils import ensure_utc, utcnow
from app.models.db_models import Notification, Profile, StudentTopicProgress, Topic
from app.schemas.schemas import EodSweepResultOut


async def _notification_exists(
    db: AsyncSession, recipient_id: str, topic_id: str, notif_type: str
) -> bool:
    result = await db.execute(
        select(Notification.id).where(
            Notification.recipient_id == recipient_id,
            Notification.related_topic_id == topic_id,
            Notification.type == notif_type,
        )
    )
    return result.scalar_one_or_none() is not None


async def run_eod_sweep(db: AsyncSession, now: datetime | None = None) -> EodSweepResultOut:
    """Check published topics for optional EOD deadlines or >24h pending reminders."""
    settings = get_settings()
    current_time = ensure_utc(now or utcnow())
    reminder_window = timedelta(hours=settings.eod_reminder_hours_before)

    topics_result = await db.execute(
        select(Topic).where(Topic.is_published.is_(True)).options(selectinload(Topic.questions))
    )
    topics = list(topics_result.scalars().all())

    students_result = await db.execute(select(Profile).where(Profile.role == "student"))
    students = list(students_result.scalars().all())

    teachers_result = await db.execute(select(Profile).where(Profile.role == "teacher"))
    teachers = list(teachers_result.scalars().all())

    marked_missed = 0
    reminders_sent = 0

    for topic in topics:
        max_score = sum(q.points for q in topic.questions)
        progress_result = await db.execute(
            select(StudentTopicProgress).where(StudentTopicProgress.topic_id == topic.id)
        )
        progress_by_student = {p.student_id: p for p in progress_result.scalars().all()}

        # Case 1: Optional EOD deadline is configured
        if topic.eod_deadline is not None:
            deadline = ensure_utc(topic.eod_deadline)
            if current_time > deadline:
                newly_missed_names: list[str] = []
                for student in students:
                    prog = progress_by_student.get(student.id)
                    if prog is None:
                        prog = StudentTopicProgress(
                            student_id=student.id,
                            topic_id=topic.id,
                            completed_work_item_ids=[],
                            status="missed",
                            quiz_score=0,
                            quiz_max_score=max_score,
                        )
                        db.add(prog)
                        newly_missed_names.append(student.full_name)
                        marked_missed += 1
                    elif prog.status in ("not_started", "in_progress"):
                        prog.status = "missed"
                        prog.quiz_max_score = max_score
                        newly_missed_names.append(student.full_name)
                        marked_missed += 1

                    if prog.status == "missed":
                        already = await _notification_exists(db, student.id, topic.id, "eod_missed")
                        if not already:
                            db.add(
                                Notification(
                                    recipient_id=student.id,
                                    type="eod_missed",
                                    title=f"Missed EOD: {topic.title}",
                                    body=(
                                        f"The optional cutoff for '{topic.title}' passed. "
                                        "You can still complete and submit it."
                                    ),
                                    link_path=f"/topics/{topic.id}",
                                    related_topic_id=topic.id,
                                )
                            )

                if newly_missed_names:
                    preview = ", ".join(newly_missed_names[:5])
                    suffix = f" (+{len(newly_missed_names) - 5} more)" if len(newly_missed_names) > 5 else ""
                    for teacher in teachers:
                        db.add(
                            Notification(
                                recipient_id=teacher.id,
                                type="eod_missed",
                                title=f"Cutoff Summary: {len(newly_missed_names)} pending '{topic.title}'",
                                body=f"Students past cutoff: {preview}{suffix}.",
                                link_path="/dashboard",
                                related_topic_id=topic.id,
                            )
                        )
            elif (deadline - current_time) <= reminder_window:
                for student in students:
                    prog = progress_by_student.get(student.id)
                    if prog is None or prog.status in ("not_started", "in_progress"):
                        already = await _notification_exists(db, student.id, topic.id, "eod_reminder")
                        if not already:
                            db.add(
                                Notification(
                                    recipient_id=student.id,
                                    type="eod_reminder",
                                    title=f"Reminder: {topic.title}",
                                    body=f"Finish your checklist and exit quiz for '{topic.title}'.",
                                    link_path=f"/topics/{topic.id}",
                                    related_topic_id=topic.id,
                                )
                            )
                            reminders_sent += 1

        # Case 2: No EOD deadline -> gently remind students & flag teacher as Pending after 24 hours
        else:
            pub_base = ensure_utc(topic.published_at or topic.created_at)
            if current_time >= (pub_base + timedelta(hours=24)):
                for student in students:
                    prog = progress_by_student.get(student.id)
                    if prog is None or prog.status in ("not_started", "in_progress"):
                        already = await _notification_exists(db, student.id, topic.id, "eod_reminder")
                        if not already:
                            db.add(
                                Notification(
                                    recipient_id=student.id,
                                    type="eod_reminder",
                                    title=f"Pending >24h: {topic.title}",
                                    body=(
                                        f"'{topic.title}' was published over 24 hours ago. "
                                        "Please complete it when you're ready."
                                    ),
                                    link_path=f"/topics/{topic.id}",
                                    related_topic_id=topic.id,
                                )
                            )
                            reminders_sent += 1

    await db.commit()
    return EodSweepResultOut(
        marked_missed=marked_missed,
        reminders_sent=reminders_sent,
        topics_checked=len(topics),
    )
