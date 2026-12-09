import type {
  ConfidenceType,
  DemoAccount,
  EodSweepResult,
  NotificationList,
  Profile,
  ProgressRecord,
  QuizSubmitResponse,
  RoleType,
  StudentAccount,
  StudentDashboard,
  TeacherMatrix,
  TopicDetail,
  TopicStudentSubmission,
  TopicSummary,
  WorkItem,
} from "./types";

export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8005"
).replace(/\/+$/, "");
const TOKEN_KEY = "class_tracker_session_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers,
    });
  } catch {
    throw new Error(
      `Cannot reach backend (${API_URL}). Verify NEXT_PUBLIC_API_URL on Frontend and CORS_ORIGINS on Backend.`
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.detail || `Request failed (${res.status})`);
  }
  return data as T;
}

export interface TopicQuestionInput {
  prompt: string;
  question_type: "mcq" | "short_text";
  options: string[];
  correct_answer: string;
  explanation: string;
  points: number;
  order_index: number;
}

export const api = {
  getMe: () => apiFetch<Profile>("/api/me"),

  listDemoAccounts: () => apiFetch<DemoAccount[]>("/api/auth/demo-accounts"),

  login: (payload: { identifier: string; password: string; role: RoleType }) =>
    apiFetch<{ access_token: string; profile: Profile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  registerTeacher: (payload: {
    full_name: string;
    email: string;
    password: string;
    invite_code: string;
  }) =>
    apiFetch<{ access_token: string; profile: Profile }>("/api/auth/teacher-register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logout: () => apiFetch<void>("/api/auth/logout", { method: "POST" }),

  listTopics: () => apiFetch<TopicSummary[]>("/api/topics"),

  getTopic: (id: string) => apiFetch<TopicDetail>(`/api/topics/${id}`),

  createTopic: (payload: {
    title: string;
    description: string;
    topic_date: string;
    eod_deadline: string | null;
    work_items: WorkItem[];
    is_published: boolean;
    questions: TopicQuestionInput[];
  }) =>
    apiFetch<TopicDetail>("/api/topics", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateTopic: (
    id: string,
    payload: {
      title?: string;
      description?: string;
      topic_date?: string;
      eod_deadline?: string | null;
      clear_eod_deadline?: boolean;
      work_items?: WorkItem[];
      questions?: TopicQuestionInput[];
      is_published?: boolean;
    }
  ) =>
    apiFetch<TopicDetail>(`/api/topics/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteTopic: (id: string) => apiFetch<void>(`/api/topics/${id}`, { method: "DELETE" }),

  publishTopic: (id: string) =>
    apiFetch<TopicSummary>(`/api/topics/${id}/publish`, { method: "POST" }),

  updateWorkItems: (topicId: string, completed_work_item_ids: string[]) =>
    apiFetch<ProgressRecord>(`/api/topics/${topicId}/work-items`, {
      method: "PUT",
      body: JSON.stringify({ completed_work_item_ids }),
    }),

  submitQuiz: (
    topicId: string,
    payload: {
      answers: Record<string, string>;
      confidence: ConfidenceType;
      doubt_note: string;
      completed_work_item_ids?: string[];
    }
  ) =>
    apiFetch<QuizSubmitResponse>(`/api/topics/${topicId}/submit-quiz`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getStudentDashboard: () => apiFetch<StudentDashboard>("/api/student/dashboard"),

  listStudentAccounts: () => apiFetch<StudentAccount[]>("/api/teacher/students"),

  createStudentAccount: (payload: {
    full_name: string;
    password: string;
    roll_number?: string;
    email?: string;
  }) =>
    apiFetch<StudentAccount>("/api/teacher/students", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  resetStudentPassword: (studentId: string, new_password: string) =>
    apiFetch<StudentAccount>(`/api/teacher/students/${studentId}/password`, {
      method: "PATCH",
      body: JSON.stringify({ new_password }),
    }),

  deleteStudentAccount: (studentId: string) =>
    apiFetch<void>(`/api/teacher/students/${studentId}`, { method: "DELETE" }),

  getTeacherMatrix: () => apiFetch<TeacherMatrix>("/api/teacher/matrix"),

  getTopicSubmissions: (topicId: string) =>
    apiFetch<TopicStudentSubmission[]>(`/api/teacher/topics/${topicId}/submissions`),

  resetStudentQuiz: (topicId: string, studentId: string, remark: string) =>
    apiFetch<ProgressRecord>(`/api/teacher/topics/${topicId}/students/${studentId}/reset-quiz`, {
      method: "POST",
      body: JSON.stringify({ remark }),
    }),

  getTeacherStudentRecord: (studentId: string) =>
    apiFetch<StudentDashboard>(`/api/teacher/students/${studentId}`),

  addTeacherRemark: (
    progressId: string,
    payload: { teacher_remark: string; teacher_reviewed: boolean }
  ) =>
    apiFetch<ProgressRecord>(`/api/teacher/progress/${progressId}/remark`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  runEodSweep: () => apiFetch<EodSweepResult>("/api/teacher/run-eod-sweep", { method: "POST" }),

  listNotifications: () => apiFetch<NotificationList>("/api/notifications"),

  markNotificationRead: (id: string) =>
    apiFetch(`/api/notifications/${id}/read`, { method: "PATCH" }),

  markAllNotificationsRead: () =>
    apiFetch<void>("/api/notifications/read-all", { method: "POST" }),
};
