import { appointmentInput, parseLocalAppointment, readableAppointment } from './appointment-time';

const reference = new Date(2026, 11, 18, 22, 5);
test.each([
  ['明天下午5点', 19, 17, 0],
  ['12月21日的16点', 21, 16, 0],
  ['12月21号下午四点半', 21, 16, 30],
  ['明天 下午 ５点３０分', 19, 17, 30],
  ['后天上午九点半', 20, 9, 30],
  ['十二月二十一日的十六点', 21, 16, 0],
  ['今天晚上11点', 18, 23, 0],
  ['明天17:00', 19, 17, 0],
  ['明天中午12点', 19, 12, 0],
  ['2026-12-20 08:15', 20, 8, 15],
] as const)('解析 %s', (input, day, hour, minute) => {
  expect(parseLocalAppointment(input, reference)).toEqual(new Date(2026, 11, day, hour, minute));
});

test('跨年以当地日历计算，预览给出绝对日期', () => {
  const when = parseLocalAppointment('明天下午五点', new Date(2026, 11, 31, 23, 58));
  expect(when && readableAppointment(when)).toBe('2027年1月1日 周五 17:00');
});

test.each(['今天下午5点', '明天5点', '12月21日的5点', '12月32号16点', '明天下午12点',
  '明天25点', '明天17:60', '明年', '2026年2月29日15点', '12月21日', '明天凌晨14点'])(
  '无效或模糊的时间 %s 不提交', input => {
    expect(appointmentInput(input, reference).when).toBeNull();
  },
);
