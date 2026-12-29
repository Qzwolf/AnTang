/** Calendar and clock input only. A relative date is anchored while editing. */
const days: Record<string, number> = {
  今天: 0, 明天: 1, 后天: 2, 大后天: 3, 三天后: 3, '3天后': 3,
};

const pad = (n: number) => String(n).padStart(2, '0');

function numberOf(value: string): number {
  if (/^\d{1,2}$/.test(value)) return Number(value);
  const digits = '零一二三四五六七八九';
  if (value === '两') return 2;
  if (value.length === 1 && digits.includes(value)) return digits.indexOf(value);
  if (/^零[一二三四五六七八九]$/.test(value)) return digits.indexOf(value[1]);
  const parts = /^([一二三四五]?)十([一二三四五六七八九]?)$/.exec(value);
  if (!parts) return NaN;
  return (parts[1] ? digits.indexOf(parts[1]) : 1) * 10 + (parts[2] ? digits.indexOf(parts[2]) : 0);
}

function dateAt(year: number, month: number, day: number, hour: number, minute: number) {
  const date = new Date(year, month - 1, day, hour, minute);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day
    || date.getHours() !== hour || date.getMinutes() !== minute) return null;
  return date;
}

export function appointmentInput(raw: string, reference: Date): { when: Date | null; hint: string } {
  const bad = (hint: string) => ({ when: null, hint });
  const invalid = '可以写「明天下午5点」或「12月21日的16点」。';
  const input = raw.normalize('NFKC').trim();
  if (!input) return bad(invalid);
  const absolute = /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})$/.exec(input);
  let when: Date | null;
  if (absolute) {
    const [, y, m, d, h, min] = absolute.map(Number);
    when = dateAt(y, m, d, h, min);
  } else {
    const text = input.replace(/\s+/g, '');
    const relative = /^(今天|明天|后天|大后天|三天后|3天后)(?:的)?/.exec(text);
    const calendar = /^(?:(\d{4})年)?([0-9一二三四五六七八九十]{1,3})月([0-9一二三四五六七八九十]{1,3})[日号]的?/.exec(text);
    let day: Date | null;
    let time: string;
    if (relative) {
      day = new Date(reference);
      day.setDate(reference.getDate() + days[relative[1]]);
      time = text.slice(relative[0].length);
    } else if (calendar) {
      day = dateAt(calendar[1] ? Number(calendar[1]) : reference.getFullYear(),
        numberOf(calendar[2]), numberOf(calendar[3]), 12, 0);
      time = text.slice(calendar[0].length);
    } else return bad(invalid);
    if (!day) return bad('这个日期不存在，请检查月份和日期。');
    const parts = /^(凌晨|早上|上午|中午|下午|傍晚|晚上)?([0-9零一二两三四五六七八九十]{1,3})(?:点(?:钟|半|([0-9零一二三四五六七八九十]{1,3})分?)?|:(\d{2}))$/.exec(time);
    if (!parts) return bad(invalid);
    const [, period, hours, mins, clockMinutes] = parts;
    let hour = numberOf(hours);
    const minute = time.endsWith('半') ? 30 : numberOf(mins ?? clockMinutes ?? '0');
    if (!period && !clockMinutes && hour >= 1 && hour <= 12) {
      return bad('请补上上午或下午，也可以直接写 24 小时制，例如「明天17:00」。');
    }
    if (period === '中午') {
      if (hour === 1) hour = 13;
      if (hour < 11 || hour > 13) return bad('请确认中午的时间，或改用 24 小时制。');
    } else if (period === '下午' || period === '晚上' || period === '傍晚') {
      if (hour < 1 || hour === 12 || hour > 23) return bad('请改用 24 小时制。午夜请写清日期和 00:00。');
      if (hour < 12) hour += 12;
    } else if (period && hour >= 12) {
      return bad('请确认上午的时间，或改用 24 小时制。');
    }
    when = dateAt(day.getFullYear(), day.getMonth() + 1, day.getDate(), hour, minute);
  }
  if (!when) return bad('日期或时间无效，请检查后再试。');
  if (when <= reference) return bad('这个时间已经过去，请换个时间。跨年可以写明年份。');
  return { when, hint: '' };
}

export function parseLocalAppointment(input: string, now = new Date()) {
  return appointmentInput(input, now).when;
}

export function readableAppointment(when: Date) {
  return when.getFullYear() + '年' + (when.getMonth() + 1) + '月' + when.getDate() + '日'
    + ' 周' + '日一二三四五六'[when.getDay()] + ' ' + pad(when.getHours()) + ':' + pad(when.getMinutes());
}
