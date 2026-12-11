from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.time_utils import utcnow
from app.models.db_models import (
    Batch,
    ClassDoubt,
    Notification,
    Profile,
    QuizQuestion,
    QuizSubmission,
    StudentTopicProgress,
    Topic,
)


async def seed_demo_data(db: AsyncSession) -> None:
    """Seed demo teacher, students with saved passwords, and sample topics when DB is empty."""
    count_result = await db.execute(select(func.count(Profile.id)))
    if (count_result.scalar_one() or 0) > 0:
        return

    teacher = Profile(
        id="00000000-0000-0000-0000-000000000001",
        full_name="Prof. Alex Rivera",
        email="teacher@class.local",
        password="teacher123",
        role="teacher",
        roll_number=None,
    )
    db.add(teacher)
    await db.flush()

    b1 = Batch(
        id="30000000-0000-0000-0000-000000000001",
        name="Morning Batch (DSA-A)",
        description="9:00 AM - 12:00 PM cohort",
        created_by=teacher.id,
    )
    b2 = Batch(
        id="30000000-0000-0000-0000-000000000002",
        name="Evening Batch (DSA-B)",
        description="5:00 PM - 8:00 PM cohort",
        created_by=teacher.id,
    )
    db.add_all([b1, b2])
    await db.flush()

    demo_students = [
        ("00000000-0000-0000-0000-000000000101", "Aarav Patel", "aarav@class.local", "CS-01", "", "100101", "aarav-patel", b1.id),
        ("00000000-0000-0000-0000-000000000102", "Maya Lin", "maya@class.local", "CS-02", "", "100102", "maya-lin", b1.id),
        ("00000000-0000-0000-0000-000000000103", "Sofia Garcia", "sofia@class.local", "CS-03", "", "100103", "sofia-garcia", b1.id),
        ("00000000-0000-0000-0000-000000000104", "Liam Chen", "liam@class.local", "CS-04", "", "100104", "liam-chen", b2.id),
        ("00000000-0000-0000-0000-000000000105", "Zara Khan", "zara@class.local", "CS-05", "", "100105", "zara-khan", b2.id),
        ("00000000-0000-0000-0000-000000000106", "Noah Brooks", "noah@class.local", "CS-06", "", "100106", "noah-brooks", None),
    ]
    student_objs: list[Profile] = []
    for sid, name, email, roll, pw, gh_id, gh_user, batch_id in demo_students:
        s = Profile(
            id=sid,
            full_name=name,
            email=email,
            password=pw,
            role="student",
            roll_number=roll,
            batch_id=batch_id,
            github_id=gh_id,
            github_username=gh_user,
            github_email=email,
            needs_name_setup=False,
        )
        db.add(s)
        student_objs.append(s)

    await db.flush()

    now = utcnow()
    yesterday = (now - timedelta(days=2)).date()
    today = now.date()

    # Topic 1: Published 30h ago with NO strict EOD cutoff (unsubmitted student shows Pending >24h)
    t1_pub = now - timedelta(hours=30)
    t1 = Topic(
        id="10000000-0000-0000-0000-000000000001",
        title="Day 1: Arrays & Two-Pointer Technique",
        description="Practice solving pair-sum and in-place partitioning problems using two pointers.",
        topic_date=yesterday,
        eod_deadline=None,
        published_at=t1_pub,
        work_items=[
            {"id": "w1", "label": "Read two-pointer pattern notes (15 mins)"},
            {"id": "w2", "label": "Solve Two Sum II & Remove Duplicates exercises"},
        ],
        is_published=True,
        created_by=teacher.id,
    )
    db.add(t1)
    await db.flush()

    t1_q1 = QuizQuestion(
        id="20000000-0000-0000-0000-000000000001",
        topic_id=t1.id,
        prompt="What is the time complexity of the two-pointer pair sum on a sorted array of size N?",
        question_type="mcq",
        options=["O(N log N)", "O(N)", "O(N^2)", "O(1)"],
        correct_answer="O(N)",
        explanation="Each pointer moves at most N steps inward without backtracking, yielding O(N).",
        points=1,
        order_index=0,
    )
    t1_q2 = QuizQuestion(
        id="20000000-0000-0000-0000-000000000002",
        topic_id=t1.id,
        prompt="Which condition must hold before applying opposite-end two pointers for target sum?",
        question_type="mcq",
        options=[
            "Array elements must be positive",
            "Array must be sorted",
            "Array length must be even",
            "No duplicate elements allowed",
        ],
        correct_answer="Array must be sorted",
        explanation="Sorting guarantees that moving left increases the sum and moving right decreases it.",
        points=1,
        order_index=1,
    )
    db.add_all([t1_q1, t1_q2])

    # Topic 2: Today's active topic (no hard EOD cutoff, published just now)
    t2 = Topic(
        id="10000000-0000-0000-0000-000000000002",
        title="Day 2: Recursion & Base Cases",
        description="Understand call stack frames, base conditions, and avoiding infinite recursion.",
        topic_date=today,
        eod_deadline=None,
        published_at=now,
        work_items=[
            {"id": "w1", "label": "Trace factorial & Fibonacci recursion trees on paper"},
            {"id": "w2", "label": "Implement recursive binary search"},
            {"id": "w3", "label": "Complete today's 3-question exit check"},
        ],
        is_published=True,
        created_by=teacher.id,
    )
    db.add(t2)
    await db.flush()

    t2_questions = [
        QuizQuestion(
            id="20000000-0000-0000-0000-000000000003",
            topic_id=t2.id,
            prompt="What happens if a recursive function lacks a reachable base case?",
            question_type="mcq",
            options=[
                "It returns None automatically",
                "It causes a StackOverflow / RecursionError",
                "It runs in O(1) space",
                "The compiler converts it to a loop",
            ],
            correct_answer="It causes a StackOverflow / RecursionError",
            explanation="Without a base case, call frames accumulate until the call stack limit is exceeded.",
            points=1,
            order_index=0,
        ),
        QuizQuestion(
            id="20000000-0000-0000-0000-000000000004",
            topic_id=t2.id,
            prompt="What is the space complexity of recursive binary search on N sorted elements?",
            question_type="mcq",
            options=["O(1)", "O(log N)", "O(N)", "O(N log N)"],
            correct_answer="O(log N)",
            explanation="The recursion depth is proportional to log2(N), requiring O(log N) stack frames.",
            points=1,
            order_index=1,
        ),
        QuizQuestion(
            id="20000000-0000-0000-0000-000000000005",
            topic_id=t2.id,
            prompt="In one sentence, explain why every recursive call must move closer to the base case.",
            question_type="short_text",
            options=[],
            correct_answer="",
            explanation="Shrinking the problem size guarantees termination in finite steps.",
            points=1,
            order_index=2,
        ),
    ]
    db.add_all(t2_questions)

    # Seed realistic progress on Topic 1 (Zara left not_started -> Pending >24h!)
    sample_progress = [
        (student_objs[0], "completed", "got_it", 2, "", "Great grasp of O(N) pointer movement.", True),
        (student_objs[1], "completed", "got_it", 2, "", "", False),
        (
            student_objs[2],
            "completed",
            "stuck",
            1,
            "Confused on when to shrink right pointer when duplicates exist.",
            "",
            False,
        ),
        (student_objs[3], "completed", "need_review", 1, "Need one more example of 3-sum.", "", False),
        (student_objs[5], "completed", "got_it", 2, "", "", False),
    ]

    for stu, st, conf, sc, doubt, remark, reviewed in sample_progress:
        db.add(
            StudentTopicProgress(
                student_id=stu.id,
                topic_id=t1.id,
                completed_work_item_ids=["w1", "w2"],
                status=st,
                confidence=conf,
                doubt_note=doubt,
                quiz_score=sc,
                quiz_max_score=2,
                submitted_at=now - timedelta(hours=5),
                teacher_reviewed=reviewed,
                teacher_remark=remark,
            )
        )
        db.add(
            QuizSubmission(
                student_id=stu.id,
                topic_id=t1.id,
                answers={
                    t1_q1.id: "O(N)",
                    t1_q2.id: "Array must be sorted" if sc == 2 else "Array elements must be positive",
                },
                graded_details=[
                    {
                        "question_id": t1_q1.id,
                        "prompt": t1_q1.prompt,
                        "question_type": "mcq",
                        "selected_answer": "O(N)",
                        "correct_answer": "O(N)",
                        "is_correct": True,
                        "points_earned": 1,
                        "max_points": 1,
                        "explanation": t1_q1.explanation,
                    },
                    {
                        "question_id": t1_q2.id,
                        "prompt": t1_q2.prompt,
                        "question_type": "mcq",
                        "selected_answer": "Array must be sorted" if sc == 2 else "Array elements must be positive",
                        "correct_answer": "Array must be sorted",
                        "is_correct": sc == 2,
                        "points_earned": 1 if sc == 2 else 0,
                        "max_points": 1,
                        "explanation": t1_q2.explanation,
                    },
                ],
            )
        )

    db.add(
        Notification(
            recipient_id=teacher.id,
            type="student_stuck",
            title="Sofia Garcia marked 'Stuck' on Day 1: Arrays & Two-Pointer Technique",
            body="Doubt: Confused on when to shrink right pointer when duplicates exist.",
            link_path=f"/teacher/students/{student_objs[2].id}",
            related_topic_id=t1.id,
        )
    )
    db.add(
        Notification(
            recipient_id=student_objs[0].id,
            type="topic_published",
            title="New Topic Published: Day 2: Recursion & Base Cases",
            body="Complete your work checklist and exit quiz.",
            link_path=f"/topics/{t2.id}",
            related_topic_id=t2.id,
        )
    )

    db.add_all([
        ClassDoubt(
            student_id=student_objs[2].id,
            topic_id=t2.id,
            title="Why does recursion need extra stack memory compared to a loop?",
            question="I understand the base case stops recursion, but why does recursive binary search use O(log N) space while an iterative loop uses O(1)?",
            is_resolved=False,
        ),
        ClassDoubt(
            student_id=student_objs[3].id,
            topic_id=t1.id,
            title="How to handle duplicate triplets in Two-Pointer 3Sum?",
            question="When sorting the array first, do we skip duplicate values only for the outer loop or also when moving left and right pointers?",
            is_resolved=True,
            teacher_explanation="Skip duplicates on all three pointers! After finding a valid triplet, increment left past any equal elements and decrement right past any equal elements, as well as skipping duplicate outer i values.",
            answered_by=teacher.id,
            answered_at=now - timedelta(hours=2),
        ),
    ])

    await db.commit()
