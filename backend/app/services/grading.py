from typing import Literal

from app.models.db_models import QuizQuestion
from app.schemas.schemas import GradedDetail


def compute_mastery_tier(
    quiz_score: int,
    quiz_max_score: int,
    status: str,
) -> Literal["green", "yellow", "red", "pending"]:
    """Classify a student's topic mastery into green/yellow/red/pending."""
    if status in ("not_started", "in_progress"):
        return "pending"
    if status == "missed":
        return "red"
    if quiz_max_score <= 0:
        return "green"
    pct = (quiz_score / quiz_max_score) * 100.0
    if pct >= 80.0:
        return "green"
    if pct >= 50.0:
        return "yellow"
    return "red"


def grade_quiz(
    questions: list[QuizQuestion],
    answers: dict[str, str],
) -> tuple[int, int, list[GradedDetail]]:
    """Deterministically grade a student's quiz answers on the server."""
    total_score = 0
    max_score = 0
    details: list[GradedDetail] = []

    for q in sorted(questions, key=lambda item: item.order_index):
        selected = str(answers.get(q.id, "")).strip()
        max_score += q.points

        if q.question_type == "mcq":
            is_correct = bool(selected) and selected.lower() == q.correct_answer.strip().lower()
        else:
            expected = q.correct_answer.strip().lower()
            if expected:
                is_correct = expected in selected.lower()
            else:
                is_correct = len(selected) > 0

        earned = q.points if is_correct else 0
        total_score += earned
        details.append(
            GradedDetail(
                question_id=q.id,
                prompt=q.prompt,
                question_type=q.question_type,  # type: ignore[arg-type]
                selected_answer=selected,
                correct_answer=q.correct_answer,
                is_correct=is_correct,
                points_earned=earned,
                max_points=q.points,
                explanation=q.explanation,
            )
        )

    return total_score, max_score, details
