from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.auth import get_current_user, require_teacher
from app.core.database import get_db
from app.core.time_utils import utcnow
from app.models.db_models import (
    Notification,
    Profile,
    QuizQuestion,
    QuizSubmission,
    StudentTopicProgress,
    Topic,
)
from app.schemas.schemas import (
    GradedDetail,
    ProgressOut,
    QuizQuestionCreate,
    QuizQuestionStudentOut,
    QuizQuestionTeacherOut,
    TopicCreate,
    TopicDetailOut,
    TopicSummaryOut,
    TopicUpdate,
    WorkItem,
)

router = APIRouter(prefix="/api/topics", tags=["topics"])


async def _notify_students_published(db: AsyncSession, topic: Topic) -> None:
    students_res = await db.execute(select(Profile).where(Profile.role == "student"))
    students = list(students_res.scalars().all())
    for stu in students:
        existing = await db.execute(
            select(Notification.id).where(
                Notification.recipient_id == stu.id,
                Notification.related_topic_id == topic.id,
                Notification.type == "topic_published",
            )
        )
        if existing.scalar_one_or_none() is None:
            db.add(
                Notification(
                    recipient_id=stu.id,
                    type="topic_published",
                    title=f"New Topic: {topic.title}",
                    body="Review the work checklist and complete the understanding check.",
                    link_path=f"/topics/{topic.id}",
                    related_topic_id=topic.id,
                )
            )


def _to_summary(topic: Topic) -> TopicSummaryOut:
    return TopicSummaryOut(
        id=topic.id,
        title=topic.title,
        description=topic.description,
        topic_date=topic.topic_date,
        eod_deadline=topic.eod_deadline,
        published_at=topic.published_at,
        work_items=[WorkItem(**item) for item in topic.work_items],
        is_published=topic.is_published,
        question_count=len(topic.questions),
        max_score=sum(q.points for q in topic.questions),
        created_at=topic.created_at,
    )


@router.get("", response_model=list[TopicSummaryOut])
async def list_topics(
    current_user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[TopicSummaryOut]:
    query = (
        select(Topic)
        .options(selectinload(Topic.questions))
        .order_by(Topic.topic_date.desc(), Topic.created_at.desc())
    )
    if current_user.role != "teacher":
        query = query.where(Topic.is_published.is_(True))
    result = await db.execute(query)
    topics = list(result.scalars().all())
    return [_to_summary(t) for t in topics]


@router.post("", response_model=TopicDetailOut, status_code=status.HTTP_201_CREATED)
async def create_topic(
    payload: TopicCreate,
    teacher: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> TopicDetailOut:
    now = utcnow()
    topic = Topic(
        title=payload.title.strip(),
        description=payload.description.strip(),
        topic_date=payload.topic_date,
        eod_deadline=payload.eod_deadline,
        published_at=now if payload.is_published else None,
        work_items=[item.model_dump() for item in payload.work_items],
        is_published=payload.is_published,
        created_by=teacher.id,
    )
    db.add(topic)
    await db.flush()

    for idx, q in enumerate(payload.questions):
        db.add(
            QuizQuestion(
                topic_id=topic.id,
                prompt=q.prompt.strip(),
                question_type=q.question_type,
                options=q.options,
                correct_answer=q.correct_answer.strip(),
                explanation=q.explanation.strip(),
                points=q.points,
                order_index=q.order_index if q.order_index else idx,
            )
        )

    if topic.is_published:
        await _notify_students_published(db, topic)

    await db.commit()

    refreshed = await db.execute(
        select(Topic).where(Topic.id == topic.id).options(selectinload(Topic.questions))
    )
    topic_loaded = refreshed.scalar_one()
    return TopicDetailOut(
        **_to_summary(topic_loaded).model_dump(),
        questions=[QuizQuestionTeacherOut.model_validate(q) for q in topic_loaded.questions],
    )


@router.get("/{topic_id}", response_model=TopicDetailOut)
async def get_topic(
    topic_id: str,
    current_user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> TopicDetailOut:
    result = await db.execute(
        select(Topic).where(Topic.id == topic_id).options(selectinload(Topic.questions))
    )
    topic = result.scalar_one_or_none()
    if topic is None or (current_user.role != "teacher" and not topic.is_published):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found")

    summary = _to_summary(topic)
    if current_user.role == "teacher":
        return TopicDetailOut(
            **summary.model_dump(),
            questions=[QuizQuestionTeacherOut.model_validate(q) for q in topic.questions],
        )

    prog_res = await db.execute(
        select(StudentTopicProgress).where(
            StudentTopicProgress.student_id == current_user.id,
            StudentTopicProgress.topic_id == topic.id,
        )
    )
    prog = prog_res.scalar_one_or_none()

    sub_res = await db.execute(
        select(QuizSubmission).where(
            QuizSubmission.student_id == current_user.id,
            QuizSubmission.topic_id == topic.id,
        )
    )
    sub = sub_res.scalar_one_or_none()
    graded = [GradedDetail(**d) for d in sub.graded_details] if (sub and sub.graded_details) else None

    return TopicDetailOut(
        **summary.model_dump(),
        questions=[QuizQuestionStudentOut.model_validate(q) for q in topic.questions],
        my_progress=ProgressOut.model_validate(prog) if prog else None,
        my_graded_details=graded,
    )


@router.patch("/{topic_id}", response_model=TopicDetailOut)
async def update_topic(
    topic_id: str,
    payload: TopicUpdate,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> TopicDetailOut:
    result = await db.execute(
        select(Topic).where(Topic.id == topic_id).options(selectinload(Topic.questions))
    )
    topic = result.scalar_one_or_none()
    if topic is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found")

    was_published = topic.is_published
    if payload.title is not None:
        topic.title = payload.title.strip()
    if payload.description is not None:
        topic.description = payload.description.strip()
    if payload.topic_date is not None:
        topic.topic_date = payload.topic_date
    if payload.clear_eod_deadline:
        topic.eod_deadline = None
    elif payload.eod_deadline is not None:
        topic.eod_deadline = payload.eod_deadline
    if payload.work_items is not None:
        topic.work_items = [item.model_dump() for item in payload.work_items]
    if payload.is_published is not None:
        topic.is_published = payload.is_published

    if payload.questions is not None:
        topic.questions.clear()
        await db.flush()
        for idx, q in enumerate(payload.questions):
            topic.questions.append(
                QuizQuestion(
                    topic_id=topic.id,
                    prompt=q.prompt.strip(),
                    question_type=q.question_type,
                    options=q.options,
                    correct_answer=q.correct_answer.strip(),
                    explanation=q.explanation.strip(),
                    points=q.points,
                    order_index=q.order_index if q.order_index else idx,
                )
            )

    if not was_published and topic.is_published:
        topic.published_at = utcnow()
        await _notify_students_published(db, topic)

    await db.commit()

    refreshed = await db.execute(
        select(Topic).where(Topic.id == topic.id).options(selectinload(Topic.questions))
    )
    topic_loaded = refreshed.scalar_one()
    return TopicDetailOut(
        **_to_summary(topic_loaded).model_dump(),
        questions=[QuizQuestionTeacherOut.model_validate(q) for q in topic_loaded.questions],
    )


@router.delete("/{topic_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_topic(
    topic_id: str,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> None:
    result = await db.execute(select(Topic).where(Topic.id == topic_id))
    topic = result.scalar_one_or_none()
    if topic is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found")
    await db.delete(topic)
    await db.commit()


@router.post("/{topic_id}/questions", response_model=QuizQuestionTeacherOut, status_code=status.HTTP_201_CREATED)
async def add_question(
    topic_id: str,
    payload: QuizQuestionCreate,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> QuizQuestion:
    result = await db.execute(select(Topic).where(Topic.id == topic_id))
    topic = result.scalar_one_or_none()
    if topic is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found")

    q = QuizQuestion(
        topic_id=topic.id,
        prompt=payload.prompt.strip(),
        question_type=payload.question_type,
        options=payload.options,
        correct_answer=payload.correct_answer.strip(),
        explanation=payload.explanation.strip(),
        points=payload.points,
        order_index=payload.order_index,
    )
    db.add(q)
    await db.commit()
    await db.refresh(q)
    return q


@router.delete("/{topic_id}/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_question(
    topic_id: str,
    question_id: str,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> None:
    result = await db.execute(
        select(QuizQuestion).where(QuizQuestion.id == question_id, QuizQuestion.topic_id == topic_id)
    )
    q = result.scalar_one_or_none()
    if q is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")
    await db.delete(q)
    await db.commit()


@router.post("/{topic_id}/publish", response_model=TopicSummaryOut)
async def publish_topic(
    topic_id: str,
    _: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> TopicSummaryOut:
    result = await db.execute(
        select(Topic).where(Topic.id == topic_id).options(selectinload(Topic.questions))
    )
    topic = result.scalar_one_or_none()
    if topic is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found")

    topic.is_published = True
    if topic.published_at is None:
        topic.published_at = utcnow()
    await _notify_students_published(db, topic)
    await db.commit()
    await db.refresh(topic)
    return _to_summary(topic)
