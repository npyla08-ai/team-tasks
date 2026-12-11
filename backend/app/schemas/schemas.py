from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


RoleType = Literal["teacher", "student"]
QuestionType = Literal["mcq", "short_text"]
ProgressStatus = Literal["not_started", "in_progress", "completed", "completed_late", "missed"]
ConfidenceType = Literal["got_it", "need_review", "stuck"]


# --- Auth & Profiles ---
class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    full_name: str
    email: str
    role: RoleType
    roll_number: str | None = None
    batch_id: str | None = None
    batch_name: str | None = None
    github_id: str | None = None
    github_username: str | None = None
    github_email: str | None = None
    needs_name_setup: bool = False
    created_at: datetime


class BatchCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)


class BatchUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=500)


class BatchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    description: str
    student_count: int = 0
    created_at: datetime


class StudentBatchMoveRequest(BaseModel):
    batch_id: str | None = None


class BulkBatchAssignRequest(BaseModel):
    student_ids: list[str] = Field(min_length=1)
    batch_id: str | None = None


class StudentAccountOut(ProfileOut):
    password: str = ""


class ProfileSetupRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    roll_number: str | None = Field(default=None, max_length=50)


class GitHubAuthUrlOut(BaseModel):
    url: str


class GitHubCallbackRequest(BaseModel):
    code: str = Field(min_length=1)
    state: str = Field(min_length=1)
    redirect_uri: str = Field(min_length=1)


class GitHubDevSimulateRequest(BaseModel):
    github_id: str = Field(min_length=1, max_length=64)
    github_username: str = Field(min_length=1, max_length=100)
    github_email: str = Field(min_length=3, max_length=255)
    github_name: str = Field(default="", max_length=200)
    state: str = Field(min_length=1)
    redirect_uri: str = Field(min_length=1)


class StudentSignupRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    github_id: str
    github_username: str
    github_email: str
    github_name: str
    avatar_url: str
    status: Literal["pending", "approved", "rejected"]
    reviewed_by: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime


class GitHubCallbackResponse(BaseModel):
    status: Literal["authenticated", "pending_approval", "rejected"]
    access_token: str | None = None
    token_type: str = "bearer"
    profile: ProfileOut | None = None
    request: StudentSignupRequestOut | None = None


class SignupRequestApproveRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    roll_number: str | None = Field(default=None, max_length=50)
    batch_id: str | None = None


class SignupRequestApproveResponse(BaseModel):
    request: StudentSignupRequestOut
    student: StudentAccountOut


class DemoAccountOut(BaseModel):
    id: str
    full_name: str
    email: str
    role: RoleType
    roll_number: str | None = None
    password: str


class LoginRequest(BaseModel):
    identifier: str = Field(min_length=1, max_length=255)
    password: str = Field(min_length=1, max_length=255)
    role: RoleType


class TeacherRegisterRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=3, max_length=255)
    invite_code: str = Field(min_length=2, max_length=64)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    profile: ProfileOut


class StudentAccountCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    password: str = Field(default="", max_length=255)
    roll_number: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=255)
    batch_id: str | None = None


class StudentAccountUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    email: str | None = Field(default=None, min_length=3, max_length=255)
    roll_number: str | None = Field(default=None, max_length=50)
    batch_id: str | None = None
    clear_batch: bool = False


class StudentPasswordResetRequest(BaseModel):
    new_password: str = Field(min_length=2, max_length=255)


# --- Topics & Questions ---
class WorkItem(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=300)


class QuizQuestionCreate(BaseModel):
    prompt: str = Field(min_length=2)
    question_type: QuestionType = "mcq"
    options: list[str] = Field(default_factory=list)
    correct_answer: str = ""
    explanation: str = ""
    points: int = Field(default=1, ge=1, le=100)
    order_index: int = Field(default=0, ge=0)


class QuizQuestionStudentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    topic_id: str
    prompt: str
    question_type: QuestionType
    options: list[str]
    points: int
    order_index: int


class QuizQuestionTeacherOut(QuizQuestionStudentOut):
    correct_answer: str
    explanation: str


class TopicCreate(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: str = ""
    topic_date: date
    eod_deadline: datetime | None = None
    work_items: list[WorkItem] = Field(default_factory=list)
    questions: list[QuizQuestionCreate] = Field(default_factory=list)
    is_published: bool = False


class TopicUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=255)
    description: str | None = None
    topic_date: date | None = None
    eod_deadline: datetime | None = None
    clear_eod_deadline: bool = False
    work_items: list[WorkItem] | None = None
    questions: list[QuizQuestionCreate] | None = None
    is_published: bool | None = None


class TopicSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    description: str
    topic_date: date
    eod_deadline: datetime | None = None
    published_at: datetime | None = None
    work_items: list[WorkItem]
    is_published: bool
    question_count: int = 0
    max_score: int = 0
    created_at: datetime


class GradedDetail(BaseModel):
    question_id: str
    prompt: str
    question_type: QuestionType
    selected_answer: str
    correct_answer: str
    is_correct: bool | None = None
    points_earned: int
    max_points: int
    explanation: str


class ProgressOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    student_id: str
    topic_id: str
    completed_work_item_ids: list[str]
    status: ProgressStatus
    confidence: ConfidenceType | None = None
    doubt_note: str
    quiz_score: int
    quiz_max_score: int
    submitted_at: datetime | None = None
    teacher_reviewed: bool
    teacher_remark: str


class TopicDetailOut(TopicSummaryOut):
    questions: list[QuizQuestionStudentOut | QuizQuestionTeacherOut]
    my_progress: ProgressOut | None = None
    my_graded_details: list[GradedDetail] | None = None


# --- Student Work & Quiz Submission ---
class WorkItemsUpdateRequest(BaseModel):
    completed_work_item_ids: list[str]


class QuizSubmitRequest(BaseModel):
    answers: dict[str, str]
    confidence: ConfidenceType
    doubt_note: str = ""
    completed_work_item_ids: list[str] | None = None


class QuizSubmitResponse(BaseModel):
    progress: ProgressOut
    graded_details: list[GradedDetail]
    mastery_tier: Literal["green", "yellow", "red"]


class StudentTopicHistoryItem(BaseModel):
    topic_id: str
    title: str
    topic_date: date
    eod_deadline: datetime | None = None
    published_at: datetime | None = None
    status: ProgressStatus
    is_overdue_24h: bool = False
    confidence: ConfidenceType | None = None
    quiz_score: int
    quiz_max_score: int
    mastery_tier: Literal["green", "yellow", "red", "pending"]
    doubt_note: str
    teacher_remark: str
    teacher_reviewed: bool
    submitted_at: datetime | None = None


class StudentDashboardOut(BaseModel):
    student: ProfileOut
    total_topics: int
    completed_count: int
    missed_count: int
    pending_count: int
    completion_rate: float
    average_quiz_pct: float
    current_streak: int
    weak_topics: list[StudentTopicHistoryItem]
    history: list[StudentTopicHistoryItem]


# --- Teacher Matrix, Topic Submissions & Quiz Reset ---
class MatrixCellOut(BaseModel):
    progress_id: str | None = None
    student_id: str
    topic_id: str
    status: ProgressStatus
    is_overdue_24h: bool = False
    confidence: ConfidenceType | None = None
    quiz_score: int
    quiz_max_score: int
    mastery_tier: Literal["green", "yellow", "red", "pending"]
    doubt_note: str
    teacher_reviewed: bool
    teacher_remark: str


class TopicClassStatsOut(BaseModel):
    topic_id: str
    title: str
    topic_date: date
    eod_deadline: datetime | None = None
    published_at: datetime | None = None
    is_published: bool
    completed_count: int
    missed_count: int
    pending_count: int
    overdue_24h_count: int = 0
    stuck_count: int
    avg_quiz_pct: float


class StuckAlertOut(BaseModel):
    progress_id: str
    student_id: str
    student_name: str
    roll_number: str | None = None
    topic_id: str
    topic_title: str
    confidence: ConfidenceType
    doubt_note: str
    quiz_score: int
    quiz_max_score: int
    teacher_reviewed: bool
    teacher_remark: str


class StudentRowStatsOut(BaseModel):
    student: ProfileOut
    completion_rate: float
    average_quiz_pct: float
    missed_count: int
    cells: dict[str, MatrixCellOut]


class TeacherMatrixOut(BaseModel):
    topics: list[TopicClassStatsOut]
    students: list[StudentRowStatsOut]
    stuck_alerts: list[StuckAlertOut]
    batches: list[BatchOut] = Field(default_factory=list)
    pending_signup_requests_count: int = 0


class TeacherRemarkRequest(BaseModel):
    teacher_remark: str = ""
    teacher_reviewed: bool = True


class QuizResetRequest(BaseModel):
    remark: str = "Please review the topic and give the quiz another attempt."


class TopicStudentSubmissionOut(BaseModel):
    student_id: str
    student_name: str
    roll_number: str | None = None
    progress_id: str | None = None
    status: ProgressStatus
    is_overdue_24h: bool = False
    confidence: ConfidenceType | None = None
    quiz_score: int
    quiz_max_score: int
    doubt_note: str
    teacher_remark: str
    submitted_at: datetime | None = None
    graded_details: list[GradedDetail] = Field(default_factory=list)


# --- Notifications & EOD Sweep ---
class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    recipient_id: str
    type: str
    title: str
    body: str
    link_path: str
    related_topic_id: str | None = None
    is_read: bool
    created_at: datetime


class NotificationListOut(BaseModel):
    unread_count: int
    items: list[NotificationOut]


class EodSweepResultOut(BaseModel):
    marked_missed: int
    reminders_sent: int
    topics_checked: int


# --- Class Doubts & Q&A Board ---
class DoubtCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    question: str = Field(min_length=2, max_length=4000)
    topic_id: str | None = None


class DoubtExplainRequest(BaseModel):
    teacher_explanation: str = Field(min_length=1, max_length=4000)
    is_resolved: bool = True


class DoubtOut(BaseModel):
    id: str
    student_id: str
    student_name: str
    student_roll_number: str | None = None
    topic_id: str | None = None
    topic_title: str | None = None
    title: str
    question: str
    is_resolved: bool
    teacher_explanation: str
    answered_by_name: str | None = None
    answered_at: datetime | None = None
    created_at: datetime


# --- Peer Class Progress Leaderboard ---
class ClassProgressTopicOut(BaseModel):
    topic_id: str
    title: str
    topic_date: date
    completed_count: int
    total_students: int


class PeerTopicCellOut(BaseModel):
    status: ProgressStatus
    mastery_tier: Literal["green", "yellow", "red", "pending"]
    quiz_score: int
    quiz_max_score: int


class PeerProgressRowOut(BaseModel):
    rank: int
    student_id: str
    full_name: str
    roll_number: str | None = None
    batch_id: str | None = None
    batch_name: str | None = None
    is_me: bool
    completed_count: int
    total_topics: int
    completion_rate: float
    average_quiz_pct: float
    current_streak: int
    topic_statuses: dict[str, PeerTopicCellOut]


class ClassProgressBoardOut(BaseModel):
    topics: list[ClassProgressTopicOut]
    students: list[PeerProgressRowOut]
    class_avg_completion: float
    class_avg_quiz_pct: float
    top_streak: int
    my_rank: int | None = None
