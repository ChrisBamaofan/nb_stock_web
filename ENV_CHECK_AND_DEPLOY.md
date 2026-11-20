# NB Stock 交易台 — Windows 10 环境检测与部署指南

> **给目标机 Cursor 的任务说明**：按本文「一、环境检测」逐项检查并安装缺失组件；等代码从 GitHub 拉下后，再按「三、部署步骤」启动。数据库数据需在本机重新跑数，不要指望拷旧库。

适用目标：只对外提供 **NB Stock Web 平台**（含交易台 / 时光隧道）。不部署数仓 TDEngine / HBase / Kafka。

---

## 〇、仓库与产物清单

| 仓库 / 产物 | GitHub（示例） | 目标机是否需要 |
|-------------|----------------|----------------|
| `nb-stock-api` | 已有远程 | **必须** clone |
| `nb-stock-web` | **本机原先无 git，需新建仓库并 push** | **必须** clone |
| `nb_digger` | 已有远程 | **必须**（重新跑行情/基础数据） |
| 发布包 `nb-stock-release/packages/` | 可选 U 盘/网盘拷贝 | jar + 已构建 `web-dist` 可直接用；也可用源码现场打包 |

推荐目录（目标机可改，全文用 `%NB_ROOT%` 表示）：

```text
%NB_ROOT%\
  nb-stock-api\
  nb-stock-web\
  nb_digger\
  nb-stock-release\          # 可选：预编译 jar / dist / 本文档
```

---

## 一、环境检测（目标机 Cursor 先执行）

在 PowerShell 中运行下列检测；**全部 PASS 后再部署**。

### 1.1 一键检测脚本

把下面保存为 `%NB_ROOT%\check_env.ps1` 后执行：`powershell -ExecutionPolicy Bypass -File check_env.ps1`

```powershell
$ErrorActionPreference = 'Continue'
function Ok($m){ Write-Host "[PASS] $m" -ForegroundColor Green }
function Bad($m){ Write-Host "[FAIL] $m" -ForegroundColor Red }
function Info($m){ Write-Host "[INFO] $m" -ForegroundColor Cyan }

Write-Host "==== NB Stock Env Check ====" -ForegroundColor Yellow

# Java（API 需要 8；17 也可跑若已用 17 编译，本项目按 8 打包）
try {
  $jv = & java -version 2>&1 | Out-String
  if ($jv -match 'version') { Ok "Java: $($jv.Split("`n")[0].Trim())" } else { Bad "java 不可用" }
} catch { Bad "未找到 java" }

try {
  $mv = & mvn -v 2>&1 | Select-Object -First 1
  Ok "Maven: $mv"
} catch { Bad "未找到 mvn（若只用预编译 jar 可暂缺）" }

# Node（构建前端需要；若只用预编译 web-dist 可暂缺）
try {
  Ok "Node: $(node -v)"; Ok "npm: $(npm -v)"
} catch { Bad "未找到 node/npm（无预编译 dist 时必须装）" }

# MySQL
try {
  $out = & mysql --version 2>&1
  Ok "MySQL client: $out"
} catch { Bad "未找到 mysql 客户端；请确认 MySQL Server 已安装并在 PATH" }

# Redis
$redisOk = $false
try {
  $r = & redis-cli ping 2>&1
  if ("$r" -match 'PONG') { Ok "Redis: PONG"; $redisOk = $true }
} catch {}
if (-not $redisOk) {
  try {
    $tcp = Test-NetConnection -ComputerName 127.0.0.1 -Port 6379 -WarningAction SilentlyContinue
    if ($tcp.TcpTestSucceeded) { Ok "Redis 端口 6379 可连" } else { Bad "Redis 未监听 6379" }
  } catch { Bad "Redis 检测失败" }
}

# 端口占用预览
foreach ($p in 3306,6379,8083,80,443) {
  $c = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
  if ($c) { Info "端口 $p 已被占用 (PID=$($c.OwningProcess | Select-Object -First 1))" }
  else { Info "端口 $p 空闲" }
}

# 磁盘
Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -ne $null } | ForEach-Object {
  $freeGB = [math]::Round($_.Free/1GB,1)
  Info ("磁盘 {0}: 剩余 {1} GB" -f $_.Name, $freeGB)
  if ($freeGB -lt 20) { Bad "磁盘 $($_.Name): 剩余不足 20GB，跑全市场行情建议预留更大空间" }
}

Write-Host "==== Check done ====" -ForegroundColor Yellow
```

### 1.2 组件最低要求

| 组件 | 要求 | 说明 |
|------|------|------|
| Windows | 10 | 已有数仓/Java 可复用 |
| JDK | **8**（推荐）或与打包一致的版本 | `JAVA_HOME` 指向 JDK |
| Maven | 3.6+ | 仅源码打包需要 |
| Node.js | **18+** | 仅构建前端需要 |
| MySQL | 5.7 / 8.0 | 库名 `nb_stock`，utf8mb4 |
| Redis | 任意 Windows 可用版 | `127.0.0.1:6379` |
| nginx 或 IIS | 其一 | 对外网静态站 +（建议）反代 API |
| Git | 有 | clone GitHub |
| 磁盘 | 建议 ≥50GB 空闲 | 全市场日线+周线体积大 |
| 出网 | 能访问 Tushare 等 | 重新跑数需要 |

Redis 安装参考（本仓库）：`nb_digger/scripts/redis/README.md`  
常见：`winget install taizod1024.redis-windows-fork`

### 1.3 检测通过标准

- [ ] `java -version` 正常  
- [ ] MySQL 服务运行，`mysql -uroot -p` 可登录  
- [ ] `redis-cli ping` → `PONG`  
- [ ] 8083 / 80（或 443）按计划可用  
- [ ] GitHub 能 clone 三个仓库  
- [ ] （跑数）Python 3.9+ 与 `nb_digger` 依赖可装  

---

## 二、GitHub 拉取代码

在目标机：

```powershell
cd %NB_ROOT%
git clone git@github.com:ChrisBamaofan/nb-stock-api.git
git clone git@github.com:ChrisBamaofan/nb_digger.git
git clone <你新建的 nb-stock-web 仓库 URL>
```

> **注意**：开发机上的 `nb-stock-web` 原先没有 git，需在开发机先 `git init`、推到 GitHub，再在目标机 clone。

可选：把开发机 `nb-stock-release/packages/` 拷到目标机，可跳过现场 `mvn package` / `npm run build`（前端若公网 IP 与构建时不一致，仍建议现场按 IP 重编）。

---

## 三、部署步骤

### 3.1 MySQL 建库建表

```powershell
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS nb_stock DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

执行 SQL（按顺序，路径按实际 `%NB_ROOT%` 改）：

1. **基础表**：`nb-stock-api/dev_doc/sql/create.sql`  
   - 含 `stock_basic_info`、`forecast_result` 等  
   - 文件开头有 `drop database`，**生产机请先删掉/注释掉 drop 段**，只保留建表  
2. **行情权威表**：`nb_digger/doc/sql/mysql_stock_bar_raw_and_adj_factor.sql`  
   - `stock_bar_raw`、`stock_adj_factor`  
3. **交易台表**（可省略，API 启动也会 `ensureSchema`）：`nb-stock-api/dev_doc/sql/desk_trade.sql`

验证：

```sql
USE nb_stock;
SHOW TABLES;
-- 至少应看到：stock_basic_info, stock_bar_raw, stock_adj_factor, forecast_result
```

### 3.2 配置 API

复制示例：

```powershell
copy nb-stock-api\src\main\resources\application-prod.yaml.example `
     nb-stock-api\config\application-prod.yaml
```

编辑 `application-prod.yaml`：

- `spring.datasource.username` / `password` → 本机 MySQL  
- `cors.allowed-origin-patterns` → 外网用户打开前端的来源，例如  
  `http://公网IP` 或 `http://公网IP:80` 或域名  
- Redis 保持本机 `127.0.0.1:6379`  

### 3.3 启动 API（jar）

**方式 A — 用发布包 jar：**

```powershell
cd %NB_ROOT%\nb-stock-release\packages
java -jar nb-stock-0.0.1-SNAPSHOT.jar --spring.profiles.active=prod --spring.config.additional-location=file:%NB_ROOT%/nb-stock-api/config/
```

若 `application-prod.yaml` 放在与 jar 同级的 `config/` 下，Spring Boot 也会自动加载。

**方式 B — 源码打包：**

```powershell
cd %NB_ROOT%\nb-stock-api
mvn -DskipTests package
java -jar target\nb-stock-0.0.1-SNAPSHOT.jar --spring.profiles.active=prod
```

健康检查：

```powershell
curl http://127.0.0.1:8083/auth/login -Method POST -ContentType 'application/json' -Body '{"username":"test1","password":"test1"}'
```

内置账号（上线后务必改掉逻辑或禁用）：`admin/admin`、`test1/test1`、`test2/test2`。

### 3.4 构建 / 部署前端

```powershell
cd %NB_ROOT%\nb-stock-web
copy .env.production.example .env.production
# 编辑 .env.production：
#   直连 API：  VITE_API_BASE=http://公网IP:8083
#   nginx 同源：VITE_API_BASE=   （空字符串，不要写 localhost）
npm install
npm run build
```

产物目录：`nb-stock-web/dist/`  
或使用发布包：`nb-stock-release/packages/web-dist/`（需与目标 API 地址匹配，否则重编）。

用 **nginx** 示例（推荐）：

```nginx
server {
  listen 80;
  server_name YOUR_PUBLIC_IP;

  root  C:/nb/nb-stock-web/dist;   # 改成实际路径，正斜杠
  index index.html;

  location / {
    try_files $uri $uri/ /index.html;
  }

  # 同源反代时：前端 VITE_API_BASE 设为空，并打开下列 location
  # location /auth/ { proxy_pass http://127.0.0.1:8083; }
  # location /desk/ { proxy_pass http://127.0.0.1:8083; }
  # location /stock/ { proxy_pass http://127.0.0.1:8083; }
  # location /forecast/ { proxy_pass http://127.0.0.1:8083; }
  # ... 其它 API 前缀按需补充
}
```

防火墙放行 **80/443**；API **8083 建议仅本机或内网**，经 nginx 反代更安全。

### 3.5 Windows 防火墙（外网）

```powershell
New-NetFirewallRule -DisplayName "NB Stock Web 80" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow
# 若必须裸露 API：
# New-NetFirewallRule -DisplayName "NB Stock API 8083" -Direction Inbound -Protocol TCP -LocalPort 8083 -Action Allow
```

路由器/云安全组同步映射公网端口。

---

## 四、数据库重新跑数（目标机）

交易台依赖行情与股票池，**空库无法演示买卖/时光隧道**。

### 4.1 配置 digger

编辑 `nb_digger/config/db_config.yaml` → 指向本机 MySQL。  
配置 Tushare token（按 digger 现有配置文件习惯）。

```powershell
cd %NB_ROOT%\nb_digger
# 建议用 venv
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt   # 若无 requirements，按 scripts/README 安装依赖
```

### 4.2 建议顺序（最小可跑交易台）

| 顺序 | 脚本/动作 | 写入 |
|------|-----------|------|
| 1 | `src/dig_stock_list.py`（或等价股票列表任务） | `stock_basic_info` |
| 2 | `src/dig_day_raw` / `dig_bar_raw.py` | `stock_bar_raw` day/raw |
| 3 | `src/dig_adj_factor.py` | `stock_adj_factor` |
| 4 | 调 API 聚合 week（日更脚本或中台聚合接口） | `stock_bar_raw` week/qfq |
| 5 | 生成/导入 **S1** 到 `forecast_result` | 每周精选股票池 |
| 6 | 启动前端验证交易台 | `desk_*` 自动建表 |

日更封装参考：`nb_digger/scripts/daily_market_job/README.md`（注意其中 `api_base` 端口改为 **8083**）。

验证 SQL：

```sql
SELECT COUNT(*) FROM stock_basic_info;
SELECT scope_type, price_type, COUNT(*) FROM stock_bar_raw GROUP BY 1,2;
SELECT strategy_id, COUNT(*) FROM forecast_result GROUP BY 1;
-- 交易台池子用 strategy 类似 S1，以实际库内值为准
```

---

## 五、上线验收清单

从**另一台电脑**浏览器访问（不要只在服务器本机测）：

1. [ ] 打开前端首页 / 登录页  
2. [ ] `test1/test1` 登录成功  
3. [ ] 菜单「交易台」能打开  
4. [ ] 「本周股票池」有数据（S1）  
5. [ ] 时光隧道：选历史日 → 进入 → 跳周五 / 下周一  
6. [ ] 生成意向 → 按开盘买入 → 持仓监控 / 权益曲线有点  
7. [ ] F12 无 API 跨域报错、无 `localhost:8083` 误请求（外网用户侧）  

---

## 六、发布包内容（开发机已准备）

路径：`D:\nb_workspace\nb-stock-release\`

```text
ENV_CHECK_AND_DEPLOY.md          ← 本文
packages/
  nb-stock-0.0.1-SNAPSHOT.jar    ← 后端可执行包
  web-dist/                      ← 前端静态文件（默认 API=本机8083，目标机建议重编）
config/
  application-prod.yaml.example
  env.production.example
```

目标机 Cursor **最小动作**：

1. 跑 `check_env.ps1`，装齐 MySQL / Redis /（可选）nginx  
2. clone 三个仓库  
3. 建库执行 SQL  
4. 配置 `application-prod.yaml`，启动 jar  
5. 配 `.env.production` 后 `npm run build`，挂到 nginx  
6. 按第四节重新跑数  

---

## 七、明确不需要部署的服务

- TDEngine / HBase / Kafka / 原数仓集群  
- DeepSeek / 流水问数（非交易台必需）  
- `nb_portal.py`（8700）仅本机启停方便，生产可用 jar+nginx 常驻  

---

## 八、常见问题

| 现象 | 处理 |
|------|------|
| 浏览器报 CORS | 改 `cors.allowed-origin-patterns` 为实际前端 Origin，重启 API |
| 请求打到 localhost:8083 | 前端未按公网地址构建；设 `VITE_API_BASE` 后重新 `npm run build` |
| 股票池 No data | `forecast_result` 无 S1 或周数据晚于隧道 asOf；检查跑数与周键 |
| 买入/估值异常 | `stock_bar_raw` 缺 day/raw 或 week/qfq |
| Redis 挂了 | 登录会话可能不稳定；先把 Redis 拉起 |

---

**文档版本**：2026-11-20 · 面向 Win10 外网交易台最小集部署
