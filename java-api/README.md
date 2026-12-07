# 安糖心语 Java 后端

内部接口 `GET /internal/glucose-readings/recent.csv?days=14` 可下载当前患者最近的血糖记录。沿用列表接口的内部令牌、患者角色和患者 ID 请求头，支持 1 至 90 天，最多返回最近 200 条有效记录。CSV 包含带时区的测量时间和以 mg/dL 为单位的血糖值，按测量时间倒序排列。空结果只返回表头。

Java 17、Spring Boot、Spring Security Crypto、MyBatis-Plus 和 PostgreSQL。Java 实现账号、医护协同和血糖业务，FastAPI 保留公开的请求校验、身份依赖和响应格式，Agent 与客户端沿用原来的入口。

| 业务 | 启用 Java 业务开关后的职责 |
| --- | --- |
| 账号 | Java 处理注册、登录、刷新、退出、个人资料读取与更名。使用同一 Argon2id 散列格式、JWT 约定、PostgreSQL 会话和登录事件表。刷新、退出和关联推送的变更在同一事务提交。 |
| 医护审批与患者授权 | Java 处理申请、审批、管理列表、创建或指派医护、患者授权与撤销、已授权患者列表。角色变更与撤销旧授权一起提交，重复有效授权由 PostgreSQL 部分唯一索引限制。 |
| 血糖与医护工作台 | Java 处理 App 的血糖录入、列表、汇总、撤回，以及医护端患者搜索、血糖趋势、双字段游标和记录上下文。统一密码的设置、解锁和锁定也由 Java 处理，访问范围仍在已有的公开接口校验。 |
| Python | Agent 对话、记忆与主动关怀，账号注销中的记忆清理，健康档案和设备同步，以及临床总览的档案、手环、研究数据组装。 |

App 使用原有 FastAPI 地址。FastAPI 校验登录会话和患者角色，再把已验证的患者 ID 发给 Java。Java 使用 MyBatis-Plus 的 `QueryWrapper` 按患者、时间和撤回状态过滤；列表按测量时间倒序取至多 200 条，汇总用 SQL 统计整个时间窗口。写入和撤回由 Java 在事务里执行，数据库迁移、Agent 对话和主动关怀继续由 Python 处理。

Java 超时或出错时，FastAPI 会使用原有的 Python 实现。一次录入请求进入 Java 前就确定记录 ID，回退仍使用这个 ID；如果 Java 已成功提交，只会读取已写入的那一条。撤回保留原记录和撤回时间，回退时用同一时间确认本次撤回是否已经提交。为兼容历史调用，未携带时区的录入仍走原来的 Python 实现。

## 本地联调

1. 确认本机装有 JDK 17 或更高版本和 Maven。按[本地联调说明](../docs/local-development.md)准备开发数据库和 Python API。
2. 在项目根目录终端运行下面的命令。数据库名、账号和密码使用开发环境根目录 `.env` 中的 `POSTGRES_DB`、`POSTGRES_USER`、`POSTGRES_PASSWORD`；如果设置过 `ANTANG_DEV_DATABASE_PORT`，修改 JDBC 端口。

   ```bash
   export JAVA_API_JDBC_URL='jdbc:postgresql://127.0.0.1:55432/你的开发数据库名'
   export JAVA_API_DB_USER='你的开发数据库账号'
   export JAVA_API_DB_PASSWORD='你的开发数据库密码'
   export JAVA_API_INTERNAL_TOKEN="$(openssl rand -hex 32)"
   mvn -f java-api/pom.xml spring-boot:run
   ```

3. 在 `api/.env` 中添加以下内容。两边使用同一个内部令牌，然后运行 `bash scripts/dev-api --base-only`。需要一起演示 AI 对话时，配置模型凭据后使用 `bash scripts/dev-api`。

   ```dotenv
   JAVA_API_BASE_URL=http://127.0.0.1:8081
   JAVA_API_INTERNAL_TOKEN=与上一步相同的令牌
   ```

4. 用测试患者在 App 的血糖页录入记录、查看列表及汇总。列表默认查询 14 天，汇总默认查询 7 天。撤回一条记录后刷新，Java 查询会排除这条记录。停掉 Java 后可以继续录入、查询和撤回，以此验证回退。清空 `JAVA_API_BASE_URL` 并重启 FastAPI，可关闭 Java 服务转发。

Java 默认只监听本机。联调时可在 `GlucoseService` 的 `create`、`list`、`summary` 和 `revoke` 方法打断点，观察对应的数据库操作。Java 的内部接口需要服务间令牌，App 继续使用患者登录令牌。

### 启用账号、医护审批和授权

1. 先用原来的本地 FastAPI 启动脚本完成 Alembic 迁移。迁移会以并发方式创建 `(user_id, measured_at DESC, id DESC)` 的血糖游标索引，只索引未撤回记录。
2. 在 Java 启动终端和 `api/.env` 同时设置 `JAVA_BUSINESS_ENABLED=true`。Java 终端的 `JWT_SECRET`、`ACCESS_TOKEN_MINUTES` 与 `REFRESH_TOKEN_DAYS` 必须与 FastAPI 配置一致，Java 和 Python 连接同一个 PostgreSQL。保留上一节的内部令牌和 Java URL。按原命令启动两边即可，无需重新安装 App。
3. 验证旧账号可登录，刷新后旧 Access Token 失效，旧 Refresh Token 发起退出仍能吊销后继会话。在医护流程中核对一条授权可被撤销，撤销后对应患者的详情访问失效。

Java 暂不可用时，个人资料、审批列表和医护工作台等只读查询可回退到 Python。账号或授权写入的提交结果不明时，API 返回 503，避免执行两次。需要切回原实现时在 FastAPI 配置里关闭 `JAVA_BUSINESS_ENABLED` 再重启，双方写入的是同一套会话、角色和授权表。原有血糖写入使用固定记录 ID，继续支持幂等回退。

## 登录状态与异步统计

- **Access Token 和 Refresh Token**。FastAPI 继续签发 JWT 和刷新令牌，并在 PostgreSQL 保存会话和刷新令牌的哈希。刷新会吊销旧会话并生成新会话。
- **Redis 登录状态**。Redis 存的是会话 ID 和 `active` / `revoked`，TTL 与 Access Token 有效期相同。FastAPI 先校验 JWT，再用 Redis 拒绝已经注销的会话。缓存命中 `active`、缓存缺失或 Redis 故障时，都继续查 PostgreSQL 的真实会话和角色。Redis 使用 `SET NX` 记录活跃状态，避免迟到的请求覆盖注销状态。
- **Lua 令牌桶和 RBAC**。登录限流按归一化账号和请求来源分桶，Redis 只收哈希后的桶 ID。每桶最多 8 个令牌，每 10 秒补 1 个。Lua 一次完成补充、消费和过期刷新，限流时返回 429 和 `Retry-After`。Redis 故障时仍执行原有密码和会话校验。FastAPI 从数据库取得用户角色，Java 验证内部令牌并按角色校验血糖读写权限，数据库查询继续按患者 ID 隔离。
- **RocketMQ 与事务 Outbox**。注册、登录、刷新、退出时，FastAPI 把登录事件与会话更新写入同一个 PostgreSQL 事务。Java 取已提交的事件投递 RocketMQ，收到发送确认后删除 Outbox 行，发送失败会延期重试。消息只带事件 ID、类型和时间。
- **Redisson Watchdog 和 MySQL 联合唯一**。消费者按事件 ID 加锁，`tryLock` 只指定等待时间，由 Watchdog 在消费期间续期。MySQL 先写消费回执，再更新每日计数，两步在同一事务内。联合唯一键 `(consumer_group, event_id)` 让同一消费者组重复收到消息时只累计一次。业务会话仍保存在 PostgreSQL。
- **Redis Hash 对话进度**。原有流式对话继续由 Python 和 Agent 执行。Java 的缓存只保存进度状态和阶段，保留 10 分钟。客户端可以拿流中返回的 `run_id` 请求 `GET /api/v1/chat/runs/{run_id}/progress`，任意 API 实例都能读取。接口先检查资源归属，再读缓存。数据库记录的最终状态优先，Redis 故障时仍可查询数据库状态。

### 启动本地中间件

在原来的本地联调基础上，在运行 Docker Compose 和 Maven 的终端设置以下环境变量。使用本地测试密码。

```bash
export JAVA_LOGIN_MYSQL_PASSWORD='你的本地 MySQL 用户密码'
export JAVA_LOGIN_MYSQL_ROOT_PASSWORD='你的本地 MySQL root 密码'
docker compose -f compose.java-middleware.yaml up -d --wait
docker compose -f compose.java-middleware.yaml exec broker sh mqadmin updateTopic \
  -n namesrv:9876 -b 127.0.0.1:10911 -t antang-login-events

export JAVA_REDIS_ENABLED=true
export JAVA_LOGIN_EVENTS_ENABLED=true
export JAVA_LOGIN_MYSQL_URL='jdbc:mysql://127.0.0.1:53306/antang_login_metrics'
export JAVA_LOGIN_MYSQL_USER=antang_metrics
mvn -f java-api/pom.xml spring-boot:run
```

保留上一节的 PostgreSQL 和内部令牌环境变量。在 `api/.env` 启用需要演示的功能，再用项目的本地启动脚本启动 FastAPI。该脚本会执行 Alembic 数据库迁移，手动启动 API 时也要先执行迁移。这些开关默认关闭。Java 启用事件消费时需同时启用 Redis。

```dotenv
JAVA_SESSION_STATE_ENABLED=true
JAVA_LOGIN_EVENTS_ENABLED=true
JAVA_LOGIN_RATE_LIMIT_ENABLED=true
JAVA_CHAT_PROGRESS_ENABLED=true
```

在 App 登录、刷新令牌或退出后，使用 UTC 日期查询 MySQL 中的汇总结果。下面的命令只调用受内部令牌保护的 Java 接口。

```bash
curl -H "X-Internal-Token: ${JAVA_API_INTERNAL_TOKEN}" \
  "http://127.0.0.1:8081/internal/login-events/counts?day=$(date -u +%F)"
```

联调可以用两条路径验证。退出后用旧 Access Token 访问 `/api/v1/auth/me`，应返回 401。暂停 Broker 后继续登录，恢复后 Outbox 应补发事件；重复投递同一事件时，计数应只增加一次。该 Compose 用于本机单节点验证。

可以用同一内部令牌访问 `GET /internal/login-events/outbox` 查看待发送总量和最早未发送事件时间。进度查询和登录限流可单独演示，不依赖消息队列。
