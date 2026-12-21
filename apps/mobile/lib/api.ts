import { NativeModules, Platform } from 'react-native';
import Constants from 'expo-constants';
import type {
  AffordabilityInput,
  AffordabilityResult,
  ApplySplitInput,
  Budget,
  ChatMessage,
  ConfirmStatementInput,
  Conversation,
  CreateBudgetInput,
  CreateGoalInput,
  CreateTransactionInput,
  DashboardResponse,
  FinancialProfile,
  FinancialProfileInput,
  NemoMood,
  NotificationPreferences,
  NotificationPreferencesInput,
  PaycheckSplit,
  ReceiptScanResult,
  SavingsGoal,
  StatementParseResult,
  Transaction,
  UpdateBudgetInput,
  UpdateGoalInput,
  UpdateTransactionInput,
  VoiceOnboardingParseResult,
} from '@nemo/shared';
import { useAppStore } from '@/store/useAppStore';

function extractDevLanHost(): string | null {
  if (Platform.OS === 'web' || !__DEV__) return null;
  const expoGoConfig = Constants.expoGoConfig as
    | { debuggerHost?: string }
    | null
    | undefined;
  const scriptURL = (
    NativeModules.SourceCode as { scriptURL?: string } | undefined
  )?.scriptURL;

  const raw =
    Constants.expoConfig?.hostUri ??
    expoGoConfig?.debuggerHost ??
    scriptURL ??
    '';
  if (!raw) return null;
  const withoutProtocol = raw.trim().replace(/^[a-zA-Z0-9+.-]+:\/\//, '');
  const hostPort = withoutProtocol.split('/')[0] ?? '';
  const hostname = hostPort.split(':')[0] ?? '';
  if (!hostname || hostname === 'localhost' || hostname === '127.0.0.1') {
    return null;
  }
  return hostname;
}

export function getApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  const devLanHost = extractDevLanHost();

  // On physical phones via Expo Go, 10.0.2.2 / localhost are unreachable —
  // automatically swap to Metro's LAN IP so API calls work seamlessly.
  if (devLanHost) {
    if (!envUrl) {
      return `http://${devLanHost}:4000`;
    }
    try {
      const parsed = new URL(envUrl);
      if (
        parsed.hostname === '10.0.2.2' ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1'
      ) {
        const port = parsed.port || '4000';
        return `${parsed.protocol}//${devLanHost}:${port}`;
      }
    } catch {
      return `http://${devLanHost}:4000`;
    }
  }

  if (envUrl) return envUrl;
  return Platform.OS === 'android'
    ? 'http://10.0.2.2:4000'
    : 'http://localhost:4000';
}

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export interface FileUploadInput {
  uri: string;
  name?: string;
  type?: string;
  mimeType?: string;
}

export interface HealthCheckResponse {
  status: string;
  timestamp: string;
  version?: string;
  database?: string;
  aiModels?: {
    reasoning: string;
    stt: string;
    tts: string;
  };
  configured?: {
    gemini?: boolean;
    clerk?: boolean;
  };
}

export interface TransactionsQuery {
  month?: string;
  type?: 'income' | 'expense';
  category?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

async function buildAuthHeaders(isMultipart = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (!isMultipart) {
    headers['Content-Type'] = 'application/json';
  }

  const { isDemoMode, clerkTokenGetter } = useAppStore.getState();

  if (isDemoMode) {
    headers['X-Demo-User'] = 'true';
    return headers;
  }

  if (clerkTokenGetter) {
    try {
      let token = await clerkTokenGetter();
      if (!token) {
        // Brief wait in case Clerk is still hydrating right after setActive
        await new Promise((resolve) => setTimeout(resolve, 250));
        token = await clerkTokenGetter();
      }
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
        return headers;
      }
    } catch {
      // Fall through without auth header; backend will respond 401
    }
  }

  return headers;
}

function buildQueryString(params?: Record<string, string | number | undefined | null>): string {
  if (!params) return '';
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && String(v) !== '',
  );
  if (entries.length === 0) return '';
  const qs = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `?${qs}`;
}

async function request<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
    body?: unknown;
    formData?: FormData;
    skipAuth?: boolean;
  },
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path}`;
  const method = options?.method ?? 'GET';
  const isMultipart = Boolean(options?.formData);
  const timeoutMs = isMultipart ? 60_000 : 45_000;
  const headers = options?.skipAuth
    ? isMultipart
      ? {}
      : { 'Content-Type': 'application/json' }
    : await buildAuthHeaders(isMultipart);

  const authLabel = headers['X-Demo-User']
    ? 'demo'
    : headers['Authorization']
      ? 'clerk'
      : 'none';
  const startedAt = Date.now();
  console.log(`[API -->] ${method} ${url} (auth=${authLabel})`);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers,
      signal: controller.signal,
      body: options?.formData
        ? options.formData
        : options?.body !== undefined
          ? JSON.stringify(options.body)
          : undefined,
    });
  } catch (err: unknown) {
    const durationMs = Date.now() - startedAt;
    const isAbort =
      err instanceof Error && err.name === 'AbortError';
    const rawReason = err instanceof Error && err.message ? err.message : '';
    const message = isAbort
      ? `Request timed out after ${Math.round(timeoutMs / 1000)}s reaching ${baseUrl}.`
      : `Could not reach Nemo API at ${baseUrl}${rawReason ? ` (${rawReason})` : ''}. Make sure the server is running and your phone is on the same Wi-Fi.`;
    console.warn(`[API ERR] ${method} ${url} (${durationMs}ms): ${message}`);
    throw new ApiError(message, isAbort ? 408 : 0);
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  const durationMs = Date.now() - startedAt;
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: text };
    }
  }

  if (!response.ok) {
    const errObj =
      parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    const message =
      typeof errObj.error === 'string'
        ? errObj.error
        : typeof errObj.message === 'string'
          ? errObj.message
          : `Request failed with status ${response.status}`;
    console.warn(
      `[API ERR] ${method} ${url} ${response.status} (${durationMs}ms): ${message}`,
    );
    throw new ApiError(message, response.status, errObj.details);
  }

  console.log(`[API <--] ${method} ${url} ${response.status} (${durationMs}ms)`);
  return parsed as T;
}

function normalizeLocalUri(uri: string): string {
  const rawUri = uri.trim();
  if (
    Platform.OS === 'android' &&
    rawUri &&
    !rawUri.startsWith('file://') &&
    !rawUri.startsWith('content://') &&
    !rawUri.startsWith('http://') &&
    !rawUri.startsWith('https://') &&
    !rawUri.startsWith('data:')
  ) {
    return `file://${rawUri}`;
  }
  return rawUri;
}

function appendFileToFormData(
  formData: FormData,
  file: FileUploadInput,
  fallbackName: string,
  fallbackMime: string,
): void {
  const normalizedUri = normalizeLocalUri(file.uri);
  const mime = file.mimeType || file.type || fallbackMime;
  const name = file.name || fallbackName;
  formData.append('file', {
    uri: normalizedUri,
    name,
    type: mime,
  } as unknown as Blob);
}

async function readUriAsBase64(uri: string): Promise<string> {
  const res = await fetch(normalizeLocalUri(uri));
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected file bytes.'));
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('Empty file data.'));
        return;
      }
      resolve(result);
    };
    reader.readAsDataURL(blob);
  });
}

function uploadMultipartViaXhr<T>(
  url: string,
  headers: Record<string, string>,
  formData: FormData,
  timeoutMs: number,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = timeoutMs;
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() !== 'content-type') {
        xhr.setRequestHeader(k, v);
      }
    }
    xhr.onload = () => {
      const text = xhr.responseText || '';
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { error: text };
        }
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as T);
      } else {
        const errObj =
          parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
        const message =
          typeof errObj.error === 'string'
            ? errObj.error
            : `Upload failed with status ${xhr.status}`;
        reject(new ApiError(message, xhr.status, errObj.details));
      }
    };
    xhr.onerror = () => {
      reject(new ApiError('XHR multipart network error', 0));
    };
    xhr.ontimeout = () => {
      reject(new ApiError(`Upload timed out after ${Math.round(timeoutMs / 1000)}s`, 408));
    };
    xhr.send(formData as unknown as Document);
  });
}

/**
 * Bulletproof upload helper for Android Expo Go, iOS, APK & Web:
 * 1. Tries native XMLHttpRequest multipart (avoids RN fetch + AbortSignal + FormData bug).
 * 2. If multipart transport fails with status 0, automatically retries as JSON `{ fileBase64, fileName, mimeType }`.
 */
async function uploadFile<T>(
  path: string,
  file: FileUploadInput | FormData,
  fallbackName: string,
  fallbackMime: string,
): Promise<T> {
  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path}`;
  const timeoutMs = 60_000;
  const headers = await buildAuthHeaders(true);
  const startedAt = Date.now();
  const authLabel = headers['X-Demo-User']
    ? 'demo'
    : headers['Authorization']
      ? 'clerk'
      : 'none';

  console.log(`[API -->] POST ${url} (upload auth=${authLabel})`);

  const formData = file instanceof FormData ? file : new FormData();
  if (!(file instanceof FormData)) {
    appendFileToFormData(formData, file, fallbackName, fallbackMime);
  }

  try {
    const res = await uploadMultipartViaXhr<T>(url, headers, formData, timeoutMs);
    console.log(`[API <--] POST ${url} 200 XHR (${Date.now() - startedAt}ms)`);
    return res;
  } catch (err) {
    // If server responded with a real HTTP error (4xx/5xx) or we only have FormData, surface it
    if (
      file instanceof FormData ||
      (err instanceof ApiError && err.status !== 0)
    ) {
      console.warn(
        `[API ERR] POST ${url} (${Date.now() - startedAt}ms): ${err instanceof Error ? err.message : err}`,
      );
      throw err;
    }

    console.warn(
      `[API] XHR multipart failed on ${path}, retrying via base64 JSON fallback...`,
    );
    const dataUrl = await readUriAsBase64(file.uri);
    const mimeType = file.mimeType || file.type || fallbackMime;
    const fileName = file.name || fallbackName;
    return request<T>(path, {
      method: 'POST',
      body: {
        fileBase64: dataUrl,
        fileName,
        mimeType,
      },
    });
  }
}

export interface SendMessageResponse {
  userMessage: ChatMessage;
  assistantMessage: ChatMessage & {
    suggestedFollowUps?: string[];
    highlightMetric?: {
      label: string;
      value: string;
      sublabel?: string;
      dataSource?: 'actual' | 'estimated';
    } | null;
    isFallback?: boolean;
  };
  executedActions?: Array<{
    type: string;
    summary: string;
  }>;
}

export interface ExtendedAffordabilityResult extends AffordabilityResult {
  goalDelayDays?: number;
  isFallback?: boolean;
}

export interface ExtendedVoiceOnboardingResult extends VoiceOnboardingParseResult {
  summary?: string;
  isFallback?: boolean;
}

export interface SimulateAffordabilityInput {
  itemName?: string;
  item?: string;
  price: number;
  category?: string;
  paymentType?: 'one_time' | 'monthly';
  months?: number;
}

export const api = {
  // Health
  healthCheck(): Promise<HealthCheckResponse> {
    return request<HealthCheckResponse>('/api/health', { skipAuth: true });
  },

  // Dashboard
  getDashboard(month?: string): Promise<DashboardResponse> {
    return request<DashboardResponse>(
      `/api/dashboard${buildQueryString({ month })}`,
    );
  },

  // Profile
  async getProfile(): Promise<FinancialProfile | null> {
    const res = await request<FinancialProfile | { profile: FinancialProfile | null }>(
      '/api/profile',
    );
    if (res && typeof res === 'object' && 'profile' in res) {
      return res.profile ?? null;
    }
    return (res as FinancialProfile) ?? null;
  },

  updateProfile(input: FinancialProfileInput & Record<string, unknown>): Promise<FinancialProfile> {
    return request<FinancialProfile>('/api/profile', {
      method: 'PUT',
      body: input,
    });
  },

  // Transactions
  getTransactions(
    query?: TransactionsQuery,
  ): Promise<{ transactions: Transaction[]; total: number }> {
    return request<{ transactions: Transaction[]; total: number }>(
      `/api/transactions${buildQueryString(query as Record<string, string | number | undefined>)}`,
    );
  },

  createTransaction(input: CreateTransactionInput): Promise<Transaction> {
    return request<Transaction>('/api/transactions', {
      method: 'POST',
      body: input,
    });
  },

  updateTransaction(
    id: string,
    input: UpdateTransactionInput,
  ): Promise<Transaction> {
    return request<Transaction>(`/api/transactions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: input,
    });
  },

  deleteTransaction(id: string): Promise<{ deleted: true; id: string }> {
    return request<{ deleted: true; id: string }>(
      `/api/transactions/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  // Budgets
  getBudgets(month?: string): Promise<{ budgets: Budget[] }> {
    return request<{ budgets: Budget[] }>(
      `/api/budgets${buildQueryString({ month })}`,
    );
  },

  createBudget(input: CreateBudgetInput): Promise<Budget> {
    return request<Budget>('/api/budgets', {
      method: 'POST',
      body: input,
    });
  },

  updateBudget(id: string, input: UpdateBudgetInput): Promise<Budget> {
    return request<Budget>(`/api/budgets/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: input,
    });
  },

  deleteBudget(id: string): Promise<{ deleted: true; id: string }> {
    return request<{ deleted: true; id: string }>(
      `/api/budgets/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  applyPaycheckSplit(
    input: ApplySplitInput,
  ): Promise<{ split: PaycheckSplit; budgets: Budget[] }> {
    return request<{ split: PaycheckSplit; budgets: Budget[] }>(
      '/api/budgets/apply-split',
      {
        method: 'POST',
        body: input,
      },
    );
  },

  // Savings Goals
  getGoals(): Promise<{ goals: SavingsGoal[] }> {
    return request<{ goals: SavingsGoal[] }>('/api/goals');
  },

  createGoal(input: CreateGoalInput): Promise<SavingsGoal> {
    return request<SavingsGoal>('/api/goals', {
      method: 'POST',
      body: input,
    });
  },

  updateGoal(id: string, input: UpdateGoalInput): Promise<SavingsGoal> {
    return request<SavingsGoal>(`/api/goals/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: input,
    });
  },

  deleteGoal(id: string): Promise<{ deleted: true; id: string }> {
    return request<{ deleted: true; id: string }>(
      `/api/goals/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  contributeGoal(
    id: string,
    input: { amount: number; note?: string },
  ): Promise<SavingsGoal> {
    return request<SavingsGoal>(
      `/api/goals/${encodeURIComponent(id)}/contribute`,
      {
        method: 'POST',
        body: input,
      },
    );
  },

  // Bank Statements (PDF)
  parseStatementPdf(file: FileUploadInput | FormData): Promise<StatementParseResult> {
    return uploadFile<StatementParseResult>(
      '/api/statements/parse',
      file,
      'statement.pdf',
      'application/pdf',
    );
  },

  confirmStatementTransactions(
    input: ConfirmStatementInput,
  ): Promise<{ inserted: number; transactions: Transaction[] }> {
    return request<{ inserted: number; transactions: Transaction[] }>(
      '/api/statements/confirm',
      {
        method: 'POST',
        body: input,
      },
    );
  },

  // Receipt Scanning
  scanReceiptImage(file: FileUploadInput | FormData): Promise<ReceiptScanResult> {
    return uploadFile<ReceiptScanResult>(
      '/api/receipts/scan',
      file,
      'receipt.jpg',
      'image/jpeg',
    );
  },

  // Voice
  transcribeAudio(
    file: FileUploadInput | FormData,
  ): Promise<{ transcript: string; language?: string; isFallback?: boolean }> {
    return uploadFile<{ transcript: string; language?: string; isFallback?: boolean }>(
      '/api/voice/transcribe',
      file,
      'recording.m4a',
      'audio/mp4',
    );
  },

  parseVoiceOnboarding(input: {
    transcript: string;
    currentStep?: number;
  }): Promise<ExtendedVoiceOnboardingResult> {
    return request<ExtendedVoiceOnboardingResult>('/api/voice/onboarding-parse', {
      method: 'POST',
      body: input,
    });
  },

  synthesizeSpeech(input: {
    text: string;
    voice?: string;
  }): Promise<{
    audioBase64: string;
    audioUrl?: string;
    mimeType: string;
    isFallback?: boolean;
  }> {
    return request<{
      audioBase64: string;
      audioUrl?: string;
      mimeType: string;
      isFallback?: boolean;
    }>(
      '/api/voice/tts',
      {
        method: 'POST',
        body: input,
      },
    );
  },

  // Chat
  getConversations(): Promise<{ conversations: Conversation[] }> {
    return request<{ conversations: Conversation[] }>('/api/chat/conversations');
  },

  createConversation(title?: string): Promise<Conversation> {
    return request<Conversation>('/api/chat/conversations', {
      method: 'POST',
      body: { title: title || 'New Conversation' },
    });
  },

  deleteConversation(id: string): Promise<{ deleted: true; id: string }> {
    return request<{ deleted: true; id: string }>(
      `/api/chat/conversations/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  getMessages(conversationId: string): Promise<{ messages: ChatMessage[] }> {
    return request<{ messages: ChatMessage[] }>(
      `/api/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
    );
  },

  sendMessage(
    conversationId: string,
    content: string,
  ): Promise<SendMessageResponse> {
    return request<SendMessageResponse>(
      `/api/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        body: { content },
      },
    );
  },

  // Affordability Simulator
  simulateAffordability(
    input: SimulateAffordabilityInput | AffordabilityInput,
  ): Promise<ExtendedAffordabilityResult> {
    const anyInput = input as SimulateAffordabilityInput;
    const itemName = anyInput.itemName ?? anyInput.item ?? 'Purchase';
    const payload: AffordabilityInput = {
      itemName,
      price: anyInput.price,
      category: anyInput.category ?? 'shopping',
      paymentType: anyInput.paymentType ?? 'one_time',
      months: anyInput.months,
    };
    return request<ExtendedAffordabilityResult>('/api/simulator/affordability', {
      method: 'POST',
      body: payload,
    });
  },

  // Notification Preferences
  getNotificationPreferences(): Promise<NotificationPreferences> {
    return request<NotificationPreferences>('/api/notifications/preferences');
  },

  updateNotificationPreferences(
    input: NotificationPreferencesInput,
  ): Promise<NotificationPreferences> {
    return request<NotificationPreferences>('/api/notifications/preferences', {
      method: 'PUT',
      body: input,
    });
  },
};

export type { NemoMood };
