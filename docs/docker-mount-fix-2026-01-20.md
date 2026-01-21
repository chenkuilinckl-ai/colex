# Docker 挂载问题修复

**日期**: 2026-01-20
**问题**: 用户选择的文件夹没有正确挂载，生成的文件不出现在宿主机

---

## 问题分析

### 根本原因

1. **旧容器缓存**: 如果容器已在运行，`startContainer` 方法会直接复用现有容器，不检查挂载配置是否变化
2. **缺少挂载验证**: 没有日志显示挂载路径，难以调试
3. **容器不会自动重建**: 即使 projectPath 变化，也不会重新创建容器

---

## 修复内容

### 1. **智能挂载检测** (`dockerController.ts`)

**新增逻辑**:
- 检查现有容器的挂载配置
- 如果挂载路径不匹配，自动停止并删除旧容器
- 重新创建容器使用新配置

**代码位置**: `src/main/services/dockerController.ts` 第 60-98 行

```typescript
// Check if mount configuration matches
const currentBinds = info.HostConfig?.Binds || []
const expectedProjectBind = `${projectPath}:/project:rw`
const expectedOutputBind = `${outputPath}:/output:rw`

const hasCorrectProjectMount = currentBinds.some(bind => bind === expectedProjectBind)
const hasCorrectOutputMount = currentBinds.some(bind => bind === expectedOutputBind)

if (info.State.Running && hasCorrectProjectMount && hasCorrectOutputMount) {
  // 使用现有容器
  console.log('[Docker] Using existing container with correct mounts')
  // ...
} else {
  // 挂载不匹配，重新创建
  console.log('[Docker] Removing existing container to apply new configuration...')
  if (info.State.Running) {
    await existing.stop()
  }
  await existing.remove()
}
```

### 2. **详细日志输出**

**启动时日志**:
```
[Docker] Existing container found
[Docker] Expected project mount: /Users/user/my-project:/project:rw
[Docker] Expected output mount: /Users/user/.legalcowork/output:/output:rw
[Docker] Current binds: [...]
[Docker] Project mount correct: true/false
[Docker] Output mount correct: true/false
```

**容器创建日志**:
```
[Docker] Creating container with mounts:
[Docker]   - Project: /Users/user/my-project → /project
[Docker]   - Output: /Users/user/.legalcowork/output → /output
```

**启动成功日志**:
```
[Docker] ✅ Container started successfully
[Docker] 🌐 OpenCode server: http://localhost:49152
[Docker] 📁 File Spaces:
[Docker]    • /workspace - Container internal (isolated)
[Docker]    • /project - User project: /Users/user/my-project
[Docker]    • /output - Deliverables: /Users/user/.legalcowork/output
```

---

## 三层文件空间说明

### 架构图

```
┌──────────────────────────────────────────────────────┐
│         Legal Cowork 三层文件空间架构                   │
├──────────────────────────────────────────────────────┤
│                                                      │
│  1️⃣ Container Internal (/workspace)                 │
│     📦 不挂载 - 容器内部隔离                           │
│     用途: AI 生成的临时脚本、缓存、中间文件             │
│     可见性: Container Files 面板                      │
│     持久性: 容器删除后丢失                             │
│                                                      │
│  2️⃣ User Project (/project)                          │
│     📁 挂载到用户选择的文件夹                           │
│     用途: 用户的项目文件，AI 可读写                    │
│     可见性: 用户的本地文件夹                           │
│     持久性: 永久保存在宿主机                           │
│                                                      │
│  3️⃣ Deliverables (/output)                           │
│     📤 挂载到 ~/.legalcowork/output                   │
│     用途: AI 生成的最终交付物 (报告、文档)              │
│     可见性: Deliverables 面板                         │
│     持久性: 永久保存在宿主机                           │
│                                                      │
└──────────────────────────────────────────────────────┘
```

### AI 使用指南

AI 通过 System Prompt 了解这三个空间：

```markdown
# File Space Architecture

When writing a file, ask:
1. Is this a temporary script/intermediate file? → /workspace
2. Is this part of the user's project? → /project
3. Is this a final deliverable the user requested? → /output
```

**示例**:

```bash
# 1. 生成临时 Python 脚本 → /workspace
cat > /workspace/analyze_data.py << 'EOF'
import pandas as pd
# ...
EOF

# 2. 修改用户项目文件 → /project
echo "# New content" >> /project/README.md

# 3. 生成最终报告 → /output
python3 /workspace/analyze_data.py > /output/report.pdf
```

---

## 使用说明

### 对用户的影响

✅ **自动处理** - 无需手动操作:
1. 当你选择不同的项目文件夹时
2. 应用会自动检测挂载路径变化
3. 自动重新创建容器使用新挂载

✅ **透明日志** - 控制台会显示:
- 挂载路径检测结果
- 是否重用现有容器
- 最终的挂载配置

✅ **数据安全** - 三个空间相互隔离:
- `/workspace` 内的临时文件不会污染你的项目
- `/project` 中的文件直接同步到你的本地文件夹
- `/output` 中的交付物永久保存

### 首次启动或切换项目

1. **在应用中选择项目文件夹**
   - 点击 "Select Workspace" 按钮
   - 选择你的项目文件夹 (例如: `/Users/user/my-legal-project`)

2. **启动容器**
   - 应用会自动创建容器
   - 控制台显示挂载信息
   - 确认看到 "✅ Container started successfully"

3. **验证挂载**
   - 查看控制台日志中的 "File Spaces" 部分
   - 确认 `/project` 路径是你选择的文件夹
   - 确认 `/output` 路径是 deliverables 目录

### 容器启动日志示例

```
[Docker] No existing container found
[Docker] Creating container with mounts:
[Docker]   - Project: /Users/houden/my-legal-project → /project
[Docker]   - Output: /Users/houden/.legalcowork/output → /output
[Docker] ✅ Container started successfully
[Docker] 🌐 OpenCode server: http://localhost:49152
[Docker] 📁 File Spaces:
[Docker]    • /workspace - Container internal (isolated)
[Docker]    • /project - User project: /Users/houden/my-legal-project
[Docker]    • /output - Deliverables: /Users/houden/.legalcowork/output
```

---

## 测试验证

### 测试步骤

1. **创建测试项目**:
   ```bash
   mkdir -p ~/test-legal-project
   echo "# Test Project" > ~/test-legal-project/README.md
   ```

2. **启动应用并选择测试项目**:
   - 在应用中选择 `~/test-legal-project`
   - 启动容器

3. **让 AI 创建文件**:
   ```
   User: "请在我的项目中创建一个 test.txt 文件，内容是 'Hello from AI'"
   ```

4. **验证文件**:
   ```bash
   # 应该能在本地看到文件
   cat ~/test-legal-project/test.txt
   # 输出: Hello from AI
   ```

5. **验证交付物**:
   ```
   User: "生成一份测试报告到交付物"
   ```

   检查 Deliverables 面板，应该能看到生成的报告。

---

## 故障排除

### 问题: 文件没有出现在本地文件夹

**检查步骤**:

1. **查看控制台日志**:
   - 确认 `/project` 挂载路径正确
   - 应该是你选择的文件夹路径

2. **检查容器内部**:
   ```bash
   docker exec legal-cowork-sandbox ls -la /project
   ```
   应该能看到你的项目文件

3. **检查挂载配置**:
   ```bash
   docker inspect legal-cowork-sandbox | grep -A 5 Binds
   ```
   应该看到 `/project` 挂载

### 问题: 旧配置仍在使用

**解决方法**:

应用现在会自动检测和重建，但如果遇到问题，可以手动重置：

```bash
# 停止并删除容器
docker stop legal-cowork-sandbox
docker rm legal-cowork-sandbox

# 在应用中重新启动
# 会使用新配置创建容器
```

---

## 技术细节

### 挂载配置

```typescript
HostConfig: {
  Binds: [
    `${projectPath}:/project:rw`,  // 用户项目 (读写)
    `${outputPath}:/output:rw`      // 交付物 (读写)
  ]
}
```

### 挂载检测逻辑

```typescript
const currentBinds = info.HostConfig?.Binds || []
const expectedProjectBind = `${projectPath}:/project:rw`
const expectedOutputBind = `${outputPath}:/output:rw`

const hasCorrectProjectMount = currentBinds.some(bind => bind === expectedProjectBind)
const hasCorrectOutputMount = currentBinds.some(bind => bind === expectedOutputBind)

if (!hasCorrectProjectMount || !hasCorrectOutputMount) {
  // 重新创建容器
}
```

### entrypoint.sh 挂载验证

容器启动时会验证挂载点：

```bash
echo "Verifying mount points..."
echo "  /workspace (container internal):"
ls -la /workspace 2>/dev/null | head -5

echo "  /project (user's project folder):"
if [ -d "/project" ]; then
  ls -la /project 2>/dev/null | head -5
  echo "    Mount status: OK"
else
  echo "    WARNING: /project not mounted!"
fi

echo "  /output (deliverables):"
if [ -d "/output" ]; then
  ls -la /output 2>/dev/null | head -5
  echo "    Mount status: OK"
else
  echo "    WARNING: /output not mounted!"
fi
```

---

## 相关文件

- `src/main/services/dockerController.ts` - Docker 容器管理
- `src/main/index.ts` - IPC handlers，启动容器
- `docker/Dockerfile` - 容器镜像定义
- `docker/entrypoint.sh` - 容器启动脚本
- `src/shared/constants/systemPrompts.ts` - AI 的文件空间指导

---

## 更新日志

### 2026-01-20

**修复**:
- ✅ 添加挂载配置检测逻辑
- ✅ 自动重建容器当挂载路径变化
- ✅ 添加详细的启动日志
- ✅ 改进错误提示信息

**影响**:
- 用户选择不同项目文件夹时，容器会自动重建
- AI 生成的文件会正确出现在用户的本地文件夹
- 控制台日志清晰显示挂载状态

---

## 总结

经过此次修复:

1. ✅ **自动化** - 挂载配置变化时自动重建容器
2. ✅ **可见性** - 详细日志显示挂载状态
3. ✅ **可靠性** - 确保文件正确同步到宿主机
4. ✅ **易调试** - 清晰的日志方便排查问题

用户现在可以放心地选择不同的项目文件夹，应用会自动处理挂载配置! 🎉
