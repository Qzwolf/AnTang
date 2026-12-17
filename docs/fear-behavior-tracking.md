# 低血糖恐惧的行为证据与信念图谱

量表（HFS-II 及其儿童版、家长版、伴侣版）测的是**外显**恐惧，题目受版权保护，且一年只能问一次两次。
这份文档记录另一条通道：**从对话里取行为与信念**，和外显分数放在同一个人身上对照。

两件事分别对应两个设计问题：

- 恐惧的人具体**做了什么**（额外测一次、夜里反复确认、因怕低血糖而加餐、运动回避、擅自减胰岛素）。
  行为是可数的事实，不需要量表授权，也不需要用户填表。
- 恐惧的人**相信什么**（“低血糖就会晕过去”“只要心慌就说明低了”“低血糖会伤脑子”）。
  信念决定行为，而灾难化信念正是认知重构的靶子。

## 一、数据模型

迁移 `n61e6a4f9d82`，两张表，都随账号注销 `ON DELETE CASCADE` 删除。

`fear_behavior_logs`

| 列 | 说明 |
| --- | --- |
| `kind` | 五选一：`extra_check` / `night_check` / `carb_loading` / `exercise_avoidance` / `insulin_hold` |
| `occurred_at` | 事情发生的时间（可空，默认取写入时刻） |
| `context` | 用户当时的原话，便于回看是谁在什么情境下说的 |
| `source_message_id` | 从哪条消息抽出来的，外键到 `messages`，删消息时置空 |

`hypoglycemia_belief_events`

| 列 | 说明 |
| --- | --- |
| `belief` | 十七选一，见 `models/behavior.py` 的 `HYPOGLYCEMIA_BELIEFS`（灾难化、失控感、躯体误读、回避、羞耻等几类） |
| `occurrence` | `stated`（用户自述）/ `endorsed`（助手提出后用户认可）/ `rejected`（用户否认） |
| `evidence` | 用户原话 |

`belief` 用固定枚举而不是自由文本：认知重构需要知道“针对哪一条信念”，自由文本无法统计同一条信念被反复触发的次数。
枚举本身就是我们关于“1 型糖尿病患者对低血糖有哪些典型信念”的假设，改枚举要重新过一遍临床同事。

## 二、阈值与判定

都在 `behavioral/service.py` 顶部，改一处即可：

- `AVOIDANCE_WEEKLY_THRESHOLD = 2.0`：近 7 天“回避型”行为（运动回避 + 擅自减胰岛素）达到 2 次，标记为需要主动联系。
- `AVOIDANCE_KINDS` / `MONITORING_KINDS`：把行为分成“回避”和“过度监测”两类。
  这两个方向的临床含义相反，不能合并成一个“恐惧分数”。
- 外显与内隐的对照规则：量表 `fear_behavior_percent` 或 `fear_worry_percent` 有一项 ≥ `FEAR_HIGH_PERCENT`（50）算外显高；
  近 7 天回避行为 ≥ 2 次算内隐高。两者不一致的两种情形（量表低但行为高、量表高但行为低）才是我们要在对话里追问的。

`GET /api/v1/health-profile/fear-summary` 返回：两张表的近 30 天明细、按 `belief` 聚合的信念节点（含次数与最近一次时间）、
7 天与 30 天的行为计数、以及上面那个“外显高 / 内隐高”的布尔值。移动端不显示分数，只显示“最近有没有因为这些事反复确认”。

## 三、对话侧的取数方式

聊天工具 `propose_diary_cards` 只提议用户本轮原话。用户确认后，`PUT /api/v1/fear-diary/from-chat/{source_id}` 才保存这次经历。已确认的念头、感受可在心理卡片中查看。已分类行为进入行为记录，未分类行为仅保留在日记里。行为的时间按用户讲述这次经历的消息时间登记，不能当成设备测量时间。对话里没有说过的内容不推断，历史信念仍可查看。

## 四、为什么现在只做到这一步

- **没做量表替换**：`instrument` 仍是 `antang-behavior-v1`，等 HFS 授权到位再换。行为通道与量表通道独立，换量表不影响这两张表。
- **没做认知重构的自动化**：信念图谱目前只“记”，不“改”。改写要等临床同事给出可接受的话术边界，交给模型自由发挥风险太高。
- **没做分级暴露**：运动回避的暴露方案需要医生参与制定（强度、时长、血糖下限），不是工程侧能定的。

## 五、验证

```bash
bash api/scripts/test          # 全量后端测试
```

`api/tests/test_fear_behavior.py` 覆盖：五类行为的记录与回读、信念枚举越界拒绝、`occurrence` 只接受三个值、
近 30 天过滤、按信念聚合的计数与最近时间、7 天回避阈值边界（1 次不算、2 次算）、外显与内隐四种组合、
`fear-summary` 接口的往返、以及没有记录时返回空而报错。

## 六、患者自行纠正与撤回

这两张表记的东西（夜里起来查了几次血糖、说过“低血糖就是会死”）比血糖读数更敏感，所以患者要能自己删掉，
而不是只能注销账号连带清空。

- `DELETE /api/v1/health-profile/fear-behavior/{log_id}` → `204`
- `DELETE /api/v1/health-profile/belief-events/{event_id}` → `204`

两个接口都在 `behavioral/service.py`（`delete_behavior_log` / `delete_belief_event`），按 `user_id` 限定，
记录不存在或不属于该用户都返回 `404`，不区分“没有”和“不是你的”。

**行为**沿用已上线的撤回规则。设置 `deleted_at` 后，患者端列表、统计、独立行为导出、行为上下文和运动回避信号都排除该条。已获授权的医护查询仍可看到撤回标记和记录。历史信念事件沿用原有的直接删除。两类操作都需患者本人确认。

`PATCH /api/v1/health-profile/fear-behavior/{log_id}` 接受 `text`（1 至 200 字）、`kind` 和 `count`（1 至 50 的整数）。提交改动时，原行为标记为撤回，修正后的行为沿用原发生时间与来源消息。客户端使用响应中的新编号，后续修改和删除都针对这条有效记录。原有记录的来源消息不会重写。卡片与担心日记之间的关系见 [心理支持](psychosocial-support.md)。

### 列表接口（2026-10-21 新增）

只有 `DELETE /{id}` 删不了：汇总卡片给的是次数，患者看不到“是哪一条”。所以配了两个列表接口，
带 `id`、中文说法和时间：

- `GET /api/v1/health-profile/fear-behavior?days=28` → `[{id, kind, label, count, note, occurred_at}]`
- `GET /api/v1/health-profile/belief-events?days=90` → `[{id, belief_code, label, quote, occurrence, detected_at}]`

两个列表都按时间倒序（患者翻它是为了找刚刚那一条）。`label` 由服务端给：行为用
`behavioral/service.py` 的 `BEHAVIOR_KIND_LABELS`，信念用 `_BELIEF_LABELS`——客户端不再各写一套词表，
否则同一条记录在两个界面会叫两个名字。

### App 侧（`apps/mobile/src/fear/FearBehaviorSection.tsx`）

行为记录可以修改或删除。确认删除后发送 `DELETE`，成功后移除该条。修改或删除成功均会重新读取 `GET /fear-summary`。修改失败时保留草稿，提交成功但汇总刷新失败时会单独提示。

```bash
bash api/scripts/test          # 含 tests/test_health_profile_routes.py 的撤回用例
```
