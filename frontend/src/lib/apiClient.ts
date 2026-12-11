import type {
  Batch,
  ClassDoubt,
  ClassProgressBoard,
  ConfidenceType,
  DemoAccount,
  EodSweepResult,
  GitHubCallbackResponse,
  NotificationList,
  Profile,
  ProgressRecord,
  QuizSubmitResponse,
  RoleType,
  SignupRequestApproveResponse,
  StudentAccount,
  StudentDashboard,
  StudentSignupRequest,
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
const PROFILE_CACHE_KEY = "class_tracker_profile_cache";
const NOTIFS_CACHE_KEY = "class_tracker_notifs_cache";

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
    window.sessionStorage.removeItem(PROFILE_CACHE_KEY);
    window.sessionStorage.removeItem(NOTIFS_CACHE_KEY);
  }
}

export function getCachedProfile(): Profile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PROFILE_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Profile) : null;
  } catch {
    return null;
  }
}

export function setCachedProfile(profile: Profile | null): void {
  if (typeof window === "undefined") return;
  if (profile) {
    window.sessionStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
  } else {
    window.sessionStorage.removeItem(PROFILE_CACHE_KEY);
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
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Network error";
    throw new Error(
      `Cannot reach backend (${API_URL}${path}): ${reason}. Verify NEXT_PUBLIC_API_URL and CORS_ORIGINS.`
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
  getMe: async () => {
    const profile = await apiFetch<Profile>("/api/me");
    setCachedProfile(profile);
    return profile;
  },

  updateMyProfile: async (payload: { full_name: string; roll_number?: string }) => {
    const profile = await apiFetch<Profile>("/api/me/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    setCachedProfile(profile);
    return profile;
  },

  listDemoAccounts: () => apiFetch<DemoAccount[]>("/api/auth/demo-accounts"),

  devDemoLogin: async (payload: { identifier: string; password: string; role: RoleType }) => {
    const res = await apiFetch<{ access_token: string; profile: Profile }>("/api/auth/dev-demo-login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setCachedProfile(res.profile);
    return res;
  },

  getGitHubAuthUrl: (redirectUri: string) =>
    apiFetch<{ url: string }>(
      `/api/auth/github/url?redirect_uri=${encodeURIComponent(redirectUri)}`
    ),

  githubCallback: async (payload: { code: string; state: string; redirect_uri: string }) => {
    const res = await apiFetch<GitHubCallbackResponse>("/api/auth/github/callback", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.status === "authenticated" && res.profile) {
      setCachedProfile(res.profile);
    }
    return res;
  },

  githubDevSimulate: async (payload: {
    github_id: string;
    github_username: string;
    github_email: string;
    github_name: string;
    state: string;
    redirect_uri: string;
  }) => {
    const res = await apiFetch<GitHubCallbackResponse>("/api/auth/github/dev-simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.status === "authenticated" && res.profile) {
      setCachedProfile(res.profile);
    }
    return res;
  },

  login: async (payload: { identifier: string; password: string; role: RoleType }) => {
    const res = await apiFetch<{ access_token: string; profile: Profile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setCachedProfile(res.profile);
    return res;
  },

  registerTeacher: async (payload: {
    full_name: string;
    email: string;
    password: string;
    invite_code: string;
  }) => {
    const res = await apiFetch<{ access_token: string; profile: Profile }>("/api/auth/teacher-register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setCachedProfile(res.profile);
    return res;
  },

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

  listBatches: () => apiFetch<Batch[]>("/api/teacher/batches"),

  createBatch: (payload: { name: string; description?: string }) =>
    apiFetch<Batch>("/api/teacher/batches", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateBatch: (batchId: string, payload: { name?: string; description?: string }) =>
    apiFetch<Batch>(`/api/teacher/batches/${batchId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteBatch: (batchId: string) =>
    apiFetch<void>(`/api/teacher/batches/${batchId}`, { method: "DELETE" }),

  bulkAssignBatch: (studentIds: string[], batchId: string | null) =>
    apiFetch<{ updated: number }>("/api/teacher/batches/assign-students", {
      method: "POST",
      body: JSON.stringify({ student_ids: studentIds, batch_id: batchId }),
    }),

  listStudentAccounts: (batchId?: string) =>
    apiFetch<StudentAccount[]>(
      batchId
        ? `/api/teacher/students?batch_id=${encodeURIComponent(batchId)}`
        : "/api/teacher/students"
    ),

  createStudentAccount: (payload: {
    full_name: string;
    password?: string;
    roll_number?: string;
    email?: string;
    batch_id?: string | null;
  }) =>
    apiFetch<StudentAccount>("/api/teacher/students", {
      method: "POST",
      body: JSON.stringify({ password: "", ...payload }),
    }),

  updateStudentAccount: (
    studentId: string,
    payload: {
      full_name?: string;
      email?: string;
      roll_number?: string;
      batch_id?: string | null;
      clear_batch?: boolean;
    }
  ) =>
    apiFetch<StudentAccount>(`/api/teacher/students/${studentId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  moveStudentBatch: (studentId: string, batchId: string | null) =>
    apiFetch<StudentAccount>(`/api/teacher/students/${studentId}/batch`, {
      method: "PATCH",
      body: JSON.stringify({ batch_id: batchId }),
    }),

  resetStudentPassword: (studentId: string, new_password: string) =>
    apiFetch<StudentAccount>(`/api/teacher/students/${studentId}/password`, {
      method: "PATCH",
      body: JSON.stringify({ new_password }),
    }),

  deleteStudentAccount: (studentId: string) =>
    apiFetch<void>(`/api/teacher/students/${studentId}`, { method: "DELETE" }),

  deleteUnlinkedStudents: () =>
    apiFetch<{ deleted: number }>("/api/teacher/students/unlinked", { method: "DELETE" }),

  listSignupRequests: () => apiFetch<StudentSignupRequest[]>("/api/teacher/signup-requests"),

  approveSignupRequest: (
    requestId: string,
    payload?: { full_name?: string; roll_number?: string; batch_id?: string | null }
  ) =>
    apiFetch<SignupRequestApproveResponse>(`/api/teacher/signup-requests/${requestId}/approve`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),

  rejectSignupRequest: (requestId: string) =>
    apiFetch<StudentSignupRequest>(`/api/teacher/signup-requests/${requestId}/reject`, {
      method: "POST",
    }),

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

  listDoubts: () => apiFetch<ClassDoubt[]>("/api/doubts"),

  createDoubt: (payload: { title: string; question: string; topic_id?: string | null }) =>
    apiFetch<ClassDoubt>("/api/doubts", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  explainDoubt: (
    doubtId: string,
    payload: { teacher_explanation: string; is_resolved: boolean }
  ) =>
    apiFetch<ClassDoubt>(`/api/doubts/${doubtId}/explain`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteDoubt: (doubtId: string) =>
    apiFetch<void>(`/api/doubts/${doubtId}`, { method: "DELETE" }),

  getClassProgress: () => apiFetch<ClassProgressBoard>("/api/class-progress"),
};
