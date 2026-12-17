import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import type { ApiClient } from '../api/client';
import type {
  InstrumentOption,
  PsychosocialInstrument,
  PsychosocialProfile,
} from '../api/types';
import { colors, radii, spacing, typefaces } from '../ui/theme';

/**
 * 沟通方式自评。
 *
 * 题目、选项与说明都由服务端下发（`GET /api/v1/health-profile/psychosocial-instrument`）：
 * 换量表（HFS-II 授权到位那天）只改后端，装过的包不用重装。
 *
 * 现在这份题库是我们自己写的，**不是标准化量表**：HFS-II 与它的短版是受版权保护的
 * 量表，题目不能自拟，否则分数与国际常模不可比、分档阈值也失去依据。
 *
 * 为什么要问：低血糖恐惧高的人和察觉能力受损的人需要完全不同的说话方式与联系
 * 频率；这一页决定的是「怎么跟这个人说话」，不是判断情绪。
 */

function maxOptionValue(options: InstrumentOption[]): number {
  return options.reduce((max, option) => Math.max(max, option.value), 0);
}

function percentOf(values: number[], maxValue: number): number {
  if (values.length === 0 || maxValue <= 0) return 0;
  const total = values.reduce((sum, value) => sum + value, 0);
  return Math.round((total / (values.length * maxValue)) * 100);
}

export type PsychosocialSectionProps = {
  api: Pick<
    ApiClient,
    | 'getPsychosocialAssessment'
    | 'getPsychosocialInstrument'
    | 'getWho5Instrument'
    | 'recordPsychosocialAssessment'
  >;
};

export function PsychosocialSection({ api }: PsychosocialSectionProps) {
  const [profile, setProfile] = useState<PsychosocialProfile | null>(null);
  const [instrument, setInstrument] = useState<PsychosocialInstrument | null>(
    null,
  );
  // 世界卫生组织那五道是选填的附加块；老后端没有这条路由，取不到就整块不显示。
  const [who5, setWho5] = useState<PsychosocialInstrument | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 默认收起：7 道题直接摊开会把「我的」页拉得很长，先给一句摘要和「开始填写」。
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [goldScore, setGoldScore] = useState<number | null>(null);
  const [who5Answers, setWho5Answers] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    void Promise.all([
      api.getPsychosocialInstrument(),
      api.getPsychosocialAssessment(),
      // 选填块：取不到就当没有，不能拖垮整页。
      api.getWho5Instrument().catch(() => null),
    ]).then(
      ([nextInstrument, nextProfile, nextWho5]) => {
        if (!active) return;
        setInstrument(nextInstrument);
        setProfile(nextProfile);
        setWho5(nextWho5);
        setLoadError(null);
        setLoading(false);
      },
      (reason: unknown) => {
        if (!active) return;
        setLoadError(errorMessage(reason));
        setLoading(false);
      },
    );
    return () => {
      active = false;
      mountedRef.current = false;
    };
  }, [api]);

  const questions = instrument?.questions ?? [];
  const options = instrument?.options ?? [];
  const goldOptions = instrument?.goldOptions ?? [];
  const maxValue = maxOptionValue(options);
  const answeredCount = questions.filter(
    (question) => answers[question.id] !== undefined,
  ).length;
  const complete = questions.length > 0 && answeredCount === questions.length && goldScore !== null;
  const who5Questions = who5?.questions ?? [];
  const who5Answered = who5Questions.filter(
    (question) => who5Answers[question.id] !== undefined,
  ).length;
  // 选了但没选全就先拦住：服务端要么不收、要么整块拒掉，不如在这里说清楚。
  const who5Partial = who5Answered > 0 && who5Answered < who5Questions.length;
  const who5Ready =
    who5Questions.length > 0 && who5Answered === who5Questions.length;

  const selectAnswer = useCallback((questionId: string, value: number) => {
    setAnswers((current) => ({ ...current, [questionId]: value }));
    setSaveError(null);
  }, []);

  const selectWho5Answer = useCallback((questionId: string, value: number) => {
    setWho5Answers((current) => ({ ...current, [questionId]: value }));
    setSaveError(null);
  }, []);

  function startOver() {
    setAnswers({});
    setGoldScore(null);
    setWho5Answers({});
    setSaveError(null);
    setOpen(true);
  }

  async function submit() {
    if (!complete || who5Partial || saving || instrument === null) return;
    const behavior = questions
      .filter((question) => question.kind === 'behavior')
      .map((question) => answers[question.id]);
    const worry = questions
      .filter((question) => question.kind === 'worry')
      .map((question) => answers[question.id]);
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await api.recordPsychosocialAssessment({
        fearBehaviorPercent: percentOf(behavior, maxValue),
        fearWorryPercent: percentOf(worry, maxValue),
        goldScore,
        instrument: instrument.id,
        assessedAt: new Date().toISOString(),
        // 逐题选择一起交上去：服务端按当前题库算分，换量表不用重打包。
        answers: questions.map((question) => ({
          id: question.id,
          value: answers[question.id],
        })),
        // 五句全答了才带上；一道没答就当没填过。
        who5Answers: who5Ready
          ? who5Questions.map((question) => ({
              id: question.id,
              value: who5Answers[question.id],
            }))
          : undefined,
      });
      if (!mountedRef.current) return;
      setProfile(saved);
      setOpen(false);
      setAnswers({});
      setGoldScore(null);
      setWho5Answers({});
    } catch (reason) {
      if (mountedRef.current) setSaveError(errorMessage(reason));
    } finally {
      if (mountedRef.current) setSaving(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>沟通方式</Text>
      <Text style={styles.title}>{instrument?.title ?? '糖糖怎么跟你说话'}</Text>

      {loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator color={colors.primary} size="small" />
          <Text style={styles.loadingText}>正在读取…</Text>
        </View>
      ) : loadError !== null ? (
        <Text style={styles.errorText}>{loadError}</Text>
      ) : open && instrument !== null ? (
        <View>
          <Text style={styles.description}>{instrument.instructions}</Text>
          {profile === null ? null : (
            <Text style={styles.metaText}>
              上次填写：{formatDate(profile.assessedAt)} · 自评建议每 7 天最多联系{' '}
              {profile.weeklyContactLimit} 次
            </Text>
          )}
          {questions.map((question, index) => (
            <View key={question.id} style={styles.question}>
              <Text style={styles.questionText}>
                {index + 1}. {question.text}
              </Text>
              <View style={styles.optionRow}>
                {options.map((option) => {
                  const selected = answers[question.id] === option.value;
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected, checked: selected }}
                      key={option.value}
                      onPress={() => selectAnswer(question.id, option.value)}
                      style={[styles.option, selected && styles.optionSelected]}
                    >
                      <Text
                        style={[
                          styles.optionText,
                          selected && styles.optionTextSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}

          <View style={styles.question}>
            <Text style={styles.questionText}>
              {questions.length + 1}. {instrument.goldLabel}
            </Text>
            <Text style={styles.goldHint}>{instrument.goldHint}</Text>
            <View style={styles.optionRow}>
              {goldOptions.map((option) => {
                const selected = goldScore === option.value;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected, checked: selected }}
                    key={option.value}
                    onPress={() => {
                      setGoldScore(option.value);
                      setSaveError(null);
                    }}
                    style={[styles.goldOption, selected && styles.optionSelected]}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        selected && styles.optionTextSelected,
                      ]}
                    >
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {who5 === null ? null : (
            <View style={styles.who5Block}>
              <Text style={styles.who5Title}>{who5.title}</Text>
              <Text style={styles.description}>{who5.instructions}</Text>
              {who5Questions.map((question, index) => (
                <View key={`who5-${question.id}`} style={styles.who5Question}>
                  <Text style={styles.questionText}>
                    {index + 1}. {question.text}
                  </Text>
                  <View style={styles.optionRow}>
                    {who5.options.map((option) => {
                      const selected = who5Answers[question.id] === option.value;
                      return (
                        <Pressable
                          accessibilityLabel={`${question.text} ${option.label}`}
                          accessibilityRole="radio"
                          accessibilityState={{ selected, checked: selected }}
                          key={`who5-${question.id}-${option.value}`}
                          onPress={() =>
                            selectWho5Answer(question.id, option.value)
                          }
                          style={[styles.option, selected && styles.optionSelected]}
                        >
                          <Text
                            style={[
                              styles.optionText,
                              selected && styles.optionTextSelected,
                            ]}
                          >
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
              <Text style={styles.progressText}>
                {who5Answered === 0
                  ? '这五句是选填的，跳过也行。'
                  : who5Ready
                    ? '这五句也答完了。'
                    : `还有 ${who5Questions.length - who5Answered} 句没选。`}
              </Text>
            </View>
          )}

          {saveError !== null ? (
            <Text style={styles.errorText}>{saveError}</Text>
          ) : null}

          <Text style={styles.progressText}>
            {who5Partial
              ? '上面那五句要么全答、要么全空着。'
              : complete
                ? '已经填完了，可以保存。'
                : `还差 ${questions.length - answeredCount + (goldScore === null ? 1 : 0)} 题。`}
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !complete || who5Partial || saving }}
            disabled={!complete || who5Partial || saving}
            onPress={() => void submit()}
            style={[
              styles.primaryButton,
              (!complete || who5Partial || saving) && styles.buttonDisabled,
            ]}
          >
            {saving ? (
              <ActivityIndicator color={colors.white} size="small" />
            ) : (
              <Text style={styles.primaryButtonText}>保存</Text>
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setOpen(false);
              setSaveError(null);
            }}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>以后再说</Text>
          </Pressable>
        </View>
      ) : (
        <View>
          {profile === null ? (
            <Text style={styles.description}>
              还没填过。答完这 {questions.length + 1}{' '}
              个问题，糖糖会参考你的回答调整说话方式，并建议一个回访上限。
            </Text>
          ) : (
            <View>
              <Text style={styles.description}>
                自评建议每 7 天最多联系 {profile.weeklyContactLimit} 次。你可以在「主动关怀」里手动调整。
              </Text>
              <Text style={styles.metaText}>
                上次填写：{formatDate(profile.assessedAt)}
              </Text>
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            onPress={startOver}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>
              {profile === null ? '开始填写' : '重新填写'}
            </Text>
          </Pressable>
        </View>
      )}

      <Text style={styles.noteText}>
        {instrument?.disclaimer ??
          '这几道题是我们自己写的，不是标准化量表，只用来决定沟通方式，不作为诊断依据。'}
      </Text>
    </View>
  );
}

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(
    parsed.getDate(),
  ).padStart(2, '0')}`;
}

function errorMessage(reason: unknown): string {
  return reason instanceof Error && reason.message.length > 0
    ? reason.message
    : '读取失败，请稍后再试';
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.paper,
    borderColor: colors.line,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  kicker: {
    color: colors.muted,
    fontFamily: typefaces.sansMedium,
    fontSize: 12,
    letterSpacing: 1,
    marginBottom: spacing.xxs,
  },
  title: {
    color: colors.ink,
    fontFamily: typefaces.sansMedium,
    fontSize: 20,
    marginBottom: spacing.xs,
  },
  description: {
    color: colors.text,
    fontFamily: typefaces.sans,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: spacing.sm,
  },
  loadingRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  loadingText: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 14,
  },
  errorText: {
    color: colors.danger,
    fontFamily: typefaces.sans,
    fontSize: 13,
    lineHeight: 20,
    marginBottom: spacing.xs,
  },
  question: {
    borderTopColor: colors.line,
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  questionText: {
    color: colors.ink,
    fontFamily: typefaces.sans,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: spacing.xs,
  },
  goldHint: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 12,
    marginBottom: spacing.xs,
  },
  optionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  option: {
    backgroundColor: colors.paperMuted,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  goldOption: {
    alignItems: 'center',
    backgroundColor: colors.paperMuted,
    borderRadius: radii.sm,
    minWidth: 36,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  optionSelected: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
    borderWidth: 1,
  },
  optionText: {
    color: colors.text,
    fontFamily: typefaces.sans,
    fontSize: 13,
  },
  optionTextSelected: {
    color: colors.primaryPressed,
    fontFamily: typefaces.sansMedium,
  },
  progressText: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 12,
    marginTop: spacing.xs,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radii.sm,
    marginTop: spacing.sm,
    paddingVertical: spacing.sm,
  },
  buttonDisabled: {
    backgroundColor: colors.disabled,
  },
  primaryButtonText: {
    color: colors.white,
    fontFamily: typefaces.sansMedium,
    fontSize: 15,
  },
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  secondaryButtonText: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 14,
  },
  metaText: {
    color: colors.muted,
    fontFamily: typefaces.sans,
    fontSize: 12,
    marginBottom: spacing.xs,
  },
  noteText: {
    color: colors.faint,
    fontFamily: typefaces.sans,
    fontSize: 12,
    lineHeight: 18,
    marginTop: spacing.sm,
  },
  who5Block: {
    borderTopColor: colors.line,
    borderTopWidth: 1,
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
  },
  who5Title: {
    color: colors.ink,
    fontFamily: typefaces.sansMedium,
    fontSize: 15,
    marginBottom: spacing.xxs,
  },
  who5Question: {
    marginBottom: spacing.sm,
  },
});
