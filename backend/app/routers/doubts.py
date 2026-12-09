from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from app.core.auth import get_current_user, require_student, require_teacher
from app.core.database import get_db
from app.core.time_utils import utcnow
from app.models.db_models import ClassDoubt, Notification, Profile, Topic
from app.schemas.schemas import DoubtCreateRequest, DoubtExplainRequest, DoubtOut

router = APIRouter(prefix="/api/doubts", tags=["doubts"])


async def _build_doubt_out(db: AsyncSession, doubt_id: str) -> DoubtOut:
    student_alias = aliased(Profile)
    teacher_alias = aliased(Profile)
    res = await db.execute(
        select(
            ClassDoubt,
            student_alias.full_name,
            student_alias.roll_number,
            Topic.title,
            teacher_alias.full_name,
        )
        .join(student_alias, ClassDoubt.student_id == student_alias.id)
        .outerjoin(Topic, ClassDoubt.topic_id == Topic.id)
        .outerjoin(teacher_alias, ClassDoubt.answered_by == teacher_alias.id)
        .where(ClassDoubt.id == doubt_id)
    )
    row = res.first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Doubt not found")
    doubt, stu_name, stu_roll, topic_title, teacher_name = row
    return DoubtOut(
        id=doubt.id,
        student_id=doubt.student_id,
        student_name=stu_name,
        student_roll_number=stu_roll,
        topic_id=doubt.topic_id,
        topic_title=topic_title,
        title=doubt.title,
        question=doubt.question,
        is_resolved=doubt.is_resolved,
        teacher_explanation=doubt.teacher_explanation,
        answered_by_name=teacher_name,
        answered_at=doubt.answered_at,
        created_at=doubt.created_at,
    )


@router.get("", response_model=list[DoubtOut])
async def list_doubts(
    _: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[DoubtOut]:
    """List all class doubts with student names so classmates and teachers can view them."""
    student_alias = aliased(Profile)
    teacher_alias = aliased(Profile)
    res = await db.execute(
        select(
            ClassDoubt,
            student_alias.full_name,
            student_alias.roll_number,
            Topic.title,
            teacher_alias.full_name,
        )
        .join(student_alias, ClassDoubt.student_id == student_alias.id)
        .outerjoin(Topic, ClassDoubt.topic_id == Topic.id)
        .outerjoin(teacher_alias, ClassDoubt.answered_by == teacher_alias.id)
        .order_by(ClassDoubt.created_at.desc())
    )
    return [
        DoubtOut(
            id=doubt.id,
            student_id=doubt.student_id,
            student_name=stu_name,
            student_roll_number=stu_roll,
            topic_id=doubt.topic_id,
            topic_title=topic_title,
            title=doubt.title,
            question=doubt.question,
            is_resolved=doubt.is_resolved,
            teacher_explanation=doubt.teacher_explanation,
            answered_by_name=teacher_name,
            answered_at=doubt.answered_at,
            created_at=doubt.created_at,
        )
        for doubt, stu_name, stu_roll, topic_title, teacher_name in res.all()
    ]


@router.post("", response_model=DoubtOut, status_code=status.HTTP_201_CREATED)
async def create_doubt(
    payload: DoubtCreateRequest,
    student: Profile = Depends(require_student),
    db: AsyncSession = Depends(get_db),
) -> DoubtOut:
    """Post a new class doubt/question tagged with the student's name."""
    topic_id = payload.topic_id.strip() if (payload.topic_id and payload.topic_id.strip()) else None
    if topic_id is not None:
        t_res = await db.execute(select(Topic.id).where(Topic.id == topic_id, Topic.is_published.is_(True)))
        if t_res.scalar_one_or_none() is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Topic not found")

    doubt = ClassDoubt(
        student_id=student.id,
        topic_id=topic_id,
        title=payload.title.strip(),
        question=payload.question.strip(),
    )
    db.add(doubt)
    await db.flush()

    teachers_res = await db.execute(select(Profile.id).where(Profile.role == "teacher"))
    for teacher_id in teachers_res.scalars().all():
        db.add(
            Notification(
                recipient_id=teacher_id,
                type="new_doubt",
                title=f"New Doubt from {student.full_name}: {doubt.title}",
                body=doubt.question[:180],
                link_path="/doubts",
                related_topic_id=topic_id,
            )
        )

    await db.commit()
    return await _build_doubt_out(db, doubt.id)


@router.patch("/{doubt_id}/explain", response_model=DoubtOut)
async def explain_doubt(
    doubt_id: str,
    payload: DoubtExplainRequest,
    teacher: Profile = Depends(require_teacher),
    db: AsyncSession = Depends(get_db),
) -> DoubtOut:
    """Professor explains/resolves a student doubt and notifies the student."""
    res = await db.execute(select(ClassDoubt).where(ClassDoubt.id == doubt_id))
    doubt = res.scalar_one_or_none()
    if doubt is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Doubt not found")

    doubt.teacher_explanation = payload.teacher_explanation.strip()
    doubt.is_resolved = payload.is_resolved
    doubt.answered_by = teacher.id
    doubt.answered_at = utcnow()

    db.add(
        Notification(
            recipient_id=doubt.student_id,
            type="doubt_answered",
            title=f"{teacher.full_name} answered your doubt: {doubt.title}",
            body=doubt.teacher_explanation[:180],
            link_path="/doubts",
            related_topic_id=doubt.topic_id,
        )
    )

    await db.commit()
    return await _build_doubt_out(db, doubt.id)


@router.delete("/{doubt_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_doubt(
    doubt_id: str,
    current_user: Profile = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    res = await db.execute(select(ClassDoubt).where(ClassDoubt.id == doubt_id))
    doubt = res.scalar_one_or_none()
    if doubt is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Doubt not found")

    if current_user.role != "teacher" and doubt.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot delete another student's doubt")

    await db.delete(doubt)
    await db.commit()
