export type RoleType = "teacher" | "student";
export type QuestionType = "mcq" | "short_text";
export type ProgressStatus =
  | "not_started"
  | "in_progress"
  | "completed"
  | "completed_late"
  | "missed";
export type ConfidenceType = "got_it" | "need_review" | "stuck";
export type MasteryTier = "green" | "yellow" | "red" | "pending";

export interface Batch {
  id: string;
  name: string;
  description: string;
  student_count: number;
  created_at: string;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: RoleType;
  roll_number: string | null;
  batch_id: string | null;
  batch_name: string | null;
  github_id: string | null;
  github_username: string | null;
  github_email: string | null;
  needs_name_setup: boolean;
  created_at: string;
}

export interface StudentSignupRequest {
  id: string;
  github_id: string;
  github_username: string;
  github_email: string;
  github_name: string;
  avatar_url: string;
  status: "pending" | "approved" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface GitHubCallbackResponse {
  status: "authenticated" | "pending_approval" | "rejected";
  access_token: string | null;
  token_type: string;
  profile: Profile | null;
  request: StudentSignupRequest | null;
}

export interface SignupRequestApproveResponse {
  request: StudentSignupRequest;
  student: StudentAccount;
}

export interface StudentAccount extends Profile {
  password: string;
}

export interface DemoAccount {
  id: string;
  full_name: string;
  email: string;
  role: RoleType;
  roll_number: string | null;
  password: string;
}

export interface WorkItem {
  id: string;
  label: string;
}

export interface QuizQuestionStudent {
  id: string;
  topic_id: string;
  prompt: string;
  question_type: QuestionType;
  options: string[];
  points: number;
  order_index: number;
}

export interface QuizQuestionTeacher extends QuizQuestionStudent {
  correct_answer: string;
  explanation: string;
}

export interface TopicSummary {
  id: string;
  title: string;
  description: string;
  topic_date: string;
  eod_deadline: string | null;
  published_at: string | null;
  work_items: WorkItem[];
  is_published: boolean;
  question_count: number;
  max_score: number;
  created_at: string;
}

export interface ProgressRecord {
  id: string;
  student_id: string;
  topic_id: string;
  completed_work_item_ids: string[];
  status: ProgressStatus;
  confidence: ConfidenceType | null;
  doubt_note: string;
  quiz_score: number;
  quiz_max_score: number;
  submitted_at: string | null;
  teacher_reviewed: boolean;
  teacher_remark: string;
}

export interface GradedDetail {
  question_id: string;
  prompt: string;
  question_type: QuestionType;
  selected_answer: string;
  correct_answer: string;
  is_correct: boolean | null;
  points_earned: number;
  max_points: number;
  explanation: string;
}

export interface TopicDetail extends TopicSummary {
  questions: (QuizQuestionStudent | QuizQuestionTeacher)[];
  my_progress: ProgressRecord | null;
  my_graded_details: GradedDetail[] | null;
}

export interface QuizSubmitResponse {
  progress: ProgressRecord;
  graded_details: GradedDetail[];
  mastery_tier: "green" | "yellow" | "red";
}

export interface StudentTopicHistoryItem {
  topic_id: string;
  title: string;
  topic_date: string;
  eod_deadline: string | null;
  published_at: string | null;
  status: ProgressStatus;
  is_overdue_24h: boolean;
  confidence: ConfidenceType | null;
  quiz_score: number;
  quiz_max_score: number;
  mastery_tier: MasteryTier;
  doubt_note: string;
  teacher_remark: string;
  teacher_reviewed: boolean;
  submitted_at: string | null;
}

export interface StudentDashboard {
  student: Profile;
  total_topics: number;
  completed_count: number;
  missed_count: number;
  pending_count: number;
  completion_rate: number;
  average_quiz_pct: number;
  current_streak: number;
  weak_topics: StudentTopicHistoryItem[];
  history: StudentTopicHistoryItem[];
}

export interface MatrixCell {
  progress_id: string | null;
  student_id: string;
  topic_id: string;
  status: ProgressStatus;
  is_overdue_24h: boolean;
  confidence: ConfidenceType | null;
  quiz_score: number;
  quiz_max_score: number;
  mastery_tier: MasteryTier;
  doubt_note: string;
  teacher_reviewed: boolean;
  teacher_remark: string;
}

export interface TopicClassStats {
  topic_id: string;
  title: string;
  topic_date: string;
  eod_deadline: string | null;
  published_at: string | null;
  is_published: boolean;
  completed_count: number;
  missed_count: number;
  pending_count: number;
  overdue_24h_count: number;
  stuck_count: number;
  avg_quiz_pct: number;
}

export interface StuckAlert {
  progress_id: string;
  student_id: string;
  student_name: string;
  roll_number: string | null;
  topic_id: string;
  topic_title: string;
  confidence: ConfidenceType;
  doubt_note: string;
  quiz_score: number;
  quiz_max_score: number;
  teacher_reviewed: boolean;
  teacher_remark: string;
}

export interface StudentRowStats {
  student: Profile;
  completion_rate: number;
  average_quiz_pct: number;
  missed_count: number;
  cells: Record<string, MatrixCell>;
}

export interface TeacherMatrix {
  topics: TopicClassStats[];
  students: StudentRowStats[];
  stuck_alerts: StuckAlert[];
  batches: Batch[];
  pending_signup_requests_count: number;
}

export interface TopicStudentSubmission {
  student_id: string;
  student_name: string;
  roll_number: string | null;
  progress_id: string | null;
  status: ProgressStatus;
  is_overdue_24h: boolean;
  confidence: ConfidenceType | null;
  quiz_score: number;
  quiz_max_score: number;
  doubt_note: string;
  teacher_remark: string;
  submitted_at: string | null;
  graded_details: GradedDetail[];
}

export interface NotificationItem {
  id: string;
  recipient_id: string;
  type: string;
  title: string;
  body: string;
  link_path: string;
  related_topic_id: string | null;
  is_read: boolean;
  created_at: string;
}

export interface NotificationList {
  unread_count: number;
  items: NotificationItem[];
}

export interface EodSweepResult {
  marked_missed: number;
  reminders_sent: number;
  topics_checked: number;
}

export interface ClassDoubt {
  id: string;
  student_id: string;
  student_name: string;
  student_roll_number: string | null;
  topic_id: string | null;
  topic_title: string | null;
  title: string;
  question: string;
  is_resolved: boolean;
  teacher_explanation: string;
  answered_by_name: string | null;
  answered_at: string | null;
  created_at: string;
}

export interface ClassProgressTopic {
  topic_id: string;
  title: string;
  topic_date: string;
  completed_count: number;
  total_students: number;
}

export interface PeerTopicCell {
  status: ProgressStatus;
  mastery_tier: MasteryTier;
  quiz_score: number;
  quiz_max_score: number;
}

export interface PeerProgressRow {
  rank: number;
  student_id: string;
  full_name: string;
  roll_number: string | null;
  batch_id: string | null;
  batch_name: string | null;
  is_me: boolean;
  completed_count: number;
  total_topics: number;
  completion_rate: number;
  average_quiz_pct: number;
  current_streak: number;
  topic_statuses: Record<string, PeerTopicCell>;
}

export interface ClassProgressBoard {
  topics: ClassProgressTopic[];
  students: PeerProgressRow[];
  class_avg_completion: number;
  class_avg_quiz_pct: number;
  top_streak: number;
  my_rank: number | null;
}
