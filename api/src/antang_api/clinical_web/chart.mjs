const NS = 'http://www.w3.org/2000/svg';

export function glucoseValue(mgDl, unit = 'mmol') {
  return unit === 'mg' ? mgDl : mgDl / 18;
}

export function chartLayout(records, start, end, gapHours = 6) {
  const begin = new Date(start).getTime();
  const finish = new Date(end).getTime();
  if (!Number.isFinite(begin) || !Number.isFinite(finish) || finish <= begin) throw new Error('曲线时间范围不正确');
  const points = records.map(record => {
    const time = new Date(record.time).getTime();
    if (!Number.isFinite(time) || !Number.isFinite(record.value)) throw new Error('曲线记录格式不正确');
    return { ...record, time };
  }).sort((a, b) => a.time - b.time);
  const segments = [];
  for (const point of points) {
    const previous = segments.at(-1)?.at(-1);
    if (!previous || point.time - previous.time > gapHours * 3600000 || point.source !== previous.source) segments.push([point]);
    else segments.at(-1).push(point);
  }
  return { points, segments, begin, finish };
}

function svgNode(tag, attributes = {}, text) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function empty(container, text) {
  const node = document.createElement('div');
  node.className = 'chart-empty';
  node.textContent = text;
  container.replaceChildren(node);
}

function showCoordinates(group, { px, py, left, bottom, right, time, value, onValueAxis = true }) {
  const tick = new Date(time).toLocaleString('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit',
    second: new Date(time).getSeconds() ? '2-digit' : undefined, hourCycle: 'h23',
  });
  const anchor = px < left + 75 ? 'start' : px > right - 75 ? 'end' : 'middle';
  group.replaceChildren(
    svgNode('line', { class: 'coordinate-guide', x1: px, x2: px, y1: py, y2: bottom }),
    svgNode('line', { class: 'coordinate-guide', x1: left, x2: px, y1: py, y2: py }),
    svgNode('text', { class: 'coordinate-label', x: px, y: bottom + 26, 'text-anchor': anchor }, tick),
    svgNode('text', { class: 'coordinate-label', x: onValueAxis ? left - 8 : px, y: onValueAxis ? py + 5 : py - 12, 'text-anchor': onValueAxis ? 'end' : anchor }, value),
  );
}

export function lineChart(container, records, { start, end, unit = '', reference = null, compact = false, gapHours = 6, simulated = false, fullStart = start, fullEnd = end, onShowDetails }) {
  const requestedStart = new Date(start).getTime();
  const requestedEnd = new Date(end).getTime();
  const visibleRecords = records.filter(record => {
    const time = new Date(record.time).getTime();
    return time >= requestedStart && time <= requestedEnd;
  });
  const { points, segments } = chartLayout(visibleRecords, start, end, gapHours);
  if (!points.length) { empty(container, '此时间范围内暂无记录'); return; }
  const begin = requestedStart;
  const finish = requestedEnd;
  const width = 1000, height = compact ? 190 : 300;
  const left = 64, right = 18, top = 18, bottom = height - 36;
  const values = [...points.map(point => point.value), ...(reference ?? [])];
  const low = Math.max(0, Math.floor(Math.min(...values) * .8));
  const high = Math.max(low + 1, Math.ceil(Math.max(...values) * 1.16));
  const x = time => left + (time - begin) / (finish - begin) * (width - left - right);
  const y = value => bottom - (value - low) / (high - low) * (bottom - top);
  const svg = svgNode('svg', { viewBox: `0 0 ${width} ${height}`, role: 'group', 'aria-label': `${unit} ${simulated ? "模拟演示" : "已保存"}记录变化曲线` });
  svg.append(svgNode('title', {}, `共 ${points.length} 个${simulated ? "模拟演示" : "记录"}采样点；间隔超过 ${gapHours} 小时断开连线。`));
  if (reference) svg.append(svgNode('rect', { class: 'reference', x: left, y: y(reference[1]), width: width - left - right, height: y(reference[0]) - y(reference[1]) }));
  for (let i = 0; i <= 4; i++) {
    const value = low + (high - low) * i / 4;
    svg.append(svgNode('line', { class: 'grid', x1: left, x2: width - right, y1: y(value), y2: y(value) }));
    svg.append(svgNode('text', { x: left - 12, y: y(value) + 4, 'text-anchor': 'end' }, value >= 30 ? Math.round(value) : value.toFixed(1)));
  }
  for (let i = 0; i <= 5; i++) {
    const time = begin + (finish - begin) * i / 5;
    const date = new Date(time);
    svg.append(svgNode('text', { x: x(time), y: height - 10, 'text-anchor': i === 0 ? 'start' : i === 5 ? 'end' : 'middle' }, `${date.getMonth() + 1}/${date.getDate()} ${date.getHours()}:00`));
  }
  for (const segment of segments) {
    if (segment.length > 1) svg.append(svgNode('path', { class: 'line', d: segment.map((point, i) => `${i ? 'L' : 'M'} ${x(point.time).toFixed(2)} ${y(point.value).toFixed(2)}`).join(' ') }));
  }
  const detail = document.createElement('div');
  detail.className = 'chart-point-detail';
  const summary = document.createElement('span');
  summary.setAttribute('role', 'status');
  summary.textContent = '点击采样点查看测量时间与数值。';
  detail.append(summary);
  const controls = document.createElement('div'); controls.className = 'chart-point-controls';
  const zoom = document.createElement('button'); zoom.type = 'button'; zoom.className = 'secondary'; zoom.textContent = '放大附近2小时'; zoom.disabled = true;
  const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'secondary'; reset.textContent = '恢复完整范围'; reset.disabled = begin === new Date(fullStart).getTime() && finish === new Date(fullEnd).getTime();
  let selected = null, selectedCircle = null;
  let showDetails;
  if (onShowDetails) {
    showDetails = document.createElement('button');
    showDetails.type = 'button';
    showDetails.className = 'secondary';
    showDetails.textContent = '显示具体';
    showDetails.hidden = true;
    showDetails.setAttribute('aria-haspopup', 'dialog');
    showDetails.addEventListener('click', () => onShowDetails(selected));
    detail.append(showDetails);
  }
  const redraw = (nextStart, nextEnd) => lineChart(container, records, { start: nextStart, end: nextEnd, unit, reference, compact, gapHours, simulated, fullStart, fullEnd, onShowDetails });
  zoom.addEventListener('click', () => {
    if (!selected) return;
    redraw(new Date(Math.max(new Date(fullStart).getTime(), selected.time - 3600000)).toISOString(), new Date(Math.min(new Date(fullEnd).getTime(), selected.time + 3600000)).toISOString());
  });
  reset.addEventListener('click', () => redraw(fullStart, fullEnd));
  controls.append(zoom, reset);
  const guides = svgNode('g', { class: 'coordinate-guides', 'aria-hidden': 'true' });
  svg.append(guides);
  for (const point of points) {
    const circle = svgNode('circle', { class: 'point', cx: x(point.time), cy: y(point.value), r: compact ? 2 : 3, tabindex: '0' });
    const description = `${new Date(point.time).toLocaleString('zh-CN', {hour12:false})}，${point.value.toFixed(unit === 'mg/dL' ? 0 : 2)} ${unit}${point.label ? '，' + point.label : ''}`;
    circle.setAttribute('role','button'); circle.setAttribute('aria-label',description); circle.setAttribute('aria-pressed','false');
    const selectPoint = () => {
      if (selectedCircle) { selectedCircle.setAttribute('r', compact ? '2' : '3'); selectedCircle.setAttribute('aria-pressed','false'); }
      selected = point; selectedCircle = circle;
      circle.setAttribute('r','7'); circle.setAttribute('aria-pressed','true');
      showCoordinates(guides, { px: x(point.time), py: y(point.value), left, bottom, right: width - right, time: point.time, value: point.value.toFixed(unit === 'mg/dL' ? 0 : 2) });
      summary.textContent = description; zoom.disabled = false;
      if (showDetails) showDetails.hidden = false;
    };
    circle.addEventListener('click',selectPoint);
    circle.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();selectPoint();}});
    circle.append(svgNode('title', {}, `${new Date(point.time).toLocaleString()}\n${point.value.toFixed(1)} ${unit}${point.label ? '\n' + point.label : ''}`));
    svg.append(circle);
  }
  container.replaceChildren(svg, detail, controls);
}

export function stepsChart(container, days, start, end) {
  if (!days.length) { empty(container, '此时间范围内暂无步数记录'); return; }
  const begin = new Date(start).getTime(), finish = new Date(end).getTime();
  const max = Math.max(1, ...days.map(day => day.steps));
  const svg = svgNode('svg', { viewBox: '0 0 1000 180', role: 'img', 'aria-label': '每日已同步步数' });
  const barWidth = Math.max(2, Math.min(45, 820 / Math.max(1, (finish - begin) / 86400000)));
  for (const [i, day] of days.entries()) {
    const time = new Date(day.day + 'T12:00:00').getTime();
    const x = 40 + (time - begin) / (finish - begin) * 920;
    const height = day.steps / max * 125;
    const bar = svgNode('rect', { x: x - barWidth / 2, y: 140 - height, width: barWidth, height: Math.max(1, height), fill: '#96c7ab', rx: 3 });
    bar.append(svgNode('title', {}, `${day.day} · ${day.steps.toLocaleString()} 步`));
    svg.append(bar);
    if (days.length <= 12 || i % Math.ceil(days.length / 8) === 0) svg.append(svgNode('text', { x, y: 165, 'text-anchor': 'middle' }, day.day.slice(5)));
  }
  container.replaceChildren(svg);
}

export function studyEventChart(container, events, start, end, describe) {
  const begin = Date.parse(start), finish = Date.parse(end);
  const visible = events.map(event => ({
    event, time: Date.parse(event.measured_at), end: Date.parse(event.ended_at),
  })).filter(record => record.time < finish && (record.time >= begin || record.end > begin));
  const rateKinds = ['basal', 'temp_basal'];
  const rates = visible.filter(record => rateKinds.includes(record.event.kind));
  const pointLanes = new Map([['bolus', 27], ['meal', 66]]);
  const points = visible.filter(record => record.time >= begin && pointLanes.has(record.event.kind));
  if (!rates.length && !points.length) {
    empty(container, '当前时段暂无泵速率、追加胰岛素或进餐记录。');
    return;
  }

  const left = 154, right = 780, top = 122, bottom = 269;
  const x = time => left + (time - begin) / (finish - begin) * (right - left);
  const high = Math.max(1, Math.ceil(Math.max(...rates.map(record => record.event.value)) * 2) / 2);
  const y = rate => bottom - rate / high * (bottom - top);
  const svg = svgNode('svg', { viewBox: '0 0 800 306', role: 'group', 'aria-label': '泵基础速率及追加胰岛素、进餐事件' });
  const plot = document.createElement('div');
  plot.className = 'study-chart-plot';
  plot.append(svg);
  const detail = document.createElement('p');
  detail.className = 'chart-point-detail';
  detail.setAttribute('role', 'status');
  detail.textContent = '点选标记，查看时间和数值。';
  const note = document.createElement('p');
  note.className = 'study-chart-note';
  const hasTemporary = rates.some(record => record.event.kind === 'temp_basal');
  note.textContent = rates.length
    ? `实线为常规基础速率，虚线为临时基础速率。曲线显示泵速率设置。${hasTemporary ? '临时设置在记录时段内覆盖常规设置。' : '当前显示的记录中无临时基础速率。'}`
    : '当前显示的记录中无基础速率或临时基础速率。';

  for (const [kind, lane] of pointLanes) {
    svg.append(svgNode('line', { class: 'grid', x1: left, x2: right, y1: lane, y2: lane }));
    svg.append(svgNode('text', { x: 10, y: lane + 5, class: `study-chart-${kind}` },
      kind === 'bolus' ? '追加胰岛素（U）' : '进餐碳水（g）'));
  }
  svg.append(svgNode('text', { x: 10, y: 104 }, '泵基础速率（U/h）'));
  for (let i = 0; i <= 4; i++) {
    const value = high * i / 4;
    svg.append(svgNode('line', { class: 'grid', x1: left, x2: right, y1: y(value), y2: y(value) }));
    svg.append(svgNode('text', { x: left - 12, y: y(value) + 5, 'text-anchor': 'end' }, Number(value.toFixed(3))));
  }
  const tick = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  for (let i = 0; i <= 5; i++) {
    const time = begin + (finish - begin) * i / 5;
    svg.append(svgNode('text', { x: x(time), y: 295, 'text-anchor': i === 0 ? 'start' : i === 5 ? 'end' : 'middle' }, tick.format(time)));
  }

  let selected;
  const guides = svgNode('g', { class: 'coordinate-guides', 'aria-hidden': 'true' });
  function marker(record, cy) {
    const description = describe(record.event);
    const circle = svgNode('circle', {
      class: `study-chart-marker study-chart-${record.event.kind}`,
      cx: x(Math.max(begin, record.time)), cy, r: 6,
      role: 'button', tabindex: 0, 'aria-label': description, 'aria-pressed': false,
    });
    const activate = () => {
      selected?.setAttribute('aria-pressed', 'false');
      selected = circle;
      circle.setAttribute('aria-pressed', 'true');
      detail.textContent = description;
      const hasRateAxis = rateKinds.includes(record.event.kind);
      showCoordinates(guides, {
        px: x(Math.max(begin, record.time)), py: cy, left, bottom, right,
        time: Math.max(begin, record.time),
        value: hasRateAxis ? record.event.value : `${record.event.value} ${record.event.unit}`,
        onValueAxis: hasRateAxis,
      });
    };
    circle.addEventListener('click', activate);
    circle.addEventListener('keydown', key => {
      if (key.key === 'Enter' || key.key === ' ') {
        key.preventDefault();
        activate();
      }
    });
    circle.append(svgNode('title', {}, description));
    return circle;
  }

  const rateMarkers = [];
  for (const kind of rateKinds) {
    let previous;
    const path = [];
    for (const record of rates.filter(record => record.event.kind === kind).sort((a, b) => a.time - b.time)) {
      const from = Math.max(begin, record.time), to = Math.min(finish, record.end);
      const height = y(record.event.value);
      if (to > from) {
        if (previous === from) path.push(`V ${height}`);
        else path.push(`M ${x(from)} ${height}`);
        path.push(`H ${x(to)}`);
      }
      previous = to > from ? to : undefined;
      rateMarkers.push(marker(record, height));
    }
    if (path.length) svg.append(svgNode('path', { class: `study-rate-line study-chart-${kind}`, d: path.join(' ') }));
  }
  svg.append(guides, ...rateMarkers, ...points.map(record => marker(record, pointLanes.get(record.event.kind))));
  container.replaceChildren(plot, note, detail);
}
