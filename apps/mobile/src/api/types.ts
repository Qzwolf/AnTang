import { parseCards, type ChatDiaryProposal } from './fear-diary';

export type User = {
  id: string;
  username: string;
  role: "patient" | "clinician" | "researcher";
  fullName?: string | null;
  applicationStatus?: ApplicationStatus | null;
  /** 注册时刻（ISO 8601）。旧后端没有这个字段，「我的」页就不显示注册天数。 */
  createdAt?: string | null;
};

export type ApplicationStatus = "pending" | "approved" | "rejected";
export type RegistrationOptions = {
  consentAccepted: boolean;
  fullName: string;
  registrationKind: "patient" | "clinician";
  organization?: string;
};
export type ClinicianApplication = {
  id: string;
  applicant: User;
  fullName: string;
  organization: string;
  status: ApplicationStatus;
  createdAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
};
export type ApplicationsPage = {
  applications: ClinicianApplication[];
  nextAfter: string | null;
};
export type UserOverview = {
  totalUsers: number;
  patients: number;
  clinicians: number;
  collaborators: number;
  pendingApplications: number;
};

export type PatientAccessGrant = {
  id: string;
  clinician: User;
  grantedAt: string;
  revokedAt: string | null;
  available: boolean;
};

export type PatientPage = { patients: User[]; nextAfter: string | null };

export type TokenPair = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export type AuthResult = {
  user: User;
  tokens: TokenPair;
};

export type MessageRole = "user" | "assistant";
export type MessageStatus = "generating" | "completed" | "failed" | "cancelled";

export type ChatSource = {
  sourceId: string;
  title: string;
  url: string;
};

export type ChatAttachment = {
  id: string;
  kind: "photo" | "report";
  filename: string;
  mimeType: "application/pdf" | "image/jpeg" | "image/png";
  sizeBytes: number;
  localUri?: string;
};

export type ChatMessage = {
  diaryEntryId?: string;
  diaryStatus?: "saved" | "unavailable";
  diaryProposal?: ChatDiaryProposal;
  id: string;
  clientMessageId: string | null;
  role: MessageRole;
  status: MessageStatus;
  content: string;
  /** 主动关怀消息的「为什么是我先开口」；患者自己的对话为 null。 */
  proactiveReason: string | null;
  sources: ChatSource[];
  attachments: ChatAttachment[];
  createdAt: string;
  completedAt: string | null;
};

export type MessageHistory = {
  diaryConversationId?: string;
  targetConversationId?: string;
  messages: ChatMessage[];
  nextBefore: string | null;
};

export type ProactiveCareNotificationData = {
  kind:
    | "routine_check_in"
    | "plan_follow_up"
    | "health_event"
    | "behavior_signal"
    | "dual_risk_follow_up"
    | "diary_follow_up";
  messageId: string;
  deliveryId: string;
};

export type RoutineCareCadence =
  | "disabled"
  | "daily"
  | "every_3_days"
  | "weekly";

export type ProactiveCareSettings = {
  psychologicalSignalsEnabled?: boolean;
  psychologicalContactsPaused?: boolean;
  upcomingPlans?: { id: string; summary: string; followUpAt: string; revision: number }[];
  routineCadence: RoutineCareCadence;
  planFollowUpEnabled: boolean;
  healthEventsEnabled: boolean;
  timezone: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  healthNotificationPreviewEnabled: boolean;
  /** 过去连续七天已发起的联系。 */
  weeklyContactCount: number;
  /** 每周上限（生效值）：患者自己定的，或者按量表算的。 */
  weeklyContactLimit: number | null;
  /** 这个上限是谁定的：patient = 患者自己填的，assessment = 按评估结果。 */
  weeklyContactLimitSource: "patient" | "assessment";
  /** 日常问候落在本地几点（整点）；null = 沿用滚动时间。 */
  checkInHour: number | null;
  /** 因为连续没回应，系统替用户暂停了日常问候。 */
  autoPaused: boolean;
  autoDowngradedAt: string | null;
};

/** 用户可以改的部分；次数与自动暂停是服务端算出来的，提交时不带。 */
export type ProactiveCareSettingsInput = {
  psychologicalSignalsEnabled?: boolean;
  psychologicalContactsPaused?: boolean;
  routineCadence: RoutineCareCadence;
  planFollowUpEnabled: boolean;
  healthEventsEnabled: boolean;
  timezone: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  healthNotificationPreviewEnabled: boolean;
  /** null = 交回量表算（不自己定）。 */
  weeklyContactLimit: number | null;
  /** null = 不固定整点，按滚动时间。 */
  checkInHour: number | null;
};

export type HealthProfileCard = {
  id: string;
  kind: "confirmation" | "clarification";
  targetType: "personal_profile" | "health_fact";
  fieldName: string;
  operation: "set" | "clear" | "add" | "update" | "retract";
  question: string;
  proposedValue: Record<string, unknown> | null;
  options: HealthProfileCardOption[];
  allowCustomInput: boolean;
  customInputPlaceholder: string | null;
  createdAt: string;
};

export type HealthProfileCardOption = {
  id: string;
  label: string;
};

export type HealthProfileCards = {
  cards: HealthProfileCard[];
};

export type HealthProfileCardDecision = {
  cardId: string;
  status: "applied" | "rejected" | "conflicted";
};

export type PersonalProfileField =
  | "sex"
  | "age_years"
  | "height_cm"
  | "weight_kg"
  | "resident_area"
  | "schedule_type"
  | "occupation";

export type PersonalProfileUnit = "years" | "cm" | "m" | "kg" | "jin" | "lb";

export type HealthProfileCustomAnswer =
  | {
      targetType: "personal_profile";
      value: string;
      unit?: PersonalProfileUnit;
    }
  | {
      targetType: "health_fact";
      statement: string;
      assertion: "present" | "absent";
      temporalStatus: "current" | "past" | "unknown";
    };

export type HealthProfileCardAnswer =
  | { optionId: string; customAnswer?: never }
  | { optionId?: never; customAnswer: HealthProfileCustomAnswer };

export type PersonalProfile = {
  sex: string | null;
  ageYears: number | null;
  ageAsOfDate: string | null;
  heightCm: number | null;
  weightKg: number | null;
  residentArea: string | null;
  scheduleType: string | null;
  occupation: string | null;
  revision: number;
  updatedAt: string;
};

export type HealthFactType =
  | "medical_history"
  | "allergy"
  | "severe_hypoglycemia_history"
  | "treatment";

export type HealthFact = {
  id: string;
  factType: HealthFactType;
  statement: string;
  assertion: "present" | "absent";
  temporalStatus: "current" | "past" | "unknown";
  effectiveStart: string | null;
  effectiveEnd: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

type HealthProfileChangeBase = {
  clientActionId: string;
  expectedRevision: number | null;
};

export type HealthProfileChange = HealthProfileChangeBase &
  (
    | {
        targetType: "personal_profile";
        operation: "set";
        fieldName: PersonalProfileField;
        value: string;
        unit?: PersonalProfileUnit;
      }
    | {
        targetType: "personal_profile";
        operation: "clear";
        fieldName: PersonalProfileField;
      }
    | {
        targetType: "health_fact";
        operation: "add";
        factType: HealthFactType;
        statement: string;
        assertion: HealthFact["assertion"];
        temporalStatus: HealthFact["temporalStatus"];
      }
    | {
        targetType: "health_fact";
        operation: "update";
        targetId: string;
        factType: HealthFactType;
        statement: string;
        assertion: HealthFact["assertion"];
        temporalStatus: HealthFact["temporalStatus"];
      }
    | {
        targetType: "health_fact";
        operation: "retract";
        targetId: string;
        factType: HealthFactType;
      }
  );

export type HealthProfileChangeResult = {
  changeId: string;
  status: "applied";
  targetType: "personal_profile" | "health_fact";
  fieldName: string;
  operation: HealthProfileCard["operation"];
  targetId: string | null;
  resultRevision: number;
};

export type SleepStage = {
  startTime: string;
  endTime: string;
  stage:
    | "unknown"
    | "awake"
    | "sleeping"
    | "out_of_bed"
    | "awake_in_bed"
    | "light"
    | "deep"
    | "rem";
};

type WearableLatestBase = {
  observedAt: string;
  sourcePackage: string;
};

export type WearableLatest = WearableLatestBase &
  (
    | { recordType: "steps"; data: { count: number } }
    | {
        recordType: "exercise";
        data: { exerciseType: number; title: string | null };
      }
    | { recordType: "distance"; data: { meters: number } }
    | { recordType: "elevation_gained"; data: { meters: number } }
    | { recordType: "weight"; data: { kilograms: number } }
    | {
        recordType: "respiratory_rate";
        data: { breathsPerMinute: number };
      }
    | {
        recordType: "resting_heart_rate";
        data: { beatsPerMinute: number };
      }
    | {
        recordType: "heart_rate";
        data: {
          samples: { time: string; beatsPerMinute: number }[];
        };
      }
    | {
        recordType: "sleep";
        data: { stages: SleepStage[] };
      }
    | {
        recordType: "oxygen_saturation";
        data: { percentage: number };
      }
  );

export type HealthProfile = {
  personalProfile: PersonalProfile;
  healthFacts: HealthFact[];
  wearableLatest: WearableLatest[];
  heartRateTrend: HeartRateTrendPoint[];
};

export type HeartRateTrendPoint = {
  observedAt: string;
  beatsPerMinute: number;
};

type WearableDevice = {
  manufacturer: string | null;
  model: string | null;
  device_type: number | null;
};

type WearableRecordBase = {
  external_record_id: string;
  start_time: string;
  end_time: string;
  start_zone_offset_seconds: number | null;
  end_zone_offset_seconds: number | null;
  source_package: string;
  recording_method: number | null;
  device: WearableDevice | null;
  source_last_modified_at: string;
};

export type WearableRecord = WearableRecordBase &
  (
    | { record_type: "steps"; data: { count: number } }
    | {
        record_type: "exercise";
        data: { exercise_type: number; title: string | null };
      }
    | { record_type: "distance"; data: { meters: number } }
    | { record_type: "elevation_gained"; data: { meters: number } }
    | { record_type: "weight"; data: { kilograms: number } }
    | {
        record_type: "respiratory_rate";
        data: { breaths_per_minute: number };
      }
    | {
        record_type: "resting_heart_rate";
        data: { beats_per_minute: number };
      }
    | {
        record_type: "heart_rate";
        data: {
          samples: { time: string; beats_per_minute: number }[];
        };
      }
    | {
        record_type: "sleep";
        data: {
          stages: {
            start_time: string;
            end_time: string;
            stage:
              | "unknown"
              | "awake"
              | "sleeping"
              | "out_of_bed"
              | "awake_in_bed"
              | "light"
              | "deep"
              | "rem";
          }[];
        };
      }
    | { record_type: "oxygen_saturation"; data: { percentage: number } }
  );

export type WearableImportResponse = {
  importId: string;
  status: "completed";
  recordsCreated: number;
  recordsUpdated: number;
  recordsUnchanged: number;
  recordsDeleted: number;
};

export type HealthConnectRecordIdsPage = {
  ids: string[];
  nextAfter: string | null;
};

export type WearableDashboardSleepSession = {
  startTime: string;
  endTime: string;
  stages: SleepStage[];
};

export type WearableDashboardSource = {
  sourcePackage: string;
  device: { manufacturer: string | null; model: string | null } | null;
  latestObservedAt: string;
  daily: { day: string; steps: number; distanceMeters: number }[];
  heartRateTrend: HeartRateTrendPoint[];
  sleepSessions: WearableDashboardSleepSession[];
  totals: {
    heartRateSamples: number;
    heartRateMinimum: number | null;
    heartRateMaximum: number | null;
    heartRateAverage: number | null;
    steps: number;
    distanceMeters: number;
    oxygenSaturationSamples: number;
    oxygenSaturationMinimum: number | null;
    oxygenSaturationAverage: number | null;
    restingHeartRateSamples: number;
    restingHeartRateMinimum: number | null;
    sleepSessions: number;
    sleepMinutes: number;
  };
};

export type WearableDashboard = {
  periodStart: string;
  periodEnd: string;
  sources: WearableDashboardSource[];
};

export type MessageStartedEvent = {
  type: "message_started";
  userMessageId: string;
  assistantMessageId: string;
  runId: string;
};

export type TextDeltaEvent = {
  type: "text_delta";
  delta: string;
};

export type AgentActivityPhase =
  | "thinking"
  | "searching"
  | "reading"
  | "organizing";

export type AgentActivityEvent = {
  type: "agent_activity";
  phase: AgentActivityPhase;
};

export type MessageCompletedEvent = {
  diaryStatus?: "saved" | "unavailable";
  diaryProposal?: ChatDiaryProposal;
  type: "message_completed";
  inputTokens: number;
  outputTokens: number;
  sources: ChatSource[];
};

export type MessageFailedEvent = {
  type: "message_failed";
  code: "agent_run_failed";
  errorType: string;
};

export type ChatStreamEvent =
  | MessageStartedEvent
  | TextDeltaEvent
  | AgentActivityEvent
  | MessageCompletedEvent
  | MessageFailedEvent;

type JsonObject = Record<string, unknown>;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function objectValue(value: unknown, name: string): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${name} 必须是 JSON 对象`);
  }
  return value as JsonObject;
}

function stringValue(value: unknown, name: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${name} 必须是非空字符串`);
  }
  return value;
}

function uuidValue(value: unknown, name: string): string {
  const result = stringValue(value, name);
  if (!uuidPattern.test(result)) throw new Error(`${name} 必须是 UUID`);
  return result;
}

function integerValue(value: unknown, name: string): number {
  if (!Number.isInteger(value) || (value as number) < 0) {
    throw new Error(`${name} 必须是非负整数`);
  }
  return value as number;
}

function parseAttachment(value: unknown, name: string): ChatAttachment {
  const data = objectValue(value, name);
  const kind = stringValue(data.kind, `${name}.kind`);
  const mimeType = stringValue(data.mime_type, `${name}.mime_type`);
  if (kind !== "photo" && kind !== "report") {
    throw new Error(`${name}.kind 无效`);
  }
  if (!["application/pdf", "image/jpeg", "image/png"].includes(mimeType)) {
    throw new Error(`${name}.mime_type 无效`);
  }
  return {
    id: uuidValue(data.id, `${name}.id`),
    kind,
    filename: stringValue(data.filename, `${name}.filename`),
    mimeType: mimeType as ChatAttachment["mimeType"],
    sizeBytes: integerValue(data.size_bytes, `${name}.size_bytes`),
  };
}

export function parseAttachmentUpload(value: unknown): ChatAttachment {
  return parseAttachment(value, "attachment");
}

/** 转写只回一段文字：音频在服务端用完就丢，没有 id 也没有下载地址。 */
export function parseTranscription(value: unknown): string {
  if (typeof value !== 'object' || value === null) {
    throw new Error('转写结果必须是对象');
  }
  const text = stringValue((value as Record<string, unknown>).text, 'text').trim();
  if (text.length === 0) throw new Error('转写结果是空的');
  return text;
}

function booleanValue(value: unknown, name: string): boolean {
  if (typeof value !== "boolean") throw new Error(`${name} 必须是布尔值`);
  return value;
}

function quietTimeValue(value: unknown, name: string): string {
  const result = stringValue(value, name);
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result)) {
    throw new Error(`${name} 必须使用 HH:MM`);
  }
  return result;
}

function ianaTimeZoneValue(value: unknown, name: string): string {
  const result = stringValue(value, name);
  try {
    new Intl.DateTimeFormat("zh-CN", { timeZone: result }).format();
  } catch {
    throw new Error(`${name} 必须是有效的 IANA 时区`);
  }
  return result;
}

function dateValue(value: unknown, name: string): string {
  const result = stringValue(value, name);
  if (Number.isNaN(Date.parse(result)))
    throw new Error(`${name} 必须是日期时间`);
  return result;
}

function zonedDateTimeValue(value: unknown, name: string): string {
  const result = dateValue(value, name);
  if (!result.includes("T") || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(result)) {
    throw new Error(`${name} 必须包含时区`);
  }
  return result;
}

function dateOnlyValue(value: unknown, name: string): string {
  const result = stringValue(value, name);
  const timestamp = Date.parse(`${result}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(result) ||
    Number.isNaN(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== result
  ) {
    throw new Error(`${name} 必须是 YYYY-MM-DD 日期`);
  }
  return result;
}

function nullableStringValue(value: unknown, name: string): string | null {
  return value === null ? null : stringValue(value, name);
}

function nullableDateOnlyValue(value: unknown, name: string): string | null {
  return value === null ? null : dateOnlyValue(value, name);
}

function decimalNumberValue(
  value: unknown,
  name: string,
  minimum: number,
  minimumInclusive: boolean,
): number {
  if (
    typeof value !== "string" ||
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)
  ) {
    throw new Error(`${name} 必须是十进制数字字符串`);
  }
  const result = Number(value);
  const validMinimum = minimumInclusive ? result >= minimum : result > minimum;
  if (!Number.isFinite(result) || !validMinimum) {
    throw new Error(
      `${name} 必须是${minimumInclusive ? "不小于" : "大于"} ${minimum} 的有限数字`,
    );
  }
  return result;
}

function positiveIntegerValue(value: unknown, name: string): number {
  const result = integerValue(value, name);
  if (result === 0) throw new Error(`${name} 必须是正整数`);
  return result;
}

function httpUrlValue(value: unknown, name: string): string {
  const result = stringValue(value, name);
  let parsed: URL;
  try {
    parsed = new URL(result);
  } catch {
    throw new Error(`${name} 必须是有效 URL`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${name} 只允许 HTTP 或 HTTPS`);
  }
  return result;
}

function parseSources(value: unknown, name: string): ChatSource[] {
  if (!Array.isArray(value)) throw new Error(`${name} 必须是数组`);

  const knownIds = new Set<string>();
  return value.map((source, index) => {
    const data = objectValue(source, `${name}[${index}]`);
    const sourceId = stringValue(data.source_id, `${name}[${index}].source_id`);
    if (!/^S[1-9]\d*$/.test(sourceId)) {
      throw new Error(`${name}[${index}].source_id 必须是 S 加正整数`);
    }
    if (knownIds.has(sourceId))
      throw new Error(`${name} 包含重复的 ${sourceId}`);
    knownIds.add(sourceId);

    return {
      sourceId,
      title: stringValue(data.title, `${name}[${index}].title`),
      url: httpUrlValue(data.url, `${name}[${index}].url`),
    };
  });
}

export function parseUser(value: unknown): User {
  const data = objectValue(value, "user");
  if (!["patient", "clinician", "researcher"].includes(data.role as string)) {
    throw new Error("user.role 无效，请确认服务器已升级");
  }
  return {
    id: uuidValue(data.id, "user.id"),
    username: stringValue(data.username, "user.username"),
    role: data.role as User["role"],
    ...(data.full_name === undefined
      ? {}
      : {
          fullName:
            data.full_name === null
              ? null
              : stringValue(data.full_name, "user.full_name"),
        }),
    ...(data.application_status === undefined
      ? {}
      : {
          applicationStatus:
            data.application_status === null
              ? null
              : parseApplicationStatus(data.application_status),
        }),
    // 旧后端不返回 created_at，缺字段就不显示注册天数，而不是把整次登录判成格式错误。
    ...(typeof data.created_at === "string"
      ? { createdAt: data.created_at }
      : {}),
  };
}

export function parsePatientGrants(value: unknown): PatientAccessGrant[] {
  const data = objectValue(value, "grants");
  if (!Array.isArray(data.grants)) throw new Error("授权列表格式错误");
  return data.grants.map(parsePatientGrant);
}

export function parsePatientGrant(value: unknown): PatientAccessGrant {
  const data = objectValue(value, "grant");
  if (typeof data.available !== "boolean") throw new Error("授权状态格式错误");
  return {
    id: uuidValue(data.id, "grant.id"),
    clinician: parseUser(data.clinician),
    grantedAt: stringValue(data.granted_at, "granted_at"),
    revokedAt:
      data.revoked_at === null
        ? null
        : stringValue(data.revoked_at, "revoked_at"),
    available: data.available,
  };
}

export function parsePatientPage(value: unknown): PatientPage {
  const data = objectValue(value, "patients");
  if (!Array.isArray(data.patients)) throw new Error("患者列表格式错误");
  return {
    patients: data.patients.map(parseUser),
    nextAfter:
      data.next_after === null
        ? null
        : uuidValue(data.next_after, "next_after"),
  };
}

function parseApplicationStatus(value: unknown): ApplicationStatus {
  if (!["pending", "approved", "rejected"].includes(value as string))
    throw new Error("医护申请状态无效");
  return value as ApplicationStatus;
}

export function parseClinicianApplication(
  value: unknown,
): ClinicianApplication {
  const data = objectValue(value, "application");
  return {
    id: uuidValue(data.id, "application.id"),
    applicant: parseUser(data.applicant),
    fullName: stringValue(data.full_name, "application.full_name"),
    organization: stringValue(data.organization, "application.organization"),
    status: parseApplicationStatus(data.status),
    createdAt: stringValue(data.created_at, "created_at"),
    reviewedAt:
      data.reviewed_at === null
        ? null
        : stringValue(data.reviewed_at, "reviewed_at"),
    rejectionReason:
      data.rejection_reason === null
        ? null
        : stringValue(data.rejection_reason, "rejection_reason"),
  };
}

export function parseOwnApplication(
  value: unknown,
): ClinicianApplication | null {
  const data = objectValue(value, "own application");
  return data.application === null
    ? null
    : parseClinicianApplication(data.application);
}

export function parseApplicationsPage(value: unknown): ApplicationsPage {
  const data = objectValue(value, "applications page");
  if (!Array.isArray(data.applications))
    throw new Error("医护申请列表格式错误");
  return {
    applications: data.applications.map(parseClinicianApplication),
    nextAfter:
      data.next_after === null
        ? null
        : uuidValue(data.next_after, "next_after"),
  };
}

export function parseUserOverview(value: unknown): UserOverview {
  const data = objectValue(value, "user overview");
  return {
    totalUsers: integerValue(data.total_users, "total_users"),
    patients: integerValue(data.patients, "patients"),
    clinicians: integerValue(data.clinicians, "clinicians"),
    collaborators: integerValue(data.collaborators, "collaborators"),
    pendingApplications: integerValue(
      data.pending_applications,
      "pending_applications",
    ),
  };
}

export function parseTokenPair(value: unknown): TokenPair {
  const data = objectValue(value, "token pair");
  return {
    accessToken: stringValue(data.access_token, "access_token"),
    refreshToken: stringValue(data.refresh_token, "refresh_token"),
    expiresIn: integerValue(data.expires_in, "expires_in"),
  };
}

export function parseAuthResult(value: unknown): AuthResult {
  const data = objectValue(value, "auth response");
  return {
    user: parseUser(data.user),
    tokens: parseTokenPair(data),
  };
}

function parseMessage(value: unknown): ChatMessage {
  const data = objectValue(value, "message");
  const role = stringValue(data.role, "message.role");
  const status = stringValue(data.status, "message.status");

  if (role !== "user" && role !== "assistant") {
    throw new Error(`未知消息角色：${role}`);
  }
  if (!["generating", "completed", "failed", "cancelled"].includes(status)) {
    throw new Error(`未知消息状态：${status}`);
  }
  if (typeof data.content !== "string") {
    throw new Error("message.content 必须是字符串");
  }

  return {
    id: uuidValue(data.id, "message.id"),
    clientMessageId:
      data.client_message_id === null
        ? null
        : uuidValue(data.client_message_id, "message.client_message_id"),
    role,
    status: status as MessageStatus,
    content: data.content,
    proactiveReason:
      data.proactive_reason === undefined || data.proactive_reason === null
        ? null
        : stringValue(data.proactive_reason, "message.proactive_reason"),
    sources: parseSources(data.sources, "message.sources"),
    attachments: Array.isArray(data.attachments)
      ? data.attachments.map((attachment, index) =>
          parseAttachment(attachment, `message.attachments[${index}]`),
        )
      : [],
    createdAt: dateValue(data.created_at, "message.created_at"),
    completedAt:
      data.completed_at === null
        ? null
        : dateValue(data.completed_at, "message.completed_at"),
  };
}

export function parseMessageHistory(value: unknown): MessageHistory {
  const data = objectValue(value, "message history");
  if (!Array.isArray(data.messages)) {
    throw new Error("message history.messages 必须是数组");
  }
  return {
    ...(data.target_conversation_id == null ? {} : { targetConversationId: uuidValue(data.target_conversation_id, "target_conversation_id") }),
    ...(data.diary_conversation_id == null ? {} : { diaryConversationId: uuidValue(data.diary_conversation_id, "diary_conversation_id") }),
    messages: data.messages.map(parseMessage),
    nextBefore:
      data.next_before === null
        ? null
        : uuidValue(data.next_before, "message history.next_before"),
  };
}

export type DiaryInvitation = { messageId: string; conversationId: string; sentAt: string };

export function parseDiaryInvitation(value: unknown): DiaryInvitation | null {
  if (value === null) return null;
  const obj = objectValue(value, "diary invitation");
  return {
    messageId: uuidValue(obj.message_id, "message_id"),
    conversationId: uuidValue(obj.conversation_id, "conversation_id"),
    sentAt: zonedDateTimeValue(obj.sent_at, "sent_at"),
  };
}

export type Conversation = {
  id: string;
  title: string;
  createdAt: string;
  lastMessageAt: string | null;
  /** 这段对话里已有几条消息。旧后端不给这个字段，按 0 算。 */
  messageCount: number;
};

export function parseConversation(value: unknown): Conversation {
  const data = objectValue(value, "conversation");
  return {
    id: uuidValue(data.id, "conversation.id"),
    title: stringValue(data.title, "conversation.title"),
    createdAt: zonedDateTimeValue(data.created_at, "conversation.created_at"),
    lastMessageAt:
      data.last_message_at === null
        ? null
        : zonedDateTimeValue(data.last_message_at, "conversation.last_message_at"),
    messageCount:
      typeof data.message_count === "number" && data.message_count > 0
        ? data.message_count
        : 0,
  };
}

export function parseConversations(value: unknown): Conversation[] {
  const data = objectValue(value, "conversations");
  if (!Array.isArray(data.conversations)) {
    throw new Error("conversations.conversations 必须是数组");
  }
  return data.conversations.map(parseConversation);
}

export function parseProactiveCareNotificationData(
  value: unknown,
): ProactiveCareNotificationData {
  const data = objectValue(value, "notification");
  const kind = stringValue(data.kind, "notification.kind");
  if (
    !["routine_check_in", "plan_follow_up", "health_event", "behavior_signal", "dual_risk_follow_up", "diary_follow_up"].includes(
      kind,
    )
  ) {
    throw new Error("notification.kind 无效");
  }
  return {
    kind: kind as ProactiveCareNotificationData["kind"],
    messageId: uuidValue(data.message_id, "notification.message_id"),
    deliveryId: uuidValue(data.delivery_id, "notification.delivery_id"),
  };
}

export function parseProactiveCareSettings(
  value: unknown,
): ProactiveCareSettings {
  const data = objectValue(value, "care settings");
  const cadence = stringValue(
    data.routine_cadence,
    "care settings.routine_cadence",
  );
  if (!["disabled", "daily", "every_3_days", "weekly"].includes(cadence)) {
    throw new Error("care settings.routine_cadence 无效");
  }
  return {
    routineCadence: cadence as RoutineCareCadence,
    psychologicalSignalsEnabled: data.psychological_signals_enabled === undefined
      ? undefined : booleanValue(data.psychological_signals_enabled, "care settings.psychological_signals_enabled"),
    psychologicalContactsPaused: data.psychological_contacts_paused === undefined
      ? undefined : booleanValue(data.psychological_contacts_paused, "care settings.psychological_contacts_paused"),
    upcomingPlans: Array.isArray(data.upcoming_plans) ? data.upcoming_plans.map((value: unknown) => {
      const plan = objectValue(value, "care plan");
      return {
        id: stringValue(plan.id, "care plan.id"),
        summary: stringValue(plan.summary, "care plan.summary"),
        followUpAt: zonedDateTimeValue(plan.follow_up_at, "care plan.follow_up_at"),
        revision: integerValue(plan.revision, "care plan.revision"),
      };
    }) : undefined,
    planFollowUpEnabled: booleanValue(
      data.plan_follow_up_enabled,
      "care settings.plan_follow_up_enabled",
    ),
    healthEventsEnabled: booleanValue(
      data.health_events_enabled,
      "care settings.health_events_enabled",
    ),
    timezone: ianaTimeZoneValue(data.timezone, "care settings.timezone"),
    quietHoursStart: quietTimeValue(
      data.quiet_hours_start,
      "care settings.quiet_hours_start",
    ),
    quietHoursEnd: quietTimeValue(
      data.quiet_hours_end,
      "care settings.quiet_hours_end",
    ),
    healthNotificationPreviewEnabled: booleanValue(
      data.health_notification_preview_enabled,
      "care settings.health_notification_preview_enabled",
    ),
    // 老后端没有这几个字段：按「没算过、没暂停」处理，不报错。
    weeklyContactCount:
      data.weekly_contact_count === undefined
        ? 0
        : integerValue(
            data.weekly_contact_count,
            "care settings.weekly_contact_count",
          ),
    weeklyContactLimit:
      data.weekly_contact_limit === null ||
      data.weekly_contact_limit === undefined
        ? null
        : integerValue(
            data.weekly_contact_limit,
            "care settings.weekly_contact_limit",
          ),
    // 老后端没有这两个字段：按「跟着评估走、不固定整点」处理。
    weeklyContactLimitSource:
      data.weekly_contact_limit_source === "patient" ? "patient" : "assessment",
    checkInHour:
      data.check_in_hour === null || data.check_in_hour === undefined
        ? null
        : integerValue(data.check_in_hour, "care settings.check_in_hour"),
    autoPaused: data.auto_paused === true,
    autoDowngradedAt:
      typeof data.auto_downgraded_at === "string"
        ? data.auto_downgraded_at
        : null,
  };
}

function parsePersonalProfile(value: unknown): PersonalProfile {
  const data = objectValue(value, "health profile.personal_profile");
  const ageYears =
    data.age_years === null
      ? null
      : integerValue(
          data.age_years,
          "health profile.personal_profile.age_years",
        );
  if (ageYears !== null && ageYears > 150) {
    throw new Error("health profile.personal_profile.age_years 必须不大于 150");
  }

  return {
    sex: nullableStringValue(data.sex, "health profile.personal_profile.sex"),
    ageYears,
    ageAsOfDate: nullableDateOnlyValue(
      data.age_as_of_date,
      "health profile.personal_profile.age_as_of_date",
    ),
    heightCm:
      data.height_cm === null
        ? null
        : decimalNumberValue(
            data.height_cm,
            "health profile.personal_profile.height_cm",
            0,
            false,
          ),
    weightKg:
      data.weight_kg === null
        ? null
        : decimalNumberValue(
            data.weight_kg,
            "health profile.personal_profile.weight_kg",
            0,
            false,
          ),
    residentArea: nullableStringValue(
      data.resident_area,
      "health profile.personal_profile.resident_area",
    ),
    scheduleType: nullableStringValue(
      data.schedule_type,
      "health profile.personal_profile.schedule_type",
    ),
    occupation: nullableStringValue(
      data.occupation,
      "health profile.personal_profile.occupation",
    ),
    revision: integerValue(
      data.revision,
      "health profile.personal_profile.revision",
    ),
    updatedAt: zonedDateTimeValue(
      data.updated_at,
      "health profile.personal_profile.updated_at",
    ),
  };
}

function parseHealthFact(value: unknown, index: number): HealthFact {
  const name = `health profile.health_facts[${index}]`;
  const data = objectValue(value, name);
  const factType = stringValue(data.fact_type, `${name}.fact_type`);
  if (
    ![
      "medical_history",
      "allergy",
      "severe_hypoglycemia_history",
      "treatment",
    ].includes(factType)
  ) {
    throw new Error(`${name}.fact_type 无效`);
  }
  const assertion = stringValue(data.assertion, `${name}.assertion`);
  if (assertion !== "present" && assertion !== "absent") {
    throw new Error(`${name}.assertion 无效`);
  }
  const temporalStatus = stringValue(
    data.temporal_status,
    `${name}.temporal_status`,
  );
  if (!["current", "past", "unknown"].includes(temporalStatus)) {
    throw new Error(`${name}.temporal_status 无效`);
  }
  const effectiveStart = nullableDateOnlyValue(
    data.effective_start,
    `${name}.effective_start`,
  );
  const effectiveEnd = nullableDateOnlyValue(
    data.effective_end,
    `${name}.effective_end`,
  );
  if (
    effectiveStart !== null &&
    effectiveEnd !== null &&
    effectiveEnd < effectiveStart
  ) {
    throw new Error(`${name} 的结束日期不能早于开始日期`);
  }

  return {
    id: uuidValue(data.id, `${name}.id`),
    factType: factType as HealthFactType,
    statement: stringValue(data.statement, `${name}.statement`),
    assertion,
    temporalStatus: temporalStatus as HealthFact["temporalStatus"],
    effectiveStart,
    effectiveEnd,
    revision: integerValue(data.revision, `${name}.revision`),
    createdAt: zonedDateTimeValue(data.created_at, `${name}.created_at`),
    updatedAt: zonedDateTimeValue(data.updated_at, `${name}.updated_at`),
  };
}

function parseWearableLatest(value: unknown, index: number): WearableLatest {
  const name = `health profile.wearable_latest[${index}]`;
  const payload = objectValue(value, name);
  const recordType = stringValue(payload.record_type, `${name}.record_type`);
  const observedAt = zonedDateTimeValue(
    payload.observed_at,
    `${name}.observed_at`,
  );
  const sourcePackage = stringValue(
    payload.source_package,
    `${name}.source_package`,
  );
  const data = objectValue(payload.data, `${name}.data`);

  switch (recordType) {
    case "steps":
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: { count: integerValue(data.count, `${name}.data.count`) },
      };
    case "exercise":
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: {
          exerciseType: integerValue(
            data.exercise_type,
            `${name}.data.exercise_type`,
          ),
          title: nullableStringValue(data.title, `${name}.data.title`),
        },
      };
    case "distance":
    case "elevation_gained":
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: {
          meters: decimalNumberValue(
            data.meters,
            `${name}.data.meters`,
            0,
            true,
          ),
        },
      };
    case "weight":
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: {
          kilograms: decimalNumberValue(
            data.kilograms,
            `${name}.data.kilograms`,
            0,
            false,
          ),
        },
      };
    case "respiratory_rate":
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: {
          breathsPerMinute: decimalNumberValue(
            data.breaths_per_minute,
            `${name}.data.breaths_per_minute`,
            0,
            false,
          ),
        },
      };
    case "resting_heart_rate":
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: {
          beatsPerMinute: positiveIntegerValue(
            data.beats_per_minute,
            `${name}.data.beats_per_minute`,
          ),
        },
      };
    case "heart_rate": {
      if (!Array.isArray(data.samples) || data.samples.length === 0) {
        throw new Error(`${name}.data.samples 必须是非空数组`);
      }
      let previousTime = Number.NEGATIVE_INFINITY;
      const samples = data.samples.map((value, sampleIndex) => {
        const sampleName = `${name}.data.samples[${sampleIndex}]`;
        const sample = objectValue(value, sampleName);
        const time = zonedDateTimeValue(sample.time, `${sampleName}.time`);
        const timestamp = Date.parse(time);
        if (timestamp <= previousTime) {
          throw new Error(`${name}.data.samples 必须按时间升序且时间不能重复`);
        }
        if (timestamp > Date.parse(observedAt)) {
          throw new Error(`${sampleName}.time 不能晚于 observed_at`);
        }
        previousTime = timestamp;
        return {
          time,
          beatsPerMinute: positiveIntegerValue(
            sample.beats_per_minute,
            `${sampleName}.beats_per_minute`,
          ),
        };
      });
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: { samples },
      };
    }
    case "sleep": {
      if (!Array.isArray(data.stages)) {
        throw new Error(`${name}.data.stages 必须是数组`);
      }
      let previousEnd = Number.NEGATIVE_INFINITY;
      const stages = data.stages.map((value, stageIndex) => {
        const stageName = `${name}.data.stages[${stageIndex}]`;
        const stageData = objectValue(value, stageName);
        const startTime = zonedDateTimeValue(
          stageData.start_time,
          `${stageName}.start_time`,
        );
        const endTime = zonedDateTimeValue(
          stageData.end_time,
          `${stageName}.end_time`,
        );
        const start = Date.parse(startTime);
        const end = Date.parse(endTime);
        if (end <= start) {
          throw new Error(`${stageName}.end_time 必须晚于 start_time`);
        }
        if (start < previousEnd) {
          throw new Error(`${name}.data.stages 必须按时间排列且不能重叠`);
        }
        if (end > Date.parse(observedAt)) {
          throw new Error(`${stageName}.end_time 不能晚于 observed_at`);
        }
        previousEnd = end;
        const stage = stringValue(stageData.stage, `${stageName}.stage`);
        if (
          ![
            "unknown",
            "awake",
            "sleeping",
            "out_of_bed",
            "awake_in_bed",
            "light",
            "deep",
            "rem",
          ].includes(stage)
        ) {
          throw new Error(`${stageName}.stage 无效`);
        }
        return {
          startTime,
          endTime,
          stage: stage as SleepStage["stage"],
        };
      });
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: { stages },
      };
    }
    case "oxygen_saturation": {
      const percentage = decimalNumberValue(
        data.percentage,
        `${name}.data.percentage`,
        0,
        true,
      );
      if (percentage > 100) {
        throw new Error(`${name}.data.percentage 必须不大于 100`);
      }
      return {
        recordType,
        observedAt,
        sourcePackage,
        data: { percentage },
      };
    }
    default:
      throw new Error(`${name}.record_type 无效`);
  }
}

export function parseHealthProfile(value: unknown): HealthProfile {
  const data = objectValue(value, "health profile");
  if (!Array.isArray(data.health_facts)) {
    throw new Error("health profile.health_facts 必须是数组");
  }
  if (!Array.isArray(data.wearable_latest)) {
    throw new Error("health profile.wearable_latest 必须是数组");
  }
  if (!Array.isArray(data.heart_rate_trend)) {
    throw new Error("health profile.heart_rate_trend 必须是数组");
  }

  const healthFacts = data.health_facts.map(parseHealthFact);
  const factIds = new Set<string>();
  for (const fact of healthFacts) {
    if (factIds.has(fact.id)) {
      throw new Error(`health profile.health_facts 包含重复的 ${fact.id}`);
    }
    factIds.add(fact.id);
  }

  const wearableLatest = data.wearable_latest.map(parseWearableLatest);
  const recordTypes = new Set<string>();
  for (const observation of wearableLatest) {
    if (recordTypes.has(observation.recordType)) {
      throw new Error(
        `health profile.wearable_latest 包含重复的 ${observation.recordType}`,
      );
    }
    recordTypes.add(observation.recordType);
  }

  const heartRateTrend = data.heart_rate_trend.map((value, index) => {
    const point = objectValue(
      value,
      `health profile.heart_rate_trend[${index}]`,
    );
    return {
      observedAt: zonedDateTimeValue(
        point.observed_at,
        `health profile.heart_rate_trend[${index}].observed_at`,
      ),
      beatsPerMinute: positiveIntegerValue(
        point.beats_per_minute,
        `health profile.heart_rate_trend[${index}].beats_per_minute`,
      ),
    };
  });

  return {
    personalProfile: parsePersonalProfile(data.personal_profile),
    healthFacts,
    wearableLatest,
    heartRateTrend,
  };
}

function parseHealthProfileCard(
  value: unknown,
  index: number,
): HealthProfileCard {
  const name = `health profile cards[${index}]`;
  const data = objectValue(value, name);
  const kind = stringValue(data.kind, `${name}.kind`);
  if (kind !== "confirmation" && kind !== "clarification") {
    throw new Error(`${name}.kind 无效`);
  }
  const targetType = stringValue(data.target_type, `${name}.target_type`);
  if (targetType !== "personal_profile" && targetType !== "health_fact") {
    throw new Error(`${name}.target_type 无效`);
  }
  const operation = stringValue(data.operation, `${name}.operation`);
  if (!["set", "clear", "add", "update", "retract"].includes(operation)) {
    throw new Error(`${name}.operation 无效`);
  }

  const proposedValue =
    data.proposed_value === null
      ? null
      : objectValue(data.proposed_value, `${name}.proposed_value`);

  if (!Array.isArray(data.options)) {
    throw new Error(`${name}.options 必须是数组`);
  }
  const optionIds = new Set<string>();
  const options = data.options.map((value, optionIndex) => {
    const optionName = `${name}.options[${optionIndex}]`;
    const option = objectValue(value, optionName);
    const id = stringValue(option.id, `${optionName}.id`);
    if (optionIds.has(id)) throw new Error(`${name}.options 包含重复的 ${id}`);
    optionIds.add(id);
    return {
      id,
      label: stringValue(option.label, `${optionName}.label`),
    };
  });

  return {
    id: uuidValue(data.id, `${name}.id`),
    kind,
    targetType,
    fieldName: stringValue(data.field_name, `${name}.field_name`),
    operation: operation as HealthProfileCard["operation"],
    question: stringValue(data.question, `${name}.question`),
    proposedValue,
    options,
    allowCustomInput: booleanValue(
      data.allow_custom_input,
      `${name}.allow_custom_input`,
    ),
    customInputPlaceholder: nullableStringValue(
      data.custom_input_placeholder,
      `${name}.custom_input_placeholder`,
    ),
    createdAt: dateValue(data.created_at, `${name}.created_at`),
  };
}

export function parseWearableImportResponse(
  value: unknown,
): WearableImportResponse {
  const data = objectValue(value, "wearable import");
  const status = stringValue(data.status, "wearable import.status");
  if (status !== "completed") {
    throw new Error(`未知手环导入状态：${status}`);
  }
  return {
    importId: uuidValue(data.import_id, "wearable import.import_id"),
    status,
    recordsCreated: integerValue(
      data.records_created,
      "wearable import.records_created",
    ),
    recordsUpdated: integerValue(
      data.records_updated,
      "wearable import.records_updated",
    ),
    recordsUnchanged: integerValue(
      data.records_unchanged,
      "wearable import.records_unchanged",
    ),
    recordsDeleted: integerValue(
      data.records_deleted,
      "wearable import.records_deleted",
    ),
  };
}

export function parseHealthConnectRecordIdsPage(
  value: unknown,
): HealthConnectRecordIdsPage {
  const data = objectValue(value, "Health Connect record IDs");
  if (!Array.isArray(data.ids))
    throw new Error("Health Connect record IDs.ids 必须是数组");
  return {
    ids: data.ids.map((id, index) =>
      stringValue(id, `Health Connect record IDs.ids[${index}]`),
    ),
    nextAfter: nullableStringValue(
      data.next_after,
      "Health Connect record IDs.next_after",
    ),
  };
}

function nonNegativeNumberValue(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${name} 必须是非负数字`);
  }
  return value;
}

function nullableDashboardNumber(value: unknown, name: string): number | null {
  return value === null ? null : nonNegativeNumberValue(value, name);
}

export function parseWearableDashboard(value: unknown): WearableDashboard {
  const data = objectValue(value, "wearable dashboard");
  if (!Array.isArray(data.sources))
    throw new Error("wearable dashboard.sources 必须是数组");
  const sources = data.sources.map((item, index): WearableDashboardSource => {
    const name = `wearable dashboard.sources[${index}]`;
    const source = objectValue(item, name);
    const sourcePackage = stringValue(
      source.source_package,
      `${name}.source_package`,
    );
    if (
      ![
        "com.huami.watch.hmwatchmanager",
        "nodomain.freeyourgadget.gadgetbridge",
      ].includes(sourcePackage)
    ) {
      throw new Error(`${name}.source_package 无效`);
    }
    const device =
      source.device === null
        ? null
        : objectValue(source.device, `${name}.device`);
    if (
      !Array.isArray(source.daily) ||
      !Array.isArray(source.heart_rate_trend) ||
      !Array.isArray(source.sleep_sessions)
    ) {
      throw new Error(`${name} 的图表数据必须是数组`);
    }
    const totals = objectValue(source.totals, `${name}.totals`);
    return {
      sourcePackage,
      device:
        device === null
          ? null
          : {
              manufacturer: nullableStringValue(
                device.manufacturer,
                `${name}.device.manufacturer`,
              ),
              model: nullableStringValue(device.model, `${name}.device.model`),
            },
      latestObservedAt: zonedDateTimeValue(
        source.latest_observed_at,
        `${name}.latest_observed_at`,
      ),
      daily: source.daily.map((entry, dayIndex) => {
        const dayName = `${name}.daily[${dayIndex}]`;
        const day = objectValue(entry, dayName);
        return {
          day: dateOnlyValue(day.day, `${dayName}.day`),
          steps: integerValue(day.steps, `${dayName}.steps`),
          distanceMeters: nonNegativeNumberValue(
            day.distance_meters,
            `${dayName}.distance_meters`,
          ),
        };
      }),
      heartRateTrend: source.heart_rate_trend.map((entry, pointIndex) => {
        const pointName = `${name}.heart_rate_trend[${pointIndex}]`;
        const point = objectValue(entry, pointName);
        return {
          observedAt: zonedDateTimeValue(
            point.observed_at,
            `${pointName}.observed_at`,
          ),
          beatsPerMinute: positiveIntegerValue(
            point.beats_per_minute,
            `${pointName}.beats_per_minute`,
          ),
        };
      }),
      sleepSessions: source.sleep_sessions.map((entry, sessionIndex) => {
        const sessionName = `${name}.sleep_sessions[${sessionIndex}]`;
        const session = objectValue(entry, sessionName);
        if (!Array.isArray(session.stages))
          throw new Error(`${sessionName}.stages 必须是数组`);
        return {
          startTime: zonedDateTimeValue(
            session.start_time,
            `${sessionName}.start_time`,
          ),
          endTime: zonedDateTimeValue(
            session.end_time,
            `${sessionName}.end_time`,
          ),
          stages: session.stages.map((entryStage, stageIndex) => {
            const stageName = `${sessionName}.stages[${stageIndex}]`;
            const stage = objectValue(entryStage, stageName);
            const stageValue = stringValue(stage.stage, `${stageName}.stage`);
            if (
              ![
                "unknown",
                "awake",
                "sleeping",
                "out_of_bed",
                "awake_in_bed",
                "light",
                "deep",
                "rem",
              ].includes(stageValue)
            ) {
              throw new Error(`${stageName}.stage 无效`);
            }
            return {
              startTime: zonedDateTimeValue(
                stage.start_time,
                `${stageName}.start_time`,
              ),
              endTime: zonedDateTimeValue(
                stage.end_time,
                `${stageName}.end_time`,
              ),
              stage: stageValue as SleepStage["stage"],
            };
          }),
        };
      }),
      totals: {
        heartRateSamples: integerValue(
          totals.heart_rate_samples,
          `${name}.totals.heart_rate_samples`,
        ),
        heartRateMinimum: nullableDashboardNumber(
          totals.heart_rate_minimum,
          `${name}.totals.heart_rate_minimum`,
        ),
        heartRateMaximum: nullableDashboardNumber(
          totals.heart_rate_maximum,
          `${name}.totals.heart_rate_maximum`,
        ),
        heartRateAverage: nullableDashboardNumber(
          totals.heart_rate_average,
          `${name}.totals.heart_rate_average`,
        ),
        steps: integerValue(totals.steps, `${name}.totals.steps`),
        distanceMeters: nonNegativeNumberValue(
          totals.distance_meters,
          `${name}.totals.distance_meters`,
        ),
        oxygenSaturationSamples: integerValue(
          totals.oxygen_saturation_samples,
          `${name}.totals.oxygen_saturation_samples`,
        ),
        oxygenSaturationMinimum: nullableDashboardNumber(
          totals.oxygen_saturation_minimum,
          `${name}.totals.oxygen_saturation_minimum`,
        ),
        oxygenSaturationAverage: nullableDashboardNumber(
          totals.oxygen_saturation_average,
          `${name}.totals.oxygen_saturation_average`,
        ),
        restingHeartRateSamples: integerValue(
          totals.resting_heart_rate_samples,
          `${name}.totals.resting_heart_rate_samples`,
        ),
        restingHeartRateMinimum: nullableDashboardNumber(
          totals.resting_heart_rate_minimum,
          `${name}.totals.resting_heart_rate_minimum`,
        ),
        sleepSessions: integerValue(
          totals.sleep_sessions,
          `${name}.totals.sleep_sessions`,
        ),
        sleepMinutes: integerValue(
          totals.sleep_minutes,
          `${name}.totals.sleep_minutes`,
        ),
      },
    };
  });
  if (
    new Set(sources.map((source) => source.sourcePackage)).size !==
    sources.length
  ) {
    throw new Error("wearable dashboard.sources 包含重复来源");
  }
  return {
    periodStart: zonedDateTimeValue(
      data.period_start,
      "wearable dashboard.period_start",
    ),
    periodEnd: zonedDateTimeValue(
      data.period_end,
      "wearable dashboard.period_end",
    ),
    sources,
  };
}

export function parseHealthProfileCards(value: unknown): HealthProfileCards {
  const data = objectValue(value, "health profile cards");
  if (!Array.isArray(data.cards)) {
    throw new Error("health profile cards.cards 必须是数组");
  }
  return {
    cards: data.cards.map(parseHealthProfileCard),
  };
}

export function parseHealthProfileCardDecision(
  value: unknown,
): HealthProfileCardDecision {
  const data = objectValue(value, "health profile card decision");
  const status = stringValue(
    data.status,
    "health profile card decision.status",
  );
  if (!["applied", "rejected", "conflicted"].includes(status)) {
    throw new Error(`未知健康档案卡片状态：${status}`);
  }
  return {
    cardId: uuidValue(data.card_id, "health profile card decision.card_id"),
    status: status as HealthProfileCardDecision["status"],
  };
}

export function parseHealthProfileChangeResult(
  value: unknown,
): HealthProfileChangeResult {
  const data = objectValue(value, "health profile change");
  const status = stringValue(data.status, "health profile change.status");
  if (status !== "applied") {
    throw new Error(`未知健康档案修改状态：${status}`);
  }
  const targetType = stringValue(
    data.target_type,
    "health profile change.target_type",
  );
  if (targetType !== "personal_profile" && targetType !== "health_fact") {
    throw new Error("health profile change.target_type 无效");
  }
  const operation = stringValue(
    data.operation,
    "health profile change.operation",
  );
  if (!["set", "clear", "add", "update", "retract"].includes(operation)) {
    throw new Error("health profile change.operation 无效");
  }
  return {
    changeId: uuidValue(data.change_id, "health profile change.change_id"),
    status,
    targetType,
    fieldName: stringValue(data.field_name, "health profile change.field_name"),
    operation: operation as HealthProfileChangeResult["operation"],
    targetId:
      data.target_id === null
        ? null
        : uuidValue(data.target_id, "health profile change.target_id"),
    resultRevision: integerValue(
      data.result_revision,
      "health profile change.result_revision",
    ),
  };
}

export type PsychosocialQuadrant =
  | 'high_fear_normal_awareness'
  | 'high_fear_impaired_awareness'
  | 'low_fear_normal_awareness'
  | 'low_fear_impaired_awareness'
  | 'unknown_awareness';

export type PsychosocialAwareness = 'normal' | 'impaired' | 'unknown';

/**
 * 患者端能看到的量表结果：只有「每周联系几次」。
 *
 * 分数、意识水平和象限只走医护端（`/patients/{id}/psychosocial-assessment`）：
 * 回避分量表是自编六题，把百分比摊给患者看等于每天替他下一个诊断。
 */
export type PsychosocialProfile = {
  assessedAt: string;
  instrument: string;
  weeklyContactLimit: number;
};

export type PsychosocialAssessmentInput = {
  fearBehaviorPercent: number;
  fearWorryPercent: number;
  goldScore: number | null;
  instrument: string;
  assessedAt: string;
  // 逐题选择：百分比也照传（兼容还没升级的后端），但真正算分的是服务端。
  answers: { id: string; value: number }[];
  // 世界卫生组织那五道（WHO-5）是选填的附加块，搭在同一次评估里交上去：
  // 服务端单独给它一张分数，不与恐惧分量表混在一起。没答就整个不传。
  who5Answers?: { id: string; value: number }[];
};

export type InstrumentOption = { value: number; label: string };

export type InstrumentQuestion = {
  id: string;
  kind: 'behavior' | 'worry';
  text: string;
};

/**
 * 沟通方式自评的题库，由服务端给。
 *
 * 以前题目写死在这个 App 里，换量表（HFS-II 授权到位那天）就得重打包、每个患者
 * 重新装一次。现在只改后端，装过的包不用动。
 */
export type PsychosocialInstrument = {
  id: string;
  title: string;
  instructions: string;
  disclaimer: string;
  options: InstrumentOption[];
  questions: InstrumentQuestion[];
  goldLabel: string;
  goldHint: string;
  goldOptions: InstrumentOption[];
};

function parseInstrumentOptions(
  value: unknown,
  name: string,
): InstrumentOption[] {
  if (!Array.isArray(value)) throw new Error(`${name} 必须是数组`);
  return value.map((item, index) => {
    const label = `${name}[${index}]`;
    const data = objectValue(item, label);
    return {
      value: integerValue(data.value, `${label}.value`),
      label: textValue(data.label, `${label}.label`),
    };
  });
}

export function parsePsychosocialInstrument(
  value: unknown,
): PsychosocialInstrument {
  const data = objectValue(value, 'psychosocial instrument');
  const options = parseInstrumentOptions(
    data.options,
    'psychosocial instrument.options',
  );
  if (options.length < 2) throw new Error('psychosocial instrument.options 太少');
  if (!Array.isArray(data.questions)) {
    throw new Error('psychosocial instrument.questions 必须是数组');
  }
  const questions = data.questions.map((item, index) => {
    const label = `psychosocial instrument.questions[${index}]`;
    const question = objectValue(item, label);
    const kind = stringValue(question.kind, `${label}.kind`);
    if (kind !== 'behavior' && kind !== 'worry') {
      throw new Error(`${label}.kind 无效`);
    }
    const parsedKind: InstrumentQuestion['kind'] = kind;
    return {
      id: stringValue(question.id, `${label}.id`),
      kind: parsedKind,
      text: textValue(question.text, `${label}.text`),
    };
  });
  if (questions.length === 0) {
    throw new Error('psychosocial instrument.questions 是空的');
  }
  const seen = new Set<string>();
  for (const question of questions) {
    if (seen.has(question.id)) {
      throw new Error(`psychosocial instrument.questions 里 id 重复：${question.id}`);
    }
    seen.add(question.id);
  }
  return {
    id: stringValue(data.id, 'psychosocial instrument.id'),
    title: textValue(data.title, 'psychosocial instrument.title'),
    instructions: textValue(data.instructions, 'psychosocial instrument.instructions'),
    disclaimer: textValue(data.disclaimer, 'psychosocial instrument.disclaimer'),
    options,
    questions,
    goldLabel: textValue(data.gold_label, 'psychosocial instrument.gold_label'),
    goldHint: textValue(data.gold_hint, 'psychosocial instrument.gold_hint'),
    goldOptions: parseInstrumentOptions(
      data.gold_options,
      'psychosocial instrument.gold_options',
    ),
  };
}

export function parsePsychosocialProfile(value: unknown): PsychosocialProfile | null {
  if (value === null) return null;
  const data = objectValue(value, 'psychosocial profile');
  // 服务端不再给患者分数；这里也就不再解析 fear_percent / quadrant 之类的字段，
  // 否则旧包遇到新后端会直接抛错。
  return {
    assessedAt: zonedDateTimeValue(data.assessed_at, 'psychosocial profile.assessed_at'),
    instrument: stringValue(data.instrument, 'psychosocial profile.instrument'),
    weeklyContactLimit: integerValue(
      data.weekly_contact_limit,
      'psychosocial profile.weekly_contact_limit',
    ),
  };
}

export type FearDiscrepancy =
  | 'aligned'
  | 'implicit_higher'
  | 'explicit_higher'
  | 'unknown';

export const FEAR_DISCREPANCIES: readonly FearDiscrepancy[] = [
  'aligned',
  'implicit_higher',
  'explicit_higher',
  'unknown',
];

/** 信念图里的一个节点在窗口内的观测统计。 */
export type HypoglycemiaBeliefNode = {
  beliefCode: string;
  label: string;
  mentions: number;
  reframes: number;
  denials: number;
  latestQuote: string;
  latestDetectedAt: string;
  resolved: boolean;
};

/**
 * 显性分数（量表）与内隐行为代理（聊天里记录的次数）的对照结果。
 *
 * `discrepancy` 只表达「两路证据一致不一致」，不是诊断。
 */
export type FearSummary = {
  windowStart: string;
  windowEnd: string;
  behaviorCounts: Record<string, number>;
  behaviorTotal: number;
  monitoringWeekly: number;
  avoidanceWeekly: number;
  beliefs: HypoglycemiaBeliefNode[];
  assessment: PsychosocialProfile | null;
  discrepancy: FearDiscrepancy;
  discrepancyNote: string;
};

function nonNegativeNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`${name} 必须是非负数`);
  }
  return value;
}

/** 允许空字符串的文本字段：说明性文案在「没有可比的两路证据」时会是空的。 */
function textValue(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new Error(`${name} 必须是字符串`);
  return value;
}

function beliefNodes(value: unknown, name: string): HypoglycemiaBeliefNode[] {
  if (!Array.isArray(value)) throw new Error(`${name} 必须是数组`);
  return value.map((item, index) => {
    const label = `${name}[${index}]`;
    const data = objectValue(item, label);
    return {
      beliefCode: stringValue(data.belief_code, `${label}.belief_code`),
      label: stringValue(data.label, `${label}.label`),
      mentions: integerValue(data.mentions, `${label}.mentions`),
      reframes: integerValue(data.reframes, `${label}.reframes`),
      denials: integerValue(data.denials, `${label}.denials`),
      latestQuote: stringValue(data.latest_quote, `${label}.latest_quote`),
      latestDetectedAt: zonedDateTimeValue(
        data.latest_detected_at,
        `${label}.latest_detected_at`,
      ),
      resolved: booleanValue(data.resolved, `${label}.resolved`),
    };
  });
}

export function parseFearSummary(value: unknown): FearSummary {
  const data = objectValue(value, 'fear summary');
  const rawCounts = objectValue(
    data.behavior_counts,
    'fear summary.behavior_counts',
  );
  const behaviorCounts: Record<string, number> = {};
  for (const [kind, count] of Object.entries(rawCounts)) {
    behaviorCounts[kind] = integerValue(
      count,
      `fear summary.behavior_counts.${kind}`,
    );
  }
  const discrepancy = stringValue(data.discrepancy, 'fear summary.discrepancy');
  if (!FEAR_DISCREPANCIES.includes(discrepancy as FearDiscrepancy)) {
    throw new Error('fear summary.discrepancy 无效');
  }
  return {
    windowStart: zonedDateTimeValue(
      data.window_start,
      'fear summary.window_start',
    ),
    windowEnd: zonedDateTimeValue(data.window_end, 'fear summary.window_end'),
    behaviorCounts,
    behaviorTotal: integerValue(
      data.behavior_total,
      'fear summary.behavior_total',
    ),
    monitoringWeekly: nonNegativeNumber(
      data.monitoring_weekly,
      'fear summary.monitoring_weekly',
    ),
    avoidanceWeekly: nonNegativeNumber(
      data.avoidance_weekly,
      'fear summary.avoidance_weekly',
    ),
    beliefs: beliefNodes(data.beliefs, 'fear summary.beliefs'),
    assessment:
      data.assessment === undefined || data.assessment === null
        ? null
        : parsePsychosocialProfile(data.assessment),
    discrepancy: discrepancy as FearDiscrepancy,
    discrepancyNote: textValue(
      data.discrepancy_note,
      'fear summary.discrepancy_note',
    ),
  };
}
export type BeliefOccurrence = 'mentioned' | 'reframed' | 'denied';

const BELIEF_OCCURRENCES: BeliefOccurrence[] = ['mentioned', 'reframed', 'denied'];

/**
 * 一条行为记录。带 id 才能在 App 里删掉具体那一条——汇总卡片只给次数，
 * 患者看着「夜间查血糖 6 次」却没法说「那次不算」，等于没给撤回权。
 */
export type FearBehaviorLog = {
  id: string;
  kind: string;
  label: string;
  count: number;
  note: string | null;
  occurredAt: string;
};

/** 一条信念观测，quote 是患者原话。 */
export type BeliefEventRecord = {
  id: string;
  beliefCode: string;
  label: string;
  quote: string;
  occurrence: BeliefOccurrence;
  detectedAt: string;
};

export function parseFearBehaviorLogs(value: unknown): FearBehaviorLog[] {
  if (!Array.isArray(value)) throw new Error('behavior logs 必须是数组');
  return value.map((item, index) => {
    const label = `behavior logs[${index}]`;
    const data = objectValue(item, label);
    return {
      id: uuidValue(data.id, `${label}.id`),
      kind: stringValue(data.kind, `${label}.kind`),
      label: stringValue(data.label, `${label}.label`),
      count: integerValue(data.count, `${label}.count`),
      note:
        data.note === null || data.note === undefined
          ? null
          : textValue(data.note, `${label}.note`),
      occurredAt: zonedDateTimeValue(data.occurred_at, `${label}.occurred_at`),
    };
  });
}

export function parseBeliefEvents(value: unknown): BeliefEventRecord[] {
  if (!Array.isArray(value)) throw new Error('belief events 必须是数组');
  return value.map((item, index) => {
    const label = `belief events[${index}]`;
    const data = objectValue(item, label);
    const occurrence = stringValue(
      data.occurrence,
      `${label}.occurrence`,
    ) as BeliefOccurrence;
    if (!BELIEF_OCCURRENCES.includes(occurrence)) {
      throw new Error(`${label}.occurrence 无效`);
    }
    return {
      id: uuidValue(data.id, `${label}.id`),
      beliefCode: stringValue(data.belief_code, `${label}.belief_code`),
      label: stringValue(data.label, `${label}.label`),
      quote: stringValue(data.quote, `${label}.quote`),
      occurrence,
      detectedAt: zonedDateTimeValue(data.detected_at, `${label}.detected_at`),
    };
  });
}

export function parseChatStreamEvent(value: unknown): ChatStreamEvent {
  const data = objectValue(value, "stream event");
  const type = stringValue(data.type, "stream event.type");

  switch (type) {
    case "message_started":
      return {
        type,
        userMessageId: uuidValue(data.user_message_id, "user_message_id"),
        assistantMessageId: uuidValue(
          data.assistant_message_id,
          "assistant_message_id",
        ),
        runId: uuidValue(data.run_id, "run_id"),
      };
    case "text_delta":
      return {
        type,
        delta: stringValue(data.delta, "delta"),
      };
    case "agent_activity": {
      const phase = stringValue(data.phase, "phase");
      if (!["thinking", "searching", "reading", "organizing"].includes(phase)) {
        throw new Error(`未知活动阶段：${phase}`);
      }
      return { type, phase: phase as AgentActivityPhase };
    }
    case "message_completed":
      return {
        type,
        ...(data.diary_status === "saved" || data.diary_status === "unavailable"
          ? { diaryStatus: data.diary_status } : {}),
        ...(data.diary_proposal == null ? {} : {
          diaryProposal: {
            ...parseCards(data.diary_proposal),
            source_message_id: uuidValue(objectValue(data.diary_proposal, "diary_proposal").source_message_id, "source_message_id"),
          },
        }),
        inputTokens: integerValue(data.input_tokens, "input_tokens"),
        outputTokens: integerValue(data.output_tokens, "output_tokens"),
        sources: parseSources(data.sources, "sources"),
      };
    case "message_failed": {
      const code = stringValue(data.code, "code");
      if (code !== "agent_run_failed") throw new Error(`未知失败代码：${code}`);
      return {
        type,
        code,
        errorType: stringValue(data.error_type, "error_type"),
      };
    }
    default:
      throw new Error(`未知流事件：${type}`);
  }
}

export function readErrorPayload(value: unknown): {
  code?: string;
  message?: string;
} {
  const data = objectValue(value, "error response");
  const detail =
    typeof data.detail === "object" &&
    data.detail !== null &&
    !Array.isArray(data.detail)
      ? (data.detail as JsonObject)
      : null;
  return {
    code:
      typeof data.code === "string"
        ? data.code
        : typeof detail?.code === "string"
          ? detail.code
          : undefined,
    message:
      typeof data.message === "string"
        ? data.message
        : typeof data.detail === "string"
          ? data.detail
          : typeof detail?.message === "string"
            ? detail.message
            : undefined,
  };
}
export type GlucoseReading = {
  id: string;
  valueMgDl: number;
  measuredAt: string;
  context: string;
  source: string;
  /** 指尖血用的哪台血糖仪（roche/abbott/sannuo/other），没选是空串。 */
  sourceDevice: string;
  /**
   * 测量时间的精度。`daypart` 表示患者只说得出「早上 / 晚上」这类时段，
   * 时间是该时段的代表时刻，界面上必须写成「早上（大概）」，
   * 不能让它冒充一个精确到分钟的读数。
   */
  measuredPrecision: "exact" | "daypart";
  note: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export type GlucoseSummary = {
  days: number;
  count: number;
  averageMgDl: number | null;
  minimumMgDl: number | null;
  maximumMgDl: number | null;
  /** 目标范围是患者自己设的，所以统计跟着一起回来：界面不用再写死 3.9 / 10.0。 */
  targetLowMgDl: number;
  targetHighMgDl: number;
  belowTargetCount: number;
  inTargetCount: number;
  aboveTargetCount: number;
};

/** 患者自己的血糖目标范围（mg/dL）。 */
export type GlucoseTarget = {
  lowMgDl: number;
  highMgDl: number;
};

export const DEFAULT_GLUCOSE_TARGET: GlucoseTarget = {
  lowMgDl: 70,
  highMgDl: 180,
};

function glucoseObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    throw new Error("血糖数据格式不正确");
  }
  return value as Record<string, unknown>;
}

function glucoseNumber(source: Record<string, unknown>, key: string): number {
  const value = source[key];
  if (typeof value !== "number") throw new Error(`血糖数据缺少 ${key}`);
  return value;
}

function glucoseNullableNumber(
  source: Record<string, unknown>,
  key: string,
): number | null {
  const value = source[key];
  return typeof value === "number" ? value : null;
}

function glucoseString(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  if (typeof value !== "string") throw new Error(`血糖数据缺少 ${key}`);
  return value;
}

export function parseGlucoseReading(value: unknown): GlucoseReading {
  const data = glucoseObject(value);
  const note = data.note;
  const revoked = data.revoked_at;
  return {
    id: glucoseString(data, "id"),
    valueMgDl: glucoseNumber(data, "value_mg_dl"),
    measuredAt: glucoseString(data, "measured_at"),
    context: glucoseString(data, "context"),
    source: glucoseString(data, "source"),
    // 旧后端没有这个字段时给空串，不报错。
    sourceDevice: typeof data.source_device === "string" ? data.source_device : "",
    // 旧后端没有这个字段：按精确处理，和它的行为一致。
    measuredPrecision:
      data.measured_precision === "daypart" ? "daypart" : "exact",
    note: typeof note === "string" ? note : null,
    revokedAt: typeof revoked === "string" ? revoked : null,
    createdAt: glucoseString(data, "created_at"),
  };
}

export function parseGlucoseReadings(value: unknown): GlucoseReading[] {
  if (!Array.isArray(value)) throw new Error("血糖列表格式不正确");
  return value.map(parseGlucoseReading);
}

export function parseGlucoseSummary(value: unknown): GlucoseSummary {
  const data = glucoseObject(value);
  return {
    days: glucoseNumber(data, "days"),
    count: glucoseNumber(data, "count"),
    averageMgDl: glucoseNullableNumber(data, "average_mg_dl"),
    minimumMgDl: glucoseNullableNumber(data, "minimum_mg_dl"),
    maximumMgDl: glucoseNullableNumber(data, "maximum_mg_dl"),
    targetLowMgDl:
      glucoseNullableNumber(data, "target_low_mg_dl") ??
      DEFAULT_GLUCOSE_TARGET.lowMgDl,
    targetHighMgDl:
      glucoseNullableNumber(data, "target_high_mg_dl") ??
      DEFAULT_GLUCOSE_TARGET.highMgDl,
    belowTargetCount: glucoseNumber(data, "below_target_count"),
    inTargetCount: glucoseNumber(data, "in_target_count"),
    aboveTargetCount: glucoseNumber(data, "above_target_count"),
  };
}

/** 目标范围接口：旧后端没有这个接口，读不到就当默认的 70–180。 */
export function parseGlucoseTarget(value: unknown): GlucoseTarget {
  const data = glucoseObject(value);
  return {
    lowMgDl: glucoseNullableNumber(data, "low_mg_dl") ?? DEFAULT_GLUCOSE_TARGET.lowMgDl,
    highMgDl:
      glucoseNullableNumber(data, "high_mg_dl") ?? DEFAULT_GLUCOSE_TARGET.highMgDl,
  };
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export type MedicationKind = "insulin" | "oral" | "other";

export type MealLog = {
  id: string;
  eatenAt: string;
  mealType: MealType;
  description: string;
  carbsGrams: number | null;
  createdAt: string;
};

export type MedicationLog = {
  id: string;
  takenAt: string;
  name: string;
  doseText: string;
  kind: MedicationKind;
  note: string | null;
  createdAt: string;
};

const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const MEDICATION_KINDS: MedicationKind[] = ["insulin", "oral", "other"];

function nutritionObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("记录格式不正确");
  }
  return value as Record<string, unknown>;
}

function nutritionString(data: Record<string, unknown>, key: string): string {
  const value = data[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`记录缺少 ${key}`);
  }
  return value;
}

function nutritionTime(data: Record<string, unknown>, key: string): string {
  const value = data[key];
  if (typeof value !== "string") throw new Error(`记录缺少 ${key}`);
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) throw new Error(`记录里的 ${key} 不是时间`);
  return value;
}

function nutritionCars(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("碳水估计值不是数字");
  }
  return value;
}

export function parseMealLog(value: unknown): MealLog {
  const data = nutritionObject(value);
  const mealType = data.meal_type;
  if (typeof mealType !== "string" || !MEAL_TYPES.includes(mealType as MealType)) {
    throw new Error("这顿算哪一餐不认识");
  }
  return {
    id: nutritionString(data, "id"),
    eatenAt: nutritionTime(data, "eaten_at"),
    mealType: mealType as MealType,
    description: typeof data.description === "string" ? data.description : "",
    carbsGrams: nutritionCars(data.carbs_grams),
    createdAt: nutritionTime(data, "created_at"),
  };
}

export function parseMealLogs(value: unknown): MealLog[] {
  if (!Array.isArray(value)) throw new Error("饮食记录格式不正确");
  return value.map(parseMealLog);
}

export function parseMedicationLog(value: unknown): MedicationLog {
  const data = nutritionObject(value);
  const kind = data.kind;
  if (typeof kind !== "string" || !MEDICATION_KINDS.includes(kind as MedicationKind)) {
    throw new Error("这种用药方式不认识");
  }
  return {
    id: nutritionString(data, "id"),
    takenAt: nutritionTime(data, "taken_at"),
    name: nutritionString(data, "name"),
    doseText: typeof data.dose_text === "string" ? data.dose_text : "",
    kind: kind as MedicationKind,
    note: typeof data.note === "string" ? data.note : null,
    createdAt: nutritionTime(data, "created_at"),
  };
}

export function parseMedicationLogs(value: unknown): MedicationLog[] {
  if (!Array.isArray(value)) throw new Error("用药记录格式不正确");
  return value.map(parseMedicationLog);
}

export type CgmSourceSystem =
  | "sibionics"
  | "nightscout"
  | "libre"
  | "dexcom"
  | "generic";

export const CGM_SOURCE_LABELS: Record<CgmSourceSystem, string> = {
  sibionics: "硅基",
  nightscout: "Nightscout",
  libre: "雅培",
  dexcom: "德康",
  generic: "其他",
};

export type CgmSample = {
  recordedAt: string;
  valueMgDl: number;
  trend: string | null;
  sourceSystem?: string;
};

export type CgmImportPreview = {
  sourceSystem: string;
  fileName: string;
  unit: string;
  totalRows: number;
  usableRows: number;
  problems: string[];
  firstAt: string | null;
  lastAt: string | null;
  samples: CgmSample[];
};

export type CgmImportResult = {
  id: string;
  sourceSystem: string;
  fileName: string;
  parsedCount: number;
  insertedCount: number;
  skippedCount: number;
  createdAt: string;
};

export type CgmSeries = {
  days: number;
  count: number;
  samples: CgmSample[];
};

function cgmObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("传感器数据格式不正确");
  }
  return value as Record<string, unknown>;
}

function cgmString(data: Record<string, unknown>, key: string): string {
  const value = data[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`传感器数据缺少 ${key}`);
  }
  return value;
}

function cgmNumber(data: Record<string, unknown>, key: string): number {
  const value = data[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`传感器数据缺少 ${key}`);
  }
  return value;
}

function cgmTimeOrNull(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new Error(`传感器数据里的 ${key} 不是时间`);
  }
  return value;
}

function cgmStringList(data: Record<string, unknown>, key: string): string[] {
  const value = data[key];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`传感器数据的 ${key} 不是列表`);
  return value.filter((item): item is string => typeof item === "string");
}

export function parseCgmSamples(value: unknown): CgmSample[] {
  if (!Array.isArray(value)) throw new Error("传感器数据列表格式不正确");
  return value.map((item) => {
    const data = cgmObject(item);
    return {
      recordedAt: cgmString(data, "recorded_at"),
      valueMgDl: cgmNumber(data, "value_mg_dl"),
      trend: typeof data.trend === "string" ? data.trend : null,
      sourceSystem:
        typeof data.source_system === "string" ? data.source_system : undefined,
    };
  });
}

export function parseCgmImportPreview(value: unknown): CgmImportPreview {
  const data = cgmObject(value);
  return {
    sourceSystem: cgmString(data, "source_system"),
    fileName: cgmString(data, "file_name"),
    unit: cgmString(data, "unit"),
    totalRows: cgmNumber(data, "total_rows"),
    usableRows: cgmNumber(data, "usable_rows"),
    problems: cgmStringList(data, "problems"),
    firstAt: cgmTimeOrNull(data, "first_at"),
    lastAt: cgmTimeOrNull(data, "last_at"),
    samples: parseCgmSamples(data.samples ?? []),
  };
}

export function parseCgmImportResult(value: unknown): CgmImportResult {
  const data = cgmObject(value);
  return {
    id: cgmString(data, "id"),
    sourceSystem: cgmString(data, "source_system"),
    fileName: cgmString(data, "file_name"),
    parsedCount: cgmNumber(data, "parsed_count"),
    insertedCount: cgmNumber(data, "inserted_count"),
    skippedCount: cgmNumber(data, "skipped_count"),
    createdAt: cgmString(data, "created_at"),
  };
}

export function parseCgmSeries(value: unknown): CgmSeries {
  const data = cgmObject(value);
  return {
    days: cgmNumber(data, "days"),
    count: cgmNumber(data, "count"),
    samples: parseCgmSamples(data.samples ?? []),
  };
}

export type GlucoseReport = {
  id: string;
  periodStart: string;
  periodEnd: string;
  device: string;
  deviceSerial: string;
  reportGeneratedAt: string | null;
  meanMmol: number | null;
  sdMmol: number | null;
  cvPercent: number | null;
  ehba1cPercent: number | null;
  tirPercent: number | null;
  tarPercent: number | null;
  tbrPercent: number | null;
  // 报告把 TIR 拆成五档时才有值：正常 / 低 / 很低 / 高 / 很高。
  normalPercent: number | null;
  lowPercent: number | null;
  veryLowPercent: number | null;
  highPercent: number | null;
  veryHighPercent: number | null;
  // 报告写的「低血糖风险」档位：high / moderate / low / lowest，没写是空串。
  lbgiLevel: string;
  // 原文件（患者发进对话的那份 PDF）的附件 id；没有就是 null，不显示「打开原报告」。
  sourceAttachmentId: string | null;
  note: string | null;
  createdAt: string;
};

function optionalNumber(data: Record<string, unknown>, key: string): number | null {
  const value = data[key];
  if (value === null || value === undefined) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  // 后端用 Numeric 存，序列化出来可能是字符串。
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function parseGlucoseReport(value: unknown): GlucoseReport {
  const data = cgmObject(value);
  return {
    id: cgmString(data, "id"),
    periodStart: cgmString(data, "period_start"),
    periodEnd: cgmString(data, "period_end"),
    device: typeof data.device === "string" ? data.device : "",
    deviceSerial: typeof data.device_serial === "string" ? data.device_serial : "",
    reportGeneratedAt:
      typeof data.report_generated_at === "string" ? data.report_generated_at : null,
    meanMmol: optionalNumber(data, "mean_mmol"),
    sdMmol: optionalNumber(data, "sd_mmol"),
    cvPercent: optionalNumber(data, "cv_percent"),
    ehba1cPercent: optionalNumber(data, "ehba1c_percent"),
    tirPercent: optionalNumber(data, "tir_percent"),
    tarPercent: optionalNumber(data, "tar_percent"),
    tbrPercent: optionalNumber(data, "tbr_percent"),
    normalPercent: optionalNumber(data, "normal_percent"),
    lowPercent: optionalNumber(data, "low_percent"),
    veryLowPercent: optionalNumber(data, "very_low_percent"),
    highPercent: optionalNumber(data, "high_percent"),
    veryHighPercent: optionalNumber(data, "very_high_percent"),
    lbgiLevel: typeof data.lbgi_level === "string" ? data.lbgi_level : "",
    sourceAttachmentId:
      typeof data.source_attachment_id === "string" && data.source_attachment_id.length > 0
        ? data.source_attachment_id
        : null,
    note: typeof data.note === "string" ? data.note : null,
    createdAt: cgmString(data, "created_at"),
  };
}

export type GlucoseReportPreview = {
  fileName: string;
  periodStart: string;
  periodEnd: string;
  reportGeneratedAt: string | null;
  device: string;
  deviceSerial: string;
  hospital: string;
  meanMmol: number | null;
  sdMmol: number | null;
  cvPercent: number | null;
  ehba1cPercent: number | null;
  normalPercent: number | null;
  lowPercent: number | null;
  veryLowPercent: number | null;
  highPercent: number | null;
  veryHighPercent: number | null;
  // 报告上没印、或者版式里读不出来的项目：界面要说「没读到」，不能显示成 0。
  missing: string[];
};

/**
 * 服务端从 PDF 里读出来的字段。确认导入时把这份原样传回去，
 * 所以它既是预览、也是写库的请求体。
 */
export function parseGlucoseReportPreview(value: unknown): GlucoseReportPreview {
  const data = cgmObject(value);
  const missing = Array.isArray(data.missing)
    ? data.missing.filter((item): item is string => typeof item === "string")
    : [];
  return {
    fileName: typeof data.file_name === "string" ? data.file_name : "report.pdf",
    periodStart: cgmString(data, "period_start"),
    periodEnd: cgmString(data, "period_end"),
    reportGeneratedAt:
      typeof data.report_generated_at === "string" ? data.report_generated_at : null,
    device: typeof data.device === "string" ? data.device : "",
    deviceSerial: typeof data.device_serial === "string" ? data.device_serial : "",
    hospital: typeof data.hospital === "string" ? data.hospital : "",
    meanMmol: optionalNumber(data, "mean_mmol"),
    sdMmol: optionalNumber(data, "sd_mmol"),
    cvPercent: optionalNumber(data, "cv_percent"),
    ehba1cPercent: optionalNumber(data, "ehba1c_percent"),
    normalPercent: optionalNumber(data, "normal_percent"),
    lowPercent: optionalNumber(data, "low_percent"),
    veryLowPercent: optionalNumber(data, "very_low_percent"),
    highPercent: optionalNumber(data, "high_percent"),
    veryHighPercent: optionalNumber(data, "very_high_percent"),
    missing,
  };
}

export function parseGlucoseReports(value: unknown): GlucoseReport[] {
  const data = cgmObject(value);
  const items = data.items;
  if (!Array.isArray(items)) return [];
  return items.map(parseGlucoseReport);
}

export type CaseGraphNode = {
  id: string;
  layer: 'cognitive' | 'affective';
  kindLabel: string;
  text: string;
  intensity: number | null;
};

export type CaseGraphEdge = {
  fromNodeId: string;
  toNodeId: string;
  relationLabel: string;
  note: string | null;
};

export type CaseGraph = {
  nodes: CaseGraphNode[];
  edges: CaseGraphEdge[];
};

/**
 * 服务端会给中文标签；读不到的字段退回空串，让界面少一行而不是整页报错。
 */
export function parseCaseGraph(value: unknown): CaseGraph {
  const data = objectValue(value, 'case graph');
  const rawNodes = Array.isArray(data.nodes) ? data.nodes : [];
  const rawEdges = Array.isArray(data.edges) ? data.edges : [];
  return {
    nodes: rawNodes.map((item) => {
      const node = objectValue(item, 'case graph node');
      return {
        id: String(node.id ?? ''),
        layer: node.layer === 'affective' ? 'affective' : 'cognitive',
        kindLabel: String(node.kind_label ?? ''),
        text: String(node.text ?? ''),
        intensity: typeof node.intensity === 'number' ? node.intensity : null,
      };
    }),
    edges: rawEdges.map((item) => {
      const edge = objectValue(item, 'case graph edge');
      return {
        fromNodeId: String(edge.from_node_id ?? ''),
        toNodeId: String(edge.to_node_id ?? ''),
        relationLabel: String(edge.relation_label ?? ''),
        note: typeof edge.note === 'string' ? edge.note : null,
      };
    }),
  };
}

/** 一次「当时血糖多少」与「当时有没有感觉」的对照。 */
export type DualRiskLabel = 'both' | 'silent' | 'felt_only' | 'neither';

export type DualRiskEntry = {
  id: string;
  measuredAt: string;
  valueMgDl: number | null;
  label: DualRiskLabel;
  labelText: string;
};

const DUAL_RISK_LABELS: readonly string[] = [
  'both',
  'silent',
  'felt_only',
  'neither',
];

/**
 * 服务端已经把标签算好了（`label`）并给了一句第二人称的话（`label_text`）。
 * 认不出的标签退回 `neither`：宁可显示得平淡，也不要照着未知值编一个结论。
 */
export function parseDualRiskEntries(value: unknown): DualRiskEntry[] {
  const data = objectValue(value, 'dual risk');
  const items = Array.isArray(data.entries) ? data.entries : [];
  return items.map((item) => {
    const entry = objectValue(item, 'dual risk entry');
    const rawLabel = String(entry.label ?? '');
    return {
      id: String(entry.id ?? ''),
      measuredAt: String(entry.measured_at ?? ''),
      valueMgDl: typeof entry.value_mg_dl === 'number' ? entry.value_mg_dl : null,
      label: (DUAL_RISK_LABELS.includes(rawLabel)
        ? rawLabel
        : 'neither') as DualRiskLabel,
      labelText: String(entry.label_text ?? ''),
    };
  });
}
